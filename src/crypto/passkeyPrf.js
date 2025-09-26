// PRF is intentionally disabled. We keep these exports so any legacy imports won't crash,
// but they now either return safe defaults or throw a clear error.

export function hasStoredPasskeyId() {
    return false; // no passkeys used
  }
  
  export async function ensurePasskeyEnrollment() {
    throw new Error('PRF_DISABLED: Passkeys are disabled; use passphrase-based E2EE.');
  }
  
  export async function derivePrf() {
    throw new Error('PRF_DISABLED: Passkeys are disabled; use passphrase-based E2EE.');
  }
  