import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../utils/api';
import { notify } from '../ui/toast';
import { AgentRunEvents } from '../features/askAi/agentRunEvents';
import { saveAgentResponse } from '../features/askAi/responseStore';

export default function GlobalAgentCompletionToasts() {
  const navigate = useNavigate();

  useEffect(() => {
    const onCompleted = (evt) => {
      const runId = String(evt?.detail?.runId || '');
      const question = String(evt?.detail?.question || '').trim();
      const response = String(evt?.detail?.response || '').trim();

      if (!response) {
        notify.info(`agent-complete-${runId || Date.now()}`, 'Agent run completed.');
        return;
      }

      saveAgentResponse({
        runId,
        question,
        response,
        source: evt?.detail?.source,
        at: evt?.detail?.at || Date.now(),
      });

      const hidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
      const toastId = `agent-complete-email-${runId || Date.now()}`;

      notify.action(
        toastId,
        'Answer is ready. View response.',
        'View Response',
        () => navigate(runId ? `/agent-responses/${encodeURIComponent(runId)}` : '/agent-responses'),
        { autoClose: hidden ? false : 16000 },
        {
          label: 'Email Response',
          onAction: async () => {
            await apiFetch('chat/email-response', {
              method: 'POST',
              body: { question, response },
            });
            notify.success(`agent-email-sent-${toastId}`, 'Response emailed to you.');
          },
        }
      );
    };

    window.addEventListener(AgentRunEvents.completed, onCompleted);
    return () => {
      window.removeEventListener(AgentRunEvents.completed, onCompleted);
    };
  }, [navigate]);

  return null;
}
