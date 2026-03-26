import { apiFetch } from './api';
import { getStorageOwner } from './accountStorageIsolation';

const DB_NAME = 'ghostcache-cache';
const STORE_NAME = 'accessible-maps';
const DB_VERSION = 2;
const DEFAULT_MAX_AGE_MS = 5 * 60 * 1000;
const SHARED_STORES = ['accepted-connections', 'accessible-maps'];

const refreshInflight = new Map();

function getCurrentUserKey() {
  const owner = getStorageOwner();
  return owner ? `user:${owner}` : null;
}

function openDb() {
  return new Promise((resolve, reject) => {
    try {
      const req = indexedDB.open(DB_NAME, DB_VERSION);
      req.onupgradeneeded = () => {
        const db = req.result;
        SHARED_STORES.forEach((storeName) => {
          if (!db.objectStoreNames.contains(storeName)) {
            db.createObjectStore(storeName, { keyPath: 'key' });
          }
        });
      };
      req.onsuccess = () => resolve(req.result);
      req.onerror = () => reject(req.error || new Error('Failed to open maps cache.'));
    } catch (error) {
      reject(error);
    }
  });
}

function readRecord(key) {
  return openDb()
    .then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readonly');
      const store = tx.objectStore(STORE_NAME);
      const req = store.get(key);
      req.onsuccess = () => resolve(req.result || null);
      req.onerror = () => reject(req.error || new Error('Failed to read maps cache.'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
      tx.onabort = () => db.close();
    }))
    .catch(() => null);
}

function writeRecord(record) {
  return openDb()
    .then((db) => new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.put(record);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('Failed to write maps cache.'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
      tx.onabort = () => db.close();
    }))
    .catch(() => {});
}

async function fetchAccessibleMapsFromApi() {
  const res = await apiFetch('maps', { method: 'GET' });
  return Array.isArray(res?.maps) ? res.maps : [];
}

async function refreshAccessibleMaps(key) {
  if (!key) return [];
  if (refreshInflight.has(key)) return refreshInflight.get(key);
  const promise = (async () => {
    const maps = await fetchAccessibleMapsFromApi();
    await writeRecord({
      key,
      maps,
      updatedAt: Date.now(),
    });
    return maps;
  })();
  refreshInflight.set(key, promise);
  try {
    return await promise;
  } finally {
    refreshInflight.delete(key);
  }
}

export async function getAccessibleMapsCached({ maxAgeMs = DEFAULT_MAX_AGE_MS } = {}) {
  const key = getCurrentUserKey();
  if (!key) return fetchAccessibleMapsFromApi();

  const cached = await readRecord(key);
  if (cached && Array.isArray(cached.maps)) {
    const ageMs = Date.now() - Number(cached.updatedAt || 0);
    if (ageMs <= maxAgeMs) return cached.maps;
    refreshAccessibleMaps(key).catch(() => {});
    return cached.maps;
  }

  return refreshAccessibleMaps(key);
}

export async function refreshAccessibleMapsCached() {
  const key = getCurrentUserKey();
  if (!key) return fetchAccessibleMapsFromApi();
  return refreshAccessibleMaps(key);
}

export async function getAccessibleMapsSnapshot() {
  const key = getCurrentUserKey();
  if (!key) return null;
  const cached = await readRecord(key);
  return Array.isArray(cached?.maps) ? cached.maps : null;
}

export async function clearAccessibleMapsCache(userId = getStorageOwner()) {
  if (!userId) return;
  const key = `user:${userId}`;
  try {
    const db = await openDb();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE_NAME, 'readwrite');
      const store = tx.objectStore(STORE_NAME);
      const req = store.delete(key);
      req.onsuccess = () => resolve();
      req.onerror = () => reject(req.error || new Error('Failed to clear maps cache.'));
      tx.oncomplete = () => db.close();
      tx.onerror = () => db.close();
      tx.onabort = () => db.close();
    });
  } catch {
    // best-effort
  }
}
