const FREE_TIER = 'free';

export const E2EE_CLOUD_BACKUP_UPGRADE_MESSAGE =
  'Cloud E2EE key backup requires Starter or higher. E2EE messaging remains available on the Free plan.';

export function canUseE2eeCloudBackup(user) {
  if (user?.hasSubscription !== true) return false;

  const tier = String(user?.planTier || user?.tier || '').trim().toLowerCase();
  return tier !== FREE_TIER;
}

export function shouldAutoBackupE2eeKey(user, provisioned) {
  return provisioned?.created === true && canUseE2eeCloudBackup(user);
}
