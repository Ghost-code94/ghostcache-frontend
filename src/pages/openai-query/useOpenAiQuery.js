// src/features/askAi/hooks/useOpenAiQuery.js
import { useState, useRef, useCallback } from 'react';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';

/**
 * useOpenAiQuery
 * - Accepts { selectedMapName, isDrawingMode } from the parent.
 * - If isDrawingMode is true, the hook prepends "/draw " to the user question.
 * - Sends { question, mapName } to POST /api/chat.
 * - Understands draw_ops_result responses and shows a friendly toast.
 */
export function useOpenAiQuery(options = {}) {
  const { selectedMapName, isDrawingMode: externalDrawingMode } = options;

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

      if (!selectedMapName && effectiveDrawingMode) {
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

      // Cache key includes map name so results are scoped to the selected canvas
      const cacheKey = `${effectiveQuestion}|${selectedMapName || ''}`;

      // cache hit
      if (queryCache.current[cacheKey]) {
        setAnswer(queryCache.current[cacheKey]);
        setIsLoading(false);
        return;
      }

      try {
        const response = await apiFetch('chat', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          // Send mapName so the backend can resolve the correct map/canvas
          body: JSON.stringify({
            question: effectiveQuestion,
            mapName: selectedMapName || undefined,
          }),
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
    [question, selectedMapName, effectiveDrawingMode]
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
