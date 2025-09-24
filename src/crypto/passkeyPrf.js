// src/crypto/passkeyPrf.js
import { b64u } from './b64';

const te = new TextEncoder();

function isSecureEnoughForWebAuthn() {
  // WebAuthn requires a secure context (HTTPS) except for localhost.
  if (window.isSecureContext) return true;
  const h = window.location.hostname;
  return h === 'localhost' || h === '127.0.0.1' || h === '::1';
}

function effectiveRpId() {
  const h = window.location.hostname;
  // Normalize loopback to "localhost" to avoid quirks on some platforms
  if (h === '127.0.0.1' || h === '::1') return 'localhost';
  return h;
}

/** Quick check so callers can decide whether to enroll first. */
export function hasStoredPasskeyId() {
  return !!localStorage.getItem('webauthn:credId');
}

/** One-time create() to enroll a PRF-capable passkey for this RP. */
export async function ensurePasskeyEnrollment(user) {
  if (!('PublicKeyCredential' in window)) {
    throw new Error('WebAuthn not supported in this browser');
  }
  if (!isSecureEnoughForWebAuthn()) {
    throw new Error('WebAuthn requires HTTPS or http://localhost');
  }

  // In production, fetch a real challenge from your server.
  const challenge = crypto.getRandomValues(new Uint8Array(32));

  const rpId = effectiveRpId(); // e.g., "localhost" or "app.example.com"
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
    pubKeyCredParams: [
      { type: 'public-key', alg: -7 },   // ES256
      { type: 'public-key', alg: -257 }, // RS256 (broader authenticator support)
    ],
    authenticatorSelection: {
      residentKey: 'required',            // discoverable credential
      userVerification: 'required',
      // Prefer platform authenticators (Face/Touch/Hello); allow cross-platform too
      // authenticatorAttachment: 'platform',
    },
    attestation: 'none',
    timeout: 60000,
    // 🔑 Ask authenticator to enable PRF on this credential
    extensions: { prf: { enable: true } }
  };

  const cred = await navigator.credentials.create({ publicKey: pubKey });
  if (!cred) throw new Error('Passkey creation cancelled');

  // Store rawId so we can target this credential for PRF later
  const credIdB64u = b64u.enc(new Uint8Array(cred.rawId));
  localStorage.setItem('webauthn:credId', credIdB64u);

  // (Optional) You could inspect creation-time extension results:
  // const ext = cred.getClientExtensionResults?.();
  // console.debug('create() ext:', ext);
}

/**
 * Evaluate the PRF on the enrolled passkey (prompts Face/Touch/Hello).
 * Options:
 *   - autoEnroll: if true and no stored ID, we try to enroll first.
 *   - user: passed through to enrollment UI labels.
 */
export async function derivePrf({ autoEnroll = false, user } = {}) {
  if (!('PublicKeyCredential' in window)) {
    throw new Error('WebAuthn not supported in this browser');
  }
  if (!isSecureEnoughForWebAuthn()) {
    throw new Error('WebAuthn requires HTTPS or http://localhost');
  }

  // 32-byte label for PRF domain separation (customize if you like).
  const label = new TextEncoder().encode('ghostcache:e2ee:wrap');
  const label32 = new Uint8Array(32);
  label32.set(label.slice(0, 32));

  const challenge = crypto.getRandomValues(new Uint8Array(32));

  // Step 1: try with a stored credential ID (fast path)
  let credIdB64u = localStorage.getItem('webauthn:credId');

  // Step 1a: no stored ID → optionally enroll
  if (!credIdB64u && autoEnroll) {
    try {
      await ensurePasskeyEnrollment(user);
      credIdB64u = localStorage.getItem('webauthn:credId') || null;
    } catch (e) {
      // swallow; we’ll try discoverable get() next
    }
  }

  // Step 2: if still no ID, try a discoverable get() so the browser can pick the passkey.
  if (!credIdB64u) {
    try {
      const assertion = await navigator.credentials.get({
        publicKey: {
          challenge,
          userVerification: 'required',
          // No allowCredentials → user selects a resident credential for this RP
          extensions: { prf: { eval: { first: label32.buffer } } },
          timeout: 60000
        },
        // mediation: 'optional', // (optional) conditional UI
      });
      if (!assertion) throw new Error('PRF assertion cancelled');

      const ext = assertion.getClientExtensionResults?.();
      if (ext?.prf?.results?.first) {
        // Persist the chosen credential’s rawId for future fast path
        const chosenIdB64u = b64u.enc(new Uint8Array(assertion.rawId));
        localStorage.setItem('webauthn:credId', chosenIdB64u);
        return { first: ext.prf.results.first };
      }
      // If no PRF results, authenticator likely doesn’t support PRF
      throw new Error('PRF_UNAVAILABLE');
    } catch (e) {
      // Fall through to a clear NO_PASSKEY error so callers can fallback to passphrase
      throw new Error('NO_PASSKEY: No passkey enrolled or selectable for this site. Use ensurePasskeyEnrollment() or passphrase fallback.');
    }
  }

  // Step 3: normal targeted get() using our stored credential ID
  const rawId = b64u.dec(credIdB64u);

  const publicKey = {
    challenge,
    userVerification: 'required',
    allowCredentials: [
      { id: rawId, type: 'public-key', transports: ['internal', 'hybrid', 'ble', 'nfc', 'usb'] }
    ],
    extensions: { prf: { eval: { first: label32.buffer } } },
    timeout: 60000
  };

  const assertion = await navigator.credentials.get({ publicKey });
  if (!assertion) throw new Error('PRF assertion cancelled');

  const ext = assertion.getClientExtensionResults?.();
  const ok = ext && ext.prf && ext.prf.results && ext.prf.results.first;
  if (!ok) throw new Error('PRF_UNAVAILABLE');

  // ext.prf.results.first is an ArrayBuffer (32 bytes). Return as ArrayBuffer.
  return { first: ext.prf.results.first };
}
