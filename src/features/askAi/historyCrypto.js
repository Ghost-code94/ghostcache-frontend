const encoder = new TextEncoder();
const decoder = new TextDecoder();

function normalizedOwner(ownerId) {
  const value = String(ownerId ?? '').trim();
  if (!value) throw new Error('AI history cache requires an authenticated owner.');
  return value;
}

function additionalData(ownerId, clientId) {
  return encoder.encode(`ghostcache-ai-history:v1\u0000${normalizedOwner(ownerId)}\u0000${clientId}`);
}

export async function generateHistoryEncryptionKey() {
  return crypto.subtle.generateKey(
    { name: 'AES-GCM', length: 256 },
    false,
    ['encrypt', 'decrypt']
  );
}

export async function encryptHistoryItem(key, ownerId, item) {
  const clientId = String(item?.clientId || '').trim();
  if (!clientId) throw new Error('AI history item requires a client id.');
  const iv = crypto.getRandomValues(new Uint8Array(12));
  const plaintext = encoder.encode(JSON.stringify(item));
  const ciphertext = await crypto.subtle.encrypt(
    {
      name: 'AES-GCM',
      iv,
      additionalData: additionalData(ownerId, clientId),
    },
    key,
    plaintext
  );
  return { iv, ciphertext };
}

export async function decryptHistoryItem(key, ownerId, record) {
  const clientId = String(record?.clientId || '').trim();
  if (!clientId) throw new Error('Encrypted AI history record is missing its client id.');
  const plaintext = await crypto.subtle.decrypt(
    {
      name: 'AES-GCM',
      iv: record.iv,
      additionalData: additionalData(ownerId, clientId),
    },
    key,
    record.ciphertext
  );
  const item = JSON.parse(decoder.decode(plaintext));
  if (String(item?.clientId || '') !== clientId) {
    throw new Error('Encrypted AI history record failed its identity check.');
  }
  return item;
}
