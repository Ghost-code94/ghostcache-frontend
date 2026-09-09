import React, { useCallback, useContext, useEffect, useId, useRef, useState } from 'react';
import { ChevronDown, KeyRound } from 'lucide-react';
import { AuthContext } from '../../context/AuthContext';
import { listE2eePasskeys, supportsE2eePasskeys } from '../../crypto/passkeyPrf';
import './MessagingPasskeyPanel.css';
import {
  createMessagingKeyRecovery, setupMessagingPasskey, removeMessagingPasskey,
  restoreMessagingKeyBackup, unlockMessagingKeyWithPasskey, emailMessagingRecovery, recoverMessagingKeyWithCode,
} from '../../crypto/e2eeKeys';
import { apiFetch } from '../../utils/api';
import { canUseE2eeCloudBackup, E2EE_CLOUD_BACKUP_UPGRADE_MESSAGE } from '../../crypto/e2eeBackupEntitlement';

export default function E2eePasskeyPanel({ onKeyChanged, onLock, openRequest = 0 }) {
  const { user } = useContext(AuthContext);
  const panelId = useId();
  const accountEpoch = useRef(0);
  const [expanded, setExpanded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [credentials, setCredentials] = useState([]);
  const [name, setName] = useState('My messaging passkey');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [passkeyFirst, setPasskeyFirst] = useState(false);
  const [recoveryAvailable, setRecoveryAvailable] = useState(false);
  const [recoveryCode, setRecoveryCode] = useState('');
  const [approvalCredentialId, setApprovalCredentialId] = useState('');
  const supported = supportsE2eePasskeys();

  const refresh = useCallback(async (epoch) => {
    const result = await listE2eePasskeys();
    if (epoch !== accountEpoch.current) return;
    setEnabled(result.enabled === true);
    setPasskeyFirst(result.passkeyFirstEnabled === true);
    setRecoveryAvailable(result.recoveryAvailable === true);
    setCredentials(result.credentials || []);
  }, []);

  useEffect(() => {
    let current = true;
    accountEpoch.current += 1;
    setBusy(false);
    setError('');
    setMessage('');
    setApprovalCredentialId('');
    setName('My messaging passkey');
    setEnabled(false);
    setExpanded(false);
    setCredentials([]);
    setRecoveryCode('');
    setPasskeyFirst(false);
    setRecoveryAvailable(false);
    if (user?.id) listE2eePasskeys().then((result) => {
      if (current) {
        setEnabled(result.enabled === true);
        setPasskeyFirst(result.passkeyFirstEnabled === true);
        setRecoveryAvailable(result.recoveryAvailable === true);
        setCredentials(result.credentials || []);
      }
    }).catch(() => { /* The existing passphrase flow remains available. */ });
    return () => { current = false; accountEpoch.current += 1; };
  }, [user?.id]);

  useEffect(() => { if (openRequest) setExpanded(true); }, [openRequest]);

  const run = async (operation, success) => {
    if (busy) return;
    const epoch = accountEpoch.current;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await operation();
      if (epoch !== accountEpoch.current) return;
      await onKeyChanged();
      if (epoch !== accountEpoch.current) return;
      await refresh(epoch).catch(() => {});
      if (epoch !== accountEpoch.current) return;
      setMessage(typeof success === 'function' ? success(result) : success);
    } catch (failure) {
      if (epoch !== accountEpoch.current) return;
      setError(failure?.name === 'NotAllowedError'
        ? 'The device prompt was cancelled, timed out, or is unavailable. Your messaging key is unchanged.'
        : failure?.message || 'Unable to complete the E2EE passkey operation.');
    } finally { if (epoch === accountEpoch.current) setBusy(false); }
  };

  const downloadRecovery = async () => {
    const backup = await createMessagingKeyRecovery(user);
    if (!backup.keyId || String(backup.ownerUserId) !== String(user?.id)) {
      throw new Error('Unable to verify the recovery file for this account. Please retry.');
    }
    const url = URL.createObjectURL(new Blob([JSON.stringify(backup)], { type: 'application/json' }));
    const link = document.createElement('a');
    link.href = url;
    link.download = `ghostcache-e2ee-recovery-${user.id}.json`;
    document.body.appendChild(link); link.click(); link.remove();
    setTimeout(() => URL.revokeObjectURL(url), 1000);
  };

  const addPasskey = () => run(async () => {
    if (!supportsE2eePasskeys()) {
      throw new Error('Passkeys are unavailable in this browser. Open GhostCache over HTTPS in your device’s browser, or recover with your emailed code or a saved backup.');
    }
    if (!name.trim()) throw new Error('Enter a name for your messaging passkey.');
    if (!passkeyFirst) throw new Error('Passkey setup is being updated. Please try again shortly.');
    return setupMessagingPasskey(user, name.trim());
  }, (result) => result.recoveryAvailable
    ? 'Your messaging passkey is ready. Your recovery code is in your account email.'
    : 'Your passkey is ready, but the recovery email could not be sent. Use Email recovery code below to retry.');

  const title = enabled ? 'Messaging passkeys' : 'Messaging key recovery';
  const summary = busy ? 'An action is in progress. Open to view setup.'
    : error ? 'An action needs your attention. Open to review.'
      : credentials.length > 0
        ? passkeyFirst && !recoveryAvailable
          ? 'Your passkey is ready · Email your recovery code to finish setup'
          : `${credentials.length} ${credentials.length === 1 ? 'passkey' : 'passkeys'} added · Manage access & recovery`
        : 'Set up encrypted messages with your device. Recovery goes to your email.';

  return (
    <section className="e2ee-passkey-panel" aria-label="E2EE messaging keys" data-expanded={expanded}>
      <h2 className="e2ee-passkey-heading">
        <button type="button" className="e2ee-passkey-toggle" aria-expanded={expanded}
          aria-controls={panelId} aria-labelledby={`${panelId}-title`} aria-describedby={`${panelId}-summary`}
          onClick={() => { setRecoveryCode(''); setExpanded((value) => !value); }}>
          <span className="e2ee-passkey-emblem" aria-hidden="true"><KeyRound size={20} strokeWidth={1.7} /></span>
          <span className="e2ee-passkey-preview">
            <span className="e2ee-passkey-title-row">
              <span id={`${panelId}-title`}>{title}</span>
              <span className="e2ee-passkey-priority">Important</span>
            </span>
            <span className="e2ee-passkey-summary" id={`${panelId}-summary`} aria-live="polite">{summary}</span>
          </span>
          <span className="e2ee-passkey-toggle-action" aria-hidden="true">
            <span>{expanded ? 'Close' : credentials.length ? 'Manage' : 'Review'}</span>
            <ChevronDown size={18} />
          </span>
        </button>
      </h2>
      <div id={panelId} className="e2ee-passkey-content" hidden={!expanded} aria-busy={busy}>
      <p>{enabled ? 'Unlock encrypted messages with your device. This does not change how you sign in.'
        : 'Keep a portable encrypted copy of your messaging key. Your sign-in password does not recover encrypted messages.'}</p>
      {enabled && !supported && <p role="status">Passkey unlock is unavailable in this browser. Recover with your emailed code or saved backup, or use a PRF-capable device browser for setup.</p>}
      {enabled && <fieldset disabled={busy}>
        <legend>{credentials.length ? 'Add another passkey' : 'Set up encrypted messages'}</legend>
        <p>Approve your device’s passkey prompts. We’ll email a recovery code to your verified account email. No new encryption passphrase is needed.</p>
        <p>Keep your email account secure: someone with your recovery code and encrypted backup can recover your messages.</p>
        <label>Name <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></label>
        <button type="button" onClick={addPasskey}>{credentials.length ? 'Add passkey' : 'Set up with a passkey'}</button>
        {!passkeyFirst && <p role="status">Passkey setup is being updated. Existing passkeys and recovery files still work.</p>}
      </fieldset>}
      {passkeyFirst && <fieldset disabled={busy}>
        <legend>Email recovery</legend>
        <p>{recoveryAvailable ? 'A recovery code has been sent for your current messaging key.' : 'Keep access if you lose your device. Setup emails your recovery code automatically.'}</p>
        {credentials.length > 0 && <button type="button" onClick={() => {
          if (recoveryAvailable && !window.confirm('Email a replacement recovery code? The previous email code for this key will stop working after this succeeds.')) return;
          const approval = credentials.find((item) => item.credentialId === approvalCredentialId) || credentials[0];
          run(() => emailMessagingRecovery(user, approval.credentialId), 'Recovery code sent to your verified account email. Keep it safe.');
        }}>{recoveryAvailable ? 'Email replacement code' : 'Email recovery code'}</button>}
        <label className="e2ee-recovery-import">Recovery code from your email
          <input type="password" autoComplete="off" spellCheck={false} value={recoveryCode} placeholder="Paste your complete recovery code"
            onChange={(event) => setRecoveryCode(event.target.value)} />
        </label>
        <button type="button" onClick={() => run(async () => {
          const code = recoveryCode;
          setRecoveryCode('');
          await recoverMessagingKeyWithCode(user, code);
        }, 'Messaging key recovered. Add a passkey on this device to keep access convenient.')}>Recover with email code</button>
      </fieldset>}
      <details className="e2ee-legacy-recovery">
        <summary>Backup & recovery files</summary>
      <fieldset disabled={busy}>
        <legend>Encrypted backups</legend>
        <p>Keep an optional encrypted recovery file protected by a backup passphrase. Cloud backup requires Starter or higher.</p>
        <button type="button" onClick={() => run(async () => {
          if (!canUseE2eeCloudBackup(user)) throw new Error(E2EE_CLOUD_BACKUP_UPGRADE_MESSAGE);
          const backup = await createMessagingKeyRecovery(user);
          await apiFetch('e2ee/backup', { method: 'PUT', body: backup });
        }, 'Encrypted messaging backup saved to cloud.')}>Save backup to cloud</button>
        <button type="button" onClick={() => run(async () => {
          const backup = await apiFetch('e2ee/backup');
          if (backup?.generation !== 2) throw new Error('No current messaging backup is available. Set up a passkey, then save a backup.');
          await restoreMessagingKeyBackup(backup, user);
        }, 'Messaging backup restored. You can now add a passkey.')}>Restore cloud backup</button>
        <button type="button" onClick={() => run(downloadRecovery, 'Recovery file downloaded. Keep it and your encryption passphrase safe.')}>Download encrypted recovery file</button>
        <label className="e2ee-recovery-import">
          Import recovery file
          <input type="file" accept="application/json,.json" onChange={(event) => {
            const file = event.target.files?.[0];
            event.target.value = '';
            if (!file) return;
            if (!window.confirm('Restore this account’s messaging key from the recovery file? This activates the restored key for future messages.')) return;
            run(async () => {
              if (file.size > 16384) throw new Error('Recovery file is too large.');
              const backup = JSON.parse(await file.text());
              if (backup?.generation !== 2) throw new Error('This is not a current messaging backup. Use your messaging passkey or emailed recovery code.');
              await restoreMessagingKeyBackup(backup, user);
            }, 'Messaging key restored.');
          }} />
        </label>
      </fieldset>
      </details>
      {credentials.length > 0 && (
        <label>
          Passkey to approve changes (choose a working one if a device is lost)
          <select disabled={busy || !supported} value={credentials.some((item) => item.credentialId === approvalCredentialId)
            ? approvalCredentialId : credentials[0].credentialId}
            onChange={(event) => setApprovalCredentialId(event.target.value)}>
            {credentials.map((item) => <option key={item.credentialId} value={item.credentialId}>{item.name}</option>)}
          </select>
        </label>
      )}
      {credentials.length > 0 && (
        <ul className="e2ee-passkey-list">
          {credentials.map((credential) => (
            <li key={credential.credentialId}>
              <span>{credential.name} · key {credential.keyId.slice(0, 8)}…</span>
              <button type="button" disabled={busy || !supported} onClick={() => run(
                () => unlockMessagingKeyWithPasskey(user, credential.credentialId), 'Messaging key unlocked. You can now decrypt conversations.'
              )}>Unlock messages</button>
              <button type="button" disabled={busy || !supported} onClick={() => {
                if (!window.confirm('Remove this messaging passkey? Keep your emailed recovery code or another working passkey. This will not erase the credential from your password manager.')) return;
                const approval = credentials.some((item) => item.credentialId === approvalCredentialId) ? approvalCredentialId : credentials[0].credentialId;
                run(async () => { await removeMessagingPasskey(user, credential.credentialId, approval); onLock(); }, 'Messaging passkey removed.');
              }}>Remove</button>
            </li>
          ))}
        </ul>
      )}
      <button type="button" disabled={busy} onClick={() => { onLock(); setMessage('Messages locked.'); }}>Lock messages</button>
      {message && <p role="status">{message}</p>}
      {error && <p role="alert">{error}</p>}
      </div>
    </section>
  );
}
