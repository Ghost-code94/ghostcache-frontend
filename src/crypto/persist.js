// src/crypto/persist.js
const DB_NAME = 'e2ee-store';
const DB_VER = 1;
const STORE = 'kv';

function openDB() {
  return new Promise((resolve, reject) => {
    const req = indexedDB.open(DB_NAME, DB_VER);
    req.onupgradeneeded = () => {
      const db = req.result;
      if (!db.objectStoreNames.contains(STORE)) db.createObjectStore(STORE);
    };
    req.onsuccess = () => resolve(req.result);
    req.onerror = () => reject(req.error);
  });
}

export async function idbGet(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readonly');
    const req = tx.objectStore(STORE).get(key);
    req.onsuccess = () => resolve(req.result ?? null);
    req.onerror = () => reject(req.error);
  });
}

export async function idbSet(key, value) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).put(value, key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

export async function idbDel(key) {
  const db = await openDB();
  return new Promise((resolve, reject) => {
    const tx = db.transaction(STORE, 'readwrite');
    tx.objectStore(STORE).delete(key);
    tx.oncomplete = () => resolve();
    tx.onerror = () => reject(tx.error);
  });
}

/** Account/lock guard runs after opening IndexedDB, immediately before the
 * atomic write. A late WebAuthn result cannot repopulate storage after logout. */
export async function idbWriteGuarded(entries, assertCurrent = () => {}) {
  const db = await openDB();
  try {
    assertCurrent();
    await new Promise((resolve, reject) => {
      const tx = db.transaction(STORE, 'readwrite');
      const store = tx.objectStore(STORE);
      for (const [key, value] of Object.entries(entries)) {
        if (value == null) store.delete(key);
        else store.put(value, key);
      }
      tx.oncomplete = resolve;
      tx.onerror = () => reject(tx.error);
      tx.onabort = () => reject(tx.error || new Error('E2EE storage write aborted.'));
    });
  } finally { db.close(); }
}

// Ask the browser for eviction-resistant storage (Chrome/Edge/Firefox)
export async function requestPersistentQuota() {
  if (!('storage' in navigator) || !('persist' in navigator.storage)) return false;
  try {
    // returns true if already persisted or after granting
    return await navigator.storage.persist();
  } catch {
    return false;
  }
}
