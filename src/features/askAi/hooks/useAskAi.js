import { useState, useCallback } from 'react';
import { askAi } from '../api/askAiApi';

export function useAskAi() {
  const [question, setQuestion] = useState('');
  const [answer, setAnswer] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  const submit = useCallback(async (e) => {
    if (e?.preventDefault) e.preventDefault();
    if (!question.trim()) return;

    setLoading(true);
    setError('');
    setAnswer('');

    try {
      const res = await askAi(question.trim());
      setAnswer(res?.message || '(No answer)');
    } catch (err) {
      console.error('AskAi error:', err);
      setError(err?.message || 'Failed to query AI.');
    } finally {
      setLoading(false);
    }
  }, [question]);

  return {
    state: { question, answer, loading, error },
    setQuestion,
    submit,
    clear: () => { setQuestion(''); setAnswer(''); setError(''); },
  };
}
