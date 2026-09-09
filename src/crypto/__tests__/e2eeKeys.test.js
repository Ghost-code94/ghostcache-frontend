import { webcrypto } from 'node:crypto';
import sodium from 'libsodium-wrappers';
import sodiumSumo from 'libsodium-wrappers-sumo';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  material: new Map(),
  apiFetch: vi.fn(),
  enrollPasskey: vi.fn(),
  unlockPasskey: vi.fn(),
  removePasskey: vi.fn(),
  listPasskeys: vi.fn(),
  emailRecovery: vi.fn(),
}));

vi.mock('../persist.js', () => ({
  idbWriteGuarded: vi.fn(async (entries, assertCurrent = () => {}) => {
    assertCurrent();
    for (const [key, value] of Object.entries(entries)) {
      if (value == null) mocks.material.delete(key);
      else mocks.material.set(key, value);
    }
  }),
  idbGet: vi.fn(async (key) => mocks.material.get(key) ?? null),
  idbSet: vi.fn(async (key, value) => {
    mocks.material.set(key, value);
  }),
  idbDel: vi.fn(async (key) => {
    mocks.material.delete(key);
  }),
  requestPersistentQuota: vi.fn(async () => true),
}));

vi.mock('../../utils/api', () => ({
  apiFetch: mocks.apiFetch,
}));

vi.mock('../passkeyPrf', () => ({
  enrollE2eePasskey: mocks.enrollPasskey,
  unlockE2eePasskey: mocks.unlockPasskey,
  removeE2eePasskey: mocks.removePasskey,
  listE2eePasskeys: mocks.listPasskeys,
  emailE2eeRecovery: mocks.emailRecovery,
}));

import {
  ensureMessagingKey,
  getLocalMessagingKeyStatus,
  getUnlockedPrivateKey,
  lockPrivateKey,
  registerPassphrasePrompt,
  replaceMessagingKey,
  restoreMessagingKeyBackup,
  enrollMessagingPasskey,
  unlockMessagingKeyWithPasskey,
  removeMessagingPasskey,
  createMessagingKeyRecovery,
  setupMessagingPasskey,
  recoverMessagingKeyWithCode,
} from '../e2eeKeys';
import { createEmailRecovery, openEmailRecovery } from '../recoveryCode';

const USER = { id: 13 };
const PASSPHRASE = 'correct horse battery staple';

function createLocalStorage() {
  const values = new Map();
  return {
    get length() { return values.size; },
    clear: () => values.clear(),
    getItem: (key) => values.get(String(key)) ?? null,
    key: (index) => [...values.keys()][index] ?? null,
    removeItem: (key) => values.delete(String(key)),
    setItem: (key, value) => values.set(String(key), String(value)),
  };
}

function b64(bytes) {
  return Buffer.from(bytes).toString('base64');
}

async function keyId(publicKey) {
  const digest = await webcrypto.subtle.digest('SHA-256', publicKey);
  return b64(new Uint8Array(digest));
}

async function webCryptoBackup(keyPair, {
  publicKey = keyPair.publicKey,
  ownerUserId = USER.id,
  version = 2,
} = {}) {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const iv = webcrypto.getRandomValues(new Uint8Array(12));
  const iterations = 100000;
  const baseKey = await webcrypto.subtle.importKey(
    'raw',
    new TextEncoder().encode(PASSPHRASE),
    'PBKDF2',
    false,
    ['deriveKey']
  );
  const aesKey = await webcrypto.subtle.deriveKey(
    { name: 'PBKDF2', salt, iterations, hash: 'SHA-256' },
    baseKey,
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt']
  );
  const encrypted = await webcrypto.subtle.encrypt(
    { name: 'AES-GCM', iv },
    aesKey,
    keyPair.privateKey
  );

  return {
    version,
    ownerUserId,
    keyId: await keyId(publicKey),
    pub: b64(publicKey),
    wc: {
      box: b64(new Uint8Array(encrypted)),
      iv: b64(iv),
      salt: b64(salt),
      iter: iterations,
    },
  };
}

async function legacySodiumBackup(keyPair) {
  const salt = webcrypto.getRandomValues(new Uint8Array(16));
  const nonce = webcrypto.getRandomValues(
    new Uint8Array(sodiumSumo.crypto_secretbox_NONCEBYTES)
  );
  const wrappingKey = sodiumSumo.crypto_pwhash(
    32,
    PASSPHRASE,
    salt,
    sodiumSumo.crypto_pwhash_OPSLIMIT_INTERACTIVE,
    sodiumSumo.crypto_pwhash_MEMLIMIT_INTERACTIVE,
    sodiumSumo.crypto_pwhash_ALG_ARGON2ID13
  );
  const box = sodiumSumo.crypto_secretbox_easy(keyPair.privateKey, nonce, wrappingKey);
  return {
    version: 1,
    pub: b64(keyPair.publicKey),
    sodium: {
      box: b64(box),
      nonce: b64(nonce),
      salt: b64(salt),
    },
  };
}

describe('E2EE key restore lifecycle', () => {
  let activeKey;
  let promptModes;

  beforeEach(async () => {
    Object.defineProperty(globalThis, 'crypto', {
      value: webcrypto,
      configurable: true,
    });
    Object.defineProperty(globalThis, 'localStorage', {
      value: createLocalStorage(),
      configurable: true,
    });
    await Promise.all([sodium.ready, sodiumSumo.ready]);
    mocks.material.clear();
    mocks.apiFetch.mockReset();
    mocks.enrollPasskey.mockReset();
    mocks.unlockPasskey.mockReset();
    mocks.removePasskey.mockReset();
    mocks.listPasskeys.mockReset();
    mocks.listPasskeys.mockResolvedValue({ passkeyFirstEnabled: true, messagingGeneration: 2, recoveryAvailable: false, credentials: [] });
    localStorage.clear();
    lockPrivateKey();
    activeKey = null;
    promptModes = [];
    registerPassphrasePrompt(async ({ confirmNew }) => {
      promptModes.push(confirmNew);
      return PASSPHRASE;
    });

    mocks.apiFetch.mockImplementation(async (endpoint, options) => {
      if (endpoint === 'keys' && options?.method === 'POST') {
        activeKey = {
          algo: options.body.algo,
          keyId: options.body.keyId,
          publicKey: options.body.publicKey,
        };
        return { message: 'Key registered', data: { keyId: activeKey.keyId } };
      }
      if (endpoint.startsWith(`keys/${USER.id}?`)) {
        if (!activeKey) throw Object.assign(new Error('No active key'), { status: 404 });
        return activeKey;
      }
      throw new Error(`Unexpected endpoint ${endpoint}`);
    });
  });

  it('sets up a new passkey without a passphrase and leaves key activation to verified registration', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    let savedRecovery;
    let secret;
    mocks.enrollPasskey.mockImplementation(async ({ rawPrivateKey, keyId, pub, recovery, assertCurrent }) => {
      assertCurrent();
      secret = new Uint8Array(rawPrivateKey);
      savedRecovery = recovery;
      activeKey = { algo: 'x25519-xsalsa20poly1305', keyId, publicKey: pub };
      return { credentialId: 'new-passkey', keyId, ownerUserId: '13', recoveryEmailSent: true };
    });
    const result = await setupMessagingPasskey(USER);
    expect(result).toMatchObject({ created: true, recoveryAvailable: true });
    expect(promptModes).toEqual([]);
    expect(await getUnlockedPrivateKey(USER)).toEqual(secret);
    expect(await openEmailRecovery(savedRecovery.code, savedRecovery.envelope, USER.id)).toEqual(secret);
    expect(mocks.apiFetch.mock.calls.some(([path]) => path === 'keys')).toBe(false);
    expect([...mocks.material.keys()].some((key) => key.includes('skpw'))).toBe(false);
    expect(JSON.stringify([...mocks.material.entries()])).not.toContain(savedRecovery.code);
  });

  it('does not persist or publish an identity when passkey setup is cancelled', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    mocks.enrollPasskey.mockRejectedValue(new Error('Cancelled'));
    await expect(setupMessagingPasskey(USER)).rejects.toThrow('Cancelled');
    expect(mocks.material.size).toBe(0);
    expect(activeKey).toBeNull();
    expect(promptModes).toEqual([]);
  });

  it('ignores pre-reset browser keys and creates a fresh passkey without a passphrase', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    localStorage.setItem('e2ee:ownerUserId', String(USER.id));
    const oldPair = sodium.crypto_box_keypair();
    mocks.material.set('e2ee:pub', b64(oldPair.publicKey));
    mocks.material.set('e2ee:passkey:v1', { credentialId: 'retired', keyId: await keyId(oldPair.publicKey), ownerUserId: '13' });
    mocks.enrollPasskey.mockImplementation(async ({ rawPrivateKey, keyId, recovery }) => {
      expect(rawPrivateKey).not.toEqual(oldPair.privateKey);
      expect(recovery.code).toMatch(/^GC1\./);
      return { credentialId: 'fresh', keyId, ownerUserId: '13', recoveryEmailSent: true };
    });
    expect(await setupMessagingPasskey(USER)).toMatchObject({ created: true, recoveryAvailable: true });
    expect(promptModes).toEqual([]);
    expect(mocks.unlockPasskey).not.toHaveBeenCalled();
    expect(mocks.apiFetch.mock.calls.some(([path]) => path === 'e2ee/backup' || path === 'keys')).toBe(false);
  });

  it('migrates a legacy key in place and keeps the old backup readable', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    const pair = sodium.crypto_box_keypair();
    await restoreMessagingKeyBackup(await webCryptoBackup(pair), USER);
    const before = mocks.material.get('e2ee:g2:skpw2:box');
    lockPrivateKey();
    mocks.enrollPasskey.mockImplementation(async ({ rawPrivateKey, keyId }) => {
      expect(rawPrivateKey).toEqual(pair.privateKey);
      return { credentialId: 'migrated', keyId, ownerUserId: '13', recoveryEmailSent: true };
    });
    const result = await setupMessagingPasskey(USER);
    expect(result.created).toBe(false);
    expect(mocks.material.get('e2ee:g2:skpw2:box')).toBe(before);
    expect((await getLocalMessagingKeyStatus(USER)).localKeyId).toBe(await keyId(pair.publicKey));
    expect(promptModes.every((confirmNew) => !confirmNew)).toBe(true);
  });

  it('restores an emailed code locally without sending its secret or rotating the server key', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    const pair = sodium.crypto_box_keypair();
    const recovery = await createEmailRecovery(pair.privateKey, { ownerUserId: USER.id, keyId: await keyId(pair.publicKey), pub: b64(pair.publicKey) });
    mocks.apiFetch.mockResolvedValue(recovery.envelope);
    await recoverMessagingKeyWithCode(USER, recovery.code);
    expect(await getUnlockedPrivateKey(USER)).toEqual(pair.privateKey);
    expect(mocks.apiFetch).toHaveBeenCalledWith('e2ee/passkeys/recovery/' + recovery.envelope.recoveryId);
    expect(JSON.stringify(mocks.apiFetch.mock.calls)).not.toContain(recovery.code);
    expect(JSON.stringify([...mocks.material.entries()])).not.toContain(recovery.code);
    lockPrivateKey();
    await expect(getUnlockedPrivateKey(USER)).rejects.toThrow('Recover with email code');
  });

  it('refuses a fresh identity when an existing server key needs recovery', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    activeKey = { algo: 'x25519-xsalsa20poly1305', keyId: 'existing', publicKey: b64(new Uint8Array(32)) };
    await expect(setupMessagingPasskey(USER)).rejects.toThrow('code emailed during setup');
    expect(mocks.enrollPasskey).not.toHaveBeenCalled();
    expect(mocks.material.size).toBe(0);
  });

  it('binds, verifies, caches, and activates an imported WebCrypto key', async () => {
    const keyPair = sodium.crypto_box_keypair();
    const backup = await webCryptoBackup(keyPair);

    const restored = await restoreMessagingKeyBackup(backup, USER);
    const status = await getLocalMessagingKeyStatus(USER);
    const unlocked = await getUnlockedPrivateKey(USER);

    expect(restored.keyId).toBe(await keyId(keyPair.publicKey));
    expect(localStorage.getItem('e2ee:g2:ownerUserId')).toBe(String(USER.id));
    expect(status).toMatchObject({
      ownerMatches: true,
      localReady: true,
      localKeyId: restored.keyId,
    });
    expect(Buffer.from(unlocked)).toEqual(Buffer.from(keyPair.privateKey));
    expect(activeKey.keyId).toBe(restored.keyId);
    expect(promptModes).toEqual([false]);

    // Explicit reactivation uses the verified cached key and must not ask to
    // create a replacement key.
    await ensureMessagingKey(USER);
    expect(promptModes).toEqual([false]);
  });

  it('rolls back local state when a backup private key and public key disagree', async () => {
    const original = sodium.crypto_box_keypair();
    const other = sodium.crypto_box_keypair();
    const originalBackup = await webCryptoBackup(original);
    await restoreMessagingKeyBackup(originalBackup, USER);

    const mismatchedBackup = await webCryptoBackup(original, {
      publicKey: other.publicKey,
    });
    await expect(
      restoreMessagingKeyBackup(mismatchedBackup, USER)
    ).rejects.toMatchObject({
      code: 'KEY_MATERIAL_MISMATCH',
    });

    const status = await getLocalMessagingKeyStatus(USER);
    expect(status.localKeyId).toBe(await keyId(original.publicKey));
    expect(status.ownerMatches).toBe(true);
  });

  it('preserves a verified restore when server activation is temporarily unavailable', async () => {
    const keyPair = sodium.crypto_box_keypair();
    const backup = await webCryptoBackup(keyPair);
    mocks.apiFetch.mockRejectedValue(
      Object.assign(new Error('Service unavailable'), { status: 503 })
    );

    await expect(
      restoreMessagingKeyBackup(backup, USER)
    ).rejects.toMatchObject({
      code: 'KEY_ACTIVATION_FAILED',
    });

    const status = await getLocalMessagingKeyStatus(USER);
    expect(status).toMatchObject({
      ownerMatches: true,
      localReady: true,
      localKeyId: await keyId(keyPair.publicKey),
    });
    expect(localStorage.getItem('e2ee:g2:ownerUserId')).toBe(String(USER.id));
  });

  it('explicitly replaces a mismatched legacy identity with a fresh active key', async () => {
    const oldKeyPair = sodium.crypto_box_keypair();
    const oldBackup = await webCryptoBackup(oldKeyPair);
    const restored = await restoreMessagingKeyBackup(oldBackup, USER);

    const replacement = await replaceMessagingKey(USER);
    const status = await getLocalMessagingKeyStatus(USER);
    const unlocked = await getUnlockedPrivateKey(USER);

    expect(replacement).toMatchObject({
      created: true,
      replaced: true,
    });
    expect(replacement.keyId).not.toBe(restored.keyId);
    expect(status).toMatchObject({
      ownerMatches: true,
      localReady: true,
      localKeyId: replacement.keyId,
    });
    expect(activeKey.keyId).toBe(replacement.keyId);
    expect(Buffer.from(unlocked)).not.toEqual(Buffer.from(oldKeyPair.privateKey));
    expect(promptModes).toEqual([false, true]);
  });

  it('restores legacy Argon2id Sodium backups', async () => {
    const keyPair = sodiumSumo.crypto_box_keypair();
    const backup = await legacySodiumBackup(keyPair);

    const restored = await restoreMessagingKeyBackup(backup, USER);
    const unlocked = await getUnlockedPrivateKey(USER);

    expect(restored.keyId).toBe(await keyId(keyPair.publicKey));
    expect(Buffer.from(unlocked)).toEqual(Buffer.from(keyPair.privateKey));
    expect(promptModes).toEqual([false]);
  });

  it('adds a passkey without rotating the messaging identity or replacing passphrase material', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    const keyPair = sodium.crypto_box_keypair();
    await restoreMessagingKeyBackup(await webCryptoBackup(keyPair), USER);
    const originalBox = mocks.material.get('e2ee:g2:skpw2:box');
    mocks.apiFetch.mockClear();
    const metadata = { credentialId: 'passkey', keyId: await keyId(keyPair.publicKey), ownerUserId: String(USER.id) };
    mocks.enrollPasskey.mockImplementation(async ({ rawPrivateKey, assertCurrent }) => {
      assertCurrent();
      expect(rawPrivateKey).toEqual(keyPair.privateKey);
      return metadata;
    });
    await enrollMessagingPasskey(USER, 'Phone');
    expect(mocks.apiFetch).not.toHaveBeenCalled();
    expect(mocks.material.get('e2ee:g2:skpw2:box')).toBe(originalBox);
    expect((await getLocalMessagingKeyStatus(USER)).hasPasskeyPrivateKey).toBe(true);
    lockPrivateKey();
    const unlocked = await getUnlockedPrivateKey(USER, { method: 'passphrase' });
    expect(unlocked).toEqual(keyPair.privateKey);
    expect(mocks.unlockPasskey).not.toHaveBeenCalled();
  });

  it('restores a passkey on a new device without creating or activating a different messaging key', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    const keyPair = sodium.crypto_box_keypair();
    const fingerprint = await keyId(keyPair.publicKey);
    mocks.unlockPasskey.mockResolvedValue({ rawPrivateKey: new Uint8Array(keyPair.privateKey),
      envelope: { pub: b64(keyPair.publicKey), keyId: fingerprint, ownerUserId: String(USER.id) } });
    const unlocked = await unlockMessagingKeyWithPasskey(USER, 'passkey');
    expect(unlocked).toEqual(keyPair.privateKey);
    expect(await getLocalMessagingKeyStatus(USER)).toMatchObject({ localReady: true, localKeyId: fingerprint, hasPasskeyPrivateKey: true });
    expect(mocks.apiFetch).not.toHaveBeenCalled();
    expect(await getUnlockedPrivateKey(USER)).toEqual(keyPair.privateKey);
    expect(promptModes).toEqual([]);
  });

  it('rejects mismatched restored keys and late completion after logout', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    const keyPair = sodium.crypto_box_keypair();
    const wrongKeyPair = sodium.crypto_box_keypair();
    mocks.unlockPasskey.mockResolvedValue({ rawPrivateKey: new Uint8Array(keyPair.privateKey),
      envelope: { pub: b64(wrongKeyPair.publicKey), keyId: await keyId(wrongKeyPair.publicKey), ownerUserId: String(USER.id) } });
    await expect(unlockMessagingKeyWithPasskey(USER, 'passkey')).rejects.toMatchObject({ code: 'KEY_MATERIAL_MISMATCH' });
    expect(mocks.material.size).toBe(0);
    mocks.unlockPasskey.mockImplementation(async () => {
      lockPrivateKey();
      localStorage.removeItem('gc:storageOwner:v1');
      return { rawPrivateKey: new Uint8Array(keyPair.privateKey),
        envelope: { pub: b64(keyPair.publicKey), keyId: await keyId(keyPair.publicKey), ownerUserId: String(USER.id) } };
    });
    await expect(unlockMessagingKeyWithPasskey(USER, 'passkey')).rejects.toMatchObject({ code: 'KEY_OPERATION_CANCELLED' });
    expect(mocks.material.size).toBe(0);
  });

  it('removes passkey preference without deleting the existing passphrase backup', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    const keyPair = sodium.crypto_box_keypair();
    await restoreMessagingKeyBackup(await webCryptoBackup(keyPair), USER);
    mocks.material.set('e2ee:g2:passkey:v1', { credentialId: 'passkey', keyId: await keyId(keyPair.publicKey), ownerUserId: String(USER.id) });
    await removeMessagingPasskey(USER, 'passkey');
    expect(mocks.material.has('e2ee:g2:passkey:v1')).toBe(false);
    expect(await getUnlockedPrivateKey(USER)).toEqual(keyPair.privateKey);
  });

  it('can export passphrase recovery even when the enrolled passkey service is unavailable', async () => {
    localStorage.setItem('gc:storageOwner:v1', String(USER.id));
    const keyPair = sodium.crypto_box_keypair();
    await restoreMessagingKeyBackup(await webCryptoBackup(keyPair), USER);
    mocks.material.set('e2ee:g2:passkey:v1', { credentialId: 'passkey', keyId: await keyId(keyPair.publicKey), ownerUserId: String(USER.id) });
    mocks.unlockPasskey.mockRejectedValue(new Error('PRF unavailable'));
    lockPrivateKey();
    const recovery = await createMessagingKeyRecovery(USER);
    expect(recovery.wc.box).toBe(mocks.material.get('e2ee:g2:skpw2:box'));
    expect(recovery.keyId).toBe(await keyId(keyPair.publicKey));
    expect(mocks.unlockPasskey).not.toHaveBeenCalled();
  });
});
