import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  list: vi.fn(), supported: vi.fn(), recovery: vi.fn(), setup: vi.fn(), restore: vi.fn(),
  unlock: vi.fn(), remove: vi.fn(), email: vi.fn(), recoverCode: vi.fn(),
}));
vi.mock('../../../../context/AuthContext', async () => ({ AuthContext: (await import('react')).createContext({ user: { id: 13 } }) }));
vi.mock('../../../../crypto/passkeyPrf', () => ({ listE2eePasskeys: mocks.list, supportsE2eePasskeys: mocks.supported }));
vi.mock('../../../../crypto/e2eeKeys', () => ({
  createMessagingKeyRecovery: mocks.recovery, setupMessagingPasskey: mocks.setup,
  restoreMessagingKeyBackup: mocks.restore, unlockMessagingKeyWithPasskey: mocks.unlock,
  removeMessagingPasskey: mocks.remove, emailMessagingRecovery: mocks.email,
  recoverMessagingKeyWithCode: mocks.recoverCode,
}));
import E2eePasskeyPanel from '../../../../components/e2ee/MessagingPasskeyPanel';
import { AuthContext } from '../../../../context/AuthContext';

describe('shared messaging passkey setup and recovery controls', () => {
  let container;
  let root;
  const changed = vi.fn(async () => {});
  const locked = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.list.mockResolvedValue({ enabled: true, passkeyFirstEnabled: true, recoveryAvailable: false, credentials: [] });
    mocks.supported.mockReturnValue(true);
    mocks.setup.mockResolvedValue({ recoveryAvailable: true });
    container = document.createElement('div'); document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount()); container.remove(); vi.restoreAllMocks();
  });
  const toggle = () => container.querySelector('button[aria-expanded]');
  const render = async ({ open = true, openRequest = 0 } = {}) => {
    await act(async () => { root.render(<E2eePasskeyPanel onKeyChanged={changed} onLock={locked} openRequest={openRequest} />); });
    if (open && toggle().getAttribute('aria-expanded') !== 'true') await act(async () => { toggle().click(); });
  };
  const button = (label) => [...container.querySelectorAll('button')].find((node) => node.textContent === label);

  it('starts collapsed and can be opened by either page without prompting the device', async () => {
    await render({ open: false });
    const content = document.getElementById(toggle().getAttribute('aria-controls'));
    expect(content.hidden).toBe(true);
    expect(toggle().textContent).toContain('Important');
    await render({ open: false, openRequest: 1 });
    expect(content.hidden).toBe(false);
    expect(mocks.setup).not.toHaveBeenCalled();
    await act(async () => { toggle().click(); });
    expect(content.hidden).toBe(true);
  });

  it('starts passkey-first setup with one click and no recovery-file prerequisite', async () => {
    await render();
    expect(button('Set up with a passkey').matches(':disabled')).toBe(false);
    await act(async () => { button('Set up with a passkey').click(); });
    expect(mocks.setup).toHaveBeenCalledWith({ id: 13 }, 'My messaging passkey');
    expect(mocks.recovery).not.toHaveBeenCalled();
    expect(container.textContent).toContain('Your recovery code is in your account email');
  });

  it('reports email failure without asking the user to generate another key', async () => {
    mocks.setup.mockResolvedValue({ recoveryAvailable: false });
    await render();
    await act(async () => { button('Set up with a passkey').click(); });
    expect(container.textContent).toContain('Your passkey is ready, but the recovery email could not be sent');
    expect(mocks.setup).toHaveBeenCalledTimes(1);
  });

  it('nudges existing passkey owners to email recovery without enrolling again', async () => {
    mocks.list.mockResolvedValue({ enabled: true, passkeyFirstEnabled: true, recoveryAvailable: false,
      credentials: [{ credentialId: 'existing', keyId: 'key', name: 'Phone' }] });
    await render();
    expect(toggle().textContent).toContain('Email your recovery code to finish setup');
    await act(async () => { button('Email recovery code').click(); });
    expect(mocks.email).toHaveBeenCalledWith({ id: 13 }, 'existing');
    expect(mocks.setup).not.toHaveBeenCalled();
  });

  it('ignores an old account operation after switching accounts', async () => {
    let finish;
    mocks.setup.mockReturnValue(new Promise((resolve) => { finish = resolve; }));
    await render();
    await act(async () => { button('Set up with a passkey').click(); });
    await act(async () => {
      root.render(<AuthContext.Provider value={{ user: { id: 14 } }}>
        <E2eePasskeyPanel onKeyChanged={changed} onLock={locked} />
      </AuthContext.Provider>);
    });
    await act(async () => { finish({ recoveryAvailable: true }); });
    expect(changed).not.toHaveBeenCalled();
    expect(container.textContent).not.toContain('Your messaging passkey is ready.');
  });

  it('preserves actionable setup errors and permits retry', async () => {
    mocks.setup.mockRejectedValueOnce(new Error('Recover your existing messaging key before continuing.'));
    await render();
    await act(async () => { button('Set up with a passkey').click(); });
    expect(container.querySelector('[role=alert]').textContent).toContain('Recover your existing messaging key');
    expect(button('Set up with a passkey').matches(':disabled')).toBe(false);
    await act(async () => { button('Set up with a passkey').click(); });
    expect(mocks.setup).toHaveBeenCalledTimes(2);
  });

  it('clears the code from the input even when recovery fails', async () => {
    mocks.recoverCode.mockRejectedValue(new Error('Wrong recovery code'));
    await render();
    const input = container.querySelector('input[type=password]');
    await act(async () => {
      Object.getOwnPropertyDescriptor(HTMLInputElement.prototype, 'value').set.call(input, 'secret-code');
      input.dispatchEvent(new Event('input', { bubbles: true }));
    });
    await act(async () => { button('Recover with email code').click(); });
    expect(mocks.recoverCode).toHaveBeenCalledWith({ id: 13 }, 'secret-code');
    expect(input.value).toBe('');
    expect(container.querySelector('[role=alert]').textContent).toContain('Wrong recovery code');
  });

  it('keeps previous backup recovery accessible when capability discovery fails', async () => {
    mocks.list.mockRejectedValue(new Error('API unavailable'));
    await render();
    expect(button('Set up with a passkey')).toBeUndefined();
    expect(container.querySelector('.e2ee-legacy-recovery summary').textContent).toContain('Previous');
    expect(container.querySelector('input[type=file]')).not.toBeNull();
  });

  it('explains unsupported browsers without attempting enrollment', async () => {
    mocks.supported.mockReturnValue(false);
    await render();
    await act(async () => { button('Set up with a passkey').click(); });
    expect(container.querySelector('[role=alert]').textContent).toContain('unavailable in this browser');
    expect(mocks.setup).not.toHaveBeenCalled();
  });
});
