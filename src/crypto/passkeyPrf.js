import { b64u } from './b64';

// Basic capability check (not a guarantee of PRF support; we still try/catch)
export function prfSupported() {
  return !!window.PublicKeyCredential;
}

// Convert server options -> proper ArrayBuffers
function toRequestOptions(o) {
  return {
    ...o,
    challenge: b64u.dec(o.challenge),
    allowCredentials: o.allowCredentials
      ? o.allowCredentials.map(c => ({ ...c, id: b64u.dec(c.id) }))
      : undefined
  };
}

export async function fetchAssertOpts() {
  const r = await fetch('/webauthn/auth/options', { credentials: 'include' });
  const o = await r.json();
  const base = toRequestOptions(o);
  return {
    ...base,
    extensions: {
      prf: {
        eval: {
          first: new TextEncoder().encode('ghostcache:e2ee-wrap-v1')
        }
      }
    }
  };
}

export async function derivePrf() {
  const options = await fetchAssertOpts();
  /** @type {PublicKeyCredential} */
  const cred = await navigator.credentials.get({ publicKey: options });

  // fire-and-forget normal WebAuthn verification
  const resp = cred.response;
  const payload = {
    id: cred.id,
    rawId: b64u.enc(cred.rawId),
    type: cred.type,
    response: {
      clientDataJSON: b64u.enc(resp.clientDataJSON),
      authenticatorData: b64u.enc(resp.authenticatorData),
      signature: b64u.enc(resp.signature),
      userHandle: resp.userHandle ? b64u.enc(resp.userHandle) : null
    }
  };
  fetch('/webauthn/auth/verify', {
    method: 'POST',
    credentials: 'include',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify(payload)
  }).catch(() => {});

  const exts = cred.getClientExtensionResults ? cred.getClientExtensionResults() : {};
  const prf = exts && exts.prf && exts.prf.results ? exts.prf.results : null;
  if (!prf || !prf.first) throw new Error('PRF not available from authenticator');
  return { first: prf.first };
}
