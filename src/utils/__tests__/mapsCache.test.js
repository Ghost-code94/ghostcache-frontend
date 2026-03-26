import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

vi.mock('../api', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../accountStorageIsolation', () => ({
  getStorageOwner: vi.fn(),
}));

import {
  clearAccessibleMapsCache,
  getAccessibleMapsCached,
  refreshAccessibleMapsCached,
} from '../mapsCache';
import { apiFetch } from '../api';
import { getStorageOwner } from '../accountStorageIsolation';

const DB_NAME = 'ghostcache-cache';
const STORE_NAME = 'accessible-maps';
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

describe('mapsCache', () => {
  beforeEach(async () => {
    vi.clearAllMocks();
    globalThis.indexedDB = createIndexedDbMock();
    await deleteDatabase(DB_NAME);
    getStorageOwner.mockReturnValue('101');
  });

  afterEach(async () => {
    await deleteDatabase(DB_NAME);
  });

  it('returns cached accessible maps without refetching while cache is fresh', async () => {
    const maps = [{ id: 1, title: 'Roadmap', role: 'OWNER', updatedAt: '2026-03-26T00:00:00Z' }];
    apiFetch.mockResolvedValue({ maps });

    const first = await getAccessibleMapsCached();
    const second = await getAccessibleMapsCached();

    expect(first).toEqual(maps);
    expect(second).toEqual(maps);
    expect(apiFetch).toHaveBeenCalledTimes(1);
    expect(apiFetch).toHaveBeenCalledWith('maps', { method: 'GET' });
  });

  it('returns stale maps immediately and refreshes them in the background', async () => {
    const staleMaps = [{ id: 1, title: 'Old Map', role: 'OWNER', updatedAt: '2026-03-26T00:00:00Z' }];
    const freshMaps = [{ id: 1, title: 'New Map', role: 'OWNER', updatedAt: '2026-03-26T01:00:00Z' }];

    await putRecord({
      key: 'user:101',
      maps: staleMaps,
      updatedAt: Date.now() - 10 * 60 * 1000,
    });

    apiFetch.mockResolvedValue({ maps: freshMaps });

    const result = await getAccessibleMapsCached({ maxAgeMs: 1_000 });

    expect(result).toEqual(staleMaps);
    expect(apiFetch).toHaveBeenCalledTimes(1);

    await flushAsyncWork();

    const persisted = await readRecord('user:101');
    expect(persisted?.maps).toEqual(freshMaps);
  });

  it('scopes cached maps per authenticated user', async () => {
    apiFetch
      .mockResolvedValueOnce({
        maps: [{ id: 11, title: 'User One Map', role: 'OWNER', updatedAt: '2026-03-26T00:00:00Z' }],
      })
      .mockResolvedValueOnce({
        maps: [{ id: 22, title: 'User Two Map', role: 'EDITOR', updatedAt: '2026-03-26T00:00:00Z' }],
      });

    const userOneMaps = await getAccessibleMapsCached();
    getStorageOwner.mockReturnValue('202');
    const userTwoMaps = await getAccessibleMapsCached();

    expect(userOneMaps[0].id).toBe(11);
    expect(userTwoMaps[0].id).toBe(22);
    expect(apiFetch).toHaveBeenCalledTimes(2);
    expect(await readRecord('user:101')).toMatchObject({ maps: userOneMaps });
    expect(await readRecord('user:202')).toMatchObject({ maps: userTwoMaps });
  });

  it('clears the cached maps for the current user', async () => {
    apiFetch.mockResolvedValue({
      maps: [{ id: 1, title: 'Roadmap', role: 'OWNER', updatedAt: '2026-03-26T00:00:00Z' }],
    });

    await refreshAccessibleMapsCached();
    expect(await readRecord('user:101')).not.toBeNull();

    await clearAccessibleMapsCache();

    expect(await readRecord('user:101')).toBeNull();
  });
});
