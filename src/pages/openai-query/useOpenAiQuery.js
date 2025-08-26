import { useState, useRef, useCallback } from 'react';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';

export function useOpenAiQuery() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [apiKey, setApiKey] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [isSavingApiKey, setIsSavingApiKey] = useState(false);
  const [error, setError] = useState('');
  const [isApiSettingsOpen, setIsApiSettingsOpen] = useState(false);

  // NEW: Drawing Mode toggle state
  const [isDrawingMode, setIsDrawingMode] = useState(false);

  const queryCache = useRef({});

  const toggleApiSettings = useCallback(() => {
    setIsApiSettingsOpen((p) => !p);
  }, []);

  // NEW: Drawing Mode toggle handler
  const toggleDrawingMode = useCallback(() => {
    setIsDrawingMode((p) => !p);
  }, []);

  const handleClear = useCallback(() => {
    setQuestion('');
    setAnswer('');
    setError('');
  }, []);

  const handleCopy = useCallback(() => {
    if (!answer) return;
    navigator.clipboard.writeText(answer)
      .then(() => toast.success('Answer copied to clipboard!'))
      .catch(() => toast.error('Failed to copy answer.'));
  }, [answer]);

  const handleQuery = useCallback(async (event) => {
    event?.preventDefault?.();

    if (!question.trim()) {
      const msg = 'Please enter a question.';
      setError(msg);
      toast.error(msg);
      return;
    }

    setIsLoading(true);
    setError('');
    setAnswer('');

    // Build the actual prompt (prepend /draw in Drawing Mode)
    const effectiveQuestion = isDrawingMode ? `/draw ${question}` : question;

    // cache hit
    if (queryCache.current[effectiveQuestion]) {
      setAnswer(queryCache.current[effectiveQuestion]);
      setIsLoading(false);
      return;
    }

    try {
      const response = await apiFetch('chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question: effectiveQuestion }),
      });

      // Handle normal chat
      if (typeof response?.message === 'string') {
        setAnswer(response.message);
        queryCache.current[effectiveQuestion] = response.message;
        return;
      }

      // NEW: Handle draw results without throwing an error
      if (response?.command === 'draw_ops_result' && Array.isArray(response?.results)) {
        const count = response.results.length;
        const msg = `Applied ${count} canvas ${count === 1 ? 'change' : 'changes'}.`;
        setAnswer(msg);
        toast.success(msg);
        queryCache.current[effectiveQuestion] = msg;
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
  }, [question, isDrawingMode]);

  const handleSaveApiKey = useCallback(async (event) => {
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
  }, [apiKey]);

  return {
    // state
    question,
    answer,
    apiKey,
    isLoading,
    isSavingApiKey,
    error,
    isApiSettingsOpen,
    isDrawingMode,               // NEW

    // setters
    setQuestion,
    setApiKey,

    // handlers
    toggleApiSettings,
    toggleDrawingMode,           // NEW
    handleClear,
    handleCopy,
    handleQuery,
    handleSaveApiKey,
  };
}
