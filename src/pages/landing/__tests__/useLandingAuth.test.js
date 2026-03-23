import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../../context/AuthContext';
import { useLandingAuth } from '../useLandingAuth';

const mocks = vi.hoisted(() => ({
  useNavigate: vi.fn(),
  navigate: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useNavigate: mocks.useNavigate,
}));

describe('useLandingAuth', () => {
  let container;
  let root;
  let latest;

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
    latest = undefined;
  });

  it('creates an account and prepares login state on success', async () => {
    const authSignup = vi.fn().mockResolvedValue({
      success: true,
      message: 'Account created. Verify email.',
    });

    function Harness() {
      latest = useLandingAuth();
      return null;
    }

    await act(async () => {
      root.render(
        <AuthContext.Provider value={{ signup: authSignup, login: vi.fn(), resendVerificationEmail: vi.fn() }}>
          <Harness />
        </AuthContext.Provider>
      );
    });

    await act(async () => {
      latest.setShowCreateAccount(true);
      latest.handleCreateInputChange({ target: { name: 'name', value: 'Ada Lovelace' } });
      latest.handleCreateInputChange({ target: { name: 'email', value: 'ada@example.com' } });
      latest.handleCreateInputChange({ target: { name: 'password', value: 'pass123456' } });
    });

    const preventDefault = vi.fn();

    await act(async () => {
      await latest.handleCreateAccount({ preventDefault });
    });

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(authSignup).toHaveBeenCalledWith({
      name: 'Ada Lovelace',
      email: 'ada@example.com',
      password: 'pass123456',
    });
    expect(latest.showCreateAccount).toBe(false);
    expect(latest.showLogin).toBe(true);
    expect(latest.loginData.email).toBe('ada@example.com');
    expect(latest.loginResponseMessage).toBe('Account created. Verify email.');
    expect(latest.createResponseMessage).toBe('');
    expect(latest.isSubmittingCreate).toBe(false);
  });
});
