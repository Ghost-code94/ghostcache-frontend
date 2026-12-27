// Client-only PRF envelope encryption. Nothing in this module uploads secrets.
import { b64u } from './b64';

const encoder = new TextEncoder();
const CONTEXT = 'ghostcache.e2ee.passkey.v1';

function aad(envelope, purpose) {
  return encoder.encode(JSON.stringify([
    CONTEXT, envelope.ownerUserId, envelope.rpId, envelope.credentialId,
    envelope.keyId, envelope.pub, envelope.prfSalt, purpose,
  ]));
}

async function wrappingKey(prf, salt) {
  if (new Uint8Array(prf).byteLength !== 32) throw new Error('Invalid passkey PRF output.');
  const input = await crypto.subtle.importKey('raw', prf, 'HKDF', false, ['deriveKey']);
  return crypto.subtle.deriveKey(
    { name: 'HKDF', hash: 'SHA-256', salt: b64u.dec(salt), info: encoder.encode(`${CONTEXT}.vault-wrap`) },
    input, { name: 'AES-GCM', length: 256 }, false, ['encrypt', 'decrypt']
  );
}

async function encrypt(key, raw, additionalData) {
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const box = await crypto.subtle.encrypt({ name: 'AES-GCM', iv, additionalData }, key, raw);
  return { iv: b64u.enc(iv), box: b64u.enc(box) };
}

async function decrypt(key, value, additionalData) {
  if (!value || b64u.dec(value.iv).byteLength !== 12 || b64u.dec(value.box).byteLength !== 48) {
    throw new Error('Invalid encrypted key envelope.');
  }
  return new Uint8Array(await crypto.subtle.decrypt(
    { name: 'AES-GCM', iv: b64u.dec(value.iv), additionalData }, key, b64u.dec(value.box)
  ));
}

export async function createPasskeyEnvelope(rawPrivateKey, prf, metadata) {
  if (rawPrivateKey.byteLength !== 32) throw new Error('Invalid messaging private key.');
  const envelope = { version: 1, ...metadata, ownerUserId: String(metadata.ownerUserId) };
  const vaultBytes = crypto.getRandomValues(new Uint8Array(32));
  try {
    const vault = await crypto.subtle.importKey('raw', vaultBytes, 'AES-GCM', false, ['encrypt']);
    envelope.privateKey = await encrypt(vault, rawPrivateKey, aad(envelope, 'private-key'));
    envelope.wrappedVaultKey = await encrypt(await wrappingKey(prf, envelope.prfSalt), vaultBytes, aad(envelope, 'vault-key'));
    return envelope;
  } finally {
    vaultBytes.fill(0);
  }
}

export async function openPasskeyEnvelope(envelope, prf, { ownerUserId, credentialId, rpId, prfSalt }) {
  if (!envelope || envelope.version !== 1 || envelope.ownerUserId !== String(ownerUserId) ||
      envelope.credentialId !== credentialId || envelope.rpId !== rpId || envelope.prfSalt !== prfSalt ||
      typeof envelope.keyId !== 'string' || typeof envelope.pub !== 'string') {
    throw new Error('This encrypted key envelope does not belong to this account and passkey.');
  }
  const vaultBytes = await decrypt(await wrappingKey(prf, envelope.prfSalt), envelope.wrappedVaultKey, aad(envelope, 'vault-key'));
  try {
    const vault = await crypto.subtle.importKey('raw', vaultBytes, 'AES-GCM', false, ['decrypt']);
    return await decrypt(vault, envelope.privateKey, aad(envelope, 'private-key'));
  } finally {
    vaultBytes.fill(0);
  }
}
