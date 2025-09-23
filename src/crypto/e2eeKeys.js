// Ensures a per-device X25519 keypair exists; wraps private key via WebAuthn PRF
import sodium from 'libsodium-wrappers';
import { wrapAndStorePrivateKey, unlockPrivateKey } from './wrappedKey';
import { apiFetch } from '../utils/api'; // adjust path if your utils live elsewhere

let cachedPrivateKey = null; // Uint8Array kept only in memory

export async function ensureMessagingKey() {
  await sodium.ready;

  // store public key in localStorage (safe), private goes to IndexedDB (wrapped)
  const existingPub = localStorage.getItem('e2ee:pub');
  if (existingPub) return { publicKeyB64: existingPub };

  // create new keypair
  const kp = sodium.crypto_box_keypair();
  const pubB64 = sodium.to_base64(kp.publicKey, sodium.base64_variants.ORIGINAL);

  // wrap & persist the private key via WebAuthn PRF
  await wrapAndStorePrivateKey(kp.privateKey);

  // upload ONLY public key so others can encrypt to us
  await apiFetch('keys', {
    method: 'POST',
    body: { algo: 'x25519-xsalsa20poly1305', publicKey: pubB64 }
  });

  localStorage.setItem('e2ee:pub', pubB64);
  return { publicKeyB64: pubB64 };
}

export async function getUnlockedPrivateKey() {
  if (cachedPrivateKey) return cachedPrivateKey;
  // triggers WebAuthn biometric/PIN
  const raw = await unlockPrivateKey();
  cachedPrivateKey = raw;
  return cachedPrivateKey;
}

export function lockPrivateKey() {
  if (cachedPrivateKey && typeof cachedPrivateKey.fill === 'function') {
    try { cachedPrivateKey.fill(0); } catch (_) {}
  }
  cachedPrivateKey = null;
}
