// src/crypto/e2eeKeys.js
// Ensures a per-device X25519 keypair exists; wraps private key via WebAuthn PRF.
// If PRF/passkey isn’t set up yet, we enroll a passkey once and retry.

import sodium from 'libsodium-wrappers';
import {
  wrapAndStorePrivateKey,
  unlockPrivateKey,
  hasWrappedPrivateKey
} from './wrappedKey';
import { ensurePasskeyEnrollment } from './passkeyPrf';
import { apiFetch } from '../utils/api';

const MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();

let cachedPrivateKey = null; // Uint8Array kept only in memory

/** Create/verify a device keypair and publish the public key.
 *  @param {object} user - (optional but recommended) the authed user object { id, email, name }, used to label passkeys nicely
 *  @returns {Promise<{publicKeyB64: string|null}>}
 */
export async function ensureMessagingKey(user) {
  await sodium.ready;

  const pubB64 = localStorage.getItem('e2ee:pub');
  const hasPriv = await hasWrappedPrivateKey(); // IndexedDB check; no WebAuthn prompt

  // Case A: both pub + priv present → best-effort re-publish, then return
  if (pubB64 && hasPriv) {
    // idempotent server-side
    apiFetch('keys', {
      method: 'POST',
      body: { algo: 'x25519-xsalsa20poly1305', publicKey: pubB64 }
    }).catch(() => {});
    return { publicKeyB64: pubB64 };
  }

  // Case B: pub exists but priv missing → clean up and regenerate
  if (pubB64 && !hasPriv) {
    localStorage.removeItem('e2ee:pub');
  }

  // Case C: no keypair → generate & wrap
  const kp = sodium.crypto_box_keypair(); // X25519 (NaCl.box)
  const newPubB64 = sodium.to_base64(kp.publicKey, sodium.base64_variants.ORIGINAL);

  try {
    // WebAuthn PRF-gated wrap+store; will prompt Face/Touch/Hello
    await wrapAndStorePrivateKey(kp.privateKey);
  } catch (err) {
    // If there’s no passkey / PRF yet, enroll once and retry wrapping.
    const msg = (err && (err.name || err.message || '')).toString();
    const likelyNoPasskey = /NO_PASSKEY|PRF_UNAVAILABLE|NotAllowedError|NotSupportedError/i.test(msg);

    if (likelyNoPasskey) {
      await ensurePasskeyEnrollment(user);           // one-time passkey create w/ PRF enabled
      await wrapAndStorePrivateKey(kp.privateKey);   // retry; should now succeed
    } else {
      // Fail-closed if required; otherwise allow app to keep working (plaintext fallback)
      if (MODE === 'on') throw err;
      return { publicKeyB64: null };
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

/** Unlocks the device private key (WebAuthn prompt). */
export async function getUnlockedPrivateKey() {
  if (cachedPrivateKey) return cachedPrivateKey;
  const raw = await unlockPrivateKey(); // throws on cancel
  cachedPrivateKey = raw;
  return cachedPrivateKey;
}

/** Wipe in-memory private key (e.g., on logout/idle). */
export function lockPrivateKey() {
  if (cachedPrivateKey?.fill) {
    try { cachedPrivateKey.fill(0); } catch (_) {}
  }
  cachedPrivateKey = null;
}
