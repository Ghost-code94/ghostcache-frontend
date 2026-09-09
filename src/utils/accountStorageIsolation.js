import { idbDel } from '../crypto/persist';
import { lockPrivateKey } from '../crypto/e2eeKeys';
import { closeAiHistoryCache } from '../features/askAi/historyCache';

const STORAGE_OWNER_KEY = 'gc:storageOwner:v1';

const LOCAL_ALLOWLIST = new Set([
  'theme',
  'cam-facing',
]);

const E2EE_IDB_KEYS = [
  'e2ee:passkey:v1',
  'e2ee:email-recovery:v1',
  'e2ee:pub',
  'e2ee:skpw:box',
  'e2ee:skpw:nonce',
  'e2ee:skpw:salt',
  'e2ee:skpw2:box',
  'e2ee:skpw2:iv',
  'e2ee:skpw2:salt',
  'e2ee:skpw2:iter',
];

function shouldClearLocalKey(key) {
  if (!key) return false;
  if (LOCAL_ALLOWLIST.has(key)) return false;
  if (key === STORAGE_OWNER_KEY) return true;
  if (key.startsWith('gc:')) return true;
  if (key.startsWith('mindmap.')) return true;
  if (key.startsWith('e2ee:')) return true;
  return false;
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

export function getStorageOwner() {
  try {
    return localStorage.getItem(STORAGE_OWNER_KEY);
  } catch {
    return null;
  }
}

export function setStorageOwner(userId) {
  try {
    if (userId == null || userId === '') localStorage.removeItem(STORAGE_OWNER_KEY);
    else localStorage.setItem(STORAGE_OWNER_KEY, String(userId));
  } catch {
    // best-effort
  }
}

export async function purgeAccountScopedClientStorage() {
  // Clear in-memory private key first.
  try { lockPrivateKey(); } catch {}

  try {
    const keys = [];
    for (let i = 0; i < localStorage.length; i += 1) {
      const k = localStorage.key(i);
      if (k) keys.push(k);
    }
    keys.forEach((k) => {
      if (shouldClearLocalKey(k)) localStorage.removeItem(k);
    });
  } catch {
    // best-effort
  }

  try {
    sessionStorage.clear();
  } catch {
    // best-effort
  }

  await closeAiHistoryCache().catch(() => {});
  await Promise.all(E2EE_IDB_KEYS.flatMap((k) => [k, k.replace('e2ee:', 'e2ee:g2:')])
    .map((k) => idbDel(k).catch(() => {})));
  await Promise.all([
    deleteDatabase('ghostcache-cache'),
    deleteDatabase('ghostcache-ai-history'),
    deleteDatabase('e2ee-store'),
    deleteDatabase('e2ee-db'),
  ]);
}
