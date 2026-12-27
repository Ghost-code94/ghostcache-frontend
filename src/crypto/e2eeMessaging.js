import { apiFetch } from '../utils/api';
import { encryptForRecipient } from './e2ee';

const KEY_ALGO = 'x25519-xsalsa20poly1305';

function normalizeRecipientId(value) {
  const recipientId = Number(value);
  if (!Number.isInteger(recipientId) || recipientId <= 0) {
    throw new Error('Invalid message recipient.');
  }
  return recipientId;
}

function validateActiveKey(key) {
  if (
    !key ||
    key.algo !== KEY_ALGO ||
    typeof key.publicKey !== 'string' ||
    !key.publicKey ||
    typeof key.keyId !== 'string' ||
    !key.keyId
  ) {
    throw new Error('Recipient returned an invalid E2EE key.');
  }
  return key;
}

export async function fetchActiveMessagingKey(userId) {
  const normalizedUserId = normalizeRecipientId(userId);
  const key = await apiFetch(`keys/${normalizedUserId}?v=${Date.now()}`);
  return validateActiveKey(key);
}

function isStaleRecipientKey(error) {
  const message = String(error?.message || '');
  const payloadError = error?.details?.error || error?.data?.error;
  return (
    error?.status === 409 ||
    /STALE_RECIPIENT_KEY/i.test(message) ||
    payloadError === 'STALE_RECIPIENT_KEY'
  );
}

/**
 * Encrypt with the recipient's current key and retry once if that key rotates
 * between lookup and admission. A sender receive key is optional because every
 * message uses a fresh ephemeral sender key.
 */
export async function sendEncryptedMessage({
  recipientId: rawRecipientId,
  content,
  senderKeyId = null,
}) {
  const recipientId = normalizeRecipientId(rawRecipientId);
  if (typeof content !== 'string' || !content.trim()) {
    throw new Error('Message cannot be empty.');
  }

  const sendWithKey = async (target) => {
    const key = validateActiveKey(target);
    const encrypted = await encryptForRecipient(content, key.publicKey);
    return apiFetch('messages/send', {
      method: 'POST',
      body: {
        recipientId,
        algo: encrypted.algo,
        nonce: encrypted.nonce,
        ciphertext: encrypted.ciphertext,
        recipientKeyId: key.keyId,
        senderKeyId: senderKeyId || null,
        senderEphemeralPubKey: encrypted.senderEphemeralPubKey,
      },
    });
  };

  let activeKey = await fetchActiveMessagingKey(recipientId);
  try {
    return await sendWithKey(activeKey);
  } catch (error) {
    if (!isStaleRecipientKey(error)) throw error;
    const refreshedKey = await fetchActiveMessagingKey(recipientId);
    if (refreshedKey.keyId === activeKey.keyId) throw error;
    activeKey = refreshedKey;
    return sendWithKey(activeKey);
  }
}
