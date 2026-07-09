import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import {
  ASK_AI_MODEL_DEEPSEEK,
  askAi,
  askAiEndpointForModel,
  createAacRun,
  getAacRun,
  listAacRuns,
  approveAacRun,
  cancelAacRun,
  rollbackAacRun,
  listAacRunEvents,
  streamAacRunEvents,
} from '../api/askAiApi';
import { apiFetch } from '../../../utils/api';

vi.mock('../../../utils/api', () => ({
  apiFetch: vi.fn(),
}));

describe('askAi chat path', () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it('uses the existing chat endpoint by default', async () => {
    apiFetch.mockResolvedValue({ message: 'ok' });

    await askAi('hello');

    expect(apiFetch).toHaveBeenCalledWith('chat', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { question: 'hello' },
    });
  });

  it('routes DeepSeek requests through the local Codex endpoint', async () => {
    apiFetch.mockResolvedValue({ message: 'ok' });

    await askAi('hello', { model: ASK_AI_MODEL_DEEPSEEK });

    expect(askAiEndpointForModel(ASK_AI_MODEL_DEEPSEEK)).toBe('chat/codex');
    expect(apiFetch).toHaveBeenCalledWith('chat/codex', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: { question: 'hello' },
    });
  });
});

class MockEventSource {
  static instances = [];

  constructor(url, options) {
    this.url = url;
    this.options = options;
    this.onmessage = null;
    this.onerror = null;
    this.listeners = new Map();
    MockEventSource.instances.push(this);
  }

  addEventListener(name, handler) {
    this.listeners.set(name, handler);
  }

  emit(name, event = {}) {
    const handler = this.listeners.get(name);
    if (handler) handler({ type: name, ...event });
  }

  emitMessage(data, type = 'message') {
    this.onmessage?.({ data, type });
  }

  emitError(error = {}) {
    this.onerror?.(error);
  }

  close() {}
}

describe('askAiApi AAC path', () => {
  const apiBase = 'https://api.example.test/api';
  const previousEventSource = globalThis.EventSource;
  const previousApiUrl = import.meta.env.REACT_APP_API_URL;

  beforeEach(() => {
    vi.clearAllMocks();
    MockEventSource.instances = [];
    globalThis.EventSource = MockEventSource;
    import.meta.env.REACT_APP_API_URL = apiBase;
  });

  afterEach(() => {
    globalThis.EventSource = previousEventSource;
    import.meta.env.REACT_APP_API_URL = previousApiUrl;
  });

  it('maps create/get/approve/cancel/events calls to correct endpoints', async () => {
    apiFetch.mockResolvedValue({ ok: true });

    await createAacRun({ mapId: 12, objective: 'ship v1' });
    await getAacRun(44);
    await listAacRuns({ mapId: 12, nodeId: 8, limit: 50 });
    await approveAacRun(44);
    await cancelAacRun(44);
    await rollbackAacRun(44);
    await listAacRunEvents(44, 91);

    expect(apiFetch).toHaveBeenNthCalledWith(1, 'agent/aac/runs', {
      method: 'POST',
      body: { mapId: 12, objective: 'ship v1' },
    });
    expect(apiFetch).toHaveBeenNthCalledWith(2, 'agent/aac/runs/44');
    expect(apiFetch).toHaveBeenNthCalledWith(3, 'agent/aac/runs?mapId=12&nodeId=8&limit=50');
    expect(apiFetch).toHaveBeenNthCalledWith(4, 'agent/aac/runs/44/approve', {
      method: 'POST',
      body: {},
    });
    expect(apiFetch).toHaveBeenNthCalledWith(5, 'agent/aac/runs/44/cancel', {
      method: 'POST',
      body: {},
    });
    expect(apiFetch).toHaveBeenNthCalledWith(6, 'agent/aac/runs/44/rollback', {
      method: 'POST',
      body: {},
    });
    expect(apiFetch).toHaveBeenNthCalledWith(7, 'agent/aac/runs/44/events?afterId=91');
  });

  it('omits afterId when missing or invalid', async () => {
    apiFetch.mockResolvedValue([]);

    await listAacRunEvents(9);
    await listAacRunEvents(9, 0);
    await listAacRunEvents(9, -2);

    expect(apiFetch).toHaveBeenNthCalledWith(1, 'agent/aac/runs/9/events');
    expect(apiFetch).toHaveBeenNthCalledWith(2, 'agent/aac/runs/9/events');
    expect(apiFetch).toHaveBeenNthCalledWith(3, 'agent/aac/runs/9/events');
  });

  it('streams AAC events and parses typed + generic payloads', () => {
    const onEvent = vi.fn();
    const onError = vi.fn();

    const stream = streamAacRunEvents(123, onEvent, onError);
    const source = MockEventSource.instances[0];

    expect(stream).toBe(source);
    expect(source.url).toBe(`${apiBase}/agent/aac/runs/123/events/stream`);
    expect(source.options).toEqual({ withCredentials: true });

    source.emit('run.started', { data: JSON.stringify({ id: 1, eventType: 'run.started' }) });
    source.emitMessage('plain text line');
    source.emitError({ message: 'socket down' });

    expect(onEvent).toHaveBeenNthCalledWith(1, { id: 1, eventType: 'run.started' }, 'run.started');
    expect(onEvent).toHaveBeenNthCalledWith(2, { detail: 'plain text line' }, 'message');
    expect(onError).toHaveBeenCalledWith({ message: 'socket down' });
  });
});
