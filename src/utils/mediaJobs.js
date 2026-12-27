import { apiFetch } from './api';

const TERMINAL_STATUSES = new Set(['ready', 'failed', 'canceled']);
const INITIAL_POLL_DELAY_MS = 1500;
const MAX_POLL_DELAY_MS = 10000;

export function mediaJobFromPayload(payload) {
  return payload?.data?.jobId
    ? payload.data
    : payload?.jobId
      ? payload
      : null;
}

export function isRetryableMediaJobStatusError(error) {
  if (error?.name === 'AbortError') return false;
  const status = Number(error?.status);
  return (
    !Number.isFinite(status) ||
    status === 408 ||
    status === 425 ||
    status === 429 ||
    status >= 500
  );
}

function abortableDelay(delayMs, signal) {
  return new Promise((resolve, reject) => {
    if (signal?.aborted) {
      reject(new DOMException('Media processing aborted.', 'AbortError'));
      return;
    }
    let abort = null;
    const finish = () => {
      if (signal && abort) signal.removeEventListener('abort', abort);
      resolve();
    };
    const timeout = window.setTimeout(finish, delayMs);
    if (!signal) return;
    abort = () => {
      window.clearTimeout(timeout);
      signal.removeEventListener('abort', abort);
      reject(new DOMException('Media processing aborted.', 'AbortError'));
    };
    signal.addEventListener('abort', abort, { once: true });
  });
}

export async function waitForMediaJob(
  admissionPayload,
  { onStatus, signal, timeoutMs = 15 * 60 * 1000 } = {}
) {
  const admission = mediaJobFromPayload(admissionPayload);
  const jobId = admission?.jobId;
  if (!jobId) throw new Error('Media upload did not return a processing job.');

  const startedAt = Date.now();
  let pollFailures = 0;
  let websocketUpdate = null;
  const onWebSocketUpdate = (event) => {
    if (event?.detail?.jobId === jobId) websocketUpdate = event.detail;
  };
  window.addEventListener('ghostcache:media-job', onWebSocketUpdate);

  try {
    while (Date.now() - startedAt < timeoutMs) {
      if (signal?.aborted) throw new DOMException('Media processing aborted.', 'AbortError');

      let job;
      if (websocketUpdate && TERMINAL_STATUSES.has(websocketUpdate.status)) {
        job = websocketUpdate;
        websocketUpdate = null;
      } else {
        try {
          const response = await apiFetch(`media/jobs/${encodeURIComponent(jobId)}`, {
            cache: 'no-store',
            signal,
          });
          job = response?.data ?? response;
          pollFailures = 0;
        } catch (error) {
          if (!isRetryableMediaJobStatusError(error)) throw error;
          pollFailures += 1;
          onStatus?.({
            ...admission,
            status: 'waiting',
            transientError: true,
          });
          const retryDelay = Math.min(
            MAX_POLL_DELAY_MS,
            INITIAL_POLL_DELAY_MS * (2 ** Math.min(pollFailures - 1, 3))
          );
          await abortableDelay(retryDelay, signal);
          continue;
        }
      }

      onStatus?.(job);
      if (job?.status === 'ready') return job;
      if (job?.status === 'failed' || job?.status === 'canceled') {
        throw new Error(job?.error || 'Media processing failed.');
      }

      await abortableDelay(INITIAL_POLL_DELAY_MS, signal);
    }
    throw new Error('Media processing is taking longer than expected. The job is still saved.');
  } finally {
    window.removeEventListener('ghostcache:media-job', onWebSocketUpdate);
  }
}
