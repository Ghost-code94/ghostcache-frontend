import React from 'react';
import { createRoot } from 'react-dom/client';
import { flushSync } from 'react-dom';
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
    root.unmount();
    container.remove();
    latest = undefined;
  });

  it('creates an account and switches to login flow on success', async () => {
    const signup = vi.fn().mockResolvedValue({
      success: true,
      message: 'Account created successfully.',
    });
    const login = vi.fn();
    const resendVerificationEmail = vi.fn();

    function Harness() {
      latest = useLandingAuth();
      return null;
    }

    flushSync(() => {
      root.render(
        <AuthContext.Provider value={{ signup, login, resendVerificationEmail }}>
          <Harness />
        </AuthContext.Provider>
      );
    });

    flushSync(() => {
      latest.setShowCreateAccount(true);
      latest.handleCreateInputChange({ target: { name: 'name', value: 'Jane Doe' } });
      latest.handleCreateInputChange({ target: { name: 'email', value: 'jane@example.com' } });
      latest.handleCreateInputChange({ target: { name: 'password', value: 'StrongPass123!' } });
    });

    const preventDefault = vi.fn();
    await latest.handleCreateAccount({ preventDefault });
    await new Promise((resolve) => setTimeout(resolve, 0));

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(signup).toHaveBeenCalledWith({
      name: 'Jane Doe',
      email: 'jane@example.com',
      password: 'StrongPass123!',
    });
    expect(latest.showCreateAccount).toBe(false);
    expect(latest.showLogin).toBe(true);
    expect(latest.loginData.email).toBe('jane@example.com');
    expect(latest.loginResponseMessage).toBe('Account created successfully.');
    expect(latest.createResponseMessage).toBe('');
    expect(latest.isSubmittingCreate).toBe(false);
  });
});
