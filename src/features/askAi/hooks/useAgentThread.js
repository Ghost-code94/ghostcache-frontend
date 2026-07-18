import { useCallback, useRef, useState } from 'react';
import { apiFetch } from '../../../utils/api';
import { resolveApiBase, resolveCsrfCookieName } from '../../../utils/runtimeConfig';
import { notify } from '../../../ui/toast';
import {
  createAgentRunId,
  emitAgentRunCompleted,
  emitAgentRunFailed,
  emitAgentRunProgress,
  emitAgentRunStarted,
} from '../agentRunEvents';

function getCookie(name) {
  const parts = document.cookie
    .split(';')
    .map((v) => v.trim())
    .filter(Boolean);

  const match = parts.find((p) => p.startsWith(name + '='));
  if (!match) return undefined;
  const raw = match.substring(name.length + 1);
  try {
    return decodeURIComponent(raw.replace(/\+/g, '%20'));
  } catch {
    return raw;
  }
}

function joinUrl(base, path) {
  const b = (base || '').replace(/\/+$/, '');
  const p = String(path || '').replace(/^\/+/, '');
  return `${b}/${p}`;
}

export function useAgentThread(options = {}) {
  const {
    selectedMapName,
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
  const [steps, setSteps] = useState([]);
  const [threadId, setThreadId] = useState('');
  const [internalDrawingMode, setInternalDrawingMode] = useState(false);

  const abortRef = useRef(null);
  const stepCountRef = useRef(0);

  const effectiveDrawingMode =
    typeof externalDrawingMode === 'boolean' ? externalDrawingMode : internalDrawingMode;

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
    setSteps([]);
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

  const ensureThread = useCallback(async () => {
    if (threadId) return threadId;

    const mode = effectiveDrawingMode ? 'draw' : 'chat';
    const res = await apiFetch('agent/threads', {
      method: 'POST',
      body: {
        mode,
        ...(selectedMapName ? { mapName: selectedMapName } : {}),
      },
    });

    const id = String(res?.threadId || '');
    if (!id) {
      throw new Error('Failed to create agent thread.');
    }

    setThreadId(id);
    return id;
  }, [threadId, effectiveDrawingMode, selectedMapName]);

  const handleQuery = useCallback(async (event, overrideQuestion) => {
    event?.preventDefault?.();

    const sourceQuestion = typeof overrideQuestion === 'string' ? overrideQuestion : question;
    const trimmed = sourceQuestion.trim();
    if (!trimmed) {
      const msg = 'Please enter a question.';
      setError(msg);
      notify.warn('agent-empty', msg);
      return;
    }

    if (effectiveDrawingMode && !selectedMapName) {
      const msg = 'Please select a target map before using Drawing Mode.';
      setError(msg);
      notify.warn('agent-draw-no-map', msg);
      return;
    }
    const runId = createAgentRunId();
    emitAgentRunStarted({
      runId,
      source: 'agent-v1',
      question: trimmed,
      at: Date.now(),
    });

    setIsLoading(true);
    setError('');
    setAnswer('');
    setSteps([]);
    stepCountRef.current = 0;

    try {
      const id = await ensureThread();
      emitAgentRunProgress({
        runId,
        source: 'agent-v1',
        question: trimmed,
        threadId: id,
        event: 'thread.started',
        detail: 'Thread ready',
        at: Date.now(),
      });
      const apiUrl = resolveApiBase();
      const url = joinUrl(apiUrl, `agent/threads/${id}/messages`);
      const csrf = getCookie(resolveCsrfCookieName());

      abortRef.current?.abort?.();
      const controller = new AbortController();
      abortRef.current = controller;

      const resp = await fetch(url, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'text/event-stream',
          'Content-Type': 'application/json',
          ...(csrf ? { 'X-CSRF-Token': csrf } : {}),
        },
        body: JSON.stringify({
          content: trimmed,
          ...(selectedMapName ? { mapName: selectedMapName } : {}),
          mode: effectiveDrawingMode ? 'draw' : 'chat',
          ...(githubConnected && githubRepo ? { githubRepo } : {}),
          ...(githubConnected && githubBranch ? { githubBranch } : {}),
          stream: true,
        }),
        signal: controller.signal,
      });

      if (!resp.ok || !resp.body) {
        const msg = `Agent request failed (${resp.status})`;
        throw new Error(msg);
      }

      const reader = resp.body.getReader();
      const decoder = new TextDecoder();
      let buffer = '';
      let gotAssistant = false;
      let finalAssistantText = '';

      const pushStep = (eventName, payload) => {
        stepCountRef.current += 1;
        setSteps((prev) => [
          ...prev,
          {
            id: `${Date.now()}-${Math.random().toString(16).slice(2)}`,
          event: eventName,
          detail: payload?.detail || payload?.message || eventName,
          payload,
          at: Date.now(),
          },
        ]);
      };

      const handleEvent = (eventName, dataText) => {
        let payload = null;
        try {
          payload = dataText ? JSON.parse(dataText) : null;
        } catch {
          payload = { raw: dataText };
        }

        pushStep(eventName, payload);
        emitAgentRunProgress({
          runId,
          source: 'agent-v1',
          question: trimmed,
          threadId: id,
          event: eventName,
          detail: payload?.detail || payload?.message || eventName,
          stepsCount: stepCountRef.current,
          at: Date.now(),
        });

        if (eventName === 'assistant.done' && payload?.assistant) {
          finalAssistantText = String(payload.assistant);
          setAnswer(finalAssistantText);
          gotAssistant = true;
        }

        if (eventName === 'thread.error') {
          const msg = payload?.error || 'Agent turn failed.';
          setError(msg);
          notify.error('agent-turn-failed', msg);
          emitAgentRunFailed({
            runId,
            source: 'agent-v1',
            question: trimmed,
            threadId: id,
            error: msg,
            at: Date.now(),
          });
        }
      };

      while (true) {
        const { done, value } = await reader.read();
        if (done) break;

        buffer += decoder.decode(value, { stream: true });

        let idx = buffer.indexOf('\n\n');
        while (idx >= 0) {
          const frame = buffer.slice(0, idx);
          buffer = buffer.slice(idx + 2);

          const lines = frame.split('\n');
          let eventName = 'message';
          const dataLines = [];

          lines.forEach((line) => {
            if (line.startsWith('event:')) {
              eventName = line.slice(6).trim();
            } else if (line.startsWith('data:')) {
              dataLines.push(line.slice(5).trim());
            }
          });

          handleEvent(eventName, dataLines.join('\n'));
          idx = buffer.indexOf('\n\n');
        }
      }

      if (!gotAssistant) {
        notify.info('agent-complete', 'Agent run completed.');
      } else {
        emitAgentRunCompleted({
          runId,
          source: 'agent-v1',
          question: trimmed,
          threadId: id,
          response: finalAssistantText,
          at: Date.now(),
        });
      }
    } catch (err) {
      if (err?.name === 'AbortError') return;
      const msg = err?.message || 'Failed to query agent.';
      setError(msg);
      notify.error('agent-query-failed', msg);
      emitAgentRunFailed({
        runId,
        source: 'agent-v1',
        question: trimmed,
        threadId,
        error: msg,
        at: Date.now(),
      });
    } finally {
      setIsLoading(false);
    }
  }, [
    question,
    selectedMapName,
    effectiveDrawingMode,
    ensureThread,
    githubConnected,
    githubRepo,
    githubBranch,
  ]);

  const submitQuestion = useCallback(
    async (nextQuestion) => handleQuery(undefined, nextQuestion),
    [handleQuery]
  );

  const handleSaveApiKey = useCallback(async (event) => {
    event?.preventDefault?.();

    if (!apiKey.trim()) {
      const msg = 'Please enter a valid API key.';
      setError(msg);
      notify.warn('agent-key-empty', msg);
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
      notify.success('agent-key-saved', msg);
    } catch (err) {
      const msg = err?.message || 'Failed to save API key.';
      setError(msg);
      notify.error('agent-key-save-failed', msg);
    } finally {
      setIsSavingApiKey(false);
    }
  }, [apiKey]);

  return {
    question,
    answer,
    apiKey,
    isLoading,
    isSavingApiKey,
    error,
    isApiSettingsOpen,
    isDrawingMode: effectiveDrawingMode,
    steps,
    threadId,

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
