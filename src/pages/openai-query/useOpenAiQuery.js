// src/features/askAi/hooks/useOpenAiQuery.js
import { useState, useRef, useCallback } from 'react';
import { apiFetch } from '../../utils/api';

/**
 * useOpenAiQuery
 * - selectedMapName is the single source of truth (map id is legacy-only for cache scoping).
 * - Backend resolves/creates and uses the map id.
 * - If isDrawingMode is true, prepends "/draw " to the user question.
 * - Sends { question, mapName } to POST /api/chat. (mapId is NOT sent)
 * - Local cache key is scoped primarily by mapName (with legacy id appended only if provided).
 * - No toast usage here: toasts are centralized in apiFetch.
 * - Hook exposes `error` for inline UI feedback where appropriate.
 */
export function useOpenAiQuery(options = {}) {
  const {
    selectedMapId, // legacy/back-compat only (ignored in request body)
    selectedMapName, // single source of truth from dropdown
    isDrawingMode: externalDrawingMode,
  } = options;

  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingApiKey, setIsSavingApiKey] = useState(false);
  const [error, setError] = useState('');
  const [isApiSettingsOpen, setIsApiSettingsOpen] = useState(false);

  // Internal drawing toggle (kept for backward-compat),
  // but prefer the external flag if provided.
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

  // No toast here; let UI show a subtle "Copied" state if desired
  const handleCopy = useCallback(async () => {
    if (!answer) return;
    try {
      await navigator.clipboard.writeText(answer);
      // Optional: expose a "copied" state if your UI wants it (not included here)
    } catch {
      setError('Failed to copy answer.');
    }
  }, [answer]);

  const handleQuery = useCallback(
    async (event) => {
      event?.preventDefault?.();

      const trimmed = question.trim();
      if (!trimmed) {
        setError('Please enter a question.');
        return;
      }

      // Drawing mode requires a target map name
      if (effectiveDrawingMode && !selectedMapName) {
        setError('Please select a target map before using Drawing Mode.');
        return;
      }

      setIsLoading(true);
      setError('');
      setAnswer('');

      const effectiveQuestion = effectiveDrawingMode ? `/draw ${trimmed}` : trimmed;

      // Cache key: primarily by mapName; include legacy id only if provided
      const cacheKey = `${effectiveQuestion}|${selectedMapName ?? ''}|${selectedMapId ?? ''}`;

      // cache hit
      const cached = queryCache.current[cacheKey];
      if (cached) {
        setAnswer(cached);
        setIsLoading(false);
        return;
      }

      try {
        const body = {
          question: effectiveQuestion,
          ...(selectedMapName ? { mapName: selectedMapName } : {}),
          // intentionally NOT sending mapId; backend is the authority
        };

        const response = await apiFetch('chat', {
          method: 'POST',
          body, // apiFetch will JSON stringify plain objects + set content-type
        });

        // Normal chat
        if (typeof response?.message === 'string') {
          setAnswer(response.message);
          queryCache.current[cacheKey] = response.message;
          return;
        }

        // Draw result
        if (response?.command === 'draw_ops_result' && Array.isArray(response?.results)) {
          const count = response.results.length;
          const msg = `Applied ${count} canvas ${count === 1 ? 'change' : 'changes'}.`;
          setAnswer(msg);
          queryCache.current[cacheKey] = msg;
          return;
        }

        // Not an API "error" necessarily; it's an unexpected shape
        setError('No answer received.');
      } catch (err) {
        // Centralized toasts already handle common statuses (401/402/429/5xx).
        // Keep inline error lightweight for this screen.
        setError(err?.message || 'Failed to query AI.');
      } finally {
        setIsLoading(false);
      }
    },
    [question, selectedMapName, selectedMapId, effectiveDrawingMode]
  );

  const handleSaveApiKey = useCallback(
    async (event) => {
      event?.preventDefault?.();

      if (!apiKey.trim()) {
        setError('Please enter a valid API key.');
        return;
      }

      setIsSavingApiKey(true);
      setError('');

      try {
        // If your backend returns a message, your UI can display it inline.
        // Avoid toast here; apiFetch owns toast UX.
        const response = await apiFetch('user/api-key', {
          method: 'PUT',
          body: { apiKey },
        });

        // Optional: surface success as inline answer text (or add a dedicated state)
        if (typeof response?.message === 'string' && response.message.trim()) {
          setAnswer(response.message);
        }
      } catch (err) {
        setError(err?.message || 'Failed to save API key.');
      } finally {
        setIsSavingApiKey(false);
      }
    },
    [apiKey]
  );

  return {
    // state
    question,
    answer,
    apiKey,
    isLoading,
    isSavingApiKey,
    error,
    isApiSettingsOpen,
    isDrawingMode: effectiveDrawingMode,

    // setters
    setQuestion,
    setApiKey,

    // handlers
    toggleApiSettings,
    toggleDrawingMode, // panel can ignore this if parent drives the toggle
    handleClear,
    handleCopy,
    handleQuery,
    handleSaveApiKey,
  };
}