import { useEffect } from 'react';
import { apiFetch } from '../utils/api';
import { notify } from '../ui/toast';
import { AgentRunEvents } from '../features/askAi/agentRunEvents';

export default function GlobalAgentCompletionToasts() {
  useEffect(() => {
    const onCompleted = (evt) => {
      const runId = String(evt?.detail?.runId || '');
      const question = String(evt?.detail?.question || '').trim();
      const response = String(evt?.detail?.response || '').trim();

      if (!response) {
        notify.info(`agent-complete-${runId || Date.now()}`, 'Agent run completed.');
        return;
      }

      const hidden = typeof document !== 'undefined' && document.visibilityState !== 'visible';
      const toastId = `agent-complete-email-${runId || Date.now()}`;

      notify.action(
        toastId,
        'Answer is ready.',
        'Email Response',
        async () => {
          await apiFetch('chat/email-response', {
            method: 'POST',
            body: { question, response },
          });
          notify.success(`agent-email-sent-${toastId}`, 'Response emailed to you.');
        },
        { autoClose: hidden ? false : 12000 }
      );
    };

    window.addEventListener(AgentRunEvents.completed, onCompleted);
    return () => {
      window.removeEventListener(AgentRunEvents.completed, onCompleted);
    };
  }, []);

  return null;
}

