// src/crypto/wrappedKeyPassphrase.js
// Passphrase fallback for wrapping/unlocking the E2EE private key.
// Uses libsodium's Argon2id KDF and XSalsa20-Poly1305 secretbox.
// Stores small encrypted blobs in IndexedDB (migrates from localStorage if present).

// The legacy cloud-backup format uses Argon2id, which is available only in
// the sumo build. Keep this module isolated so the rest of messaging can use
// the smaller standard wrapper.
import sodium from 'libsodium-wrappers-sumo';
import { idbGet, idbSet } from './persist.js';

const LSK = {
  BOX:   'e2ee:g2:skpw:box',   // ciphertext (base64)
  NONCE: 'e2ee:g2:skpw:nonce', // base64
  SALT:  'e2ee:g2:skpw:salt'   // base64
};

function toB64(u8) { return sodium.to_base64(u8, sodium.base64_variants.ORIGINAL); }
function fromB64(s) { return sodium.from_base64(s, sodium.base64_variants.ORIGINAL); }

/** One-time migration from localStorage → IndexedDB (best-effort). */
async function migrateFromLocalStorageIfNeeded() {
  const boxLS   = localStorage.getItem(LSK.BOX);
  const nonceLS = localStorage.getItem(LSK.NONCE);
  const saltLS  = localStorage.getItem(LSK.SALT);
  if (boxLS && nonceLS && saltLS) {
    // Write to IDB if not already there
    const boxIDB   = await idbGet(LSK.BOX);
    const nonceIDB = await idbGet(LSK.NONCE);
    const saltIDB  = await idbGet(LSK.SALT);
    if (!boxIDB && !nonceIDB && !saltIDB) {
      await Promise.all([
        idbSet(LSK.BOX, boxLS),
        idbSet(LSK.NONCE, nonceLS),
        idbSet(LSK.SALT,  saltLS)
      ]);
    }
    // Clean up legacy copies
    localStorage.removeItem(LSK.BOX);
    localStorage.removeItem(LSK.NONCE);
    localStorage.removeItem(LSK.SALT);
  }
}

export async function hasPassphraseWrappedPrivateKey() {
  await migrateFromLocalStorageIfNeeded();
  const [box, nonce, salt] = await Promise.all([
    idbGet(LSK.BOX),
    idbGet(LSK.NONCE),
    idbGet(LSK.SALT),
  ]);
  return !!(box && nonce && salt);
}

/** Wrap and persist the raw private key with a user passphrase. */
export async function wrapAndStorePrivateKeyWithPassphrase(rawSk, passphrase) {
  await sodium.ready;

  if (!(rawSk instanceof Uint8Array)) throw new Error('rawSk must be a Uint8Array');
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

  const boxed = sodium.crypto_secretbox_easy(rawSk, nonce, key);

  await Promise.all([
    idbSet(LSK.BOX,   toB64(boxed)),
    idbSet(LSK.NONCE, toB64(nonce)),
    idbSet(LSK.SALT,  toB64(salt)),
  ]);
}

/** Unlock and return the raw private key given the passphrase. */
export async function unlockPrivateKeyWithPassphrase(passphrase) {
  await sodium.ready;
  await migrateFromLocalStorageIfNeeded();

  const [boxB64, nonceB64, saltB64] = await Promise.all([
    idbGet(LSK.BOX),
    idbGet(LSK.NONCE),
    idbGet(LSK.SALT),
  ]);

  if (!boxB64 || !nonceB64 || !saltB64) throw new Error('NO_STORED_KEY');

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

  const rawSk = sodium.crypto_secretbox_open_easy(boxed, nonce, key);
  if (!rawSk) throw new Error('BAD_PASSPHRASE');

  return rawSk;
}
