import { beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
  encryptForRecipient: vi.fn(),
}));

vi.mock('../../utils/api', () => ({
  apiFetch: mocks.apiFetch,
}));

vi.mock('../e2ee', () => ({
  encryptForRecipient: mocks.encryptForRecipient,
}));

import {
  fetchActiveMessagingKey,
  sendEncryptedMessage,
} from '../e2eeMessaging';

const key = (keyId) => ({
  algo: 'x25519-xsalsa20poly1305',
  keyId,
  publicKey: `public-${keyId}`,
});

describe('E2EE message admission', () => {
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.encryptForRecipient.mockResolvedValue({
      algo: 'x25519-xsalsa20poly1305',
      nonce: 'nonce',
      ciphertext: 'ciphertext',
      senderEphemeralPubKey: 'ephemeral',
    });
  });

  it('sends with an ephemeral key without requiring a sender receive key', async () => {
    mocks.apiFetch.mockImplementation(async (endpoint, options) => {
      if (endpoint.startsWith('keys/42?')) return key('recipient-v1');
      if (endpoint === 'messages/send') return { message: 'sent' };
      throw new Error(`Unexpected endpoint ${endpoint}`);
    });

    await sendEncryptedMessage({
      recipientId: 42,
      content: 'hello',
    });

    expect(mocks.encryptForRecipient).toHaveBeenCalledWith('hello', 'public-recipient-v1');
    expect(mocks.apiFetch).toHaveBeenCalledWith('messages/send', {
      method: 'POST',
      body: expect.objectContaining({
        recipientId: 42,
        recipientKeyId: 'recipient-v1',
        senderKeyId: null,
        senderEphemeralPubKey: 'ephemeral',
      }),
    });
  });

  it('refreshes and retries once when the recipient rotates keys', async () => {
    const activeKeys = [key('recipient-v1'), key('recipient-v2')];
    let keyLookup = 0;
    let sendAttempt = 0;
    mocks.apiFetch.mockImplementation(async (endpoint) => {
      if (endpoint.startsWith('keys/42?')) return activeKeys[keyLookup++];
      if (endpoint === 'messages/send') {
        sendAttempt += 1;
        if (sendAttempt === 1) {
          throw Object.assign(new Error('STALE_RECIPIENT_KEY'), {
            status: 409,
            details: { error: 'STALE_RECIPIENT_KEY' },
          });
        }
        return { message: 'sent' };
      }
      throw new Error(`Unexpected endpoint ${endpoint}`);
    });

    await sendEncryptedMessage({
      recipientId: 42,
      content: 'hello',
      senderKeyId: 'sender-v1',
    });

    expect(mocks.encryptForRecipient).toHaveBeenNthCalledWith(
      1,
      'hello',
      'public-recipient-v1'
    );
    expect(mocks.encryptForRecipient).toHaveBeenNthCalledWith(
      2,
      'hello',
      'public-recipient-v2'
    );
    expect(sendAttempt).toBe(2);
  });

  it('rejects malformed active-key responses before encryption', async () => {
    mocks.apiFetch.mockResolvedValue({
      algo: 'x25519-xsalsa20poly1305',
      keyId: '',
      publicKey: '',
    });

    await expect(fetchActiveMessagingKey(42)).rejects.toThrow(
      'Recipient returned an invalid E2EE key'
    );
    expect(mocks.encryptForRecipient).not.toHaveBeenCalled();
  });
});
