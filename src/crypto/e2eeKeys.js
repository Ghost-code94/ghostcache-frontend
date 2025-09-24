// src/crypto/e2eeKeys.js
// Ensures a per-device X25519 keypair exists; prefers WebAuthn PRF-gated storage,
// and falls back to a passphrase-wrapped private key when PRF is unavailable or declined.

import sodium from 'libsodium-wrappers';
import {
  wrapAndStorePrivateKey,         // PRF path (WebAuthn-gated)
  unlockPrivateKey,
  hasWrappedPrivateKey
} from './wrappedKey';
import {
  wrapAndStorePrivateKeyWithPassphrase,  // Passphrase fallback path
  unlockPrivateKeyWithPassphrase,
  hasPassphraseWrappedPrivateKey
} from './wrappedKeyPassphrase';
import { ensurePasskeyEnrollment } from './passkeyPrf';
import { apiFetch } from '../utils/api';

const MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();

let cachedPrivateKey = null; // Uint8Array kept only in memory

// --- Classify anything that means "PRF not available / user declined / cannot use" ----
function isPasskeyIssue(err) {
  if (!err) return false;
  const name = String(err.name || '');
  const msg  = String(err.message || err || '');
  const nameHit =
    /NotAllowedError|AbortError|SecurityError|InvalidStateError|OperationError/i.test(name);
  const msgHit  =
    /NO_PASSKEY|PRF_UNAVAILABLE|NotAllowedError|The operation is insecure|WebAuthn requires HTTPS|not supported/i.test(msg);
  return nameHit || msgHit;
}

// ---- Optional: app can register a nicer modal instead of window.prompt ----------
let _customPassphrasePrompt = null;
/**
 * Register a custom UI prompt.
 * Signature: async ({ confirmNew: boolean }) => string | null
 *  - confirmNew=true: first-time setup → ask for new passphrase + confirm
 *  - confirmNew=false: unlocking → ask for passphrase once
 * Return the passphrase string, or throw/return null to cancel.
 */
export function registerPassphrasePrompt(fn) { _customPassphrasePrompt = fn; }

async function promptForPassphrase({ confirmNew }) {
  if (_customPassphrasePrompt) {
    const s = await _customPassphrasePrompt({ confirmNew });
    if (!s) throw new Error('PASSCODE_CANCELLED');
    return s;
  }
  // Minimal fallback UI
  const a = window.prompt(
    confirmNew ? 'Create an E2EE passphrase (remember this!)' : 'Enter your E2EE passphrase'
  );
  if (!a) throw new Error('PASSCODE_CANCELLED');
  if (!confirmNew) return a;
  const b = window.prompt('Confirm your E2EE passphrase');
  if (a !== b) throw new Error('PASSCODE_MISMATCH');
  return a;
}

// -----------------------------------------------------------------------------

/** Create/verify a device keypair and publish the public key.
 *  @param {object} user - optional, e.g. { id, email, name } for nicer passkey labels
 *  @returns {Promise<{publicKeyB64: string|null}>}
 */
export async function ensureMessagingKey(user) {
  await sodium.ready;

  const pubB64 = localStorage.getItem('e2ee:pub');
  const hasPRFWrapped = await hasWrappedPrivateKey().catch(() => false);
  const hasPWWrapped  = await hasPassphraseWrappedPrivateKey().catch(() => false);
  const hasAnyPriv    = hasPRFWrapped || hasPWWrapped;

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
      // continue to try passphrase as a graceful escape hatch in 'auto'
    }

    // Best-effort: enroll a PRF-capable credential unless the user explicitly declined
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
      await wrapAndStorePrivateKeyWithPassphrase(kp.privateKey, passphrase);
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

/** Unlocks the device private key (PRF first, passphrase fallback). */
export async function getUnlockedPrivateKey() {
  if (cachedPrivateKey) return cachedPrivateKey;

  const hasPRF = await hasWrappedPrivateKey().catch(() => false);
  const hasPW  = await hasPassphraseWrappedPrivateKey().catch(() => false);

  // Prefer PRF if available
  if (hasPRF) {
    try {
      const raw = await unlockPrivateKey(); // WebAuthn prompt
      cachedPrivateKey = raw;
      return cachedPrivateKey;
    } catch (err) {
      // If PRF path fails and a passphrase key exists, fall through to passphrase
      if (!hasPW) throw err;
    }
  }

  if (hasPW) {
    const passphrase = await promptForPassphrase({ confirmNew: false });
    const raw = await unlockPrivateKeyWithPassphrase(passphrase);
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
