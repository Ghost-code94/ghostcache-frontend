// Account-bound E2EE key management with passphrase and optional passkey unlock.
//
// Local state is account-bound and kept in IndexedDB. New keys use WebCrypto
// PBKDF2 + AES-GCM. Legacy cloud backups that used libsodium Argon2id remain
// readable through wrappedKeyPassphrase.js.

import sodium from 'libsodium-wrappers';

import { idbDel, idbGet, idbSet, idbWriteGuarded, requestPersistentQuota } from './persist.js';
import { apiFetch } from '../utils/api';
import { enrollE2eePasskey, unlockE2eePasskey, removeE2eePasskey, listE2eePasskeys, emailE2eeRecovery } from './passkeyPrf';
import { createEmailRecovery, openEmailRecovery, parseRecoveryCode } from './recoveryCode';
import { fetchActiveMessagingKey } from './e2eeMessaging';

const KEY_ALGO = 'x25519-xsalsa20poly1305';
const IDB_PUB = 'e2ee:pub';
const E2EE_OWNER_KEY = 'e2ee:ownerUserId';
const STORAGE_OWNER_KEY = 'gc:storageOwner:v1';
const PASSKEY_METADATA = 'e2ee:passkey:v1';
const RECOVERY_METADATA = 'e2ee:email-recovery:v1';

const SODIUM_KEYS = {
  BOX: 'e2ee:skpw:box',
  NONCE: 'e2ee:skpw:nonce',
  SALT: 'e2ee:skpw:salt',
};

const WEBCRYPTO_KEYS = {
  BOX: 'e2ee:skpw2:box',
  IV: 'e2ee:skpw2:iv',
  SALT: 'e2ee:skpw2:salt',
  ITER: 'e2ee:skpw2:iter',
};

const MATERIAL_KEYS = [
  IDB_PUB,
  PASSKEY_METADATA,
  RECOVERY_METADATA,
  SODIUM_KEYS.BOX,
  SODIUM_KEYS.NONCE,
  SODIUM_KEYS.SALT,
  WEBCRYPTO_KEYS.BOX,
  WEBCRYPTO_KEYS.IV,
  WEBCRYPTO_KEYS.SALT,
  WEBCRYPTO_KEYS.ITER,
];

const te = new TextEncoder();
let cachedPrivateKey = null;
let cachedPrivateKeyId = null;
let cachedOwnerUserId = null;
let keyOperationEpoch = 0;

function passkeyOperationGuard(user) {
  const owner = normalizeUserId(user);
  const epoch = keyOperationEpoch;
  const assertCurrent = () => {
    if (!owner || localStorageGet(STORAGE_OWNER_KEY) !== owner || keyOperationEpoch !== epoch) {
      throw e2eeError('KEY_OPERATION_CANCELLED', 'The account or E2EE lock state changed. Retry from the signed-in account.');
    }
  };
  assertCurrent();
  return assertCurrent;
}

function e2eeError(code, message, cause) {
  const error = new Error(message);
  error.code = code;
  if (cause) error.cause = cause;
  return error;
}

function normalizeUserId(userOrId) {
  const value = typeof userOrId === 'object' && userOrId !== null
    ? userOrId.id
    : userOrId;
  if (value == null || String(value).trim() === '') return null;
  return String(value).trim();
}

function localStorageGet(key) {
  try {
    const value = localStorage.getItem(key);
    return value && String(value).trim() ? String(value).trim() : null;
  } catch {
    return null;
  }
}

function localStorageSet(key, value) {
  try {
    if (value == null || String(value).trim() === '') localStorage.removeItem(key);
    else localStorage.setItem(key, String(value));
  } catch {
    // best-effort; IndexedDB material remains encrypted
  }
}

const getOwnerUserId = () => localStorageGet(E2EE_OWNER_KEY);
const setOwnerUserId = (userId) => localStorageSet(E2EE_OWNER_KEY, userId);

function toB64(bytes) {
  return btoa(String.fromCharCode(...bytes));
}

function fromB64Any(value) {
  if (typeof value !== 'string' || !value.trim()) {
    throw e2eeError('INVALID_KEY_MATERIAL', 'Key material contains an empty base64 value.');
  }
  const input = value.trim();
  try { return sodium.from_base64(input, sodium.base64_variants.ORIGINAL); } catch {}
  try { return sodium.from_base64(input, sodium.base64_variants.URLSAFE_NO_PADDING); } catch {}
  try { return sodium.from_base64(input, sodium.base64_variants.URLSAFE); } catch {}

  let normalized = input.replace(/-/g, '+').replace(/_/g, '/');
  const remainder = normalized.length % 4;
  if (remainder === 2) normalized += '==';
  else if (remainder === 3) normalized += '=';
  try {
    return sodium.from_base64(normalized, sodium.base64_variants.ORIGINAL);
  } catch (cause) {
    throw e2eeError('INVALID_KEY_MATERIAL', 'Key material contains invalid base64.', cause);
  }
}

async function keyIdForPublicKey(publicKeyB64) {
  await sodium.ready;
  const publicKey = fromB64Any(publicKeyB64);
  if (publicKey.length !== sodium.crypto_box_PUBLICKEYBYTES) {
    throw e2eeError('INVALID_PUBLIC_KEY', 'The stored E2EE public key is invalid.');
  }
  const digest = await crypto.subtle.digest('SHA-256', publicKey);
  return toB64(new Uint8Array(digest));
}

async function validatePrivateKey(rawPrivateKey, publicKeyB64) {
  await sodium.ready;
  if (!(rawPrivateKey instanceof Uint8Array) ||
      rawPrivateKey.length !== sodium.crypto_box_SECRETKEYBYTES) {
    throw e2eeError('INVALID_PRIVATE_KEY', 'The restored E2EE private key is invalid.');
  }

  const expectedPublicKey = fromB64Any(publicKeyB64);
  if (expectedPublicKey.length !== sodium.crypto_box_PUBLICKEYBYTES) {
    throw e2eeError('INVALID_PUBLIC_KEY', 'The restored E2EE public key is invalid.');
  }
  const derivedPublicKey = sodium.crypto_scalarmult_base(rawPrivateKey);
  if (!sodium.memcmp(derivedPublicKey, expectedPublicKey)) {
    throw e2eeError(
      'KEY_MATERIAL_MISMATCH',
      'This encrypted private key does not match the public key in the backup.'
    );
  }
}

async function readMaterial() {
  const values = await Promise.all(MATERIAL_KEYS.map((key) => idbGet(key)));
  return Object.fromEntries(MATERIAL_KEYS.map((key, index) => [key, values[index] ?? null]));
}

async function replaceMaterial(material) {
  await Promise.all(MATERIAL_KEYS.map((key) => idbDel(key).catch(() => {})));
  await Promise.all(
    MATERIAL_KEYS
      .filter((key) => material?.[key] != null && material[key] !== '')
      .map((key) => idbSet(key, material[key]))
  );
}

async function captureLocalSnapshot() {
  return {
    material: await readMaterial(),
    ownerUserId: getOwnerUserId(),
  };
}

async function restoreLocalSnapshot(snapshot) {
  lockPrivateKey();
  await replaceMaterial(snapshot?.material || {});
  setOwnerUserId(snapshot?.ownerUserId || null);
}

function hasCompleteSodiumMaterial(material) {
  return !!(
    material?.[SODIUM_KEYS.BOX] &&
    material?.[SODIUM_KEYS.NONCE] &&
    material?.[SODIUM_KEYS.SALT]
  );
}

function hasCompleteWebCryptoMaterial(material) {
  return !!(
    material?.[WEBCRYPTO_KEYS.BOX] &&
    material?.[WEBCRYPTO_KEYS.IV] &&
    material?.[WEBCRYPTO_KEYS.SALT] &&
    material?.[WEBCRYPTO_KEYS.ITER]
  );
}

function hasAnyMaterial(material) {
  return MATERIAL_KEYS.some((key) => material?.[key] != null && material[key] !== '');
}

/** One-time migration from legacy localStorage entries to IndexedDB. */
async function migrateLocalStorageToIDB() {
  const entries = [
    IDB_PUB,
    SODIUM_KEYS.BOX,
    SODIUM_KEYS.NONCE,
    SODIUM_KEYS.SALT,
    WEBCRYPTO_KEYS.BOX,
    WEBCRYPTO_KEYS.IV,
    WEBCRYPTO_KEYS.SALT,
    WEBCRYPTO_KEYS.ITER,
  ];

  for (const key of entries) {
    let localValue = null;
    try { localValue = localStorage.getItem(key); } catch {}
    if (localValue && !(await idbGet(key))) {
      await idbSet(key, localValue);
    }
    try { localStorage.removeItem(key); } catch {}
  }
}

export async function initKeyStorage() {
  requestPersistentQuota().catch(() => {});
  await migrateLocalStorageToIDB().catch(() => {});
}

async function wrapAndStorePrivateKeyWithPassphrase_WebCrypto(rawPrivateKey, passphrase, assertCurrent) {
  if (!(rawPrivateKey instanceof Uint8Array)) {
    throw e2eeError('INVALID_PRIVATE_KEY', 'rawPrivateKey must be a Uint8Array.');
  }
  if (typeof passphrase !== 'string' || passphrase.length < 6) {
    throw e2eeError('PASSPHRASE_TOO_SHORT', 'Passphrase must be at least 6 characters.');
  }

  const salt = crypto.getRandomValues(new Uint8Array(16));
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const iterations = 310000;
  const baseKey = await crypto.subtle.importKey(
    'raw',
    te.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
  const encrypted = await crypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    rawPrivateKey
  );

  await idbWriteGuarded({
    [WEBCRYPTO_KEYS.BOX]: toB64(new Uint8Array(encrypted)),
    [WEBCRYPTO_KEYS.IV]: toB64(iv),
    [WEBCRYPTO_KEYS.SALT]: toB64(salt),
    [WEBCRYPTO_KEYS.ITER]: String(iterations),
  }, assertCurrent);
}

async function unlockPrivateKeyWithPassphrase_WebCrypto(passphrase) {
  const material = await readMaterial();
  if (!hasCompleteWebCryptoMaterial(material)) {
    throw e2eeError('NO_STORED_KEY', 'No WebCrypto E2EE key is stored on this device.');
  }

  const box = fromB64Any(material[WEBCRYPTO_KEYS.BOX]);
  const iv = fromB64Any(material[WEBCRYPTO_KEYS.IV]);
  const salt = fromB64Any(material[WEBCRYPTO_KEYS.SALT]);
  const iterations = Number.parseInt(material[WEBCRYPTO_KEYS.ITER], 10);
  if (box.length !== 48 || iv.length !== 12 || salt.length !== 16 ||
      !Number.isInteger(iterations) || iterations < 100000 || iterations > 2000000) {
    throw e2eeError('INVALID_KEY_MATERIAL', 'The stored WebCrypto E2EE key is malformed.');
  }

  const baseKey = await crypto.subtle.importKey(
    'raw',
    te.encode(passphrase),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await crypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );

  try {
    const plain = await crypto.subtle.decrypt({ name: 'AES-GCM', iv }, aesKey, box);
    return new Uint8Array(plain);
  } catch (cause) {
    throw e2eeError('BAD_PASSPHRASE', 'The E2EE passphrase is incorrect.', cause);
  }
}

async function unlockPrivateKeyWithPassphrase_Sodium(passphrase) {
  // Legacy Argon2id support is intentionally loaded only when a legacy backup
  // is present so the large sumo bundle is not on the normal inbox path.
  const legacy = await import('./wrappedKeyPassphrase.js');
  return legacy.unlockPrivateKeyWithPassphrase(passphrase);
}

let customPassphrasePrompt = null;
export function registerPassphrasePrompt(fn) {
  customPassphrasePrompt = fn;
}

async function promptForPassphrase({ confirmNew }) {
  if (customPassphrasePrompt) {
    const passphrase = await customPassphrasePrompt({ confirmNew });
    if (!passphrase) throw e2eeError('PASSCODE_CANCELLED', 'E2EE key setup was cancelled.');
    return passphrase;
  }

  const first = window.prompt(
    confirmNew
      ? 'Create an E2EE passphrase (remember this!)'
      : 'Enter your E2EE passphrase'
  );
  if (!first) throw e2eeError('PASSCODE_CANCELLED', 'E2EE key setup was cancelled.');
  if (!confirmNew) return first;

  const confirmation = window.prompt('Confirm your E2EE passphrase');
  if (first !== confirmation) {
    throw e2eeError('PASSCODE_MISMATCH', 'The E2EE passphrases did not match.');
  }
  return first;
}

async function publishPublicKeyAndVerify(publicKeyB64, user) {
  const userId = normalizeUserId(user);
  if (!userId) throw e2eeError('NO_KEY_OWNER', 'Sign in before activating an E2EE key.');

  const keyId = await keyIdForPublicKey(publicKeyB64);
  const registration = await apiFetch('keys', {
    method: 'POST',
    body: {
      algo: KEY_ALGO,
      publicKey: publicKeyB64,
      keyId,
    },
  });
  const registeredKeyId = registration?.data?.keyId || registration?.keyId;
  if (registeredKeyId && registeredKeyId !== keyId) {
    throw e2eeError(
      'KEY_ACTIVATION_MISMATCH',
      'The server activated a different E2EE key. Please retry the restore.'
    );
  }
  return { keyId, publicKeyB64 };
}

function safelyClaimLegacyOwner(currentUserId, material) {
  const owner = getOwnerUserId();
  if (owner || !currentUserId || !hasAnyMaterial(material)) return owner;

  // AuthContext owns this marker and purges account-scoped storage whenever it
  // changes. It is therefore safe to bind legacy unowned key material only
  // when the established storage owner matches the current account.
  if (localStorageGet(STORAGE_OWNER_KEY) === currentUserId) {
    setOwnerUserId(currentUserId);
    return currentUserId;
  }
  return null;
}

export async function getLocalMessagingKeyStatus(user) {
  await sodium.ready;
  await migrateLocalStorageToIDB();

  const currentUserId = normalizeUserId(user);
  const material = await readMaterial();
  const ownerUserId = safelyClaimLegacyOwner(currentUserId, material);
  const hasSodiumPrivateKey = hasCompleteSodiumMaterial(material);
  const hasWebCryptoPrivateKey = hasCompleteWebCryptoMaterial(material);
  const publicKeyB64 = material[IDB_PUB] || null;
  let localKeyId = null;
  let publicKeyValid = false;

  if (publicKeyB64) {
    try {
      localKeyId = await keyIdForPublicKey(publicKeyB64);
      publicKeyValid = true;
    } catch {
      publicKeyValid = false;
    }
  }

  const ownerMatches = !currentUserId || ownerUserId === currentUserId;
  const passkey = material[PASSKEY_METADATA];
  const hasPasskeyPrivateKey = !!(passkey?.credentialId && passkey.keyId === localKeyId && passkey.ownerUserId === ownerUserId);
  const recovery = material[RECOVERY_METADATA];
  const hasRecoveryPrivateKey = !!(recovery?.recoveryId && recovery.keyId === localKeyId && recovery.ownerUserId === ownerUserId);
  const hasPrivateKey = hasSodiumPrivateKey || hasWebCryptoPrivateKey || hasPasskeyPrivateKey || hasRecoveryPrivateKey;
  const localReady = publicKeyValid && hasPrivateKey && ownerMatches;
  return {
    currentUserId,
    ownerUserId,
    ownerMatches,
    publicKeyB64,
    publicKeyValid,
    localKeyId,
    hasSodiumPrivateKey,
    hasWebCryptoPrivateKey,
    hasPasskeyPrivateKey,
    hasRecoveryPrivateKey,
    hasPrivateKey,
    hasAnyMaterial: hasAnyMaterial(material),
    localReady,
  };
}

function cachePrivateKey(rawPrivateKey, keyId, ownerUserId) {
  lockPrivateKey();
  cachedPrivateKey = new Uint8Array(rawPrivateKey);
  cachedPrivateKeyId = keyId;
  cachedOwnerUserId = ownerUserId;
  return cachedPrivateKey;
}

/** Unlock and verify the account-bound local private key with one prompt. */
export async function getUnlockedPrivateKey(user, { method = 'auto' } = {}) {
  const status = await getLocalMessagingKeyStatus(user);
  if (!status.hasPrivateKey || !status.publicKeyB64) {
    throw e2eeError(
      'NO_STORED_KEY',
      'No complete E2EE key is stored on this device. Unlock with a messaging passkey or import your recovery file or cloud backup.'
    );
  }
  if (!status.ownerMatches) {
    throw e2eeError(
      'KEY_OWNER_MISMATCH',
      'The local E2EE key belongs to a different account.'
    );
  }

  if (
    method === 'auto' && cachedPrivateKey &&
    cachedPrivateKeyId === status.localKeyId &&
    cachedOwnerUserId === status.ownerUserId
  ) {
    await validatePrivateKey(cachedPrivateKey, status.publicKeyB64);
    return cachedPrivateKey;
  }

  lockPrivateKey();
  if (method !== 'passphrase' && status.hasPasskeyPrivateKey) {
    const passkey = await idbGet(PASSKEY_METADATA);
    return unlockMessagingKeyWithPasskey(user, passkey.credentialId);
  }
  if (!status.hasSodiumPrivateKey && !status.hasWebCryptoPrivateKey) {
    throw e2eeError('NO_PASSPHRASE_KEY', 'Unlock your messaging passkey or use Recover with email code in Messaging passkeys.');
  }
  const unlockEpoch = keyOperationEpoch;
  const passphrase = await promptForPassphrase({ confirmNew: false });
  const candidates = [];

  if (status.hasSodiumPrivateKey) {
    candidates.push(async () => unlockPrivateKeyWithPassphrase_Sodium(passphrase));
  }
  if (status.hasWebCryptoPrivateKey) {
    candidates.push(async () => unlockPrivateKeyWithPassphrase_WebCrypto(passphrase));
  }

  let sawKeyMismatch = false;
  let lastFailure = null;
  for (const unlock of candidates) {
    try {
      const rawPrivateKey = await unlock();
      try {
        await validatePrivateKey(rawPrivateKey, status.publicKeyB64);
        if (keyOperationEpoch !== unlockEpoch) throw e2eeError('KEY_OPERATION_CANCELLED', 'The E2EE lock state changed; retry unlock.');
        return cachePrivateKey(rawPrivateKey, status.localKeyId, status.ownerUserId);
      } finally { rawPrivateKey.fill(0); }
    } catch (failure) {
      if (failure?.code === 'KEY_OPERATION_CANCELLED') throw failure;
      lastFailure = failure;
      if (failure?.code === 'KEY_MATERIAL_MISMATCH') sawKeyMismatch = true;
    }
  }

  if (sawKeyMismatch) {
    throw e2eeError(
      'KEY_MATERIAL_MISMATCH',
      'The encrypted private key does not match the public key in local storage.',
      lastFailure
    );
  }
  throw e2eeError('BAD_PASSPHRASE', 'The E2EE passphrase is incorrect.', lastFailure);
}

/** First-time setup and legacy migration share one path; existing keys never rotate. */
export async function setupMessagingPasskey(user, name = 'My messaging passkey') {
  await sodium.ready;
  const capabilities = await listE2eePasskeys();
  if (!capabilities.passkeyFirstEnabled) throw new Error('Passkey setup is being updated. Please try again shortly.');
  let local = await getLocalMessagingKeyStatus(user);
  if (local.hasAnyMaterial && !local.ownerMatches) throw new Error('Sign in to the account that owns this messaging key.');
  let active;
  try { active = await fetchActiveMessagingKey(user.id); }
  catch (error) { if (error.status !== 404) throw error; }
  if (active && local.localKeyId && active.keyId !== local.localKeyId) {
    throw new Error('This device has a different messaging key. Recover the active key before setting up a passkey.');
  }
  if (active && !local.localReady) {
    const available = capabilities.credentials.find((item) => item.keyId === active.keyId);
    if (!available) throw new Error('Your messaging key already exists. Recover with your email code or import your previous backup first.');
    await unlockMessagingKeyWithPasskey(user, available.credentialId);
    local = await getLocalMessagingKeyStatus(user);
  }
  if (!local.localReady && local.hasAnyMaterial) throw new Error('Recover your existing messaging key before continuing.');
  const pair = local.localReady ? null : sodium.crypto_box_keypair();
  const raw = pair ? pair.privateKey : new Uint8Array(await getUnlockedPrivateKey(user));
  try {
    const assertCurrent = passkeyOperationGuard(user);
    const pub = pair ? toB64(pair.publicKey) : local.publicKeyB64;
    const keyId = await keyIdForPublicKey(pub);
    const recovery = capabilities.recoveryAvailable ? undefined : await createEmailRecovery(raw, { ownerUserId: user.id, keyId, pub });
    assertCurrent();
    const result = await enrollE2eePasskey({ userId: user.id, keyId, pub, rawPrivateKey: raw, name, recovery, assertCurrent });
    assertCurrent();
    await idbWriteGuarded({ [IDB_PUB]: pub, [PASSKEY_METADATA]: result }, assertCurrent);
    assertCurrent();
    setOwnerUserId(normalizeUserId(user));
    cachePrivateKey(raw, keyId, normalizeUserId(user));
    return { ...result, recoveryAvailable: capabilities.recoveryAvailable || result.recoveryEmailSent, created: !!pair };
  } finally { raw.fill(0); }
}

export async function emailMessagingRecovery(user, credentialId) {
  const raw = new Uint8Array(await unlockMessagingKeyWithPasskey(user, credentialId));
  try {
    const assertCurrent = passkeyOperationGuard(user);
    const local = await getLocalMessagingKeyStatus(user);
    const recovery = await createEmailRecovery(raw, { ownerUserId: user.id, keyId: local.localKeyId, pub: local.publicKeyB64 });
    assertCurrent();
    const result = await emailE2eeRecovery(credentialId, recovery, assertCurrent);
    if (!result.recoveryEmailSent) throw new Error('Your passkey still works, but the email could not be sent. Please wait five minutes and retry.');
    return result;
  } finally { raw.fill(0); }
}

export async function recoverMessagingKeyWithCode(user, code) {
  const assertCurrent = passkeyOperationGuard(user);
  const parsed = parseRecoveryCode(code);
  parsed.secret.fill(0);
  const envelope = await apiFetch(`e2ee/passkeys/recovery/${parsed.recoveryId}`);
  assertCurrent();
  const raw = await openEmailRecovery(code, envelope, user.id);
  try {
    await validatePrivateKey(raw, envelope.pub);
    if (await keyIdForPublicKey(envelope.pub) !== envelope.keyId) throw new Error('Recovery key fingerprint mismatch.');
    const local = await getLocalMessagingKeyStatus(user);
    if (local.hasAnyMaterial && (!local.ownerMatches || (local.localKeyId && local.localKeyId !== envelope.keyId))) {
      throw new Error('A different messaging key is on this device. Keep its backup before restoring another key.');
    }
    // Recovery is read-only on the server; it cannot activate an old identity.
    assertCurrent();
    await idbWriteGuarded({ [IDB_PUB]: envelope.pub, [PASSKEY_METADATA]: null, [RECOVERY_METADATA]: envelope }, assertCurrent);
    assertCurrent();
    setOwnerUserId(normalizeUserId(user));
    cachePrivateKey(raw, envelope.keyId, normalizeUserId(user));
    return { keyId: envelope.keyId };
  } finally { raw.fill(0); }
}

/** Enroll against the existing receive key. Never publish or rotate a key here. */
export async function enrollMessagingPasskey(user, name) {
  const raw = new Uint8Array(await getUnlockedPrivateKey(user));
  try {
    const assertCurrent = passkeyOperationGuard(user);
    const status = await getLocalMessagingKeyStatus(user);
    assertCurrent();
    const metadata = await enrollE2eePasskey({
      userId: status.currentUserId, keyId: status.localKeyId, pub: status.publicKeyB64,
      rawPrivateKey: raw, name, assertCurrent,
    });
    assertCurrent();
    await idbWriteGuarded({ [PASSKEY_METADATA]: metadata }, assertCurrent);
    assertCurrent();
    return metadata;
  } finally { raw.fill(0); }
}

/** Restore only the client key; no messaging-key activation or login issuance. */
export async function unlockMessagingKeyWithPasskey(user, credentialId) {
  const assertCurrent = passkeyOperationGuard(user);
  const status = await getLocalMessagingKeyStatus(user);
  const { rawPrivateKey, envelope } = await unlockE2eePasskey(credentialId, normalizeUserId(user), assertCurrent);
  try {
    assertCurrent();
    await validatePrivateKey(rawPrivateKey, envelope.pub);
    if (await keyIdForPublicKey(envelope.pub) !== envelope.keyId) throw e2eeError('KEY_MATERIAL_MISMATCH', 'Passkey key fingerprint mismatch.');
    // Do not silently destroy a different locally-held key or its recovery method.
    if (status.hasAnyMaterial && (!status.ownerMatches || (status.localKeyId && status.localKeyId !== envelope.keyId))) {
      throw e2eeError('KEY_MATERIAL_MISMATCH', 'A different messaging key is stored locally. Keep its recovery file before switching keys.');
    }
    assertCurrent();
    await idbWriteGuarded({
      [IDB_PUB]: envelope.pub,
      [PASSKEY_METADATA]: { credentialId, keyId: envelope.keyId, ownerUserId: envelope.ownerUserId },
    }, assertCurrent);
    assertCurrent();
    setOwnerUserId(envelope.ownerUserId);
    return cachePrivateKey(rawPrivateKey, envelope.keyId, envelope.ownerUserId);
  } finally { rawPrivateKey.fill(0); }
}

export async function removeMessagingPasskey(user, credentialId, authorizingCredentialId = credentialId) {
  const assertCurrent = passkeyOperationGuard(user);
  await removeE2eePasskey(credentialId, assertCurrent, authorizingCredentialId);
  assertCurrent();
  const local = await idbGet(PASSKEY_METADATA);
  if (local?.credentialId === credentialId) await idbWriteGuarded({ [PASSKEY_METADATA]: null }, assertCurrent);
  lockPrivateKey();
}

/**
 * Explicitly create or reactivate this device's receive key.
 * Sending does not call this function: messages use an ephemeral sender key
 * and must never trigger an unrelated receive-key rotation prompt.
 */
export async function ensureMessagingKey(user) {
  await sodium.ready;
  const currentUserId = normalizeUserId(user);
  if (!currentUserId) throw e2eeError('NO_KEY_OWNER', 'Sign in before enabling E2EE.');

  const existing = await getLocalMessagingKeyStatus(user);
  if (existing.hasAnyMaterial && !existing.ownerMatches) {
    throw e2eeError(
      'KEY_OWNER_MISMATCH',
      'The local E2EE key belongs to another account and was not overwritten.'
    );
  }
  if (existing.localReady) {
    await getUnlockedPrivateKey(user);
    const activated = await publishPublicKeyAndVerify(existing.publicKeyB64, user);
    return {
      publicKeyB64: existing.publicKeyB64,
      keyId: activated.keyId,
      created: false,
    };
  }
  if (existing.hasAnyMaterial) {
    throw e2eeError(
      'INCOMPLETE_LOCAL_KEY',
      'Local E2EE key material is incomplete. Restore the cloud backup before replacing it.'
    );
  }

  return generateAndActivateMessagingKey(user, currentUserId, false);
}

/**
 * Deliberately replace the current receive key. This is destructive for
 * messages encrypted to the previous key and is therefore kept separate from
 * ensureMessagingKey(), which never rotates a healthy local identity.
 */
export async function replaceMessagingKey(user) {
  await sodium.ready;
  const currentUserId = normalizeUserId(user);
  if (!currentUserId) throw e2eeError('NO_KEY_OWNER', 'Sign in before replacing E2EE keys.');

  const existing = await getLocalMessagingKeyStatus(user);
  if (existing.hasAnyMaterial && !existing.ownerMatches) {
    throw e2eeError(
      'KEY_OWNER_MISMATCH',
      'The local E2EE key belongs to another account and was not overwritten.'
    );
  }

  return generateAndActivateMessagingKey(
    user,
    currentUserId,
    existing.hasAnyMaterial
  );
}

async function generateAndActivateMessagingKey(user, currentUserId, replacingExisting) {
  const passphrase = await promptForPassphrase({ confirmNew: true });
  const keyPair = sodium.crypto_box_keypair();
  const publicKeyB64 = sodium.to_base64(
    keyPair.publicKey,
    sodium.base64_variants.ORIGINAL
  );
  const keyId = await keyIdForPublicKey(publicKeyB64);
  const snapshot = await captureLocalSnapshot();

  try {
    lockPrivateKey();
    await replaceMaterial({});
    await wrapAndStorePrivateKeyWithPassphrase_WebCrypto(keyPair.privateKey, passphrase);
    await idbSet(IDB_PUB, publicKeyB64);
    setOwnerUserId(currentUserId);
    await validatePrivateKey(keyPair.privateKey, publicKeyB64);
    cachePrivateKey(keyPair.privateKey, keyId, currentUserId);
  } catch (failure) {
    await restoreLocalSnapshot(snapshot);
    throw failure;
  } finally {
    try { keyPair.privateKey.fill(0); } catch {}
  }

  try {
    await publishPublicKeyAndVerify(publicKeyB64, user);
    return {
      publicKeyB64,
      keyId,
      created: true,
      replaced: replacingExisting,
    };
  } catch (failure) {
    // The generated key is already encrypted, validated, and account-bound.
    // Preserve it so an activation retry does not silently create yet another
    // identity after a transient server/network failure.
    throw e2eeError(
      'KEY_ACTIVATION_FAILED',
      'The E2EE key was saved locally but could not be activated. Retry Enable E2EE.',
      failure
    );
  }
}

function assertBackupField(container, field, expectedBytes) {
  const value = container?.[field];
  const bytes = fromB64Any(value);
  if (bytes.length !== expectedBytes) {
    throw e2eeError(
      'INVALID_BACKUP',
      `The cloud backup contains an invalid ${field} field.`
    );
  }
  return value.trim();
}

async function normalizeBackup(backup, user) {
  await sodium.ready;
  if (!backup || typeof backup !== 'object' || Array.isArray(backup)) {
    throw e2eeError('INVALID_BACKUP', 'The cloud backup is not a valid object.');
  }

  const version = Number(backup.version ?? 1);
  if (![1, 2].includes(version)) {
    throw e2eeError('UNSUPPORTED_BACKUP', `E2EE backup version ${version} is not supported.`);
  }

  const currentUserId = normalizeUserId(user);
  const backupOwner = normalizeUserId(backup.ownerUserId);
  if (backupOwner && currentUserId && backupOwner !== currentUserId) {
    throw e2eeError('BACKUP_OWNER_MISMATCH', 'This E2EE backup belongs to another account.');
  }

  const publicKeyB64 = String(backup.pub || '').trim();
  const publicKey = fromB64Any(publicKeyB64);
  if (publicKey.length !== sodium.crypto_box_PUBLICKEYBYTES) {
    throw e2eeError('INVALID_BACKUP', 'The cloud backup public key is invalid.');
  }
  const keyId = await keyIdForPublicKey(publicKeyB64);
  if (backup.keyId && String(backup.keyId) !== keyId) {
    throw e2eeError('INVALID_BACKUP', 'The cloud backup key ID does not match its public key.');
  }

  const material = { [IDB_PUB]: publicKeyB64 };
  let hasPrivateKey = false;

  if (backup.sodium != null) {
    material[SODIUM_KEYS.BOX] = assertBackupField(backup.sodium, 'box', 48);
    material[SODIUM_KEYS.NONCE] = assertBackupField(backup.sodium, 'nonce', 24);
    material[SODIUM_KEYS.SALT] = assertBackupField(backup.sodium, 'salt', 16);
    hasPrivateKey = true;
  }

  if (backup.wc != null) {
    material[WEBCRYPTO_KEYS.BOX] = assertBackupField(backup.wc, 'box', 48);
    material[WEBCRYPTO_KEYS.IV] = assertBackupField(backup.wc, 'iv', 12);
    material[WEBCRYPTO_KEYS.SALT] = assertBackupField(backup.wc, 'salt', 16);
    const iterations = Number(backup.wc.iter ?? 310000);
    if (!Number.isInteger(iterations) || iterations < 100000 || iterations > 2000000) {
      throw e2eeError('INVALID_BACKUP', 'The cloud backup PBKDF2 iteration count is invalid.');
    }
    material[WEBCRYPTO_KEYS.ITER] = String(iterations);
    hasPrivateKey = true;
  }

  if (!hasPrivateKey) {
    throw e2eeError('INVALID_BACKUP', 'The cloud backup has no encrypted private key.');
  }

  return {
    version,
    keyId,
    publicKeyB64,
    material,
    ownerUserId: currentUserId || backupOwner,
  };
}

/**
 * Validate, unlock, account-bind, and activate a cloud backup as one logical
 * operation. Any failure restores the previous local key material.
 */
export async function restoreMessagingKeyBackup(backup, user) {
  const normalized = await normalizeBackup(backup, user);
  if (!normalized.ownerUserId) {
    throw e2eeError('NO_KEY_OWNER', 'Sign in before restoring an E2EE backup.');
  }

  const snapshot = await captureLocalSnapshot();
  try {
    lockPrivateKey();
    await replaceMaterial(normalized.material);
    setOwnerUserId(normalized.ownerUserId);
    await getUnlockedPrivateKey(user);
  } catch (failure) {
    await restoreLocalSnapshot(snapshot);
    throw failure;
  }

  try {
    const activated = await publishPublicKeyAndVerify(normalized.publicKeyB64, user);
    return {
      version: normalized.version,
      keyId: activated.keyId,
      publicKeyB64: normalized.publicKeyB64,
    };
  } catch (failure) {
    // Keep a cryptographically verified restore even if activation is
    // temporarily unavailable. The user can decrypt matching historical
    // messages and retry activation without re-importing or losing the key.
    throw e2eeError(
      'KEY_ACTIVATION_FAILED',
      'The backup was restored and verified locally, but server activation failed. Retry Import or Enable E2EE.',
      failure
    );
  }
}

/** Create a validated, account-bound cloud-backup payload. */
export async function createMessagingKeyBackup(user) {
  const status = await getLocalMessagingKeyStatus(user);
  if (!status.localReady) {
    throw e2eeError(
      'NO_STORED_KEY',
      'No complete E2EE key is stored on this device. Generate or restore one first.'
    );
  }

  // Validate the passphrase and private/public pairing before uploading a
  // backup that could otherwise be discovered as corrupt only during recovery.
  await getUnlockedPrivateKey(user);
  const material = await readMaterial();
  if (!hasCompleteSodiumMaterial(material) && !hasCompleteWebCryptoMaterial(material)) {
    throw e2eeError('NO_PASSPHRASE_BACKUP', 'This device was unlocked with a passkey. Create a recovery file first to set its recovery passphrase.');
  }
  const payload = {
    version: 2,
    createdAt: new Date().toISOString(),
    ownerUserId: status.currentUserId,
    algo: KEY_ALGO,
    keyId: status.localKeyId,
    pub: status.publicKeyB64,
  };

  if (hasCompleteSodiumMaterial(material)) {
    payload.sodium = {
      box: material[SODIUM_KEYS.BOX],
      nonce: material[SODIUM_KEYS.NONCE],
      salt: material[SODIUM_KEYS.SALT],
    };
  }
  if (hasCompleteWebCryptoMaterial(material)) {
    payload.wc = {
      box: material[WEBCRYPTO_KEYS.BOX],
      iv: material[WEBCRYPTO_KEYS.IV],
      salt: material[WEBCRYPTO_KEYS.SALT],
      iter: Number(material[WEBCRYPTO_KEYS.ITER]),
    };
  }
  return payload;
}

/** Portable encrypted recovery, independent of paid cloud-backup entitlement. */
export async function createMessagingKeyRecovery(user) {
  const local = await getLocalMessagingKeyStatus(user);
  // Recovery export is also an explicit passphrase fallback when PRF/the API
  // is unavailable, and proves the user knows the exported file's passphrase.
  const method = local.hasSodiumPrivateKey || local.hasWebCryptoPrivateKey ? 'passphrase' : 'auto';
  const raw = new Uint8Array(await getUnlockedPrivateKey(user, { method }));
  try {
    const assertCurrent = passkeyOperationGuard(user);
    const status = await getLocalMessagingKeyStatus(user);
    if (!status.hasSodiumPrivateKey && !status.hasWebCryptoPrivateKey) {
      const passphrase = await promptForPassphrase({ confirmNew: true });
      assertCurrent();
      await wrapAndStorePrivateKeyWithPassphrase_WebCrypto(raw, passphrase, assertCurrent);
    }
    assertCurrent();
    return createMessagingKeyBackup(user);
  } finally { raw.fill(0); }
}

/** Wipe the in-memory private key (for logout, import, account switch, or idle). */
export function lockPrivateKey() {
  keyOperationEpoch += 1;
  if (cachedPrivateKey?.fill) {
    try { cachedPrivateKey.fill(0); } catch {}
  }
  cachedPrivateKey = null;
  cachedPrivateKeyId = null;
  cachedOwnerUserId = null;
}
