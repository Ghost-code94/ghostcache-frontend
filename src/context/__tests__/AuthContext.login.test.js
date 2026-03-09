import React, { useContext } from 'react';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, AuthProvider } from '../AuthContext';
import { apiFetch } from '../../utils/api';

const navigateMock = vi.fn();

vi.mock('react-router-dom', async () => {
  const actual = await vi.importActual('react-router-dom');
  return {
    ...actual,
    useNavigate: () => navigateMock,
  };
});

vi.mock('../../utils/api', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../../utils/accountStorageIsolation', () => ({
  getStorageOwner: vi.fn(() => null),
  purgeAccountScopedClientStorage: vi.fn(async () => {}),
  setStorageOwner: vi.fn(),
}));

describe('AuthContext login', () => {
  let container;
  let root;
  let auth;

  function CaptureAuth() {
    auth = useContext(AuthContext);
    return null;
  }

  beforeEach(async () => {
    vi.clearAllMocks();
    auth = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    if (root) {
      await act(async () => {
        root.unmount();
      });
    }
    if (container) {
      container.remove();
    }
  });

  it('logs in, refreshes auth state, and navigates to dashboard', async () => {
    apiFetch
      .mockRejectedValueOnce({ status: 401, errorCode: 'UNAUTHORIZED', message: 'Unauthorized' })
      .mockResolvedValueOnce({})
      .mockResolvedValueOnce({ user: { id: 42, email: 'user@example.com' } });

    await act(async () => {
      root.render(
        <AuthProvider>
          <CaptureAuth />
        </AuthProvider>
      );
    });

    let result;
    await act(async () => {
      result = await auth.login({ email: 'user@example.com', password: 'secret' });
    });

    expect(result).toEqual({ success: true });
    expect(apiFetch).toHaveBeenNthCalledWith(2, 'login', {
      method: 'POST',
      body: { email: 'user@example.com', password: 'secret' },
    });
    expect(apiFetch).toHaveBeenNthCalledWith(3, 'user-info', { method: 'GET' });
    expect(navigateMock).toHaveBeenCalledWith('/dashboard');
  });
});
