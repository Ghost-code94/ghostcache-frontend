const EVENT_AGENT_RUN_STARTED = 'ghostcache:agent-run-started';
const EVENT_AGENT_RUN_PROGRESS = 'ghostcache:agent-run-progress';
const EVENT_AGENT_RUN_FAILED = 'ghostcache:agent-run-failed';
const EVENT_AGENT_RUN_COMPLETED = 'ghostcache:agent-run-completed';

export function createAgentRunId() {
  const rnd = Math.random().toString(36).slice(2, 10);
  return `run_${Date.now()}_${rnd}`;
}

function emit(name, detail) {
  if (typeof window === 'undefined') return;
  window.dispatchEvent(new CustomEvent(name, { detail }));
}

export function emitAgentRunStarted(detail) {
  emit(EVENT_AGENT_RUN_STARTED, detail);
}

export function emitAgentRunProgress(detail) {
  emit(EVENT_AGENT_RUN_PROGRESS, detail);
}

export function emitAgentRunFailed(detail) {
  emit(EVENT_AGENT_RUN_FAILED, detail);
}

export function emitAgentRunCompleted(detail) {
  emit(EVENT_AGENT_RUN_COMPLETED, detail);
}

export const AgentRunEvents = {
  started: EVENT_AGENT_RUN_STARTED,
  progress: EVENT_AGENT_RUN_PROGRESS,
  failed: EVENT_AGENT_RUN_FAILED,
  completed: EVENT_AGENT_RUN_COMPLETED,
};
