// src/crypto/wrappedKeyPassphrase.js
// Passphrase fallback for wrapping/unlocking the E2EE private key.
// Uses libsodium's Argon2id KDF and XSalsa20-Poly1305 secretbox.
// Stores small encrypted blobs in localStorage (safe since ciphertext-only).

import sodium from 'libsodium-wrappers';

const LSK = {
  BOX:  'e2ee:skpw:box',   // ciphertext (base64)
  NONCE:'e2ee:skpw:nonce',  // base64
  SALT: 'e2ee:skpw:salt'    // base64
};

// Helper: small base64 utils via libsodium (keeps your stack consistent)
function toB64(u8) { return sodium.to_base64(u8, sodium.base64_variants.ORIGINAL); }
function fromB64(s) { return sodium.from_base64(s, sodium.base64_variants.ORIGINAL); }

export async function hasPassphraseWrappedPrivateKey() {
  const box = localStorage.getItem(LSK.BOX);
  const nonce = localStorage.getItem(LSK.NONCE);
  const salt = localStorage.getItem(LSK.SALT);
  return !!(box && nonce && salt);
}

/** Wrap and persist the raw private key with a user passphrase. */
export async function wrapAndStorePrivateKeyWithPassphrase(rawSk, passphrase) {
  await sodium.ready;

  if (!(rawSk instanceof Uint8Array)) {
    throw new Error('rawSk must be a Uint8Array');
  }
  if (!passphrase || typeof passphrase !== 'string' || passphrase.length < 6) {
    throw new Error('Passphrase must be at least 6 characters');
  }

  const salt  = crypto.getRandomValues(new Uint8Array(16));
  const nonce = crypto.getRandomValues(new Uint8Array(sodium.crypto_secretbox_NONCEBYTES));

  // Derive a 32-byte key with Argon2id (interactive limits for UX)
  const key = sodium.crypto_pwhash(
    32,
    passphrase,
    salt,
    sodium.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_ALG_ARGON2ID13
  );

  const boxed = sodium.crypto_secretbox(rawSk, nonce, key);

  localStorage.setItem(LSK.BOX,   toB64(boxed));
  localStorage.setItem(LSK.NONCE, toB64(nonce));
  localStorage.setItem(LSK.SALT,  toB64(salt));
}

/** Unlock and return the raw private key given the passphrase. */
export async function unlockPrivateKeyWithPassphrase(passphrase) {
  await sodium.ready;

  const boxB64   = localStorage.getItem(LSK.BOX);
  const nonceB64 = localStorage.getItem(LSK.NONCE);
  const saltB64  = localStorage.getItem(LSK.SALT);

  if (!boxB64 || !nonceB64 || !saltB64) {
    throw new Error('NO_STORED_KEY');
  }

  const boxed = fromB64(boxB64);
  const nonce = fromB64(nonceB64);
  const salt  = fromB64(saltB64);

  const key = sodium.crypto_pwhash(
    32,
    passphrase,
    salt,
    sodium.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    sodium.crypto_pwhash_ALG_ARGON2ID13
  );

  const rawSk = sodium.crypto_secretbox_open(boxed, nonce, key);
  if (!rawSk) throw new Error('BAD_PASSPHRASE');

  return rawSk;
}
