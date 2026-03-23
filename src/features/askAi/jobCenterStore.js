const KEY = 'gc:agentJobs:v1';
const MAX_ITEMS = 120;
const EVENT = 'ghostcache:agent-jobs-updated';

function emitUpdate() {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(EVENT));
}

function readAll() {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.localStorage.getItem(KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function writeAll(items) {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(KEY, JSON.stringify(items));
  } catch {
    // best-effort
  }
  emitUpdate();
}

function normalize(item) {
  return {
    runId: String(item?.runId || '').trim(),
    source: String(item?.source || '').trim(),
    question: String(item?.question || '').trim(),
    status: String(item?.status || 'running'),
    threadId: String(item?.threadId || '').trim(),
    lastEvent: String(item?.lastEvent || '').trim(),
    lastDetail: String(item?.lastDetail || '').trim(),
    startedAt: Number(item?.startedAt || Date.now()),
    updatedAt: Number(item?.updatedAt || Date.now()),
    completedAt: Number(item?.completedAt || 0),
    viewed: Boolean(item?.viewed),
    response: String(item?.response || ''),
    error: String(item?.error || ''),
    stepsCount: Number(item?.stepsCount || 0),
  };
}

function upsert(runId, patch) {
  const id = String(runId || '').trim();
  if (!id) return null;
  const now = Date.now();
  const prev = readAll();
  const existing = prev.find((x) => String(x?.runId || '') === id);
  const nextItem = normalize({
    ...(existing || { runId: id, startedAt: now, updatedAt: now, status: 'running' }),
    ...patch,
    runId: id,
    updatedAt: Number(patch?.updatedAt || now),
  });
  const next = [nextItem, ...prev.filter((x) => String(x?.runId || '') !== id)]
    .sort((a, b) => Number(b?.updatedAt || 0) - Number(a?.updatedAt || 0))
    .slice(0, MAX_ITEMS);
  writeAll(next);
  return nextItem;
}

export function upsertAgentJob(job) {
  return upsert(job?.runId, job);
}

export function markAgentJobProgress(runId, patch = {}) {
  const steps = Number(patch?.stepsCount || 0);
  return upsert(runId, {
    status: 'running',
    viewed: false,
    lastEvent: patch?.lastEvent || '',
    lastDetail: patch?.lastDetail || '',
    threadId: patch?.threadId || '',
    stepsCount: steps > 0 ? steps : undefined,
    source: patch?.source || '',
    question: patch?.question || '',
  });
}

export function completeAgentJob(runId, patch = {}) {
  const now = Date.now();
  const nextPatch = {
    status: 'completed',
    completedAt: now,
    response: patch?.response || '',
    lastEvent: patch?.lastEvent || 'assistant.done',
    lastDetail: patch?.lastDetail || 'Completed',
    threadId: patch?.threadId || '',
    source: patch?.source || '',
    question: patch?.question || '',
  };
  if (Object.prototype.hasOwnProperty.call(patch, 'viewed')) nextPatch.viewed = patch.viewed;
  return upsert(runId, nextPatch);
}

export function failAgentJob(runId, patch = {}) {
  const now = Date.now();
  const nextPatch = {
    status: 'failed',
    completedAt: now,
    error: patch?.error || 'Run failed',
    lastEvent: patch?.lastEvent || 'thread.error',
    lastDetail: patch?.lastDetail || patch?.error || 'Run failed',
    threadId: patch?.threadId || '',
    source: patch?.source || '',
    question: patch?.question || '',
  };
  if (Object.prototype.hasOwnProperty.call(patch, 'viewed')) nextPatch.viewed = patch.viewed;
  return upsert(runId, nextPatch);
}

export function markAgentJobViewed(runId) {
  const id = String(runId || '').trim();
  if (!id) return false;
  const prev = readAll();
  let changed = false;
  const next = prev.map((x) => {
    if (String(x?.runId || '') !== id) return x;
    changed = true;
    return { ...x, viewed: true };
  });
  if (changed) writeAll(next);
  return changed;
}

export function markAllCompletedJobsViewed() {
  const prev = readAll();
  const next = prev.map((x) =>
    x?.status === 'completed' || x?.status === 'failed' ? { ...x, viewed: true } : x
  );
  writeAll(next);
}

export function deleteAgentJob(runId) {
  const id = String(runId || '').trim();
  if (!id) return false;
  const prev = readAll();
  const next = prev.filter((x) => String(x?.runId || '') !== id);
  if (next.length === prev.length) return false;
  writeAll(next);
  return true;
}

export function clearCompletedAgentJobs() {
  const prev = readAll();
  const next = prev.filter((x) => x?.status === 'running');
  writeAll(next);
}

export function getAgentJobs() {
  return readAll().sort((a, b) => Number(b?.updatedAt || 0) - Number(a?.updatedAt || 0));
}

export function subscribeAgentJobs(listener) {
  if (typeof window === 'undefined' || typeof listener !== 'function') return () => {};
  const onChange = () => listener(getAgentJobs());
  window.addEventListener(EVENT, onChange);
  window.addEventListener('storage', onChange);
  onChange();
  return () => {
    window.removeEventListener(EVENT, onChange);
    window.removeEventListener('storage', onChange);
  };
}
