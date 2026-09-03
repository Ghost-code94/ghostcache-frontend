import { describe, expect, it } from 'vitest';
import {
  canUseE2eeCloudBackup,
  shouldAutoBackupE2eeKey,
} from '../e2eeBackupEntitlement';

describe('E2EE cloud backup entitlement', () => {
  it('does not treat free E2EE enablement as a cloud backup operation', () => {
    const freeUser = { hasSubscription: false, planTier: 'free' };

    expect(canUseE2eeCloudBackup(freeUser)).toBe(false);
    expect(shouldAutoBackupE2eeKey(freeUser, { created: true })).toBe(false);
  });

  it.each(['starter', 'pro', 'business'])(
    'allows automatic cloud backup for an active %s subscription',
    (planTier) => {
      const paidUser = { hasSubscription: true, planTier };

      expect(canUseE2eeCloudBackup(paidUser)).toBe(true);
      expect(shouldAutoBackupE2eeKey(paidUser, { created: true })).toBe(true);
    }
  );

  it('does not back up an existing key during a no-op enablement', () => {
    const paidUser = { hasSubscription: true, planTier: 'starter' };

    expect(shouldAutoBackupE2eeKey(paidUser, { created: false })).toBe(false);
  });
});
