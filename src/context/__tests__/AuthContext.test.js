import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext, AuthProvider } from '../AuthContext';

const mocks = vi.hoisted(() => ({
  useNavigate: vi.fn(),
  navigate: vi.fn(),
  apiFetch: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: mocks.useNavigate,
}));

vi.mock('../../utils/api', () => ({
  apiFetch: mocks.apiFetch,
}));

vi.mock('../../ui/toast', () => ({
  notify: {
    once: vi.fn(),
  },
}));

vi.mock('../../utils/accountStorageIsolation', () => ({
  getStorageOwner: vi.fn(() => null),
  purgeAccountScopedClientStorage: vi.fn(async () => {}),
  setStorageOwner: vi.fn(),
}));

describe('AuthContext signup', () => {
  let container;
  let root;
  let contextValue;

  beforeEach(() => {
    vi.clearAllMocks();
    mocks.useNavigate.mockReturnValue(mocks.navigate);

    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    contextValue = undefined;
  });

  it('creates an account and returns a success response', async () => {
    const formData = {
      email: 'new-user@example.com',
      password: 'abc12345',
      firstName: 'New',
      lastName: 'User',
    };

    mocks.apiFetch.mockImplementation(async (endpoint) => {
      if (endpoint === 'user-info') return {};
      if (endpoint === 'create_account') return { message: 'Account created.' };
      return {};
    });

    function Harness() {
      contextValue = React.useContext(AuthContext);
      return null;
    }

    await act(async () => {
      root.render(
        <AuthProvider>
          <Harness />
        </AuthProvider>
      );
    });

    let result;
    await act(async () => {
      result = await contextValue.signup(formData);
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith('create_account', {
      method: 'POST',
      body: formData,
    });
    expect(result).toEqual({
      success: true,
      message: 'Account created.',
    });
  });
});
