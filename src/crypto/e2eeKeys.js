// Ensures a per-device X25519 keypair exists; wraps private key via WebAuthn PRF
import sodium from 'libsodium-wrappers';
import { wrapAndStorePrivateKey, unlockPrivateKey, hasWrappedPrivateKey } from './wrappedKey';
import { apiFetch } from '../utils/api';

const MODE = (process.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();

let cachedPrivateKey = null; // Uint8Array kept only in memory

export async function ensureMessagingKey() {
  await sodium.ready;

  const pubB64 = localStorage.getItem('e2ee:pub');
  const hasPriv = await hasWrappedPrivateKey(); // implement in wrappedKey (IndexedDB check)

  // Case A: both pub + priv present → best-effort re-publish, then return
  if (pubB64 && hasPriv) {
    // re-publish in the background (idempotent server-side)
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
    // WebAuthn PRF-gated wrap+store
    await wrapAndStorePrivateKey(kp.privateKey);
  } catch (err) {
    // Fail-closed if required; otherwise allow app to keep working (plaintext fallback)
    if (MODE === 'on') throw err;
    return { publicKeyB64: null }; // caller can decide to show a banner
  }

  // Upload ONLY the public key so others can encrypt to us
  await apiFetch('keys', {
    method: 'POST',
    body: { algo: 'x25519-xsalsa20poly1305', publicKey: newPubB64 }
  });

  localStorage.setItem('e2ee:pub', newPubB64);
  return { publicKeyB64: newPubB64 };
}

export async function getUnlockedPrivateKey() {
  if (cachedPrivateKey) return cachedPrivateKey;
  // Triggers WebAuthn biometric/PIN; throws on cancel
  const raw = await unlockPrivateKey();
  cachedPrivateKey = raw;
  return cachedPrivateKey;
}

export function lockPrivateKey() {
  if (cachedPrivateKey?.fill) {
    try { cachedPrivateKey.fill(0); } catch (_) {}
  }
  cachedPrivateKey = null;
}
