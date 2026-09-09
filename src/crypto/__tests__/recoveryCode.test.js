import { webcrypto } from 'node:crypto';
import { beforeEach, afterEach, expect, it, vi } from 'vitest';
import { createEmailRecovery, openEmailRecovery } from '../recoveryCode';

beforeEach(() => vi.stubGlobal('crypto', webcrypto));
afterEach(() => vi.unstubAllGlobals());

it('requires the random email code to decrypt and binds recovery to the account and key', async () => {
  const raw = webcrypto.getRandomValues(new Uint8Array(32));
  const recovery = await createEmailRecovery(raw, { ownerUserId: 13, keyId: 'key', pub: 'public' });
  expect(await openEmailRecovery(recovery.code, recovery.envelope, 13)).toEqual(raw);
  expect(JSON.stringify(recovery.envelope)).not.toContain(recovery.code);
  const other = await createEmailRecovery(raw, { ownerUserId: 13, keyId: 'key', pub: 'public' });
  const wrongCode = recovery.code.slice(0, 41) + other.code.slice(41);
  await expect(openEmailRecovery(wrongCode, recovery.envelope, 13)).rejects.toThrow();
  await expect(openEmailRecovery(recovery.code, recovery.envelope, 14)).rejects.toThrow();
  await expect(openEmailRecovery(recovery.code, { ...recovery.envelope, keyId: 'changed' }, 13)).rejects.toThrow();
});
