import { openDB } from 'idb';
import { appendAiHistory, listAiHistory } from './api/askAiApi';
import {
  decryptHistoryItem,
  encryptHistoryItem,
  generateHistoryEncryptionKey,
} from './historyCrypto';

const DB_NAME = 'ghostcache-ai-history';
const DB_VERSION = 1;
const LEGACY_THREAD_KEY = 'gc:inbox:ask-ai-thread:v1';
const MAX_CACHED_MESSAGES = 500;
const MAX_SYNC_PAGES = 10;
const WRITE_BATCH_SIZE = 20;
const STORAGE_OWNER_KEY = 'gc:storageOwner:v1';
let databasePromise = null;

function normalizeOwner(ownerId) {
  const owner = String(ownerId ?? '').trim();
  if (!owner) throw new Error('AI history cache requires an authenticated owner.');
  return owner;
}

function normalizeItem(item) {
  const clientId = String(item?.clientId || item?.id || '').trim();
  const role = item?.role === 'assistant' || item?.type === 'received'
    ? 'assistant'
    : 'user';
  const content = String(item?.content || '');
  const parsedCreatedAt = Number(item?.createdAtMs || Date.parse(item?.timestamp || ''));
  const createdAtMs = Number.isFinite(parsedCreatedAt) && parsedCreatedAt > 0
    ? parsedCreatedAt
    : Date.now();
  return {
    clientId,
    role,
    content,
    createdAtMs,
    cursor: Math.max(0, Number(item?.cursor || 0)),
    remoteEligible: item?.remoteEligible !== false,
  };
}

function validItem(item) {
  return !!(
    item.clientId &&
    /^[A-Za-z0-9._:-]{1,128}$/.test(item.clientId) &&
    item.content.trim() &&
    item.content.length <= 20_000
  );
}

function cacheId(ownerId, clientId) {
  return `${ownerId}\u0000${clientId}`;
}

function ownerRange(ownerId) {
  return IDBKeyRange.bound(
    [ownerId, 0],
    [ownerId, Number.MAX_SAFE_INTEGER]
  );
}

async function database() {
  if (!databasePromise) {
    databasePromise = openDB(DB_NAME, DB_VERSION, {
      upgrade(db) {
        if (!db.objectStoreNames.contains('keys')) {
          db.createObjectStore('keys', { keyPath: 'ownerId' });
        }
        if (!db.objectStoreNames.contains('messages')) {
          const messages = db.createObjectStore('messages', { keyPath: 'cacheId' });
          messages.createIndex('by-owner-created', ['ownerId', 'createdAtMs']);
        }
        if (!db.objectStoreNames.contains('meta')) {
          db.createObjectStore('meta', { keyPath: 'ownerId' });
        }
      },
      blocking() {
        const openConnection = databasePromise;
        databasePromise = null;
        openConnection?.then((db) => db.close()).catch(() => {});
      },
      terminated() {
        databasePromise = null;
      },
    }).catch((error) => {
      databasePromise = null;
      throw error;
    });
  }
  return databasePromise;
}

export async function closeAiHistoryCache() {
  const pending = databasePromise;
  databasePromise = null;
  if (!pending) return;
  try {
    const db = await pending;
    db.close();
  } catch {
    // The failed/opening database has no connection left to close.
  }
}

async function getOrCreateKey(db, ownerId) {
  const existing = await db.get('keys', ownerId);
  if (existing?.key) return existing.key;

  const key = await generateHistoryEncryptionKey();
  try {
    await db.add('keys', { ownerId, key });
    return key;
  } catch {
    const winner = await db.get('keys', ownerId);
    if (winner?.key) return winner.key;
    throw new Error('Could not persist the AI history encryption key.');
  }
}

async function trimOwnerCache(db, ownerId) {
  const tx = db.transaction('messages', 'readwrite');
  const keys = await tx.store.index('by-owner-created').getAllKeys(ownerRange(ownerId));
  const overflow = Math.max(0, keys.length - MAX_CACHED_MESSAGES);
  for (const key of keys.slice(0, overflow)) {
    await tx.store.delete(key);
  }
  await tx.done;
}

export async function cacheAiHistoryItems(ownerInput, rawItems) {
  const ownerId = normalizeOwner(ownerInput);
  const items = (Array.isArray(rawItems) ? rawItems : [])
    .map(normalizeItem)
    .filter(validItem);
  if (!items.length) return [];

  const db = await database();
  const key = await getOrCreateKey(db, ownerId);
  const encrypted = await Promise.all(items.map(async (item) => ({
    cacheId: cacheId(ownerId, item.clientId),
    ownerId,
    clientId: item.clientId,
    createdAtMs: item.createdAtMs,
    ...(await encryptHistoryItem(key, ownerId, item)),
  })));
  const existingMeta = await db.get('meta', ownerId);
  const latestCursor = Math.max(
    Number(existingMeta?.latestCursor || 0),
    ...items.map((item) => item.cursor)
  );
  const tx = db.transaction(['messages', 'meta'], 'readwrite');
  encrypted.forEach((record) => tx.objectStore('messages').put(record));
  tx.objectStore('meta').put({ ownerId, latestCursor });
  await tx.done;
  await trimOwnerCache(db, ownerId);
  return items;
}

async function migrateLegacyThread(ownerId) {
  // AuthContext owns this marker. Never claim plaintext left by another
  // account while its asynchronous storage purge is still running.
  let establishedOwner = null;
  try { establishedOwner = localStorage.getItem(STORAGE_OWNER_KEY); } catch {}
  if (establishedOwner !== ownerId) return;
  let legacy = [];
  try {
    const raw = localStorage.getItem(LEGACY_THREAD_KEY);
    const parsed = raw ? JSON.parse(raw) : [];
    if (Array.isArray(parsed)) legacy = parsed;
  } catch {
    legacy = [];
  }
  const migratable = legacy
    .filter((item) => item?.id !== 'ai-welcome')
    .map((item) => ({
      ...item,
      clientId: item?.id,
      remoteEligible: !String(item?.id || '').startsWith('ai-err-'),
    }));
  if (migratable.length) await cacheAiHistoryItems(ownerId, migratable);
  try { localStorage.removeItem(LEGACY_THREAD_KEY); } catch {}
}

export async function readCachedAiHistory(ownerInput) {
  const ownerId = normalizeOwner(ownerInput);
  await migrateLegacyThread(ownerId);
  const db = await database();
  const keyRecord = await db.get('keys', ownerId);
  if (!keyRecord?.key) return [];
  const records = await db.getAllFromIndex(
    'messages',
    'by-owner-created',
    ownerRange(ownerId)
  );
  const decrypted = await Promise.all(records.map(async (record) => {
    try {
      return await decryptHistoryItem(keyRecord.key, ownerId, record);
    } catch {
      return null;
    }
  }));
  return decrypted
    .filter(Boolean)
    .map(normalizeItem)
    .sort((a, b) => a.createdAtMs - b.createdAtMs);
}

export async function flushPendingAiHistory(ownerInput) {
  const ownerId = normalizeOwner(ownerInput);
  const cached = await readCachedAiHistory(ownerId);
  const pending = cached.filter((item) => item.cursor <= 0 && item.remoteEligible);
  for (let index = 0; index < pending.length; index += WRITE_BATCH_SIZE) {
    const batch = pending.slice(index, index + WRITE_BATCH_SIZE);
    const response = await appendAiHistory(batch.map(({ clientId, role, content, createdAtMs }) => ({
      clientId,
      role,
      content,
      createdAtMs,
    })));
    await cacheAiHistoryItems(ownerId, response?.items || []);
  }
  return pending.length;
}

export async function syncAiHistoryCache(ownerInput) {
  const ownerId = normalizeOwner(ownerInput);
  const db = await database();
  const meta = await db.get('meta', ownerId);
  let cursor = Number(meta?.latestCursor || 0);

  const pullRemote = async (initialCursor) => {
    let pullCursor = initialCursor;
    let pageCount = 0;
    const newestPageOnly = initialCursor <= 0;
    do {
      const page = await listAiHistory({
        ...(pullCursor > 0 ? { after: pullCursor } : {}),
        limit: 50,
      });
      await cacheAiHistoryItems(ownerId, page?.items || []);
      const nextCursor = Number(page?.latestCursor || pullCursor);
      const progressed = nextCursor > pullCursor;
      pullCursor = Math.max(pullCursor, nextCursor);
      pageCount += 1;
      if (
        newestPageOnly ||
        !page?.hasMore ||
        !progressed ||
        pageCount >= MAX_SYNC_PAGES ||
        pullCursor <= 0
      ) break;
    } while (true);
    return pullCursor;
  };

  cursor = await pullRemote(cursor);
  const cursorBeforeFlush = cursor;
  const flushedCount = await flushPendingAiHistory(ownerId);
  if (flushedCount > 0) await pullRemote(cursorBeforeFlush);
  return readCachedAiHistory(ownerId);
}

export function toThreadMessages(items) {
  return (Array.isArray(items) ? items : []).map((item) => ({
    id: item.clientId,
    type: item.role === 'assistant' ? 'received' : 'sent',
    content: item.content,
    timestamp: new Date(item.createdAtMs).toISOString(),
  }));
}
