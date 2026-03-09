import React, { useContext } from 'react';
import { beforeEach, afterEach, describe, expect, it, vi } from 'vitest';
import { act } from 'react';
import { createRoot } from 'react-dom/client';
import { AuthContext, AuthProvider } from '../AuthContext';
import { apiFetch } from '../../utils/api';

const navigateMock = vi.fn();

vi.mock('react-router-dom', () => ({
  useNavigate: () => navigateMock,
}));

vi.mock('../../utils/api', () => ({
  apiFetch: vi.fn(),
}));

vi.mock('../../utils/accountStorageIsolation', () => ({
  getStorageOwner: vi.fn(() => null),
  purgeAccountScopedClientStorage: vi.fn(async () => {}),
  setStorageOwner: vi.fn(),
}));

let authApi;

function Probe() {
  authApi = useContext(AuthContext);
  return null;
}

describe('AuthContext login', () => {
  let container;
  let root;

  beforeEach(() => {
    vi.clearAllMocks();
    authApi = null;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(async () => {
    await act(async () => {
      root.unmount();
    });
    container.remove();
  });

  it('logs in and navigates to dashboard on success', async () => {
    apiFetch.mockImplementation(async (endpoint) => {
      if (endpoint === 'login') return { ok: true };
      if (endpoint === 'user-info') {
        return {
          id: 42,
          email: 'person@example.com',
          isEmailVerified: true,
        };
      }
      throw new Error(`Unexpected endpoint: ${endpoint}`);
    });

    await act(async () => {
      root.render(
        <AuthProvider>
          <Probe />
        </AuthProvider>
      );
    });

    const credentials = { email: 'person@example.com', password: 'topsecret' };
    let result;

    await act(async () => {
      result = await authApi.login(credentials);
    });

    expect(result).toEqual({ success: true });
    expect(apiFetch).toHaveBeenCalledWith('login', {
      method: 'POST',
      body: credentials,
    });
    expect(apiFetch).toHaveBeenCalledWith('user-info', { method: 'GET' });
    expect(navigateMock).toHaveBeenCalledWith('/dashboard');
  });
});
