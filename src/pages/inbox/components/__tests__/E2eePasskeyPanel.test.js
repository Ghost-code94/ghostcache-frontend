import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  list: vi.fn(), supported: vi.fn(), recovery: vi.fn(), enroll: vi.fn(), restore: vi.fn(), unlock: vi.fn(), remove: vi.fn(), local: vi.fn(),
}));
vi.mock('../../../../context/AuthContext', async () => ({ AuthContext: (await import('react')).createContext({ user: { id: 13 } }) }));
vi.mock('../../../../crypto/passkeyPrf', () => ({ listE2eePasskeys: mocks.list, supportsE2eePasskeys: mocks.supported }));
vi.mock('../../../../crypto/e2eeKeys', () => ({
  createMessagingKeyRecovery: mocks.recovery, enrollMessagingPasskey: mocks.enroll,
  getLocalMessagingKeyStatus: mocks.local,
  restoreMessagingKeyBackup: mocks.restore, unlockMessagingKeyWithPasskey: mocks.unlock, removeMessagingPasskey: mocks.remove,
}));
import E2eePasskeyPanel from '../E2eePasskeyPanel';

describe('messaging passkey and recovery controls', () => {
  let container;
  let root;
  const changed = vi.fn(async () => {});
  const locked = vi.fn();
  beforeEach(() => {
    vi.resetAllMocks();
    mocks.list.mockResolvedValue({ enabled: true, credentials: [] });
    mocks.supported.mockReturnValue(true);
    mocks.recovery.mockResolvedValue({ version: 2, ownerUserId: '13', keyId: 'key', wc: { box: 'encrypted-only' } });
    mocks.local.mockResolvedValue({ localReady: true, localKeyId: 'key' });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:encrypted-recovery'), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    container = document.createElement('div'); document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  });
  const toggle = () => container.querySelector('button[aria-expanded]');
  const render = async ({ open = true } = {}) => {
    await act(async () => { root.render(<E2eePasskeyPanel onKeyChanged={changed} onLock={locked} keyId="key" />); });
    if (open) await act(async () => { toggle().click(); });
  };
  const button = (label) => [...container.querySelectorAll('button')].find((node) => node.textContent === label);

  it('starts collapsed with a gentle reminder and opens the existing controls without a device prompt', async () => {
    await render({ open: false });
    const content = document.getElementById(toggle().getAttribute('aria-controls'));
    expect(toggle().getAttribute('aria-expanded')).toBe('false');
    expect(content.hidden).toBe(true);
    expect(toggle().textContent).toContain('Important');
    await act(async () => { toggle().click(); });
    expect(toggle().getAttribute('aria-expanded')).toBe('true');
    expect(content.hidden).toBe(false);
    expect(mocks.enroll).not.toHaveBeenCalled();
    expect(mocks.recovery).not.toHaveBeenCalled();
    await act(async () => { toggle().click(); });
    expect(content.hidden).toBe(true);
  });

  it('requires a recovery download before enrollment and never changes login', async () => {
    await render();
    expect(container.textContent).toContain('does not change how you sign in');
    expect(button('Add passkey').matches(':disabled')).toBe(false);
    await act(async () => { button('Add passkey').click(); });
    expect(mocks.recovery).toHaveBeenCalledWith({ id: 13 });
    expect(mocks.enroll).not.toHaveBeenCalled();
    expect(container.textContent).toContain('click Add passkey again');
    expect(button('Add passkey').disabled).toBe(false);
    expect(container.textContent).toContain('Recovery saved for this messaging key');
    // Collapsing the section must preserve recovery progress for this key.
    await act(async () => { toggle().click(); });
    await act(async () => { toggle().click(); });
    await act(async () => { button('Add passkey').click(); });
    expect(mocks.enroll).toHaveBeenCalledWith({ id: 13 }, 'My messaging passkey');
    expect(container.textContent).toContain('existing messaging key and passphrase are unchanged');
  });

  it('reports failed recovery and lets the user retry without enrolling', async () => {
    mocks.recovery.mockRejectedValueOnce(new Error('The E2EE passphrase is incorrect.'));
    await render();
    await act(async () => { button('Add passkey').click(); });
    expect(container.querySelector('[role=alert]').textContent).toContain('passphrase is incorrect');
    expect(button('Add passkey').matches(':disabled')).toBe(false);
    expect(mocks.enroll).not.toHaveBeenCalled();
    await act(async () => { button('Add passkey').click(); });
    expect(mocks.recovery).toHaveBeenCalledTimes(2);
    expect(mocks.enroll).not.toHaveBeenCalled();
  });

  it('requires recovery again when the actual key changes before the parent refreshes', async () => {
    await render();
    await act(async () => { button('Add passkey').click(); });
    mocks.local.mockResolvedValue({ localReady: true, localKeyId: 'replacement' });
    mocks.recovery.mockResolvedValue({ ownerUserId: '13', keyId: 'replacement' });
    await act(async () => { button('Add passkey').click(); });
    expect(mocks.recovery).toHaveBeenCalledTimes(2);
    expect(mocks.enroll).not.toHaveBeenCalled();
    await act(async () => { button('Add passkey').click(); });
    expect(mocks.enroll).toHaveBeenCalledTimes(1);
  });

  it('explains how to set up a missing key without silently generating one', async () => {
    mocks.local.mockResolvedValue({ localReady: false, localKeyId: null });
    await render();
    await act(async () => { button('Add passkey').click(); });
    expect(container.querySelector('[role=alert]').textContent).toContain('Generate Key');
    expect(mocks.recovery).not.toHaveBeenCalled();
    expect(mocks.enroll).not.toHaveBeenCalled();
  });

  it('keeps enrollment enabled when the parent key probe catches up after recovery export', async () => {
    const probe = vi.fn(async () => {});
    await act(async () => {
      root.render(<E2eePasskeyPanel onKeyChanged={probe} onLock={locked} keyId={null} />);
    });
    await act(async () => { toggle().click(); });
    await act(async () => { button('Download encrypted recovery file').click(); });
    expect(probe).toHaveBeenCalled();

    await act(async () => {
      root.render(<E2eePasskeyPanel onKeyChanged={probe} onLock={locked} keyId="key" />);
    });
    expect(button('Add passkey').disabled).toBe(false);
  });

  it('keeps recovery import available with passkeys disabled or discovery unavailable', async () => {
    mocks.list.mockRejectedValue(new Error('API unavailable'));
    await render();
    expect(button('Add passkey')).toBeUndefined();
    expect(container.querySelector('input[type=file]').disabled).toBe(false);
    expect(button('Download encrypted recovery file')).toBeDefined();
    await act(async () => { button('Download encrypted recovery file').click(); });
    expect(container.textContent).toContain('Recovery file downloaded');
  });

  it('explains unsupported browsers on click without attempting enrollment', async () => {
    mocks.supported.mockReturnValue(false);
    await render();
    expect(button('Add passkey').matches(':disabled')).toBe(false);
    await act(async () => { button('Add passkey').click(); });
    expect(container.querySelector('[role=alert]').textContent).toContain('unavailable in this browser');
    expect(mocks.enroll).not.toHaveBeenCalled();
    expect(mocks.recovery).not.toHaveBeenCalled();
    expect(button('Download encrypted recovery file').closest('fieldset').disabled).toBe(false);
    expect(container.textContent).toContain('unavailable in this browser');
    await act(async () => { button('Lock messages').click(); });
    expect(locked).toHaveBeenCalledTimes(1);
  });
});
