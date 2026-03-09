import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import {
  saveAgentResponse,
  getAgentResponses,
  getAgentResponseById,
  deleteAgentResponseById,
} from '../responseStore';

describe('responseStore', () => {
  beforeEach(() => {
    const store = new Map();
    Object.defineProperty(window, 'localStorage', {
      configurable: true,
      writable: true,
      value: {
        getItem: (k) => (store.has(k) ? store.get(k) : null),
        setItem: (k, v) => {
          store.set(String(k), String(v));
        },
        removeItem: (k) => {
          store.delete(String(k));
        },
        clear: () => {
          store.clear();
        },
      },
    });
    vi.spyOn(Date, 'now').mockReturnValue(1700000000000);
  });

  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('saves and returns responses in newest-first order', () => {
    saveAgentResponse({ runId: 'r1', question: 'q1', response: 'a1', at: 100 });
    saveAgentResponse({ runId: 'r2', question: 'q2', response: 'a2', at: 200 });

    const items = getAgentResponses();
    expect(items).toHaveLength(2);
    expect(items[0].runId).toBe('r2');
    expect(items[1].runId).toBe('r1');
  });

  it('overwrites existing runId when saved again', () => {
    saveAgentResponse({ runId: 'r1', question: 'old', response: 'old', at: 100 });
    saveAgentResponse({ runId: 'r1', question: 'new', response: 'new', at: 300 });

    const items = getAgentResponses();
    expect(items).toHaveLength(1);
    expect(items[0].question).toBe('new');
    expect(getAgentResponseById('r1')?.response).toBe('new');
  });

  it('rejects empty runId/response', () => {
    expect(saveAgentResponse({ runId: '', response: 'x' })).toBeNull();
    expect(saveAgentResponse({ runId: 'x', response: '' })).toBeNull();
    expect(getAgentResponses()).toHaveLength(0);
  });

  it('deletes by runId and returns boolean result', () => {
    saveAgentResponse({ runId: 'r1', question: 'q1', response: 'a1' });
    saveAgentResponse({ runId: 'r2', question: 'q2', response: 'a2' });

    expect(deleteAgentResponseById('r1')).toBe(true);
    expect(deleteAgentResponseById('missing')).toBe(false);

    const items = getAgentResponses();
    expect(items).toHaveLength(1);
    expect(items[0].runId).toBe('r2');
  });

  it('caps stored responses at 50 items', () => {
    for (let i = 0; i < 55; i += 1) {
      saveAgentResponse({ runId: `r${i}`, question: `q${i}`, response: `a${i}`, at: i });
    }

    const items = getAgentResponses();
    expect(items).toHaveLength(50);
    expect(getAgentResponseById('r0')).toBeNull();
    expect(getAgentResponseById('r54')).not.toBeNull();
  });
});
