import { webcrypto } from 'node:crypto';
import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({ apiFetch: vi.fn() }));
vi.mock('../../utils/api', () => ({ apiFetch: mocks.apiFetch }));

import { b64u } from '../b64';
import { createPasskeyEnvelope, openPasskeyEnvelope } from '../wrappedKey';
import { credentialOptions, publicCredential, enrollE2eePasskey, unlockE2eePasskey } from '../passkeyPrf';

const rawKey = new Uint8Array(32).fill(7);
const prfSecret = new Uint8Array(32).fill(42);
const credentialId = b64u.enc(new Uint8Array(32).fill(3));
const metadata = { ownerUserId: '13', credentialId, rpId: 'ghostcache.test', keyId: 'messaging-key', pub: 'public-key', prfSalt: b64u.enc(new Uint8Array(32).fill(9)) };

beforeEach(() => {
  vi.stubGlobal('crypto', webcrypto);
  vi.stubGlobal('isSecureContext', true);
  vi.stubGlobal('PublicKeyCredential', class {});
  mocks.apiFetch.mockReset();
});

describe('client-only encrypted passkey envelopes', () => {
  it('round trips the existing private key without including any plaintext secret', async () => {
    const envelope = await createPasskeyEnvelope(rawKey, prfSecret, metadata);
    const decrypted = await openPasskeyEnvelope(envelope, prfSecret, metadata);
    expect(decrypted).toEqual(rawKey);
    expect(JSON.stringify(envelope)).not.toContain(b64u.enc(prfSecret));
    expect(JSON.stringify(envelope)).not.toContain(b64u.enc(rawKey));
    expect(b64u.dec(envelope.privateKey.box).byteLength).toBe(48);
    const another = await createPasskeyEnvelope(rawKey, prfSecret, metadata);
    expect(another.privateKey).not.toEqual(envelope.privateKey);
  });

  it.each(['ownerUserId', 'credentialId', 'rpId', 'prfSalt', 'keyId', 'pub'])(
    'rejects swapped %s metadata', async (field) => {
      const envelope = await createPasskeyEnvelope(rawKey, prfSecret, metadata);
      await expect(openPasskeyEnvelope({ ...envelope, [field]: 'substituted' }, prfSecret, metadata)).rejects.toThrow();
    }
  );

  it('rejects another passkey secret and tampered ciphertext', async () => {
    const envelope = await createPasskeyEnvelope(rawKey, prfSecret, metadata);
    await expect(openPasskeyEnvelope(envelope, new Uint8Array(32).fill(8), metadata)).rejects.toThrow();
    const box = new Uint8Array(b64u.dec(envelope.privateKey.box)); box[0] ^= 1;
    envelope.privateKey.box = b64u.enc(box);
    await expect(openPasskeyEnvelope(envelope, prfSecret, metadata)).rejects.toThrow();
  });
});

function credential({ registration = false, prf = true } = {}) {
  return {
    id: credentialId, rawId: b64u.dec(credentialId), type: 'public-key',
    response: registration
      ? { attestationObject: new Uint8Array([1, 2]).buffer, clientDataJSON: new Uint8Array([3, 4]).buffer }
      : { signature: new Uint8Array([1, 2]).buffer, authenticatorData: new Uint8Array([3, 4]).buffer,
        clientDataJSON: new Uint8Array([5, 6]).buffer, userHandle: new Uint8Array([7]).buffer },
    getClientExtensionResults: () => prf ? { prf: { enabled: true, results: { first: new Uint8Array(prfSecret).buffer } } } : {},
    toJSON: () => { throw new Error('Do not serialize PRF results'); },
  };
}

describe('E2EE-only WebAuthn flow', () => {
  let savedEnvelope;
  beforeEach(() => {
    savedEnvelope = null;
    vi.stubGlobal('navigator', { credentials: {
      create: vi.fn(async () => credential({ registration: true })),
      get: vi.fn(async () => credential()),
    } });
    mocks.apiFetch.mockImplementation(async (endpoint, { body } = {}) => {
      if (endpoint.endsWith('register/options')) return {
        requestId: 'registration', rpId: metadata.rpId, prfSalt: metadata.prfSalt, proofChallenge: b64u.enc(new Uint8Array(32).fill(1)),
        publicKey: { rp: { id: metadata.rpId }, user: { id: b64u.enc(new Uint8Array(32).fill(2)) },
          challenge: b64u.enc(new Uint8Array(32)), excludeCredentials: [], extensions: { prf: {} } },
      };
      if (endpoint.endsWith('register/finish')) {
        savedEnvelope = body.envelope;
        return { credentialId, keyId: metadata.keyId };
      }
      if (endpoint.endsWith('unlock/options')) return { requestId: 'unlock', prfSalt: metadata.prfSalt,
        publicKey: { challenge: b64u.enc(new Uint8Array(32)), rpId: metadata.rpId, userVerification: 'required',
          allowCredentials: [{ id: credentialId, type: 'public-key' }] } };
      if (endpoint.endsWith('unlock/finish')) return { credentialId, envelope: savedEnvelope };
      throw new Error(`Unexpected endpoint: ${endpoint}`);
    });
  });

  it('enrolls and restores using only authenticated E2EE endpoints and never uploads PRF outputs', async () => {
    await enrollE2eePasskey({ userId: '13', keyId: metadata.keyId, pub: metadata.pub, rawPrivateKey: rawKey, name: 'Phone' });
    const result = await unlockE2eePasskey(credentialId, '13');
    expect(result.rawPrivateKey).toEqual(rawKey);
    expect(mocks.apiFetch.mock.calls.every(([endpoint]) => endpoint.startsWith('e2ee/passkeys/'))).toBe(true);
    const uploaded = JSON.stringify(mocks.apiFetch.mock.calls);
    expect(uploaded).not.toContain(b64u.enc(prfSecret));
    expect(uploaded).not.toContain(b64u.enc(rawKey));
    expect(uploaded).not.toContain('results');
    expect(navigator.credentials.get.mock.calls[0][0].publicKey.userVerification).toBe('required');
    expect(mocks.apiFetch.mock.calls.every(([, options]) => options.csrfRetry === false)).toBe(true);
  });

  it('does not activate a credential without real PRF output', async () => {
    navigator.credentials.get.mockResolvedValue(credential({ prf: false }));
    await expect(enrollE2eePasskey({ userId: '13', keyId: metadata.keyId, pub: metadata.pub, rawPrivateKey: rawKey, name: 'Phone' })).rejects.toThrow('PRF unavailable');
    expect(savedEnvelope).toBeNull();
    expect(mocks.apiFetch).toHaveBeenCalledTimes(1);
  });

  it('does not activate after cancellation or an account change', async () => {
    navigator.credentials.create.mockResolvedValue(null);
    await expect(enrollE2eePasskey({ userId: '13', keyId: metadata.keyId, pub: metadata.pub, rawPrivateKey: rawKey, name: 'Phone' })).rejects.toThrow('cancelled');
    expect(savedEnvelope).toBeNull();
    navigator.credentials.create.mockResolvedValue(credential({ registration: true }));
    await expect(enrollE2eePasskey({ userId: '13', keyId: metadata.keyId, pub: metadata.pub, rawPrivateKey: rawKey, name: 'Phone',
      assertCurrent: () => { throw new Error('Account changed'); } })).rejects.toThrow('Account changed');
    expect(savedEnvelope).toBeNull();
  });

  it('explicitly serializes public WebAuthn proof only', () => {
    const serialized = publicCredential(credential());
    expect(serialized.clientExtensionResults).toEqual({});
    expect(Object.keys(serialized)).toEqual(['id', 'rawId', 'type', 'response', 'clientExtensionResults']);
    expect(credentialOptions({ challenge: credentialId, allowCredentials: [{ id: credentialId }] }).challenge).toEqual(b64u.dec(credentialId));
  });
});
