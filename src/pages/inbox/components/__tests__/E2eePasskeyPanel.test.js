import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

const mocks = vi.hoisted(() => ({
  list: vi.fn(), supported: vi.fn(), recovery: vi.fn(), enroll: vi.fn(), restore: vi.fn(), unlock: vi.fn(), remove: vi.fn(),
}));
vi.mock('../../../../context/AuthContext', async () => ({ AuthContext: (await import('react')).createContext({ user: { id: 13 } }) }));
vi.mock('../../../../crypto/passkeyPrf', () => ({ listE2eePasskeys: mocks.list, supportsE2eePasskeys: mocks.supported }));
vi.mock('../../../../crypto/e2eeKeys', () => ({
  createMessagingKeyRecovery: mocks.recovery, enrollMessagingPasskey: mocks.enroll,
  restoreMessagingKeyBackup: mocks.restore, unlockMessagingKeyWithPasskey: mocks.unlock, removeMessagingPasskey: mocks.remove,
}));
import E2eePasskeyPanel from '../E2eePasskeyPanel';

describe('messaging passkey and recovery controls', () => {
  let container;
  let root;
  const changed = vi.fn(async () => {});
  const locked = vi.fn();
  beforeEach(() => {
    vi.clearAllMocks();
    mocks.list.mockResolvedValue({ enabled: true, credentials: [] });
    mocks.supported.mockReturnValue(true);
    mocks.recovery.mockResolvedValue({ version: 2, ownerUserId: '13', keyId: 'key', wc: { box: 'encrypted-only' } });
    vi.stubGlobal('URL', { createObjectURL: vi.fn(() => 'blob:encrypted-recovery'), revokeObjectURL: vi.fn() });
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {});
    container = document.createElement('div'); document.body.appendChild(container);
    root = createRoot(container);
  });
  afterEach(() => {
    act(() => root.unmount()); container.remove(); vi.restoreAllMocks(); vi.unstubAllGlobals();
  });
  const render = () => act(async () => { root.render(<E2eePasskeyPanel onKeyChanged={changed} onLock={locked} keyId="key" />); });
  const button = (label) => [...container.querySelectorAll('button')].find((node) => node.textContent === label);

  it('requires a recovery download before enrollment and never changes login', async () => {
    await render();
    expect(container.textContent).toContain('does not change how you sign in');
    expect(button('Add passkey').disabled).toBe(true);
    await act(async () => { button('Download encrypted recovery file').click(); });
    expect(mocks.recovery).toHaveBeenCalledWith({ id: 13 });
    expect(button('Add passkey').disabled).toBe(false);
    expect(container.textContent).toContain('Recovery saved for this messaging key');
    await act(async () => { button('Add passkey').click(); });
    expect(mocks.enroll).toHaveBeenCalledWith({ id: 13 }, 'My messaging passkey');
    expect(container.textContent).toContain('existing messaging key and passphrase are unchanged');
  });

  it('keeps enrollment enabled when the parent key probe catches up after recovery export', async () => {
    const probe = vi.fn(async () => {});
    await act(async () => {
      root.render(<E2eePasskeyPanel onKeyChanged={probe} onLock={locked} keyId={null} />);
    });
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

  it('does not offer enrollment in an unsupported browser but keeps recovery usable', async () => {
    mocks.supported.mockReturnValue(false);
    await render();
    expect(button('Add passkey').closest('fieldset').disabled).toBe(true);
    expect(button('Download encrypted recovery file').closest('fieldset').disabled).toBe(false);
    expect(container.textContent).toContain('unavailable in this browser');
    await act(async () => { button('Lock messages').click(); });
    expect(locked).toHaveBeenCalledTimes(1);
  });
});
