import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../../context/AuthContext';
import { useLogin } from '../useLogin';

const mocks = vi.hoisted(() => ({
  useNavigate: vi.fn(),
  navigate: vi.fn(),
  notify: {
    success: vi.fn(),
    error: vi.fn(),
    warn: vi.fn(),
  },
}));

vi.mock('react-router-dom', () => ({
  useNavigate: mocks.useNavigate,
}));

vi.mock('../../../ui/toast', () => ({
  notify: mocks.notify,
}));

vi.mock('../../../utils/api', () => ({
  apiFetch: vi.fn(),
}));

describe('useLogin', () => {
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

  it('submits login credentials and navigates to dashboard on success', async () => {
    const authLogin = vi.fn().mockResolvedValue({ success: true });

    function Harness() {
      latest = useLogin();
      return null;
    }

    await act(async () => {
      root.render(
        <AuthContext.Provider value={{ login: authLogin }}>
          <Harness />
        </AuthContext.Provider>
      );
    });

    await act(async () => {
      latest.handleChange({ target: { name: 'email', value: 'x@y.com' } });
      latest.handleChange({ target: { name: 'password', value: 'abc12345' } });
    });

    const preventDefault = vi.fn();

    await act(async () => {
      await latest.handleSubmit({ preventDefault });
    });

    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(authLogin).toHaveBeenCalledWith({ email: 'x@y.com', password: 'abc12345' });
    expect(mocks.notify.success).toHaveBeenCalledWith('login-success', 'Logged in successfully.');
    expect(mocks.navigate).toHaveBeenCalledWith('/dashboard');
    expect(latest.isSubmitting).toBe(false);
  });
});
