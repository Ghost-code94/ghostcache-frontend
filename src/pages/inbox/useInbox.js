import { useState, useEffect, useMemo, useRef, useContext, useCallback } from 'react';
import { useNavigate, useLocation } from 'react-router-dom';
import { apiFetch } from '../../utils/api';
import { WebSocketContext } from '../../context/WebSocketContext';
import { AuthContext } from '../../context/AuthContext';
import { groupMessagesByPartner } from './utils/groupMessages';
import { askAi } from '../../features/askAi/api/askAiApi';
import {
  cacheAiHistoryItems,
  flushPendingAiHistory,
  readCachedAiHistory,
  syncAiHistoryCache,
  toThreadMessages,
} from '../../features/askAi/historyCache';

// 🔐 E2EE
import {
  createMessagingKeyBackup,
  ensureMessagingKey,
  getLocalMessagingKeyStatus,
  getUnlockedPrivateKey,
  lockPrivateKey,
  replaceMessagingKey,
  restoreMessagingKeyBackup,
} from '../../crypto/e2eeKeys';
import {
  canUseE2eeCloudBackup,
  E2EE_CLOUD_BACKUP_UPGRADE_MESSAGE,
  shouldAutoBackupE2eeKey,
} from '../../crypto/e2eeBackupEntitlement';
import { decryptFromSender } from '../../crypto/e2ee';
import {
  fetchActiveMessagingKey,
  sendEncryptedMessage,
} from '../../crypto/e2eeMessaging';
import { notify } from '../../ui/toast';

const E2EE_MODE = (import.meta.env.REACT_APP_E2EE_MODE || 'auto').toLowerCase();
const PREFER_E2EE = E2EE_MODE !== 'off';
const isEncryptedMsg = (m) => !!(m && m.ciphertext && m.nonce && m.senderEphemeralPubKey);
const keyHint = (keyId) => keyId ? `${String(keyId).slice(0, 8)}…` : 'unknown';
const AI_CHAT_ID = '__ask_ai__';
const AI_CHAT_NAME = 'GhostCache AI';

function makeThreadMessage({ id, type, content, timestamp }) {
  return { id, type, content, timestamp };
}

function welcomeMessage() {
  return makeThreadMessage({
    id: 'ai-welcome',
    type: 'received',
    content: 'Ask me anything. GhostCache AI will respond here.',
    timestamp: new Date().toISOString(),
  });
}

function mergeAiThreadMessages(...groups) {
  const byId = new Map();
  groups.flat().forEach((message) => {
    if (!message?.id || message.id === 'ai-welcome') return;
    byId.set(String(message.id), message);
  });
  const messages = [...byId.values()].sort(
    (a, b) => new Date(a.timestamp).getTime() - new Date(b.timestamp).getTime()
  );
  return messages.length ? messages : [welcomeMessage()];
}

export function useInbox() {
  const [inboxMessages, setInboxMessages] = useState([]);
  const [sentMessages, setSentMessages] = useState([]);
  const [encryptedMerged, setEncryptedMerged] = useState([]);
  const [mergedMessages, setMergedMessages] = useState([]);

  const [selectedUser, setSelectedUser] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isDecrypting, setIsDecrypting] = useState(false);
  const [isSending, setIsSending] = useState(false);
  const [isKeyBusy, setIsKeyBusy] = useState(false);
  const [isImporting, setIsImporting] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [swipeOffsets, setSwipeOffsets] = useState({});
  const [aiMessages, setAiMessages] = useState(() => [welcomeMessage()]);

  const [selfE2EEReady, setSelfE2EEReady] = useState(false);
  const [myActiveKeyId, setMyActiveKeyId] = useState(null);
  const [myLocalKeyId, setMyLocalKeyId] = useState(null);
  const [e2eeState, setE2EEState] = useState('checking');

  const touchStartX = useRef(null);
  const decryptEpoch = useRef(0);
  const navigate = useNavigate();
  const location = useLocation();
  const { user } = useContext(AuthContext);
  useContext(WebSocketContext);

  useEffect(() => {
    if (!user?.id) {
      setAiMessages([welcomeMessage()]);
      return undefined;
    }
    setAiMessages([welcomeMessage()]);
    let cancelled = false;
    const mergeRecovered = (items) => {
      if (cancelled) return;
      const recovered = toThreadMessages(items);
      setAiMessages((current) => mergeAiThreadMessages(recovered, current));
    };
    (async () => {
      try {
        mergeRecovered(await readCachedAiHistory(user.id));
        mergeRecovered(await syncAiHistoryCache(user.id));
      } catch (error) {
        console.warn('AI history synchronization failed; using the local thread.', error);
      }
    })();
    return () => { cancelled = true; };
  }, [user?.id]);

  // --- helpers ---
  const fetchActiveKey = useCallback(async (userId) => {
    // Force fresh every time
    return fetchActiveMessagingKey(userId);
  }, []);

  const probeSelfKey = useCallback(async () => {
    if (!PREFER_E2EE || !user?.id) {
      setSelfE2EEReady(false);
      setMyActiveKeyId(null);
      setMyLocalKeyId(null);
      setE2EEState('missing');
      return { ready: false, state: 'missing' };
    }

    const local = await getLocalMessagingKeyStatus(user);
    let active = null;
    try {
      active = await fetchActiveKey(user.id);
    } catch {
      active = null;
    }

    const activeKeyId = active?.keyId || null;
    const ready = !!(
      local.localReady &&
      local.localKeyId &&
      activeKeyId === local.localKeyId
    );
    const state = ready
      ? 'ready'
      : local.localReady && activeKeyId
        ? 'mismatch'
        : local.localReady
          ? 'local-only'
          : activeKeyId
            ? 'server-only'
            : 'missing';

    setSelfE2EEReady(ready);
    setMyActiveKeyId(activeKeyId);
    setMyLocalKeyId(local.localKeyId || null);
    setE2EEState(state);
    return { ready, state, local, active };
  }, [user, fetchActiveKey]);

  useEffect(() => {
    probeSelfKey().catch(() => {
      setSelfE2EEReady(false);
      setE2EEState('missing');
    });
  }, [probeSelfKey]);

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [inboxData, sentData] = await Promise.all([
        apiFetch('messages/inbox'),
        apiFetch('messages/sent'),
      ]);
      setInboxMessages(inboxData.messages || []);
      setSentMessages(sentData.messages || []);
    } catch (error) {
      console.error('Error fetching messages:', error);
      if (error.status === 401) navigate('/login');
    } finally {
      setIsLoading(false);
    }
  }, [navigate]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const combined = [
      ...inboxMessages.map((m) => ({ ...m, type: 'received' })),
      ...sentMessages.map((m) => ({ ...m, type: 'sent' })),
    ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    setEncryptedMerged(combined);
  }, [inboxMessages, sentMessages]);

  useEffect(() => {
    if (encryptedMerged.length === 0) {
      setMergedMessages([]);
      return;
    }
    const out = encryptedMerged.map((m) => {
      if (!isEncryptedMsg(m)) return m;
      if (m.type === 'sent') return { ...m, content: '[Encrypted message • sent]' };
      if (m.recipientKeyId && myLocalKeyId && m.recipientKeyId !== myLocalKeyId) {
        return {
          ...m,
          content: `[Encrypted for key ${keyHint(m.recipientKeyId)} — restore that key's backup]`,
        };
      }
      return { ...m, content: '[Encrypted message]' };
    });
    setMergedMessages(out);
  }, [encryptedMerged, myLocalKeyId]);

  const groupedMessages = useMemo(() => {
    if (!user) return [];
    const grouped = groupMessagesByPartner(mergedMessages, user).filter(
      (g) => String(g.userId) !== AI_CHAT_ID
    );
    const aiGroup = {
      userId: AI_CHAT_ID,
      avatarUrl: null,
      username: AI_CHAT_NAME,
      isAi: true,
      messages: [...aiMessages].sort(
        (a, b) => new Date(a.timestamp) - new Date(b.timestamp)
      ),
    };
    return [aiGroup, ...grouped].sort(
      (a, b) =>
        new Date(b.messages[b.messages.length - 1]?.timestamp || 0) -
        new Date(a.messages[a.messages.length - 1]?.timestamp || 0)
    );
  }, [mergedMessages, user, aiMessages]);

  const handleSelectUser = useCallback((group) => {
    setSelectedUser(group);
    setShowModal(true);
    setReplyText('');
  }, []);
  const closeModal = useCallback(() => {
    setShowModal(false);
    setSelectedUser(null);
    setReplyText('');
  }, []);

  useEffect(() => {
    if (!showModal) return;
    setSelectedUser((prev) => {
      if (!prev) return prev;
      const fresh = groupedMessages.find((g) => g.userId === prev.userId);
      if (!fresh) return prev;
      const prevSig = prev.messages.map((m) => `${m.id}:${m.content}`).join('|');
      const freshSig = fresh.messages.map((m) => `${m.id}:${m.content}`).join('|');
      return prevSig === freshSig ? prev : fresh;
    });
  }, [groupedMessages, showModal]);

  useEffect(() => {
    const params = new URLSearchParams(location.search);
    const openAiChat = params.get('chat') === 'ai';
    if (!openAiChat || showModal) return;
    const aiGroup = groupedMessages.find((g) => g.isAi);
    if (aiGroup) {
      setSelectedUser(aiGroup);
      setShowModal(true);
      setReplyText('');
    }
  }, [location.search, groupedMessages, showModal]);

  const hasEncryptedInSelected = useMemo(() => {
    if (!selectedUser) return false;
    return selectedUser.messages.some((m) => isEncryptedMsg(m) && m.type === 'received');
  }, [selectedUser]);

  const handleDecryptSelected = useCallback(async ({ method = 'auto' } = {}) => {
    if (!selectedUser) return;
    if (!PREFER_E2EE) {
      notify.info('decrypt-disabled', 'E2EE is disabled in this environment.');
      return;
    }
    setIsDecrypting(true);
    const attempt = ++decryptEpoch.current;
    try {
      const mySk = await getUnlockedPrivateKey(user, { method });
      const localStatus = await getLocalMessagingKeyStatus(user);
      const localKeyId = localStatus.localKeyId || myLocalKeyId;
      const targetIds = new Set(selectedUser.messages.map((m) => m.id));
      const decryptedById = {};
      let decryptedCount = 0;
      let wrongKeyCount = 0;
      let failedCount = 0;

      await Promise.all(
        encryptedMerged.map(async (m) => {
          if (!targetIds.has(m.id)) return;
          if (!isEncryptedMsg(m) || m.type === 'sent') return;

          if (m.recipientKeyId && localKeyId && m.recipientKeyId !== localKeyId) {
            wrongKeyCount += 1;
            decryptedById[m.id] =
              `[Encrypted for key ${keyHint(m.recipientKeyId)} — restore that key's backup]`;
            return;
          }

          try {
            const content = await decryptFromSender({
              ciphertextB64: m.ciphertext,
              nonceB64: m.nonce,
              senderEphemeralPubKeyB64: m.senderEphemeralPubKey,
              myPrivateKeyRaw: mySk,
            });
            decryptedById[m.id] = content;
            decryptedCount += 1;
          } catch (e) {
            console.warn('Decrypt failed for message', m.id, e);
            failedCount += 1;
            decryptedById[m.id] =
              '[Unable to decrypt with this key — the backup may not match the message key]';
          }
        })
      );

      if (attempt !== decryptEpoch.current) return;
      setMergedMessages((prev) =>
        prev.map((m) => (
          Object.prototype.hasOwnProperty.call(decryptedById, m.id)
            ? { ...m, content: decryptedById[m.id] }
            : m
        ))
      );
      if (decryptedCount > 0 && wrongKeyCount === 0 && failedCount === 0) {
        notify.success('decrypt-ok', 'Conversation decrypted.');
      } else if (decryptedCount > 0) {
        notify.info(
          'decrypt-partial',
          `Decrypted ${decryptedCount} message${decryptedCount === 1 ? '' : 's'}; ` +
            `${wrongKeyCount + failedCount} require a different matching backup.`
        );
      } else if (wrongKeyCount > 0) {
        notify.error(
          'decrypt-wrong-key',
          'These messages were encrypted for a different key. Restore the matching cloud backup.'
        );
      } else {
        notify.error(
          'decrypt-no-match',
          'The restored key could not decrypt this conversation. Verify that the backup matches this account.'
        );
      }
    } catch (e) {
      notify.error('decrypt-failed', e?.message || 'Failed to decrypt conversation.');
    } finally {
      setIsDecrypting(false);
    }
  }, [selectedUser, encryptedMerged, myLocalKeyId, user]);

  const handleLockMessages = useCallback(() => {
    decryptEpoch.current += 1;
    lockPrivateKey();
    setMergedMessages(encryptedMerged.map((message) => isEncryptedMsg(message)
      ? { ...message, content: '[Encrypted message]' } : message));
  }, [encryptedMerged]);

  useEffect(() => {
    let timer;
    const refreshLockTimer = () => {
      clearTimeout(timer);
      timer = setTimeout(handleLockMessages, 5 * 60 * 1000);
    };
    refreshLockTimer();
    window.addEventListener('pointerdown', refreshLockTimer, { passive: true });
    window.addEventListener('keydown', refreshLockTimer);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('pointerdown', refreshLockTimer);
      window.removeEventListener('keydown', refreshLockTimer);
      decryptEpoch.current += 1;
      lockPrivateKey();
    };
  }, [handleLockMessages, user?.id]);

  const sendPlaintext = useCallback(async (recipientId, content) => {
    await apiFetch('messages/send', { method: 'POST', body: { recipientId, content } });
  }, []);

  const sendAskAiQuery = useCallback(async (question) => {
    const now = Date.now();
    const sent = makeThreadMessage({
      id: `ai-sent-${now}`,
      type: 'sent',
      content: question,
      timestamp: new Date(now).toISOString(),
    });
    setAiMessages((prev) => [...prev, sent]);
    if (user?.id) {
      await cacheAiHistoryItems(user.id, [sent]).catch(() => {});
    }

    try {
      const response = await askAi(question);
      const reply =
        (typeof response?.message === 'string' && response.message.trim()) ||
        (typeof response === 'string' && response.trim()) ||
        'No answer received.';

      const received = makeThreadMessage({
        id: `ai-recv-${Date.now()}`,
        type: 'received',
        content: reply,
        timestamp: new Date().toISOString(),
      });
      setAiMessages((prev) => [...prev, received]);
      if (user?.id) {
        await cacheAiHistoryItems(user.id, [received]).catch(() => {});
        await flushPendingAiHistory(user.id).catch((error) => {
          console.warn('AI history will retry synchronization later.', error);
        });
      }
    } catch (error) {
      const received = makeThreadMessage({
        id: `ai-err-${Date.now()}`,
        type: 'received',
        content: error?.message || 'AI request failed.',
        timestamp: new Date().toISOString(),
      });
      setAiMessages((prev) => [...prev, received]);
      if (user?.id) {
        await cacheAiHistoryItems(user.id, [{ ...received, remoteEligible: false }]).catch(() => {});
        await flushPendingAiHistory(user.id).catch(() => {});
      }
      throw error;
    }
  }, [user?.id]);

  const labelFor = (u) => u?.username || u?.name || `User ${u?.userId || ''}`;

  // --- Generate/publish key on demand (button) ---
  const handleGenerateKey = useCallback(async () => {
    if (!user?.id) { notify.error('gen-no-login', 'Please log in first.'); return; }
    if (isKeyBusy) return;

    const replaceExisting = e2eeState === 'mismatch';
    if (
      replaceExisting &&
      !window.confirm(
        'Replace both mismatched E2EE keys with a new key? ' +
        'Messages encrypted only to the previous key will no longer be decryptable.'
      )
    ) {
      return;
    }

    setIsKeyBusy(true);
    try {
      const provisioned = replaceExisting
        ? await replaceMessagingKey(user)
        : await ensureMessagingKey(user);
      const status = await probeSelfKey();
      if (!status.ready) {
        throw new Error('The local E2EE key could not be confirmed as active.');
      }

      let backupUpdated = false;
      if (shouldAutoBackupE2eeKey(user, provisioned)) {
        try {
          const payload = await createMessagingKeyBackup(user);
          await apiFetch('e2ee/backup', {
            method: 'PUT',
            body: payload,
            suppressSubscriptionToast: true,
          });
          backupUpdated = true;
        } catch (backupError) {
          if (backupError?.status !== 402) {
            console.error('Automatic E2EE backup failed:', backupError);
            notify.warn(
              'gen-backup-warning',
              'The new key is active, but its cloud backup was not updated. Use Export to Cloud before leaving this device.'
            );
          }
        }
      }

      notify.success(
        'gen-success',
        provisioned.replaced
          ? `New E2EE key activated${backupUpdated ? ' and backed up' : ''}.`
          : `E2EE enabled on this device${backupUpdated ? ' and backed up' : ''}.`
      );
      await fetchData();
    } catch (e) {
      console.error('E2EE setup failed:', e);
      await probeSelfKey().catch(() => {});
      notify.error('gen-error', e?.message || 'E2EE setup failed.');
    } finally {
      setIsKeyBusy(false);
    }
  }, [user, isKeyBusy, e2eeState, fetchData, probeSelfKey]);

  // --- E2EE send with stale-key auto-retry ---
  const sendE2EE = useCallback(async (recipientId, content) => {
    return sendEncryptedMessage({
      recipientId,
      content,
      senderKeyId:
        selfE2EEReady && myActiveKeyId === myLocalKeyId
          ? myActiveKeyId
          : null,
    });
  }, [myActiveKeyId, myLocalKeyId, selfE2EEReady]);

  const handleReplySend = useCallback(async () => {
    if (!replyText.trim()) { notify.error('send-empty', 'Please enter a message.'); return; }
    if (replyText.length > 4000) { notify.error('send-too-long', 'Message too long (max 4000 characters).'); return; }

    setIsSending(true);
    try {
      if (selectedUser?.isAi) {
        await sendAskAiQuery(replyText.trim());
        setReplyText('');
        return;
      }

      const recipientId = selectedUser.userId;

      if (!PREFER_E2EE) {
        await sendPlaintext(recipientId, replyText);
        notify.success('send-plain-ok', 'Message sent (plaintext).');
        setReplyText('');
        await fetchData();
        return;
      }

      try {
        await sendE2EE(recipientId, replyText);
        notify.success('send-e2ee-ok', 'Message sent (E2EE).');
        setReplyText('');
        await fetchData();
      } catch (e) {
        const who = labelFor(selectedUser);
        notify.error(
          'send-e2ee-required',
          e?.message || `${who} hasn't enabled E2EE yet. Ask them to generate their E2EE key.`
        );
      }
    } catch (error) {
      console.error('Error sending message:', error);
      notify.error('send-error', error.message || 'Failed to send message.');
    } finally {
      setIsSending(false);
    }
  }, [replyText, selectedUser, fetchData, sendPlaintext, sendE2EE, sendAskAiQuery]);

  const handleDeleteGroup = useCallback(async (group) => {
    if (group?.isAi || String(group?.userId) === AI_CHAT_ID) {
      notify.info('conv-askai-locked', 'GhostCache AI chat cannot be deleted.');
      return;
    }
    const messageIds = group.messages.map((m) => m.id);
    try {
      await Promise.all(messageIds.map((id) => apiFetch(`messages/${id}`, { method: 'DELETE' })));
      notify.success('conv-deleted', 'Conversation deleted!');
      await fetchData();
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      notify.error('conv-delete-failed', 'Failed to delete conversation.');
    }
  }, [fetchData]);

  const handleTouchStart = useCallback((e, groupId) => {
    touchStartX.current = e.touches[0].clientX;
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: 0 }));
  }, []);
  const handleTouchMove = useCallback((e, groupId) => {
    const currentX = e.touches[0].clientX;
    const diff = (touchStartX.current ?? currentX) - currentX;
    const offset = diff > 0 ? Math.min(diff, 150) : 0;
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: offset }));
  }, []);
  const handleTouchEnd = useCallback((e, group) => {
    const groupId = group.userId;
    const offset = swipeOffsets[groupId] || 0;
    const canDelete = !(group?.isAi || String(group?.userId) === AI_CHAT_ID);
    if (canDelete && offset > 100 && window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: 0 }));
  }, [swipeOffsets, handleDeleteGroup]);

  const handleDeleteClick = useCallback((e, group) => {
    e.stopPropagation();
    if (group?.isAi || String(group?.userId) === AI_CHAT_ID) {
      notify.info('conv-askai-locked-btn', 'GhostCache AI chat cannot be deleted.');
      return;
    }
    if (window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
  }, [handleDeleteGroup]);

  const canDeleteGroup = useCallback(
    (group) => !(group?.isAi || String(group?.userId) === AI_CHAT_ID),
    []
  );

  // -------------------------------
  // Cloud backup import/export
  // -------------------------------
  const handleExportBackup = useCallback(async () => {
    if (isExporting) return;
    setIsExporting(true);
    try {
      if (!user?.id) { notify.error('export-no-login', 'Please log in first.'); return; }
      if (!canUseE2eeCloudBackup(user)) {
        notify.info('e2ee-backup-upgrade', E2EE_CLOUD_BACKUP_UPGRADE_MESSAGE);
        return;
      }
      const payload = await createMessagingKeyBackup(user);
      await apiFetch('e2ee/backup', { method: 'PUT', body: payload });
      notify.success('export-ok', 'Encrypted key backup uploaded to cloud.');
    } catch (err) {
      console.error('Export backup failed:', err);
      notify.error('export-failed', err?.message || 'Could not export the encrypted key backup.');
    } finally {
      setIsExporting(false);
    }
  }, [user, isExporting]);

  const handleImportBackup = useCallback(async () => {
    if (isImporting) return;
    setIsImporting(true);
    try {
      if (!user?.id) { notify.error('import-no-login', 'Please log in first.'); return; }
      if (!canUseE2eeCloudBackup(user)) {
        notify.info('e2ee-backup-upgrade', E2EE_CLOUD_BACKUP_UPGRADE_MESSAGE);
        return;
      }

      const data = await apiFetch('e2ee/backup', { method: 'GET' }); // server returns the JSON blob

      if (!data || typeof data !== 'object' || !data.pub) {
        notify.error('import-bad-format', 'Invalid backup format.');
        return;
      }
      const restored = await restoreMessagingKeyBackup(data, user);
      const status = await probeSelfKey();
      if (!status.ready) {
        throw new Error('The restored E2EE key was not confirmed as active.');
      }
      notify.success(
        'import-ok',
        `Encrypted key ${keyHint(restored.keyId)} restored, verified, and activated.`
      );
    } catch (err) {
      if (err?.status === 404) {
        notify.info('import-404', 'No cloud backup found for this account.');
      } else {
        console.error('Import backup failed:', err);
        await probeSelfKey().catch(() => {});
        notify.error('import-failed', err?.message || 'Could not restore the encrypted key backup.');
      }
    } finally {
      setIsImporting(false);
    }
  }, [user, isImporting, probeSelfKey]);

  return {
    groupedMessages,
    isLoading: isLoading || isDecrypting,
    showModal,
    selectedUser,
    replyText,
    isSending,
    isKeyBusy,
    swipeOffsets,
    selfE2EEReady,
    e2eeState,
    hasEncryptedInSelected,
    setReplyText,
    handleSelectUser,
    closeModal,
    handleReplySend,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleDeleteClick,
    canDeleteGroup,
    // 🔘 expose generator
    handleGenerateKey,
    // 🌩️ cloud backup actions
    handleExportBackup,
    handleImportBackup,
    handleDecryptSelected,
    handleLockMessages,
    probeSelfKey,
    myLocalKeyId,
    // states (optional to wire buttons)
    isDecrypting,
    isImporting,
    isExporting,
  };
}
