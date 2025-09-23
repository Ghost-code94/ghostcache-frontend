// High-level encrypt/decrypt helpers with libsodium
import sodium from 'libsodium-wrappers';

export async function encryptForRecipient(plainText, recipientPubKeyB64) {
  await sodium.ready;
  const msg = sodium.from_string(plainText);
  const recipientPk = sodium.from_base64(recipientPubKeyB64, sodium.base64_variants.ORIGINAL);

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
  const nonce = sodium.from_base64(nonceB64, sodium.base64_variants.ORIGINAL);
  const cipher = sodium.from_base64(ciphertextB64, sodium.base64_variants.ORIGINAL);
  const senderEpk = sodium.from_base64(senderEphemeralPubKeyB64, sodium.base64_variants.ORIGINAL);

  const shared = sodium.crypto_box_beforenm(senderEpk, myPrivateKeyRaw);
  const plain = sodium.crypto_box_open_easy_afternm(cipher, nonce, shared);
  return sodium.to_string(plain);
}
