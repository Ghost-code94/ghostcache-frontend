// WebAuthn is exclusively an E2EE unlock factor here. Every API call requires
// an existing session; no credential in this module can sign a user in.
import { apiFetch } from '../utils/api';
import { b64u } from './b64';
import { createPasskeyEnvelope, openPasskeyEnvelope } from './wrappedKey';

export function supportsE2eePasskeys() {
  return globalThis.isSecureContext === true && typeof PublicKeyCredential !== 'undefined' &&
    typeof navigator.credentials?.create === 'function' && typeof navigator.credentials?.get === 'function';
}

function requireSupport() {
  if (!supportsE2eePasskeys()) {
    throw new Error('Passkey unlock needs a supported browser over HTTPS. Use your E2EE passphrase or recovery file.');
  }
}

export function credentialOptions(options, create = false) {
  const result = { ...options, challenge: b64u.dec(options.challenge) };
  if (create) result.user = { ...options.user, id: b64u.dec(options.user.id) };
  for (const field of ['allowCredentials', 'excludeCredentials']) {
    if (options[field]) result[field] = options[field].map((item) => ({ ...item, id: b64u.dec(item.id) }));
  }
  return result;
}

// Explicit allowlist instead of credential.toJSON(): PRF outputs MUST NOT be
// serialized into requests, logs, analytics, storage, or error reports.
export function publicCredential(credential) {
  const response = {};
  for (const name of ['clientDataJSON', 'attestationObject', 'authenticatorData', 'signature', 'userHandle']) {
    const value = credential.response[name];
    if (value != null) response[name] = b64u.enc(value);
  }
  return { id: credential.id, rawId: b64u.enc(credential.rawId), type: credential.type, response, clientExtensionResults: {} };
}

function prfOutput(credential) {
  const value = credential?.getClientExtensionResults()?.prf?.results?.first;
  if (!value || value.byteLength !== 32) {
    throw new Error('This browser or passkey provider cannot unlock encrypted messages (PRF unavailable). Your existing key and passphrase are unchanged.');
  }
  return new Uint8Array(value);
}

function post(path, body) {
  return apiFetch(`e2ee/passkeys/${path}`, { method: 'POST', body, csrfRetry: false });
}

export const listE2eePasskeys = () => apiFetch('e2ee/passkeys', { suppressAuthToast: true });

export async function enrollE2eePasskey({ userId, keyId, pub, rawPrivateKey, name, recovery, assertCurrent = () => {} }) {
  requireSupport();
  const options = await post('register/options', { keyId, publicKey: pub });
  assertCurrent();
  const credential = await navigator.credentials.create({ publicKey: credentialOptions(options.publicKey, true) });
  if (!credential) throw new Error('Passkey enrollment cancelled.');
  assertCurrent();
  if (credential.getClientExtensionResults()?.prf?.enabled !== true) {
    throw new Error('This passkey does not support E2EE unlocking (PRF). Nothing was activated; retain your encryption passphrase.');
  }
  const proof = await navigator.credentials.get({ publicKey: {
    challenge: b64u.dec(options.proofChallenge), rpId: options.rpId, userVerification: 'required', timeout: 120000,
    allowCredentials: [{ type: 'public-key', id: credential.rawId }],
    extensions: { prf: { eval: { first: b64u.dec(options.prfSalt) } } },
  } });
  if (!proof || proof.id !== credential.id) throw new Error('The new passkey could not be verified.');
  const prf = prfOutput(proof);
  try {
    assertCurrent();
    const metadata = { ownerUserId: String(userId), credentialId: credential.id, rpId: options.rpId, keyId, pub, prfSalt: options.prfSalt };
    const envelope = await createPasskeyEnvelope(rawPrivateKey, prf, metadata);
    const verified = await openPasskeyEnvelope(envelope, prf, metadata);
    try {
      if (!verified.every((value, index) => value === rawPrivateKey[index])) throw new Error('Passkey encryption self-test failed.');
    } finally { verified.fill(0); }
    assertCurrent();
    const result = await post('register/finish', {
      requestId: options.requestId, credential: publicCredential(credential), proof: publicCredential(proof), envelope, name,
      ...(recovery ? { recovery } : {}),
    });
    assertCurrent();
    if (result.credentialId !== credential.id || result.keyId !== keyId) throw new Error('Passkey enrollment response mismatch.');
    return { credentialId: credential.id, keyId, ownerUserId: String(userId), recoveryEmailSent: result.recoveryEmailSent === true };
  } finally { prf.fill(0); }
}

export async function emailE2eeRecovery(credentialId, recovery, assertCurrent) {
  requireSupport();
  const options = await post('email-recovery/options', { credentialId });
  assertCurrent();
  const credential = await navigator.credentials.get({ publicKey: credentialOptions(options.publicKey) });
  if (!credential || credential.id !== credentialId) throw new Error('Recovery email cancelled.');
  assertCurrent();
  const result = await post('email-recovery/finish', { requestId: options.requestId, credential: publicCredential(credential), recovery });
  assertCurrent();
  return result;
}

export async function unlockE2eePasskey(credentialId, userId, assertCurrent = () => {}) {
  requireSupport();
  const options = await post('unlock/options', { credentialId });
  assertCurrent();
  const credential = await navigator.credentials.get({ publicKey: {
    ...credentialOptions(options.publicKey),
    extensions: { prf: { eval: { first: b64u.dec(options.prfSalt) } } },
  } });
  if (!credential || credential.id !== credentialId) throw new Error('Passkey unlock cancelled or a different credential was selected.');
  const prf = prfOutput(credential);
  try {
    assertCurrent();
    const result = await post('unlock/finish', { requestId: options.requestId, credential: publicCredential(credential) });
    assertCurrent();
    const rawPrivateKey = await openPasskeyEnvelope(result.envelope, prf, {
      ownerUserId: String(userId), credentialId, rpId: options.publicKey.rpId, prfSalt: options.prfSalt,
    });
    return { rawPrivateKey, envelope: result.envelope };
  } finally { prf.fill(0); }
}

export async function removeE2eePasskey(credentialId, assertCurrent = () => {}, authorizingCredentialId = credentialId) {
  requireSupport();
  const options = await post('remove/options', { credentialId, authorizingCredentialId });
  assertCurrent();
  const credential = await navigator.credentials.get({ publicKey: credentialOptions(options.publicKey) });
  if (!credential || credential.id !== authorizingCredentialId) throw new Error('Passkey removal cancelled.');
  assertCurrent();
  await post('remove/finish', { requestId: options.requestId, credential: publicCredential(credential) });
}
