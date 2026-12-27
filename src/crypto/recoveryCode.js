import { b64u } from './b64';

const encoder = new TextEncoder();
const context = 'ghostcache.e2ee.email-recovery.v1';

export function parseRecoveryCode(code) {
  const match = String(code).trim().match(/^GC1\.([a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12})\.([a-f0-9]{64})$/i);
  if (!match) throw new Error('Paste the complete recovery code from your GhostCache email.');
  return { recoveryId: match[1].toLowerCase(), secret: Uint8Array.from(match[2].match(/../g), (part) => parseInt(part, 16)) };
}

const aad = (envelope) => encoder.encode(JSON.stringify([
  context, envelope.recoveryId, envelope.ownerUserId, envelope.keyId, envelope.pub,
]));

async function key(secret, salt) {
  const input = await crypto.subtle.importKey('raw', secret, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey({ name: 'HKDF', hash: 'SHA-256', salt: b64u.dec(salt), info: encoder.encode(context) },
    input, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']);
}

export async function createEmailRecovery(rawPrivateKey, { ownerUserId, keyId, pub }) {
  const secret = crypto.getRandomValues(new Uint8Array(32));
  const envelope = { version: 1, recoveryId: crypto.randomUUID(), ownerUserId: String(ownerUserId), keyId, pub,
    salt: b64u.enc(crypto.getRandomValues(new Uint8Array(32))), iv: b64u.enc(crypto.getRandomValues(new Uint8Array(12))) };
  try {
    if (rawPrivateKey.length !== 32) throw new Error('Invalid messaging key.');
    envelope.box = b64u.enc(await crypto.subtle.encrypt({ name: 'AES-GCM', iv: b64u.dec(envelope.iv), additionalData: aad(envelope) },
      await key(secret, envelope.salt), rawPrivateKey));
    const code = `GC1.${envelope.recoveryId}.${Array.from(secret, (byte) => byte.toString(16).padStart(2, '0')).join('')}`;
    const roundtrip = await openEmailRecovery(code, envelope, ownerUserId);
    try {
      if (!roundtrip.every((byte, index) => byte === rawPrivateKey[index])) throw new Error('Recovery verification failed.');
    } finally { roundtrip.fill(0); }
    return { code, envelope };
  } finally { secret.fill(0); }
}

export async function openEmailRecovery(code, envelope, ownerUserId) {
  const { recoveryId, secret } = parseRecoveryCode(code);
  try {
    if (envelope.version !== 1 || envelope.recoveryId !== recoveryId || envelope.ownerUserId !== String(ownerUserId) ||
      b64u.dec(envelope.salt).byteLength !== 32 || b64u.dec(envelope.iv).byteLength !== 12 || b64u.dec(envelope.box).byteLength !== 48) {
      throw new Error('This recovery code does not match this account’s backup.');
    }
    return new Uint8Array(await crypto.subtle.decrypt({ name: 'AES-GCM', iv: b64u.dec(envelope.iv), additionalData: aad(envelope) },
      await key(secret, envelope.salt), b64u.dec(envelope.box)));
  } finally { secret.fill(0); }
}
