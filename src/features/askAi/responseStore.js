const KEY = 'gc:agentResponses:v1';
const MAX_ITEMS = 50;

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
}

export function saveAgentResponse(entry) {
  const runId = String(entry?.runId || '').trim();
  const question = String(entry?.question || '').trim();
  const response = String(entry?.response || '').trim();
  if (!runId || !response) return null;

  const record = {
    runId,
    question,
    response,
    source: String(entry?.source || ''),
    at: Number(entry?.at || Date.now()),
  };

  const prev = readAll().filter((x) => x?.runId !== runId);
  const next = [record, ...prev].slice(0, MAX_ITEMS);
  writeAll(next);
  return record;
}

export function getAgentResponses() {
  return readAll().sort((a, b) => Number(b?.at || 0) - Number(a?.at || 0));
}

export function getAgentResponseById(runId) {
  const id = String(runId || '').trim();
  if (!id) return null;
  return readAll().find((x) => String(x?.runId || '') === id) || null;
}

export function deleteAgentResponseById(runId) {
  const id = String(runId || '').trim();
  if (!id) return false;
  const prev = readAll();
  const next = prev.filter((x) => String(x?.runId || '') !== id);
  if (next.length === prev.length) return false;
  writeAll(next);
  return true;
}
