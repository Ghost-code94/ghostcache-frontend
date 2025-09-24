// wrappedKey.js
import { hkdfSha256 } from './hkdf';
import { idbGet, idbPut } from './idb';
import { b64u } from './b64';
import { derivePrf } from './passkeyPrf';

// Persist the encrypted private key locally (IndexedDB)
export async function wrapAndStorePrivateKey(privateKeyRawUint8) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const salt = crypto.getRandomValues(new Uint8Array(16));

  // 1) device-gated secret via WebAuthn PRF
  const prf = await derivePrf({ autoEnroll: true });

  // 2) derive KEK
  const kek = await hkdfSha256(prf.first, salt.buffer, 'ghostcache:e2ee-kek', 32);

  // 3) encrypt the private key bytes
  const ctBuf = await crypto.subtle.encrypt({ name: 'AES-GCM', iv }, kek, privateKeyRawUint8);

  const blob = {
    v: 1,
    algo: 'x25519',
    iv: b64u.enc(iv),
    salt: b64u.enc(salt),
    ct: b64u.enc(ctBuf)
  };
  await idbPut('wrapped-key:primary', blob);
}

export async function unlockPrivateKey() {
  const blob = await idbGet('wrapped-key:primary');
  if (!blob) throw new Error('No wrapped key on this device');

  const iv = new Uint8Array(b64u.dec(blob.iv));
  const salt = new Uint8Array(b64u.dec(blob.salt));
  const ct = b64u.dec(blob.ct);

  const prf = await derivePrf({ autoEnroll: true });
  const kek = await hkdfSha256(prf.first, salt.buffer, 'ghostcache:e2ee-kek', 32);

  const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, kek, ct);
  return new Uint8Array(plain); // raw private key bytes
}

/** ✅ Exists-check that does NOT prompt WebAuthn. */
export async function hasWrappedPrivateKey() {
  try {
    const blob = await idbGet('wrapped-key:primary');
    return !!(blob && blob.v === 1 && typeof blob.ct === 'string' && blob.iv && blob.salt);
  } catch {
    return false;
  }
}
