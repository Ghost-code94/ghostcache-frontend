import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter } from 'react-router-dom';

const mocks = vi.hoisted(() => ({
  useTopBar: vi.fn(),
}));

vi.mock('../useTopBar', () => ({
  default: mocks.useTopBar,
}));

import TopBar from '../TopBar';

function createTopBarState(overrides = {}) {
  return {
    menuActive: false,
    themeToggleIcon: '🌙',
    toggleTheme: vi.fn(),
    searchQuery: '',
    handleSearchChange: vi.fn(),
    handleSearchSubmit: vi.fn((e) => e?.preventDefault?.()),
    unreadCount: 0,
    toggleNotifications: vi.fn(),
    pendingAgentAlerts: 0,
    activeAgentRuns: [],
    toggleAgentResponses: vi.fn(),
    user: null,
    avatarMenuOpen: false,
    setAvatarMenuOpen: vi.fn(),
    avatarRef: { current: null },
    topButtonsRef: { current: null },
    notificationsActive: false,
    notificationsRef: { current: null },
    notifications: [],
    setNotificationsActive: vi.fn(),
    handleMarkAsRead: vi.fn(),
    handleMarkAllAsRead: vi.fn(),
    handleOpenNotification: vi.fn(),
    agentResponsesActive: false,
    agentResponsesRef: { current: null },
    agentJobs: [],
    handleResponsesCenter: vi.fn(),
    setAgentResponsesActive: vi.fn(),
    handleAiCenter: vi.fn(),
    handleOpenAgentRun: vi.fn(),
    handleDismissAgentRun: vi.fn(),
    handleClearCompletedRuns: vi.fn(),
    handleMarkAllAgentViewed: vi.fn(),
    toggleMenu: vi.fn(),
    handleButtonClick: (cb) => cb(),
    handleUploadStory: vi.fn(),
    handleEditProfile: vi.fn(),
    handleInbox: vi.fn(),
    handleConnections: vi.fn(),
    handleConnectionRequests: vi.fn(),
    handlePayments: vi.fn(),
    handleLogout: vi.fn(),
    ...overrides,
  };
}

describe('TopBar notifications', () => {
  let container;
  let root;

  beforeEach(() => {
    vi.clearAllMocks();
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
  });

  it('shows unread badge and wires notification popup actions', async () => {
    const notifications = [
      {
        id: 'n1',
        title: 'Connection request',
        message: 'Alex requested to connect',
        read: false,
        timestamp: '2026-03-24T10:00:00.000Z',
      },
      {
        id: 'n2',
        title: 'New message',
        message: 'You received a new message',
        read: false,
        timestamp: '2026-03-24T11:00:00.000Z',
      },
    ];

    const state = createTopBarState({
      unreadCount: 2,
      notificationsActive: true,
      notifications,
    });
    mocks.useTopBar.mockReturnValue(state);

    await act(async () => {
      root.render(
        <MemoryRouter>
          <TopBar connectionStatus="connected" />
        </MemoryRouter>
      );
    });

    const bellButton = container.querySelector('button[aria-label="View notifications"]');
    expect(bellButton).not.toBeNull();
    expect(bellButton.querySelector('.gc-topbar__badge')?.textContent).toBe('2');

    expect(container.textContent).toContain('Notifications');
    expect(container.textContent).toContain('2 total');
    expect(container.textContent).toContain('2 unread');
    expect(container.textContent).toContain('Connection request');
    expect(container.textContent).toContain('Alex requested to connect');

    const openButton = container.querySelector('button[aria-label="Open notification details"]');
    expect(openButton).not.toBeNull();
    await act(async () => {
      openButton.click();
    });
    expect(state.handleOpenNotification).toHaveBeenCalledWith(notifications[0]);

    const markReadButton = container.querySelector('button[aria-label="Mark notification as read"]');
    expect(markReadButton).not.toBeNull();
    await act(async () => {
      markReadButton.click();
    });
    expect(state.handleMarkAsRead).toHaveBeenCalledWith('n1');

    const markAllButton = container.querySelector('button[aria-label="Mark all notifications as read"]');
    expect(markAllButton).not.toBeNull();
    await act(async () => {
      markAllButton.click();
    });
    expect(state.handleMarkAllAsRead).toHaveBeenCalledTimes(1);
  });
});
