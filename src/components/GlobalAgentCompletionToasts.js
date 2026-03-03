import { useEffect } from 'react';
import { useNavigate } from 'react-router-dom';
import { apiFetch } from '../utils/api';
import { notify } from '../ui/toast';
import { AgentRunEvents } from '../features/askAi/agentRunEvents';
import { saveAgentResponse } from '../features/askAi/responseStore';
import {
  completeAgentJob,
  failAgentJob,
  markAgentJobProgress,
  upsertAgentJob,
} from '../features/askAi/jobCenterStore';

export default function GlobalAgentCompletionToasts() {
  const navigate = useNavigate();

  useEffect(() => {
    const onStarted = (evt) => {
      const runId = String(evt?.detail?.runId || '');
      if (!runId) return;
      upsertAgentJob({
        runId,
        status: 'running',
        source: String(evt?.detail?.source || ''),
        question: String(evt?.detail?.question || '').trim(),
        startedAt: Number(evt?.detail?.at || Date.now()),
        updatedAt: Number(evt?.detail?.at || Date.now()),
        lastEvent: 'thread.started',
        lastDetail: 'Run started',
      });
    };

    const onProgress = (evt) => {
      const runId = String(evt?.detail?.runId || '');
      if (!runId) return;
      markAgentJobProgress(runId, {
        source: String(evt?.detail?.source || ''),
        question: String(evt?.detail?.question || '').trim(),
        threadId: String(evt?.detail?.threadId || ''),
        lastEvent: String(evt?.detail?.event || ''),
        lastDetail: String(evt?.detail?.detail || ''),
        stepsCount: Number(evt?.detail?.stepsCount || 0),
      });
    };

    const onFailed = (evt) => {
      const runId = String(evt?.detail?.runId || '');
      if (!runId) return;
      const msg = String(evt?.detail?.error || 'Agent run failed');
      failAgentJob(runId, {
        source: String(evt?.detail?.source || ''),
        question: String(evt?.detail?.question || '').trim(),
        threadId: String(evt?.detail?.threadId || ''),
        error: msg,
      });
      notify.error(`agent-failed-${runId}`, msg);
    };

    const onCompleted = (evt) => {
      const runId = String(evt?.detail?.runId || '');
      const question = String(evt?.detail?.question || '').trim();
      const response = String(evt?.detail?.response || '').trim();
      completeAgentJob(runId, {
        source: String(evt?.detail?.source || ''),
        question,
        response,
        threadId: String(evt?.detail?.threadId || ''),
      });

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

    window.addEventListener(AgentRunEvents.started, onStarted);
    window.addEventListener(AgentRunEvents.progress, onProgress);
    window.addEventListener(AgentRunEvents.failed, onFailed);
    window.addEventListener(AgentRunEvents.completed, onCompleted);
    return () => {
      window.removeEventListener(AgentRunEvents.started, onStarted);
      window.removeEventListener(AgentRunEvents.progress, onProgress);
      window.removeEventListener(AgentRunEvents.failed, onFailed);
      window.removeEventListener(AgentRunEvents.completed, onCompleted);
    };
  }, [navigate]);

  return null;
}
