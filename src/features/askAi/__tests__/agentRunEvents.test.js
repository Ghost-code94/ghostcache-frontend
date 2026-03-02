import {
  AgentRunEvents,
  createAgentRunId,
  emitAgentRunStarted,
  emitAgentRunCompleted,
} from '../agentRunEvents';

describe('agentRunEvents', () => {
  it('creates unique run ids', () => {
    const a = createAgentRunId();
    const b = createAgentRunId();

    expect(a).toMatch(/^run_\d+_[a-z0-9]+$/);
    expect(b).toMatch(/^run_\d+_[a-z0-9]+$/);
    expect(a).not.toBe(b);
  });

  it('emits started and completed custom events with payload', () => {
    const startedSpy = jest.fn();
    const completedSpy = jest.fn();

    window.addEventListener(AgentRunEvents.started, startedSpy);
    window.addEventListener(AgentRunEvents.completed, completedSpy);

    const payload = { runId: 'r1', question: 'hello', response: 'world' };
    emitAgentRunStarted(payload);
    emitAgentRunCompleted(payload);

    expect(startedSpy).toHaveBeenCalledTimes(1);
    expect(completedSpy).toHaveBeenCalledTimes(1);
    expect(startedSpy.mock.calls[0][0].detail.runId).toBe('r1');
    expect(completedSpy.mock.calls[0][0].detail.response).toBe('world');

    window.removeEventListener(AgentRunEvents.started, startedSpy);
    window.removeEventListener(AgentRunEvents.completed, completedSpy);
  });
});
