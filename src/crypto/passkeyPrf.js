import { b64u } from './b64';

const te = new TextEncoder();

// --- helpers -------------------------------------------------------------

// Make a stable 32-byte user handle (<= 64 bytes required by WebAuthn).
async function stableUserIdBytes(user, rpId) {
  const base = String(user?.id ?? user?.email ?? 'user') + '@' + rpId;
  const digest = await crypto.subtle.digest('SHA-256', te.encode(base));
  return new Uint8Array(digest); // 32 bytes
}

// Internal PRF eval using a provided rawId (Uint8Array)
async function derivePrfWithRawId(rawId) {
  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const label = new Uint8Array(32); // domain-separation label (zeros are OK)

  const publicKey = {
    challenge,
    userVerification: 'required',
    allowCredentials: [
      { id: rawId, type: 'public-key', transports: ['internal', 'hybrid', 'ble', 'nfc', 'usb'] }
    ],
    extensions: { prf: { eval: { first: label.buffer } } },
    timeout: 60000
  };

  const assertion = await navigator.credentials.get({ publicKey });
  if (!assertion) throw new Error('PRF assertion cancelled');

  const ext = assertion.getClientExtensionResults?.();
  const ok = ext && ext.prf && ext.prf.results && ext.prf.results.first;
  if (!ok) throw new Error('PRF_UNAVAILABLE');

  return { first: ext.prf.results.first };
}

// --- public API ----------------------------------------------------------

/** One-time create() to enroll a PRF-capable passkey for this RP. */
export async function ensurePasskeyEnrollment(user) {
  if (!('PublicKeyCredential' in window)) {
    throw new Error('WebAuthn not supported in this browser');
  }

  // IMPORTANT: Must be https:// or http://localhost
  const rpId = window.location.hostname; // OK for localhost or app.example.com
  const rp = { id: rpId, name: 'GhostCache' };

  const challenge = crypto.getRandomValues(new Uint8Array(32));
  const userIdBytes = await stableUserIdBytes(user, rpId); // 32 bytes

  const pubKey = {
    rp,
    user: {
      id: userIdBytes,                               // stable, spec-compliant (<=64 bytes)
      name: user?.email || `user@${rpId}`,
      displayName: user?.name || user?.email || 'User'
    },
    challenge,
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 },   // ES256
      { type: 'public-key', alg: -257 }  // RS256
    ],
    authenticatorSelection: {
      residentKey: 'required',           // discoverable credential
      userVerification: 'required',
      authenticatorAttachment: 'platform'// strongly prefer platform authenticators (passkeys)
    },
    attestation: 'none',
    timeout: 60000,
    // Request PRF capability at registration
    extensions: { prf: { enable: true } }
  };

  // Create a discoverable, UV-required credential (passkey)
  const cred = await navigator.credentials.create({ publicKey: pubKey });
  if (!cred) throw new Error('Passkey creation cancelled');

  // Persist the credential id so we can target PRF later
  const rawId = new Uint8Array(cred.rawId);
  const credIdB64u = b64u.enc(rawId);
  localStorage.setItem('webauthn:credId', credIdB64u);

  // Sanity-check PRF availability immediately for this credential:
  // If PRF isn't actually supported by this authenticator, bubble a clear error
  // so the caller can fall back to passphrase wrapping right away.
  await derivePrfWithRawId(rawId).catch((e) => {
    if (String(e?.message || e).includes('PRF_UNAVAILABLE')) {
      // Keep the passkey; it's still useful for login. But signal to caller
      // that PRF won't work so they can switch to passphrase fallback.
      throw new Error('PRF_UNAVAILABLE');
    }
    throw e;
  });
}

/** Evaluate the PRF on the enrolled passkey (prompts Face/Touch/Hello). */
export async function derivePrf() {
  const credIdB64u = localStorage.getItem('webauthn:credId');
  if (!credIdB64u) throw new Error('NO_PASSKEY');

  const rawId = b64u.dec(credIdB64u);
  return derivePrfWithRawId(rawId);
}
