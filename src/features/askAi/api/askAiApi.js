import { apiFetch } from '../../../utils/api';
import { buildApiUrl } from '../../../utils/runtimeConfig';

export const ASK_AI_MODEL_DEFAULT = 'default';
export const ASK_AI_MODEL_DEEPSEEK = 'deepseek';

export const ASK_AI_MODEL_OPTIONS = [
  { value: ASK_AI_MODEL_DEFAULT, label: 'Default' },
  { value: ASK_AI_MODEL_DEEPSEEK, label: 'DeepSeek' },
];

export function askAiEndpointForModel(model) {
  return model === ASK_AI_MODEL_DEEPSEEK ? 'chat/codex' : 'chat';
}

export async function askAi(question, options = {}) {
  // keep the API details here so UI stays dumb
  return apiFetch(askAiEndpointForModel(options.model), {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: { question },
  });
}

export async function createAacRun(payload) {
  return apiFetch('agent/aac/runs', {
    method: 'POST',
    body: payload,
  });
}

export async function getAacRun(runId) {
  return apiFetch(`agent/aac/runs/${runId}`);
}

export async function listAacRuns({ mapId, nodeId, limit } = {}) {
  const query = new URLSearchParams();
  const normalizedMapId = Number(mapId);
  if (normalizedMapId > 0) query.set('mapId', String(normalizedMapId));
  const normalizedNodeId = Number(nodeId);
  if (normalizedNodeId > 0) query.set('nodeId', String(normalizedNodeId));
  const normalizedLimit = Number(limit);
  if (normalizedLimit > 0) query.set('limit', String(normalizedLimit));
  const suffix = query.toString();
  return apiFetch(`agent/aac/runs${suffix ? `?${suffix}` : ''}`);
}

export async function approveAacRun(runId) {
  return apiFetch(`agent/aac/runs/${runId}/approve`, {
    method: 'POST',
    body: {},
  });
}

export async function cancelAacRun(runId) {
  return apiFetch(`agent/aac/runs/${runId}/cancel`, {
    method: 'POST',
    body: {},
  });
}

export async function rollbackAacRun(runId) {
  return apiFetch(`agent/aac/runs/${runId}/rollback`, {
    method: 'POST',
    body: {},
  });
}

export async function listAacRunEvents(runId, afterId) {
  const qs = typeof afterId === 'number' && afterId > 0 ? `?afterId=${afterId}` : '';
  return apiFetch(`agent/aac/runs/${runId}/events${qs}`);
}

export function streamAacRunEvents(runId, onEvent, onError) {
  const url = buildApiUrl(`agent/aac/runs/${runId}/events/stream`);
  const es = new EventSource(url, { withCredentials: true });

  const handler = (ev) => {
    const raw = String(ev?.data || '').trim();
    if (!raw) return;
    try {
      const parsed = JSON.parse(raw);
      onEvent?.(parsed, ev?.type || parsed?.eventType || 'message');
    } catch {
      onEvent?.({ detail: raw }, ev?.type || 'message');
    }
  };

  es.onmessage = handler;
  es.addEventListener('run.started', handler);
  es.addEventListener('run.succeeded', handler);
  es.addEventListener('run.failed', handler);
  es.addEventListener('run.retry_scheduled', handler);
  es.addEventListener('run.approved', handler);
  es.addEventListener('run.cancelled', handler);
  es.onerror = (e) => onError?.(e);
  return es;
}
