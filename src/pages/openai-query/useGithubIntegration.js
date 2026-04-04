import { useCallback, useContext, useEffect, useRef, useState } from 'react';
import { apiFetch } from '../../utils/api';
import { notify } from '../../ui/toast';
import { AuthContext } from '../../context/AuthContext';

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
  const { user } = useContext(AuthContext);
  const [isLoadingStatus, setIsLoadingStatus] = useState(false);
  const [isLoadingRepos, setIsLoadingRepos] = useState(false);
  const [isConnecting, setIsConnecting] = useState(false);
  const [isSavingRepo, setIsSavingRepo] = useState(false);
  const [isDisconnecting, setIsDisconnecting] = useState(false);

  const [connected, setConnected] = useState(false);
  const [login, setLogin] = useState('');
  const [repo, setRepo] = useState('');
  const [branch, setBranch] = useState('main');
  const [repos, setRepos] = useState([]);
  const statusRequestSeq = useRef(0);
  const repoRequestSeq = useRef(0);

  const resetGithubState = useCallback(() => {
    setConnected(false);
    setLogin('');
    setRepo('');
    setBranch('main');
    setRepos([]);
  }, []);

  const refreshRepos = useCallback(async () => {
    const requestSeq = ++repoRequestSeq.current;
    setIsLoadingRepos(true);
    try {
      const list = await apiFetch('integrations/github/repos', { method: 'GET' });
      if (requestSeq !== repoRequestSeq.current) return;
      const normalized = Array.isArray(list)
        ? list
            .map((r) => ({
              fullName: String(r?.fullName || '').trim(),
              name: String(r?.name || '').trim(),
              defaultBranch: String(r?.defaultBranch || '').trim() || 'main',
              privateRepo: Boolean(r?.privateRepo),
            }))
            .filter((r) => r.fullName)
        : [];
      setRepos(normalized);
    } catch (err) {
      if (requestSeq !== repoRequestSeq.current) return;
      setRepos([]);
      const msg = err?.message || 'Failed to load GitHub repositories.';
      notify.error('github-repos-failed', msg);
    } finally {
      if (requestSeq === repoRequestSeq.current) {
        setIsLoadingRepos(false);
      }
    }
  }, []);

  const refreshStatus = useCallback(async () => {
    const requestSeq = ++statusRequestSeq.current;
    setIsLoadingStatus(true);
    try {
      const status = await apiFetch('integrations/github/status', { method: 'GET' });
      if (requestSeq !== statusRequestSeq.current) return;
      const isConnected = Boolean(status?.connected);
      setConnected(isConnected);
      setLogin(String(status?.login || ''));
      setRepo(String(status?.repo || ''));
      setBranch(String(status?.branch || 'main'));
      if (isConnected) {
        await refreshRepos();
      } else {
        setRepos([]);
      }
    } catch (err) {
      if (requestSeq !== statusRequestSeq.current) return;
      resetGithubState();
      const msg = err?.message || 'Failed to load GitHub integration status.';
      notify.error('github-status-failed', msg);
    } finally {
      if (requestSeq === statusRequestSeq.current) {
        setIsLoadingStatus(false);
      }
    }
  }, [refreshRepos, resetGithubState]);

  useEffect(() => {
    statusRequestSeq.current += 1;
    repoRequestSeq.current += 1;
    resetGithubState();
    if (user?.id) {
      refreshStatus();
    }
  }, [refreshStatus, resetGithubState, user?.id]);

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

  const saveRepoSettings = useCallback(async (opts = {}) => {
    const { repo: repoOverride, branch: branchOverride, silent = false } = opts;
    const normalizedRepo = normalizeRepo(repoOverride ?? repo);
    if (!normalizedRepo) {
      if (!silent) notify.warn('github-repo-invalid', 'Use owner/repo or a full github.com URL.');
      return;
    }

    setIsSavingRepo(true);
    try {
      const normalizedBranch = normalizeBranch(branchOverride ?? branch);
      await apiFetch('integrations/github/repo', {
        method: 'POST',
        body: {
          repo: normalizedRepo,
          branch: normalizedBranch,
        },
      });
      setRepo(normalizedRepo);
      setBranch(normalizedBranch);
      if (!silent) notify.success('github-repo-saved', 'GitHub repo settings saved.');
    } catch (err) {
      if (!silent) {
        const msg = err?.message || 'Failed to save GitHub repo settings.';
        notify.error('github-repo-save-failed', msg);
      }
      throw err;
    } finally {
      setIsSavingRepo(false);
    }
  }, [repo, branch]);

  const selectRepo = useCallback((nextRepo) => {
    const normalizedRepo = normalizeRepo(nextRepo);
    setRepo(normalizedRepo);
    const match = repos.find((r) => r.fullName === normalizedRepo);
    if (match?.defaultBranch) {
      setBranch(match.defaultBranch);
    }
  }, [repos]);

  const disconnect = useCallback(async () => {
    setIsDisconnecting(true);
    try {
      await apiFetch('integrations/github/disconnect', { method: 'POST' });
      setConnected(false);
      setLogin('');
      setRepo('');
      setBranch('main');
      setRepos([]);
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
    isLoadingRepos,
    isConnecting,
    isSavingRepo,
    isDisconnecting,
    connected,
    login,
    repo,
    branch,
    repos,
    setRepo,
    setBranch,
    selectRepo,
    connect,
    disconnect,
    saveRepoSettings,
    refreshStatus,
    refreshRepos,
  };
}
