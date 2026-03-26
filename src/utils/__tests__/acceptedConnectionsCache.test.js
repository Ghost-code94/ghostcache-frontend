import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../accountStorageIsolation', () => ({
  getStorageOwner: vi.fn(),
}));

import {
  clearAcceptedConnectionsCache,
  getAcceptedConnectionsCached,
  refreshAcceptedConnectionsCached,
} from '../acceptedConnectionsCache';
import { apiFetch } from '../api';
import { getStorageOwner } from '../accountStorageIsolation';

const DB_NAME = 'ghostcache-cache';
const STORE_NAME = 'accepted-connections';
const databases = new Map();

function createRequest() {
  return {
    result: undefined,
    error: null,
    onsuccess: null,
    onerror: null,
    onupgradeneeded: null,
    onblocked: null,
  };
}

function createIndexedDbMock() {
  return {
    open(name) {
      const req = createRequest();
      setTimeout(() => {
        let dbRecord = databases.get(name);
        const isNew = !dbRecord;
        if (!dbRecord) {
          dbRecord = { stores: new Map() };
          databases.set(name, dbRecord);
        }

        const db = {
          objectStoreNames: {
            contains: (storeName) => dbRecord.stores.has(storeName),
          },
          createObjectStore(storeName) {
            if (!dbRecord.stores.has(storeName)) {
              dbRecord.stores.set(storeName, new Map());
            }
            return {};
          },
          transaction(storeName) {
            const store = dbRecord.stores.get(storeName);
            const tx = {
              oncomplete: null,
              onerror: null,
              onabort: null,
              error: null,
              objectStore() {
                return {
                  get(key) {
                    const request = createRequest();
                    setTimeout(() => {
                      request.result = store?.get(key);
                      request.onsuccess?.({ target: request });
                      tx.oncomplete?.();
                    }, 0);
                    return request;
                  },
                  put(value) {
                    const request = createRequest();
                    setTimeout(() => {
                      store.set(value.key, structuredClone(value));
                      request.result = value;
                      request.onsuccess?.({ target: request });
                      tx.oncomplete?.();
                    }, 0);
                    return request;
                  },
                  delete(key) {
                    const request = createRequest();
                    setTimeout(() => {
                      store?.delete(key);
                      request.onsuccess?.({ target: request });
                      tx.oncomplete?.();
                    }, 0);
                    return request;
                  },
                };
              },
            };
            return tx;
          },
          close() {},
        };

        req.result = db;
        if (isNew) req.onupgradeneeded?.({ target: req });
        req.onsuccess?.({ target: req });
      }, 0);
      return req;
    },
    deleteDatabase(name) {
      const req = createRequest();
      setTimeout(() => {
        databases.delete(name);
        req.onsuccess?.({ target: req });
      }, 0);
      return req;
    },
  };
}

function deleteDatabase(name) {
  return new Promise((resolve) => {
    try {
      const req = indexedDB.deleteDatabase(name);
      req.onsuccess = () => resolve();
      req.onerror = () => resolve();
      req.onblocked = () => resolve();
    } catch {
      resolve();
    }
  });
}

function openDb() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, 1);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE_NAME)) {
        db.createObjectStore(STORE_NAME, { keyPath: 'key' });
      }
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

async function putRecord(record) {
  const db = await openDb();
  await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readwrite');
    tx.objectStore(STORE_NAME).put(record);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
    tx.onabort = () => reject(tx.error);
  });
  db.close();
}

async function readRecord(key) {
  const db = await openDb();
  const result = await new Promise((resolve, reject) => {
    const tx = db.transaction(STORE_NAME, 'readonly');
    const req = tx.objectStore(STORE_NAME).get(key);
    req.onsuccess = () => resolve(req.result || null);
    req.onerror = () => reject(req.error);
  });
  db.close();
  return result;
}

async function flushAsyncWork() {
  await Promise.resolve();
  await new Promise((resolve) => setTimeout(resolve, 0));
}

describe('acceptedConnectionsCache', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    globalThis.indexedDB = createIndexedDbMock();
    await deleteDatabase(DB_NAME);
    getStorageOwner.mockReturnValue('101');
  });

  afterEach(async () => {
    await deleteDatabase(DB_NAME);
  });

  it('returns cached accepted connections without refetching while cache is fresh', async () => {
    const acceptedConnections = [{ id: 1, name: 'Ada', email: 'ada@example.com', avatarUrl: null }];
    apiFetch.mockResolvedValue({ acceptedConnections });

    const first = await getAcceptedConnectionsCached();
    const second = await getAcceptedConnectionsCached();

    expect(first).toEqual(acceptedConnections);
    expect(second).toEqual(acceptedConnections);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('connections/accepted', { method: 'GET' });
  });

  it('returns stale cache immediately and refreshes it in the background', async () => {
    const staleConnections = [{ id: 1, name: 'Old Name', email: 'old@example.com', avatarUrl: null }];
    const freshConnections = [{ id: 1, name: 'New Name', email: 'new@example.com', avatarUrl: null }];

    await putRecord({
      key: 'user:101',
      acceptedConnections: staleConnections,
      updatedAt: Date.now() - 10 * 60 * 1000,
    });

    apiFetch.mockResolvedValue({ acceptedConnections: freshConnections });

    const result = await getAcceptedConnectionsCached({ maxAgeMs: 1_000 });

    expect(result).toEqual(staleConnections);
    expect(apiFetch).toHaveBeenCalledTimes(1);

    await flushAsyncWork();

    const persisted = await readRecord('user:101');
    expect(persisted?.acceptedConnections).toEqual(freshConnections);
  });

  it('scopes cache records per authenticated user', async () => {
    apiFetch
      .mockResolvedValueOnce({
        acceptedConnections: [{ id: 11, name: 'User One', email: 'one@example.com', avatarUrl: null }],
      })
      .mockResolvedValueOnce({
        acceptedConnections: [{ id: 22, name: 'User Two', email: 'two@example.com', avatarUrl: null }],
      });

    const userOne = await getAcceptedConnectionsCached();
    getStorageOwner.mockReturnValue('202');
    const userTwo = await getAcceptedConnectionsCached();

    expect(userOne[0].id).toBe(11);
    expect(userTwo[0].id).toBe(22);
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(await readRecord('user:101')).toMatchObject({ acceptedConnections: userOne });
    expect(await readRecord('user:202')).toMatchObject({ acceptedConnections: userTwo });
  });

  it('clears the cached record for the current user', async () => {
    apiFetch.mockResolvedValue({
      acceptedConnections: [{ id: 1, name: 'Ada', email: 'ada@example.com', avatarUrl: null }],
    });

    await refreshAcceptedConnectionsCached();
    expect(await readRecord('user:101')).not.toBeNull();

    await clearAcceptedConnectionsCache();

    expect(await readRecord('user:101')).toBeNull();
  });
});
