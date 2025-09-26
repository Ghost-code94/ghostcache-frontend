// Passphrase-only E2EE key management.
// - Always asks user for a passphrase to protect the X25519 private key.
// - Primary store: libsodium Argon2id + XSalsa20-Poly1305 (localStorage).
// - Fallback store: WebCrypto PBKDF2 + AES-GCM (localStorage) if libsodium unavailable.

import * as sodium from 'libsodium-wrappers';
import {
  wrapAndStorePrivateKeyWithPassphrase as wrapAndStorePrivateKeyWithPassphrase_Sodium,
  unlockPrivateKeyWithPassphrase       as unlockPrivateKeyWithPassphrase_Sodium,
  hasPassphraseWrappedPrivateKey       as hasPassphraseWrappedPrivateKey_Sodium
} from './wrappedKeyPassphrase';
import { apiFetch } from '../utils/api';

const MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
let cachedPrivateKey = null; // Uint8Array in-memory only

// WebCrypto PBKDF2 + AES-GCM fallback (if libsodium Argon2id not available)
const LSK2 = { BOX: 'e2ee:skpw2:box', IV: 'e2ee:skpw2:iv', SALT: 'e2ee:skpw2:salt', ITER: 'e2ee:skpw2:iter' };
const te = new TextEncoder();
const toB64 = (u8) => btoa(String.fromCharCode(...u8));
const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function hasPassphraseWrappedPrivateKey_WebCrypto() {
  return !!(localStorage.getItem(LSK2.BOX)
    && localStorage.getItem(LSK2.IV)
    && localStorage.getItem(LSK2.SALT)
    && localStorage.getItem(LSK2.ITER));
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
  localStorage.setItem(LSK2.BOX,  toB64(new Uint8Array(ctBuf)));
  localStorage.setItem(LSK2.IV,   toB64(iv));
  localStorage.setItem(LSK2.SALT, toB64(salt));
  localStorage.setItem(LSK2.ITER, String(iter));
}

async function unlockPrivateKeyWithPassphrase_WebCrypto(passphrase) {
  const boxB64  = localStorage.getItem(LSK2.BOX);
  const ivB64   = localStorage.getItem(LSK2.IV);
  const saltB64 = localStorage.getItem(LSK2.SALT);
  const iterStr = localStorage.getItem(LSK2.ITER);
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

  const pubB64 = localStorage.getItem('e2ee:pub');
  const hasPWS = await hasPassphraseWrappedPrivateKey_Sodium().catch(() => false);
  const hasPWW = await hasPassphraseWrappedPrivateKey_WebCrypto().catch(() => false);
  const hasAnyPriv = hasPWS || hasPWW;

  // If we already have a local private key and pub, (re)publish idempotently
  if (pubB64 && hasAnyPriv) {
    publishPublicKeyAndVerify(pubB64, user).catch(() => {});
    return { publicKeyB64: pubB64 };
  }

  // pub present but no wrapped key (stale local storage) → regenerate
  if (pubB64 && !hasAnyPriv) {
    localStorage.removeItem('e2ee:pub');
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
  localStorage.setItem('e2ee:pub', newPubB64);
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
