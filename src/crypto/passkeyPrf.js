// src/crypto/passkeyPrf.js
import { b64u } from './b64';

const te = new TextEncoder();

/** One-time create() to enroll a PRF-capable passkey for this RP. */
export async function ensurePasskeyEnrollment(user) {
  if (!('PublicKeyCredential' in window)) {
    throw new Error('WebAuthn not supported in this browser');
  }

  // In production, fetch a real challenge from your server.
  const challenge = crypto.getRandomValues(new Uint8Array(32));

  const rpId = window.location.hostname; // e.g., "localhost" or "app.example.com"
  const rp = { id: rpId, name: 'GhostCache' };

  const userIdBytes = te.encode(String(user?.id ?? user?.email ?? 'user'));
  const pubKey = {
    rp,
    user: {
      id: userIdBytes,                                // stable ID for this account
      name: user?.email || `user@${rpId}`,
      displayName: user?.name || user?.email || 'User'
    },
    challenge,
    pubKeyCredParams: [{ type: 'public-key', alg: -7 }, { type: 'public-key', alg: -257 }],
    authenticatorSelection: {
      residentKey: 'required',                        // discoverable credential
      userVerification: 'required'
    },
    timeout: 60000,
    // 🔑 Enable PRF on this credential
    extensions: { prf: { enable: true } }
  };

  const cred = await navigator.credentials.create({ publicKey: pubKey });
  if (!cred) throw new Error('Passkey creation cancelled');

  // store rawId so we can target this credential for PRF
  const credIdB64u = b64u.enc(new Uint8Array(cred.rawId));
  localStorage.setItem('webauthn:credId', credIdB64u);
}

/** Evaluate the PRF on the enrolled passkey (prompts Face/Touch/Hello). */
export async function derivePrf() {
  const credIdB64u = localStorage.getItem('webauthn:credId');
  if (!credIdB64u) throw new Error('NO_PASSKEY');

  const rawId = b64u.dec(credIdB64u);
  const challenge = crypto.getRandomValues(new Uint8Array(32));

  // 32 bytes input “label” for PRF; any app-specific domain separation string.
  const label = new Uint8Array(32); // zeros are fine; you can fill with a label if you want.

  const publicKey = {
    challenge,
    userVerification: 'required',
    allowCredentials: [{ id: rawId, type: 'public-key', transports: ['internal', 'hybrid', 'ble', 'nfc', 'usb'] }],
    // Ask authenticator to compute PRF(label)
    extensions: { prf: { eval: { first: label.buffer } } },
    timeout: 60000
  };

  const assertion = await navigator.credentials.get({ publicKey });
  if (!assertion) throw new Error('PRF assertion cancelled');

  const ext = assertion.getClientExtensionResults();
  const ok = ext && ext.prf && ext.prf.results && ext.prf.results.first;
  if (!ok) throw new Error('PRF_UNAVAILABLE');

  // ext.prf.results.first is an ArrayBuffer (32 bytes). Return as ArrayBuffer.
  return { first: ext.prf.results.first };
}
