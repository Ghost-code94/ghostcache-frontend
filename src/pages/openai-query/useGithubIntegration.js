import { useCallback, useEffect, useState } from 'react';
import { apiFetch } from '../../utils/api';
import { notify } from '../../ui/toast';

function normalizeRepo(raw) {
  const v = String(raw || '').trim();
  if (!v) return '';
  const direct = v.replace(/\.git$/i, '');
  if (/^[A-Za-z0-9_.-]+\/[A-Za-z0-9_.-]+$/.test(direct)) return direct;

  const m = direct.match(/^https?:\/\/github\.com\/([A-Za-z0-9_.-]+)\/([A-Za-z0-9_.-]+)(?:\/.*)?$/i);
  if (m) return `${m[1]}/${m[2]}`;
  return '';
}

function normalizeBranch(raw) {
  const v = String(raw || '').trim();
  if (!v) return 'main';
  return /^[A-Za-z0-9._/-]{1,120}$/.test(v) ? v : 'main';
}

export function useGithubIntegration() {
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSavingRepo, setIsSavingRepo] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const [connected, setConnected] = useState(false);
  const [login, setLogin] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');

  const refreshStatus = useCallback(async () => {
    setIsLoadingStatus(true);
    try {
      const status = await apiFetch('integrations/github/status', { method: 'GET' });
      setConnected(Boolean(status?.connected));
      setLogin(String(status?.login || ''));
      setRepo(String(status?.repo || ''));
      setBranch(String(status?.branch || 'main'));
    } catch (err) {
      const msg = err?.message || 'Failed to load GitHub integration status.';
      notify.error('github-status-failed', msg);
    } finally {
      setIsLoadingStatus(false);
    }
  }, []);

  useEffect(() => {
    refreshStatus();
  }, [refreshStatus]);

  const connect = useCallback(async () => {
    setIsConnecting(true);
    try {
      const next = `${window.location.pathname}${window.location.search}`;
      const data = await apiFetch(`integrations/github/connect-url?next=${encodeURIComponent(next)}`, {
        method: 'GET',
      });
      const url = String(data?.url || '');
      if (!url) throw new Error('GitHub connect URL was empty.');
      window.location.assign(url);
    } catch (err) {
      const msg = err?.message || 'Failed to start GitHub OAuth flow.';
      notify.error('github-connect-failed', msg);
      setIsConnecting(false);
    }
  }, []);

  const saveRepoSettings = useCallback(async () => {
    const normalizedRepo = normalizeRepo(repo);
    if (!normalizedRepo) {
      notify.warn('github-repo-invalid', 'Use owner/repo or a full github.com URL.');
      return;
    }

    setIsSavingRepo(true);
    try {
      const normalizedBranch = normalizeBranch(branch);
      await apiFetch('integrations/github/repo', {
        method: 'POST',
        body: {
          repo: normalizedRepo,
          branch: normalizedBranch,
        },
      });
      setRepo(normalizedRepo);
      setBranch(normalizedBranch);
      notify.success('github-repo-saved', 'GitHub repo settings saved.');
    } catch (err) {
      const msg = err?.message || 'Failed to save GitHub repo settings.';
      notify.error('github-repo-save-failed', msg);
    } finally {
      setIsSavingRepo(false);
    }
  }, [repo, branch]);

  const disconnect = useCallback(async () => {
    setIsDisconnecting(true);
    try {
      await apiFetch('integrations/github/disconnect', { method: 'POST' });
      setConnected(false);
      setLogin('');
      setRepo('');
      setBranch('main');
      notify.success('github-disconnected', 'GitHub disconnected.');
    } catch (err) {
      const msg = err?.message || 'Failed to disconnect GitHub.';
      notify.error('github-disconnect-failed', msg);
    } finally {
      setIsDisconnecting(false);
    }
  }, []);

  return {
    isLoadingStatus,
    isConnecting,
    isSavingRepo,
    isDisconnecting,
    connected,
    login,
    repo,
    branch,
    setRepo,
    setBranch,
    connect,
    disconnect,
    saveRepoSettings,
    refreshStatus,
  };
}
