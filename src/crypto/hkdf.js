// HKDF-SHA256 -> returns an AES-GCM CryptoKey (KEK)
export async function hkdfSha256(ikm, salt, infoStr, lengthBytes = 32) {
    const baseKey = await crypto.subtle.importKey('raw', ikm, { name: 'HKDF' }, false, ['deriveKey']);
    const enc = new TextEncoder();
    const derivedKey = await crypto.subtle.deriveKey(
      { name: 'HKDF', salt, info: enc.encode(infoStr), hash: 'SHA-256' },
      baseKey,
      { name: 'AES-GCM', length: 256 },
      false,
      ['encrypt', 'decrypt']
    );
    return derivedKey;
  }
  