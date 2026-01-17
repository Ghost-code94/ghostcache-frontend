// High-level encrypt/decrypt helpers with libsodium
import * as sodium from 'libsodium-wrappers/dist/modules/libsodium-wrappers.js';


function fromB64Any(s) {
  if (!s) throw new Error('b64: empty');
  try { return sodium.from_base64(s, sodium.base64_variants.ORIGINAL); } catch {}
  try { return sodium.from_base64(s, sodium.base64_variants.URLSAFE_NO_PADDING); } catch {}
  try { return sodium.from_base64(s, sodium.base64_variants.URLSAFE); } catch {}
  // last resort: normalize to std with padding
  let t = s.replace(/-/g, '+').replace(/_/g, '/');
  const pad = t.length % 4;
  if (pad === 2) t += '==';
  else if (pad === 3) t += '=';
  return sodium.from_base64(t, sodium.base64_variants.ORIGINAL);
}

export async function encryptForRecipient(plainText, recipientPubKeyB64) {
  await sodium.ready;
  const msg = sodium.from_string(plainText);
  const recipientPk = fromB64Any(recipientPubKeyB64);

  if (recipientPk.length !== sodium.crypto_box_PUBLICKEYBYTES) {
    throw new Error('Invalid recipient public key length');
  }

  // ephemeral sender keypair for forward secrecy
  const eph = sodium.crypto_box_keypair();
  const nonce = sodium.randombytes_buf(sodium.crypto_box_NONCEBYTES);

  const shared = sodium.crypto_box_beforenm(recipientPk, eph.privateKey);
  const cipher = sodium.crypto_box_easy_afternm(msg, nonce, shared);

  return {
    algo: 'x25519-xsalsa20poly1305',
    nonce: sodium.to_base64(nonce, sodium.base64_variants.ORIGINAL),
    ciphertext: sodium.to_base64(cipher, sodium.base64_variants.ORIGINAL),
    senderEphemeralPubKey: sodium.to_base64(eph.publicKey, sodium.base64_variants.ORIGINAL)
  };
}

export async function decryptFromSender({ ciphertextB64, nonceB64, senderEphemeralPubKeyB64, myPrivateKeyRaw }) {
  await sodium.ready;
  const nonce = fromB64Any(nonceB64);
  const cipher = fromB64Any(ciphertextB64);
  const senderEpk = fromB64Any(senderEphemeralPubKeyB64);

  if (nonce.length !== sodium.crypto_box_NONCEBYTES) throw new Error('Invalid nonce');
  if (senderEpk.length !== sodium.crypto_box_PUBLICKEYBYTES) throw new Error('Invalid sender ephemeral key');
  if (!(myPrivateKeyRaw instanceof Uint8Array) || myPrivateKeyRaw.length !== sodium.crypto_box_SECRETKEYBYTES) {
    throw new Error('Invalid private key');
  }

  const shared = sodium.crypto_box_beforenm(senderEpk, myPrivateKeyRaw);
  const plain = sodium.crypto_box_open_easy_afternm(cipher, nonce, shared);
  return sodium.to_string(plain);
}