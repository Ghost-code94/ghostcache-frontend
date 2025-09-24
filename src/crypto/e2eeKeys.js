// src/crypto/e2eeKeys.js
// Ensures a per-device X25519 keypair exists; prefers WebAuthn PRF-gated storage,
// and falls back to a passphrase-wrapped private key when PRF is unavailable or declined.

import * as sodium from 'libsodium-wrappers'; // use namespace import to avoid default interop quirks
import {
  wrapAndStorePrivateKey,         // PRF path (WebAuthn-gated, uses passkey PRF via wrappedKey.js)
  unlockPrivateKey,
  hasWrappedPrivateKey
} from './wrappedKey';
import {
  wrapAndStorePrivateKeyWithPassphrase as wrapAndStorePrivateKeyWithPassphrase_Sodium, // Argon2id + XSalsa20
  unlockPrivateKeyWithPassphrase       as unlockPrivateKeyWithPassphrase_Sodium,
  hasPassphraseWrappedPrivateKey       as hasPassphraseWrappedPrivateKey_Sodium
} from './wrappedKeyPassphrase';
import { ensurePasskeyEnrollment } from './passkeyPrf';
import { apiFetch } from '../utils/api';

const MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();

let cachedPrivateKey = null; // Uint8Array kept only in memory

// --- classify anything that means "PRF not available / user declined / cannot use" ---
function isPasskeyIssue(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg  = String(err.message || err || '');
  const nameHit = /NotAllowedError|AbortError|SecurityError|InvalidStateError|OperationError/i.test(name);
  const msgHit  = /NO_PASSKEY|PRF_UNAVAILABLE|NotAllowedError|The operation is insecure|WebAuthn requires HTTPS|not supported/i.test(msg);
  return nameHit || msgHit;
}

// ---- Optional: app can register a nicer modal instead of window.prompt ----------
let _customPassphrasePrompt = null;
/**
 * Register a custom UI prompt.
 * Signature: async ({ confirmNew: boolean }) => string | null
 */
export function registerPassphrasePrompt(fn) { _customPassphrasePrompt = fn; }

async function promptForPassphrase({ confirmNew }) {
  if (_customPassphrasePrompt) {
    const s = await _customPassphrasePrompt({ confirmNew });
    if (!s) throw new Error('PASSCODE_CANCELLED');
    return s;
  }
  const a = window.prompt(
    confirmNew ? 'Create an E2EE passphrase (remember this!)' : 'Enter your E2EE passphrase'
  );
  if (!a) throw new Error('PASSCODE_CANCELLED');
  if (!confirmNew) return a;
  const b = window.prompt('Confirm your E2EE passphrase');
  if (a !== b) throw new Error('PASSCODE_MISMATCH');
  return a;
}

// ----------------------------- WebCrypto PBKDF2 fallback -----------------------------
// Uses PBKDF2(SHA-256, 310k iters) → AES-GCM(256) to wrap the 32B private key.
// Stores under separate keys to avoid colliding with libsodium storage.
const LSK2 = {
  BOX:  'e2ee:skpw2:box',
  IV:   'e2ee:skpw2:iv',
  SALT: 'e2ee:skpw2:salt',
  ITER: 'e2ee:skpw2:iter'
};
const te = new TextEncoder();
const td = new TextDecoder();

// tiny base64 helpers (safe for small blobs like ours)
const toB64 = (u8) => btoa(String.fromCharCode(...u8));
const fromB64 = (s) => Uint8Array.from(atob(s), c => c.charCodeAt(0));

async function hasPassphraseWrappedPrivateKey_WebCrypto() {
  return !!(localStorage.getItem(LSK2.BOX) && localStorage.getItem(LSK2.IV)
         && localStorage.getItem(LSK2.SALT) && localStorage.getItem(LSK2.ITER));
}

async function wrapAndStorePrivateKeyWithPassphrase_WebCrypto(rawSk, passphrase) {
  if (!(rawSk instanceof Uint8Array)) throw new Error('rawSk must be a Uint8Array');
  if (!passphrase || typeof passphrase !== 'string' || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters');
  }
  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv   = crypto.getRandomValues(new Uint8Array(12));
  const iter = 310000; // OWASP-ish baseline

  const baseKey = await crypto.subtle.importKey(
    'raw', te.encode(passphrase), 'PBKDF2', false, ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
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

  const baseKey = await crypto.subtle.importKey(
    'raw', te.encode(passphrase), 'PBKDF2', false, ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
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
// -------------------------------------------------------------------------------------

/** Create/verify a device keypair and publish the public key. */
export async function ensureMessagingKey(user) {
  await sodium.ready;

  const pubB64 = localStorage.getItem('e2ee:pub');
  const hasPRFWrapped = await hasWrappedPrivateKey().catch(() => false);
  const hasPWSodium   = await hasPassphraseWrappedPrivateKey_Sodium().catch(() => false);
  const hasPWWeb      = await hasPassphraseWrappedPrivateKey_WebCrypto().catch(() => false);
  const hasAnyPriv    = hasPRFWrapped || hasPWSodium || hasPWWeb;

  // Case A: both pub + some wrapped private key present → re-publish (idempotent)
  if (pubB64 && hasAnyPriv) {
    apiFetch('keys', {
      method: 'POST',
      body: { algo: 'x25519-xsalsa20poly1305', publicKey: pubB64 }
    }).catch(() => {});
    return { publicKeyB64: pubB64 };
  }

  // Case B: pub exists but no wrapped private key → clean up and regenerate
  if (pubB64 && !hasAnyPriv) {
    localStorage.removeItem('e2ee:pub');
  }

  // Case C: no keypair → generate & try to wrap (PRF → passphrase fallback)
  const kp = sodium.crypto_box_keypair(); // X25519 (NaCl.box)
  const newPubB64 = sodium.to_base64(kp.publicKey, sodium.base64_variants.ORIGINAL);

  // First preference: PRF-gated storage (biometrics)
  try {
    await wrapAndStorePrivateKey(kp.privateKey); // WebAuthn prompt (may throw on decline)
  } catch (err) {
    // If this isn't a typical passkey/PRF problem, only fail hard in strict mode
    if (!isPasskeyIssue(err)) {
      if (MODE === 'on') throw err;
      // continue to passphrase as graceful escape hatch in 'auto'
    }

    // Best-effort: enroll unless the user explicitly declined
    try {
      if (!/NotAllowedError|AbortError/i.test(String(err.name || ''))) {
        await ensurePasskeyEnrollment(user);
        await wrapAndStorePrivateKey(kp.privateKey); // retry PRF path
      } else {
        // user explicitly cancelled → skip re-enroll attempt
        throw err;
      }
    } catch (_ignored) {
      // Final fallback: passphrase-wrapped key
      const passphrase = await promptForPassphrase({ confirmNew: true });
      // Try libsodium Argon2id first; if unavailable, fall back to WebCrypto PBKDF2.
      try {
        await sodium.ready; // ensure functions exist
        if (typeof sodium.crypto_pwhash !== 'function') {
          throw new Error('SODIUM_PWHASH_UNAVAILABLE');
        }
        await wrapAndStorePrivateKeyWithPassphrase_Sodium(kp.privateKey, passphrase);
      } catch (_sodiumFail) {
        // Fixes: TypeError ... crypto_pwhash is not a function
        await wrapAndStorePrivateKeyWithPassphrase_WebCrypto(kp.privateKey, passphrase);
      }
    }
  }

  // Upload ONLY the public key so others can encrypt to us
  await apiFetch('keys', {
    method: 'POST',
    body: { algo: 'x25519-xsalsa20poly1305', publicKey: newPubB64 }
  });

  localStorage.setItem('e2ee:pub', newPubB64);
  return { publicKeyB64: newPubB64 };
}

/** Unlocks the device private key (PRF → libsodium-passphrase → WebCrypto-passphrase). */
export async function getUnlockedPrivateKey() {
  if (cachedPrivateKey) return cachedPrivateKey;

  const hasPRF     = await hasWrappedPrivateKey().catch(() => false);
  const hasPWSod   = await hasPassphraseWrappedPrivateKey_Sodium().catch(() => false);
  const hasPWWeb   = await hasPassphraseWrappedPrivateKey_WebCrypto().catch(() => false);

  // Prefer PRF if available
  if (hasPRF) {
    try {
      const raw = await unlockPrivateKey(); // WebAuthn prompt
      cachedPrivateKey = raw;
      return cachedPrivateKey;
    } catch (err) {
      // If PRF path fails and no passphrase key exists at all, bubble the error
      if (!hasPWSod && !hasPWWeb) throw err;
      // else fall through to passphrase paths
    }
  }

  // Passphrase (libsodium) if present
  if (hasPWSod) {
    const passphrase = await promptForPassphrase({ confirmNew: false });
    try {
      const raw = await unlockPrivateKeyWithPassphrase_Sodium(passphrase);
      cachedPrivateKey = raw;
      return cachedPrivateKey;
    } catch (e) {
      // If libsodium store exists but fails (e.g., interop), try WebCrypto store next
      // do not throw yet
    }
  }

  // Passphrase (WebCrypto) if present
  if (hasPWWeb) {
    const passphrase = await promptForPassphrase({ confirmNew: false });
    const raw = await unlockPrivateKeyWithPassphrase_WebCrypto(passphrase);
    cachedPrivateKey = raw;
    return cachedPrivateKey;
  }

  throw new Error('NO_STORED_KEY');
}

/** Wipe in-memory private key (e.g., on logout/idle). */
export function lockPrivateKey() {
  if (cachedPrivateKey?.fill) {
    try { cachedPrivateKey.fill(0); } catch (_) {}
  }
  cachedPrivateKey = null;
}
