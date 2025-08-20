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

  const queryCache = useRef({});

  const toggleApiSettings = useCallback(() => {
    setIsApiSettingsOpen((p) => !p);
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

    // cache hit
    if (queryCache.current[question]) {
      setAnswer(queryCache.current[question]);
      setIsLoading(false);
      return;
    }

    try {
      const response = await apiFetch('chat', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ question }),
      });
      if (response.message) {
        setAnswer(response.message);
        queryCache.current[question] = response.message;
      } else {
        const msg = 'No answer received.';
        setError(msg);
        toast.error(msg);
      }
    } catch (err) {
      const msg = err.message || 'Failed to query OpenAI API.';
      setError(msg);
      toast.error(msg);
    } finally {
      setIsLoading(false);
    }
  }, [question]);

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
      toast.error(err.message || 'Failed to save API key.');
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

    // setters
    setQuestion,
    setApiKey,

    // handlers
    toggleApiSettings,
    handleClear,
    handleCopy,
    handleQuery,
    handleSaveApiKey,
  };
}
