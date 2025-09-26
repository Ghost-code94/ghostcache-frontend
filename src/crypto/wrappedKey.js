// PRF-based wrapped key storage is disabled. These stubs make accidental usage obvious.

export async function wrapAndStorePrivateKey(_bytes) {
    throw new Error('PRF_DISABLED: wrapAndStorePrivateKey is not available. Use passphrase wrapping instead.');
  }
  
  export async function unlockPrivateKey() {
    throw new Error('PRF_DISABLED: unlockPrivateKey is not available. Use passphrase unlocking instead.');
  }
  
  /** Exists-check: always false since PRF storage is disabled. */
  export async function hasWrappedPrivateKey() {
    return false;
  }
  