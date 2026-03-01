// src/features/askAi/hooks/useOpenAiQuery.js
import { useState, useRef, useCallback } from 'react';
import { apiFetch } from '../../utils/api';

// ✅ centralized notifier (swap to '../../ui/toast' if that's your real file)
import { notify } from '../../ui/toast';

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

  const emailResponseToSelf = useCallback(async (questionText, responseText) => {
    const payload = {
      question: (questionText || '').trim(),
      response: (responseText || '').trim(),
    };
    if (!payload.response) {
      notify.warn('ai-email-empty', 'No response to email.');
      return;
    }

    await apiFetch('chat/email-response', {
      method: 'POST',
      body: payload,
    });
    notify.success('ai-email-sent', 'Response emailed to you.');
  }, []);

  const handleQuery = useCallback(
    async (event) => {
      event?.preventDefault?.();

      const trimmed = question.trim();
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

      setIsLoading(true);
      setError('');
      setAnswer('');

      const effectiveQuestion = effectiveDrawingMode ? `/draw ${trimmed}` : trimmed;
      const cacheKey = `${effectiveQuestion}|${selectedMapName ?? ''}|${selectedMapId ?? ''}|${githubRepo ?? ''}|${githubBranch ?? ''}`;

      const cached = queryCache.current[cacheKey];
      if (cached) {
        setAnswer(cached);
        setIsLoading(false);
        notify.info('ai-cache-hit', 'Loaded from cache.');
        return;
      }

      try {
        const body = {
          question: effectiveQuestion,
          ...(selectedMapName ? { mapName: selectedMapName } : {}),
          ...(githubConnected && githubRepo ? { githubRepo } : {}),
          ...(githubConnected && githubBranch ? { githubBranch } : {}),
        };

        const response = await apiFetch('chat', {
          method: 'POST',
          body, // apiFetch JSON-stringifies objects
        });

        // Normal chat
        if (typeof response?.message === 'string') {
          setAnswer(response.message);
          queryCache.current[cacheKey] = response.message;
          notify.action(
            'ai-complete-email',
            'Answer is ready.',
            'Email Response',
            () => emailResponseToSelf(trimmed, response.message)
          );
          return;
        }

        // Draw result
        if (response?.command === 'draw_ops_result' && Array.isArray(response?.results)) {
          const count = response.results.length;
          const msg = `Applied ${count} canvas ${count === 1 ? 'change' : 'changes'}.`;
          setAnswer(msg);
          queryCache.current[cacheKey] = msg;
          notify.success('ai-draw-applied', msg);
          notify.action(
            'ai-complete-email',
            'Answer is ready.',
            'Email Response',
            () => emailResponseToSelf(trimmed, msg)
          );
          return;
        }

        const msg = 'No answer received.';
        setError(msg);
        notify.error('ai-no-answer', msg);
      } catch (err) {
        // apiFetch already toasts infra classes; this is for UX-level feedback
        const msg = err?.message || 'Failed to query AI.';
        setError(msg);
        notify.error('ai-query-failed', msg);
      } finally {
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
      emailResponseToSelf,
    ]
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
    handleSaveApiKey,
  };
}
