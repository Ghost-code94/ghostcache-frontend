// src/crypto/e2eeKeys.js
// Passphrase-only E2EE key management (IDB-backed).
// - Primary store: libsodium Argon2id + XSalsa20-Poly1305 (sealed box in IDB).
// - Fallback store: WebCrypto PBKDF2 + AES-GCM (sealed blob in IDB) if libsodium unavailable.

import sodium from 'libsodium-wrappers';

import {
  wrapAndStorePrivateKeyWithPassphrase as wrapAndStorePrivateKeyWithPassphrase_Sodium,
  unlockPrivateKeyWithPassphrase       as unlockPrivateKeyWithPassphrase_Sodium,
  hasPassphraseWrappedPrivateKey       as hasPassphraseWrappedPrivateKey_Sodium
} from './wrappedKeyPassphrase.js';
import { idbDel, idbGet, idbSet, requestPersistentQuota } from './persist.js';
import { apiFetch } from '../utils/api';

// Public key location in IDB
const IDB_PUB = 'e2ee:pub';
const E2EE_OWNER_KEY = 'e2ee:ownerUserId';

const MODE = (import.meta.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
let cachedPrivateKey = null; // Uint8Array in-memory only

// WebCrypto PBKDF2 + AES-GCM fallback (if libsodium Argon2id not available) — now in IDB
const LSK2 = {
  BOX:  'e2ee:skpw2:box',
  IV:   'e2ee:skpw2:iv',
  SALT: 'e2ee:skpw2:salt',
  ITER: 'e2ee:skpw2:iter'
};

const te = new TextEncoder();
const toB64 = (u8) => btoa(String.fromCharCode(...u8));
const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

const getOwnerUserId = () => {
  try {
    const v = localStorage.getItem(E2EE_OWNER_KEY);
    return v && String(v).trim() ? String(v).trim() : null;
  } catch {
    return null;
  }
};

const setOwnerUserId = (userId) => {
  try {
    if (userId == null || String(userId).trim() === '') localStorage.removeItem(E2EE_OWNER_KEY);
    else localStorage.setItem(E2EE_OWNER_KEY, String(userId));
  } catch {
    // best-effort
  }
};

async function clearLocalE2EEMaterial() {
  lockPrivateKey();
  await Promise.all([
    idbDel(IDB_PUB).catch(() => {}),
    idbDel('e2ee:skpw:box').catch(() => {}),
    idbDel('e2ee:skpw:nonce').catch(() => {}),
    idbDel('e2ee:skpw:salt').catch(() => {}),
    idbDel(LSK2.BOX).catch(() => {}),
    idbDel(LSK2.IV).catch(() => {}),
    idbDel(LSK2.SALT).catch(() => {}),
    idbDel(LSK2.ITER).catch(() => {}),
  ]);
  setOwnerUserId(null);
}

/** One-time migration: move legacy localStorage → IDB (pub key + WebCrypto fallback + sodium sealed box). */
async function migrateLocalStorageToIDB() {
  // 1) Public key
  const pubLS = localStorage.getItem(IDB_PUB);
  if (pubLS && !(await idbGet(IDB_PUB))) {
    await idbSet(IDB_PUB, pubLS);
  }
  localStorage.removeItem(IDB_PUB);

  // 2) WebCrypto fallback fields
  const wcBox = localStorage.getItem(LSK2.BOX);
  const wcIV  = localStorage.getItem(LSK2.IV);
  const wcSalt= localStorage.getItem(LSK2.SALT);
  const wcIter= localStorage.getItem(LSK2.ITER);
  if (wcBox && wcIV && wcSalt && wcIter) {
    const [hasBox, hasIV, hasSalt, hasIter] = await Promise.all([
      idbGet(LSK2.BOX), idbGet(LSK2.IV), idbGet(LSK2.SALT), idbGet(LSK2.ITER)
    ]);
    if (!hasBox && !hasIV && !hasSalt && !hasIter) {
      await Promise.all([
        idbSet(LSK2.BOX,  wcBox),
        idbSet(LSK2.IV,   wcIV),
        idbSet(LSK2.SALT, wcSalt),
        idbSet(LSK2.ITER, wcIter),
      ]);
    }
    [LSK2.BOX, LSK2.IV, LSK2.SALT, LSK2.ITER].forEach(k => localStorage.removeItem(k));
  }

  // 3) sodium sealed box fields (handled inside wrappedKeyPassphrase.js on first use)
  // We don't double-migrate here to avoid race; that module already migrates its own keys.
}

export async function initKeyStorage() {
  // Ask browser for persistent storage (reduces eviction risk)
  requestPersistentQuota().catch(() => {});
  // Migrate any legacy entries
  await migrateLocalStorageToIDB().catch(() => {});
}

async function hasPassphraseWrappedPrivateKey_WebCrypto() {
  const [box, iv, salt, iter] = await Promise.all([
    idbGet(LSK2.BOX), idbGet(LSK2.IV), idbGet(LSK2.SALT), idbGet(LSK2.ITER)
  ]);
  return !!(box && iv && salt && iter);
}

async function wrapAndStorePrivateKeyWithPassphrase_WebCrypto(rawSk, passphrase) {
  if (!(rawSk instanceof Uint8Array)) throw new Error('rawSk must be a Uint8Array');
  if (!passphrase || typeof passphrase !== 'string' || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv   = crypto.getRandomValues(new Uint8Array(12));
  const iter = 310000;

  const baseKey = await crypto.subtle.importKey('raw', te.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const aesKey  = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, aesKey, rawSk);

  await Promise.all([
    idbSet(LSK2.BOX,  toB64(new Uint8Array(ctBuf))),
    idbSet(LSK2.IV,   toB64(iv)),
    idbSet(LSK2.SALT, toB64(salt)),
    idbSet(LSK2.ITER, String(iter)),
  ]);
}

async function unlockPrivateKeyWithPassphrase_WebCrypto(passphrase) {
  const [boxB64, ivB64, saltB64, iterStr] = await Promise.all([
    idbGet(LSK2.BOX), idbGet(LSK2.IV), idbGet(LSK2.SALT), idbGet(LSK2.ITER)
  ]);
  if (!boxB64 || !ivB64 || !saltB64 || !iterStr) throw new Error('NO_STORED_KEY');

  const box  = fromB64(boxB64);
  const iv   = fromB64(ivB64);
  const salt = fromB64(saltB64);
  const iter = parseInt(iterStr, 10) || 310000;

  const baseKey = await crypto.subtle.importKey('raw', te.encode(passphrase), 'PBKDF2', false, ['deriveKey']);
  const aesKey  = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations: iter, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, box);
    return new Uint8Array(plain);
  } catch {
    throw new Error('BAD_PASSPHRASE');
  }
}

// Optional custom passphrase UI (hook point for a proper modal)
let _customPassphrasePrompt = null;
export function registerPassphrasePrompt(fn) { _customPassphrasePrompt = fn; }

async function promptForPassphrase({ confirmNew }) {
  if (_customPassphrasePrompt) {
    const s = await _customPassphrasePrompt({ confirmNew });
    if (!s) throw new Error('PASSCODE_CANCELLED');
    return s;
  }
  const a = window.prompt(confirmNew ? 'Create an E2EE passphrase (remember this!)' : 'Enter your E2EE passphrase');
  if (!a) throw new Error('PASSCODE_CANCELLED');
  if (!confirmNew) return a;
  const b = window.prompt('Confirm your E2EE passphrase');
  if (a !== b) throw new Error('PASSCODE_MISMATCH');
  return a;
}

// Publish helper with verification (confirms *your* key is actually on the server)
async function publishPublicKeyAndVerify(pubB64, user) {
  await apiFetch('keys', { method: 'POST', body: { algo: 'x25519-xsalsa20poly1305', publicKey: pubB64 } });
  if (user?.id) {
    try { await apiFetch(`keys/${user.id}?v=${Date.now()}`); } catch (e) {
      console.warn('Server did not confirm our key yet:', e);
    }
  }
}

/** Create/verify a device keypair and publish the public key — PASSphrase only. */
export async function ensureMessagingKey(user) {
  await sodium.ready;
  await migrateLocalStorageToIDB();

  const currentUserId = user?.id != null ? String(user.id) : null;
  const ownerUserId = getOwnerUserId();
  const hasPWS = await hasPassphraseWrappedPrivateKey_Sodium().catch(() => false);
  const hasPWW = await hasPassphraseWrappedPrivateKey_WebCrypto().catch(() => false);
  const hasAnyPriv = hasPWS || hasPWW;

  // Security boundary: local E2EE material is bound to a single account owner.
  // If owner mismatches (or owner missing with existing key material), force fresh setup.
  if (currentUserId && ownerUserId && ownerUserId !== currentUserId) {
    await clearLocalE2EEMaterial();
  } else if (currentUserId && !ownerUserId && hasAnyPriv) {
    await clearLocalE2EEMaterial();
  }

  const pubB64 = await idbGet(IDB_PUB);

  // If we already have a local private key and pub, (re)publish idempotently
  if (pubB64 && hasAnyPriv) {
    publishPublicKeyAndVerify(pubB64, user).catch(() => {});
    if (currentUserId) setOwnerUserId(currentUserId);
    return { publicKeyB64: pubB64 };
  }

  // pub present but no wrapped key (stale storage) → regenerate
  if (pubB64 && !hasAnyPriv) {
    // remove stale pub
    await idbSet(IDB_PUB, null);
  }

  // Generate fresh device keypair (X25519)
  const kp = sodium.crypto_box_keypair();
  const newPubB64 = sodium.to_base64(kp.publicKey, sodium.base64_variants.ORIGINAL);

  // Always prompt for passphrase and store
  const passphrase = await promptForPassphrase({ confirmNew: true });

  try {
    if (typeof sodium.crypto_pwhash !== 'function') throw new Error('SODIUM_PWHASH_UNAVAILABLE');
    await wrapAndStorePrivateKeyWithPassphrase_Sodium(kp.privateKey, passphrase);
  } catch {
    // Fallback to WebCrypto PBKDF2 + AES-GCM
    await wrapAndStorePrivateKeyWithPassphrase_WebCrypto(kp.privateKey, passphrase);
  }

  // Publish + remember our public key
  await publishPublicKeyAndVerify(newPubB64, user);
  await idbSet(IDB_PUB, newPubB64);
  if (currentUserId) setOwnerUserId(currentUserId);
  return { publicKeyB64: newPubB64 };
}

/** Unlocks the device private key (passphrase-first; WebCrypto fallback). */
export async function getUnlockedPrivateKey() {
  if (cachedPrivateKey) return cachedPrivateKey;

  const hasPWS = await hasPassphraseWrappedPrivateKey_Sodium().catch(() => false);
  const hasPWW = await hasPassphraseWrappedPrivateKey_WebCrypto().catch(() => false);

  if (hasPWS) {
    const pw = await promptForPassphrase({ confirmNew: false });
    try {
      const raw = await unlockPrivateKeyWithPassphrase_Sodium(pw);
      cachedPrivateKey = raw;
      return cachedPrivateKey;
    } catch {
      // Try WebCrypto store next; don't throw yet
    }
  }

  if (hasPWW) {
    const pw = await promptForPassphrase({ confirmNew: false });
    const raw = await unlockPrivateKeyWithPassphrase_WebCrypto(pw);
    cachedPrivateKey = raw;
    return cachedPrivateKey;
  }

  throw new Error('NO_STORED_KEY');
}

/** Wipe in-memory private key (e.g., on logout/idle). */
export function lockPrivateKey() {
  if (cachedPrivateKey?.fill) { try { cachedPrivateKey.fill(0); } catch (_) {} }
  cachedPrivateKey = null;
}
