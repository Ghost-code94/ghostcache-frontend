import React, { useCallback, useContext, useEffect, useId, useState } from 'react';
import { ChevronDown, KeyRound } from 'lucide-react';
import { AuthContext } from '../../../context/AuthContext';
import { listE2eePasskeys, supportsE2eePasskeys } from '../../../crypto/passkeyPrf';
import {
  createMessagingKeyRecovery, enrollMessagingPasskey, getLocalMessagingKeyStatus, removeMessagingPasskey,
  restoreMessagingKeyBackup, unlockMessagingKeyWithPasskey,
} from '../../../crypto/e2eeKeys';

export default function E2eePasskeyPanel({ onKeyChanged, onLock, keyId }) {
  const { user } = useContext(AuthContext);
  const panelId = useId();
  const [expanded, setExpanded] = useState(false);
  const [enabled, setEnabled] = useState(false);
  const [credentials, setCredentials] = useState([]);
  const [name, setName] = useState('My messaging passkey');
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');
  const [error, setError] = useState('');
  const [recoverySavedForKeyId, setRecoverySavedForKeyId] = useState(null);
  const [approvalCredentialId, setApprovalCredentialId] = useState('');
  const supported = supportsE2eePasskeys();

  const refresh = useCallback(async () => {
    const result = await listE2eePasskeys();
    setEnabled(result.enabled === true);
    setCredentials(result.credentials || []);
  }, []);

  useEffect(() => {
    let current = true;
    setEnabled(false);
    setExpanded(false);
    setCredentials([]);
    setRecoverySavedForKeyId(null);
    if (user?.id) listE2eePasskeys().then((result) => {
      if (current) {
        setEnabled(result.enabled === true);
        setCredentials(result.credentials || []);
      }
    }).catch(() => { /* The existing passphrase flow remains available. */ });
    return () => { current = false; };
  }, [user?.id]);

  const run = async (operation, success) => {
    if (busy) return;
    setBusy(true); setError(''); setMessage('');
    try {
      const result = await operation();
      await onKeyChanged();
      await refresh().catch(() => {});
      setMessage(typeof success === 'function' ? success(result) : success);
    } catch (failure) {
      setError(failure?.name === 'NotAllowedError'
        ? 'The device prompt was cancelled, timed out, or is unavailable. Your messaging key is unchanged.'
        : failure?.message || 'Unable to complete the E2EE passkey operation.');
    } finally { setBusy(false); }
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
    // Use the key recorded in the exported backup rather than the keyId prop.
    // The parent may still be completing its initial key probe; binding the
    // prerequisite to that transient prop caused the following refresh to
    // clear it and left Add passkey permanently disabled for some users.
    setRecoverySavedForKeyId(String(backup.keyId));
  };

  const addPasskey = () => run(async () => {
    if (!supportsE2eePasskeys()) {
      throw new Error('Passkeys are unavailable in this browser. Open GhostCache over HTTPS in your device’s browser, or use your encryption passphrase or recovery file.');
    }
    if (!name.trim()) throw new Error('Enter a name for your messaging passkey.');
    // Read the actual key at click time: the parent probe may still be loading,
    // or another key operation may have changed the key since the last render.
    const local = await getLocalMessagingKeyStatus(user);
    if (!local.localReady || !local.localKeyId) {
      throw new Error('Set up your messaging key first: use Generate Key above, import a backup, or unlock an existing messaging passkey.');
    }
    if (recoverySavedForKeyId !== String(local.localKeyId)) {
      await downloadRecovery();
      // Require another click after the download so the user can save the file
      // and the device ceremony starts as a separate user action.
      return false;
    }
    await enrollMessagingPasskey(user, name.trim());
    return true;
  }, (enrolled) => enrolled
    ? 'Messaging passkey added. Your existing messaging key and passphrase are unchanged.'
    : 'Recovery file downloaded. Save it and keep its encryption passphrase safe, then click Add passkey again to continue.');

  const title = enabled ? 'Messaging passkeys' : 'Messaging key recovery';
  const summary = busy ? 'An action is in progress. Open to view setup.'
    : error ? 'An action needs your attention. Open to review.'
      : credentials.length > 0
        ? `${credentials.length} ${credentials.length === 1 ? 'passkey' : 'passkeys'} added · Manage access & recovery`
        : 'Keep access to your encrypted messages. Take a moment to set up recovery.';

  return (
    <section className="e2ee-passkey-panel" aria-label="E2EE messaging keys" data-expanded={expanded}>
      <h2 className="e2ee-passkey-heading">
        <button type="button" className="e2ee-passkey-toggle" aria-expanded={expanded}
          aria-controls={panelId} aria-labelledby={`${panelId}-title`} aria-describedby={`${panelId}-summary`}
          onClick={() => setExpanded((value) => !value)}>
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
      {enabled && !supported && <p role="status">Passkey unlock is unavailable in this browser. Use your encryption passphrase or recovery file.</p>}
      <fieldset disabled={busy}>
        <legend>Recovery</legend>
        <p>Save an encrypted recovery file before adding a passkey. Keep the file and its encryption passphrase safe; your login password cannot recover messages.</p>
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
              await restoreMessagingKeyBackup(JSON.parse(await file.text()), user);
            }, 'Messaging key restored.');
          }} />
        </label>
      </fieldset>
      {enabled && <fieldset disabled={busy}>
        <legend>Add a messaging passkey</legend>
        <label>Name <input value={name} maxLength={80} onChange={(event) => setName(event.target.value)} /></label>
        <button type="button" onClick={addPasskey}>Add passkey</button>
        <p>If you have not downloaded recovery for your current messaging key, this button will prepare that file first. Then click again to add your passkey.</p>
        {recoverySavedForKeyId && (!keyId || recoverySavedForKeyId === String(keyId)) &&
          <p role="status">Recovery saved for this messaging key. You can now add a passkey.</p>}
        <p>Setup may ask you to approve two device prompts. Passkeys without encryption support (PRF) will not be activated.</p>
      </fieldset>}
      {credentials.length > 0 && (
        <label>
          Passkey to approve removals (choose a working one if a device is lost)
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
                if (!window.confirm('Remove this messaging passkey? Keep a recovery file and its passphrase or another working passkey. This will not erase the credential from your password manager.')) return;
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
