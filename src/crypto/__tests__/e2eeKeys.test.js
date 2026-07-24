import { webcrypto } from 'node:crypto';
import sodium from 'libsodium-wrappers';
import sodiumSumo from 'libsodium-wrappers-sumo';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  material: new Map(),
  apiFetch: vi.fn(),
}));

vi.mock('../persist.js', () => ({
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

import {
  ensureMessagingKey,
  getLocalMessagingKeyStatus,
  getUnlockedPrivateKey,
  lockPrivateKey,
  registerPassphrasePrompt,
  replaceMessagingKey,
  restoreMessagingKeyBackup,
} from '../e2eeKeys';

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

  it('binds, verifies, caches, and activates an imported WebCrypto key', async () => {
    const keyPair = sodium.crypto_box_keypair();
    const backup = await webCryptoBackup(keyPair);

    const restored = await restoreMessagingKeyBackup(backup, USER);
    const status = await getLocalMessagingKeyStatus(USER);
    const unlocked = await getUnlockedPrivateKey(USER);

    expect(restored.keyId).toBe(await keyId(keyPair.publicKey));
    expect(localStorage.getItem('e2ee:ownerUserId')).toBe(String(USER.id));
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
    expect(localStorage.getItem('e2ee:ownerUserId')).toBe(String(USER.id));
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
});
