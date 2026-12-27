import { webcrypto } from 'node:crypto';
import { beforeAll, describe, expect, it } from 'vitest';
import {
  decryptHistoryItem,
  encryptHistoryItem,
  generateHistoryEncryptionKey,
} from '../historyCrypto';

describe('AI history cache encryption', () => {
  beforeAll(() => {
    Object.defineProperty(globalThis, 'crypto', {
      configurable: true,
      value: webcrypto,
    });
  });

  it('round trips an item with a non-extractable per-account key', async () => {
    const key = await generateHistoryEncryptionKey();
    const item = {
      clientId: 'ai-recv-123',
      role: 'assistant',
      content: 'private response text',
      createdAtMs: 123,
      cursor: 9,
      remoteEligible: true,
    };

    const encrypted = await encryptHistoryItem(key, '42', item);
    const decrypted = await decryptHistoryItem(key, '42', {
      clientId: item.clientId,
      ...encrypted,
    });

    expect(key.extractable).toBe(false);
    expect(decrypted).toEqual(item);
    expect(new TextDecoder().decode(encrypted.ciphertext)).not.toContain(item.content);
  });

  it('binds ciphertext to its account and client id', async () => {
    const key = await generateHistoryEncryptionKey();
    const item = {
      clientId: 'ai-sent-456',
      role: 'user',
      content: 'account-bound question',
      createdAtMs: 456,
    };
    const encrypted = await encryptHistoryItem(key, '42', item);

    await expect(decryptHistoryItem(key, '99', {
      clientId: item.clientId,
      ...encrypted,
    })).rejects.toThrow();
    await expect(decryptHistoryItem(key, '42', {
      clientId: 'ai-sent-tampered',
      ...encrypted,
    })).rejects.toThrow();
  });
});
