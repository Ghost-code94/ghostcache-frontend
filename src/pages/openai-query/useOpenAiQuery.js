// src/features/askAi/hooks/useOpenAiQuery.js
import { useState, useRef, useCallback } from 'react';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';

/**
 * useOpenAiQuery
 * - Accepts { selectedMapName, isDrawingMode } from the parent. (selectedMapId kept only for legacy callers)
 * - The UI's dropdown-provided map **name** is the single source of truth.
 * - The backend is responsible for resolving/creating and using the map **id**.
 * - If isDrawingMode is true, the hook prepends "/draw " to the user question.
 * - Sends { question, mapName } to POST /api/chat. (mapId is NOT sent)
 * - Local cache key is scoped primarily by mapName (with legacy id appended only if provided).
 * - Understands draw_ops_result responses and shows a friendly toast.
 */
export function useOpenAiQuery(options = {}) {
  const {
    selectedMapId,                 // legacy/back-compat only (ignored in request body)
    selectedMapName,               // 👈 single source of truth from dropdown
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
  // but we prefer the external flag if provided.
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

  const handleCopy = useCallback(() => {
    if (!answer) return;
    navigator.clipboard
      .writeText(answer)
      .then(() => toast.success('Answer copied to clipboard!'))
      .catch(() => toast.error('Failed to copy answer.'));
  }, [answer]);

  const handleQuery = useCallback(
    async (event) => {
      event?.preventDefault?.();

      if (!question.trim()) {
        const msg = 'Please enter a question.';
        setError(msg);
        toast.error(msg);
        return;
      }

      // In drawing mode, we require a target map **name** (from the UI dropdown).
      if (effectiveDrawingMode && !selectedMapName) {
        const msg = 'Please select a target map before using Drawing Mode.';
        setError(msg);
        toast.error(msg);
        return;
      }

      setIsLoading(true);
      setError('');
      setAnswer('');

      // Build the actual prompt (prepend /draw in Drawing Mode)
      const effectiveQuestion = effectiveDrawingMode ? `/draw ${question}` : question;

      // Cache key: primarily by mapName; include legacy id only if parent still passes it.
      const cacheKey = `${effectiveQuestion}|${selectedMapName ?? ''}|${selectedMapId ?? ''}`;

      // cache hit
      if (queryCache.current[cacheKey]) {
        setAnswer(queryCache.current[cacheKey]);
        setIsLoading(false);
        return;
      }

      try {
        // Always send mapName; backend resolves/creates the id and performs ops.
        const body = {
          question: effectiveQuestion,
          ...(selectedMapName ? { mapName: selectedMapName } : {}),
          // ❌ intentionally NOT sending mapId; backend is the authority
        };

        const response = await apiFetch('chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify(body),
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
          toast.success(msg);
          queryCache.current[cacheKey] = msg;
          return;
        }

        const msg = 'No answer received.';
        setError(msg);
        toast.error(msg);
      } catch (err) {
        const msg = err?.message || 'Failed to query OpenAI API.';
        setError(msg);
        toast.error(msg);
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
        toast.error('Please enter a valid API key.');
        return;
      }
      setIsSavingApiKey(true);
      try {
        const response = await apiFetch('user/api-key', {
          method: 'PUT',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ apiKey }),
        });
        if (response.message) toast.success(response.message);
        else toast.error('Failed to save API key.');
      } catch (err) {
        toast.error(err?.message || 'Failed to save API key.');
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
    toggleDrawingMode, // (panel can ignore this if parent drives the toggle)
    handleClear,
    handleCopy,
    handleQuery,
    handleSaveApiKey,
  };
}
