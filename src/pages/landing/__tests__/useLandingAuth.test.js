import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../../context/AuthContext';
import CreateAccountModal from '../modals/CreateAccountModal';
import LoginModal from '../modals/LoginModal';
import { useLandingAuth } from '../useLandingAuth';

const SUPPORT_MESSAGE =
  'This account has been disabled. Please contact support at support@ghostcache.app.';

const mocks = vi.hoisted(() => ({
  location: {
    pathname: '/',
    search: '',
    hash: '',
  },
  navigate: vi.fn(),
  login: vi.fn(),
  signup: vi.fn(),
  resendVerificationEmail: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  useLocation: () => mocks.location,
  useNavigate: () => mocks.navigate,
}));

vi.mock('react-modal', () => ({
  default: ({ children, isOpen }) => (isOpen ? <div>{children}</div> : null),
}));

describe('landing authentication feedback', () => {
  let container;
  let root;
  let latest;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    mocks.location = {
      pathname: '/',
      search: '',
      hash: '',
    };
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
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  });

  const renderHarness = async (modal) => {
    function Harness() {
      latest = useLandingAuth();

      if (modal === 'create') {
        return (
          <CreateAccountModal
            isOpen
            onClose={() => {}}
            formData={latest.formData}
            onChange={latest.handleCreateInputChange}
            onSubmit={latest.handleCreateAccount}
            isSubmitting={latest.isSubmittingCreate}
            responseMessage={latest.createResponseMessage}
            responseIsError={latest.createResponseIsError}
          />
        );
      }

      return (
        <LoginModal
          isOpen={latest.showLogin}
          onClose={() => {}}
          loginData={latest.loginData}
          onChange={latest.handleLoginInputChange}
          onSubmit={latest.handleLogin}
          isSubmitting={latest.isSubmittingLogin}
          responseMessage={latest.loginResponseMessage}
          responseIsError={latest.loginResponseIsError}
          showResend={latest.showResendVerification}
          onResend={latest.handleResendVerification}
        />
      );
    }

    await act(async () => {
      root.render(
        <AuthContext.Provider
          value={{
            login: mocks.login,
            signup: mocks.signup,
            resendVerificationEmail: mocks.resendVerificationEmail,
          }}
        >
          <Harness />
        </AuthContext.Provider>
      );
    });
  };

  it('shows an OAuth callback error and removes only that query parameter', async () => {
    mocks.location = {
      pathname: '/',
      search: `?campaign=summer&oauth_error=${encodeURIComponent(SUPPORT_MESSAGE)}`,
      hash: '#home',
    };

    await renderHarness('login');

    const alert = container.querySelector('[role="alert"]');
    expect(latest.showLogin).toBe(true);
    expect(latest.loginResponseMessage).toBe(SUPPORT_MESSAGE);
    expect(latest.loginResponseIsError).toBe(true);
    expect(alert?.textContent).toBe(SUPPORT_MESSAGE);
    expect(alert?.classList.contains('error')).toBe(true);
    expect(mocks.navigate).toHaveBeenCalledWith(
      {
        pathname: '/',
        search: '?campaign=summer',
        hash: '#home',
      },
      { replace: true }
    );
  });

  it('styles the disabled-account registration response as an error', async () => {
    mocks.signup.mockResolvedValue({ success: false, error: SUPPORT_MESSAGE });
    await renderHarness('create');

    await act(async () => {
      latest.setFormData({
        name: 'Disabled User',
        email: 'disabled@example.test',
        password: 'Password1',
      });
    });

    const preventDefault = vi.fn();
    await act(async () => {
      await latest.handleCreateAccount({ preventDefault });
    });

    const alert = container.querySelector('[role="alert"]');
    expect(preventDefault).toHaveBeenCalledTimes(1);
    expect(latest.createResponseMessage).toBe(SUPPORT_MESSAGE);
    expect(latest.createResponseIsError).toBe(true);
    expect(alert?.textContent).toBe(SUPPORT_MESSAGE);
    expect(alert?.classList.contains('error')).toBe(true);
  });
});
