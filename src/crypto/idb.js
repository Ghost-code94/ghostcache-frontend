// minimal IndexedDB helpers (no external deps)
const DB = 'e2ee-db';
const STORE = 'keys';

function openDb() {
  const req = indexedDB.open(DB, 1);
  return new Promise((resolve, reject) => {
    req.onupgradeneeded = () => req.result.createObjectStore(STORE);
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbPut(key, value) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbGet(key) {
  const db = await openDb();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const g = tx.objectStore(STORE).get(key);
    g.onsuccess = () => resolve(g.result ?? null);
    g.onerror = () => reject(g.error);
  });
}
