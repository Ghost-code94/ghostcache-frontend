// src/features/askAi/hooks/useOpenAiQuery.js
import { useState, useRef, useCallback } from 'react';
import { apiFetch } from '../../utils/api';

// ✅ centralized notifier (swap to '../../ui/toast' if that's your real file)
import { notify } from '../../ui/toast';
import {
  createAgentRunId,
  emitAgentRunCompleted,
  emitAgentRunFailed,
  emitAgentRunProgress,
  emitAgentRunStarted,
} from '../../features/askAi/agentRunEvents';

/**
 * useOpenAiQuery
 * - selectedMapName is the single source of truth (map id is legacy-only for cache scoping).
 * - Backend resolves/creates and uses the map id.
 * - If isDrawingMode is true, prepends "/draw " to the user question.
 * - Sends { question, mapName } to POST /api/chat. (mapId is NOT sent)
 * - Local cache key is scoped primarily by mapName (with legacy id appended only if provided).
 * - apiFetch handles infrastructure error toasts (401/402/429/5xx).
 * - This hook uses notify for user-action feedback + local validation feedback (so it doesn’t feel dead).
 */
export function useOpenAiQuery(options = {}) {
  const {
    selectedMapId, // legacy/back-compat only (ignored in request body)
    selectedMapName, // single source of truth from dropdown
    isDrawingMode: externalDrawingMode,
    githubRepo,
    githubBranch,
    githubConnected,
  } = options;

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingApiKey, setIsSavingApiKey] = useState(false);
  const [error, setError] = useState('');
  const [isApiSettingsOpen, setIsApiSettingsOpen] = useState(false);

  const [internalDrawingMode, setInternalDrawingMode] = useState(false);
  const effectiveDrawingMode =
    typeof externalDrawingMode === 'boolean' ? externalDrawingMode : internalDrawingMode;

  // In-memory response cache
  const queryCache = useRef({});
  const inFlightRef = useRef(false);

  const toggleApiSettings = useCallback(() => {
    setIsApiSettingsOpen((p) => !p);
  }, []);

  const toggleDrawingMode = useCallback(() => {
    setInternalDrawingMode((p) => !p);
  }, []);

  const handleClear = useCallback(() => {
    setQuestion('');
    setAnswer('');
    setError('');
  }, []);

  const handleCopy = useCallback(async () => {
    if (!answer) return;
    try {
      await navigator.clipboard.writeText(answer);
      notify.success('ai-copy', 'Copied to clipboard.');
    } catch {
      setError('Failed to copy answer.');
      notify.error('ai-copy-failed', 'Failed to copy answer.');
    }
  }, [answer]);

  const handleQuery = useCallback(
    async (event, overrideQuestion) => {
      event?.preventDefault?.();
      if (inFlightRef.current) return;

      const sourceQuestion = typeof overrideQuestion === 'string' ? overrideQuestion : question;
      const trimmed = sourceQuestion.trim();
      if (!trimmed) {
        const msg = 'Please enter a question.';
        setError(msg);
        notify.warn('ai-empty', msg);
        return;
      }

      if (effectiveDrawingMode && !selectedMapName) {
        const msg = 'Please select a target map before using Drawing Mode.';
        setError(msg);
        notify.warn('ai-draw-no-map', msg);
        return;
      }
      const runId = createAgentRunId();
      emitAgentRunStarted({
        runId,
        source: 'legacy-chat',
        question: trimmed,
        at: Date.now(),
      });

      setIsLoading(true);
      setError('');
      setAnswer('');
      emitAgentRunProgress({
        runId,
        source: 'legacy-chat',
        question: trimmed,
        event: 'thread.started',
        detail: 'Sending request',
        at: Date.now(),
      });

      const effectiveQuestion = effectiveDrawingMode ? `/draw ${trimmed}` : trimmed;
      const githubAllowed = githubConnected && !effectiveDrawingMode;
      const cacheKey = `${effectiveQuestion}|${selectedMapName ?? ''}|${selectedMapId ?? ''}|${githubAllowed ? (githubRepo ?? '') : ''}|${githubAllowed ? (githubBranch ?? '') : ''}`;

      const cached = queryCache.current[cacheKey];
      if (cached) {
        setAnswer(cached);
        setIsLoading(false);
        notify.info('ai-cache-hit', 'Loaded from cache.');
        emitAgentRunCompleted({
          runId,
          source: 'legacy-chat',
          question: trimmed,
          response: cached,
          at: Date.now(),
        });
        return;
      }

      inFlightRef.current = true;

      try {
        const body = {
          question: effectiveQuestion,
          ...(selectedMapName ? { mapName: selectedMapName } : {}),
          ...(githubAllowed && githubRepo ? { githubRepo } : {}),
          ...(githubAllowed && githubBranch ? { githubBranch } : {}),
        };

        const response = await apiFetch('chat', {
          method: 'POST',
          body, // apiFetch JSON-stringifies objects
          headers: { 'Idempotency-Key': runId },
          csrfRetry: false,
        });
        emitAgentRunProgress({
          runId,
          source: 'legacy-chat',
          question: trimmed,
          event: 'assistant.done',
          detail: 'Response received',
          at: Date.now(),
        });

        const queuedAac = response?.data?.mode === 'aac' ? response.data : null;
        if (queuedAac) {
          const queuedMessage =
            queuedAac.status === 'needs_approval'
              ? `AAC run #${queuedAac.runId} is ready for approval.`
              : `AAC run #${queuedAac.runId} was queued. You can keep using the app while it runs.`;
          setAnswer(queuedMessage);
          emitAgentRunProgress({
            runId: queuedAac.runId,
            source: 'aac',
            question: trimmed,
            event: 'run.queued',
            detail: queuedMessage,
            at: Date.now(),
          });
          notify.info(`aac-queued-${queuedAac.runId}`, queuedMessage);
          return;
        }

        // Normal chat
        if (typeof response?.message === 'string') {
          setAnswer(response.message);
          queryCache.current[cacheKey] = response.message;
          emitAgentRunCompleted({
            runId,
            source: 'legacy-chat',
            question: trimmed,
            response: response.message,
            at: Date.now(),
          });
          return;
        }

        // Draw result
        if (response?.command === 'draw_ops_result' && Array.isArray(response?.results)) {
          const count = response.results.length;
          const msg = `Applied ${count} canvas ${count === 1 ? 'change' : 'changes'}.`;
          setAnswer(msg);
          queryCache.current[cacheKey] = msg;
          notify.success('ai-draw-applied', msg);
          emitAgentRunCompleted({
            runId,
            source: 'legacy-chat',
            question: trimmed,
            response: msg,
            at: Date.now(),
          });
          return;
        }

        const msg = 'No answer received.';
        setError(msg);
        notify.error('ai-no-answer', msg);
        emitAgentRunFailed({
          runId,
          source: 'legacy-chat',
          question: trimmed,
          error: msg,
          at: Date.now(),
        });
      } catch (err) {
        // apiFetch already toasts infra classes; this is for UX-level feedback
        const msg = err?.message || 'Failed to query AI.';
        setError(msg);
        notify.error('ai-query-failed', msg);
        emitAgentRunFailed({
          runId,
          source: 'legacy-chat',
          question: trimmed,
          error: msg,
          at: Date.now(),
        });
      } finally {
        inFlightRef.current = false;
        setIsLoading(false);
      }
    },
    [
      question,
      selectedMapName,
      selectedMapId,
      effectiveDrawingMode,
      githubConnected,
      githubRepo,
      githubBranch,
    ]
  );

  const submitQuestion = useCallback(
    async (nextQuestion) => handleQuery(undefined, nextQuestion),
    [handleQuery]
  );

  const handleSaveApiKey = useCallback(
    async (event) => {
      event?.preventDefault?.();

      if (!apiKey.trim()) {
        const msg = 'Please enter a valid API key.';
        setError(msg);
        notify.warn('ai-key-empty', msg);
        return;
      }

      setIsSavingApiKey(true);
      setError('');

      try {
        const response = await apiFetch('user/api-key', {
          method: 'PUT',
          body: { apiKey },
        });

        const msg =
          (typeof response?.message === 'string' && response.message.trim())
            ? response.message
            : 'API key saved.';

        setAnswer(msg);
        notify.success('ai-key-saved', msg);
      } catch (err) {
        const msg = err?.message || 'Failed to save API key.';
        setError(msg);
        notify.error('ai-key-save-failed', msg);
      } finally {
        setIsSavingApiKey(false);
      }
    },
    [apiKey]
  );

  return {
    question,
    answer,
    apiKey,
    isLoading,
    isSavingApiKey,
    error,
    isApiSettingsOpen,
    isDrawingMode: effectiveDrawingMode,

    setQuestion,
    setApiKey,

    toggleApiSettings,
    toggleDrawingMode,
    handleClear,
    handleCopy,
    handleQuery,
    submitQuestion,
    handleSaveApiKey,
  };
}
