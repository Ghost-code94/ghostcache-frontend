import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthContext } from '../../context/AuthContext';

const mocks = vi.hoisted(() => ({
  apiFetch: vi.fn(),
}));

vi.mock('react-router-dom', () => ({
  Navigate: () => null,
  useParams: () => ({}),
}));

vi.mock('../../utils/api', () => ({
  apiFetch: mocks.apiFetch,
}));

import StoryViewer, { clampStoryIndex } from '../StoryViewer';

describe('StoryViewer deletion resilience', () => {
  let container;
  let root;

  beforeEach(() => {
    vi.clearAllMocks();
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
  });

  afterEach(() => {
    act(() => {
      root.unmount();
    });
    container.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  });

  it('clamps an index made stale by collection removal', () => {
    expect(clampStoryIndex(2, 2)).toBe(1);
    expect(clampStoryIndex(1, 1)).toBe(0);
    expect(clampStoryIndex(Number.NaN, 2)).toBe(0);
    expect(clampStoryIndex(3, 0)).toBe(0);
  });

  it('keeps rendering when the currently selected last story is deleted', async () => {
    const stories = [
      {
        id: 'newer',
        mediaUrl: 'https://media.example/newer.jpg',
        createdAt: '2026-07-25T12:00:00Z',
      },
      {
        id: 'older',
        mediaUrl: 'https://media.example/older.jpg',
        createdAt: '2026-07-24T12:00:00Z',
      },
    ];
    mocks.apiFetch.mockImplementation(async (endpoint, options) => {
      if (endpoint === 'stories/7' && options?.method === 'GET') {
        return { data: stories };
      }
      if (endpoint === 'stories/markSeen' && options?.method === 'POST') {
        return {};
      }
      if (endpoint === 'stories/older' && options?.method === 'DELETE') {
        return {};
      }
      throw new Error(`Unexpected request: ${options?.method} ${endpoint}`);
    });

    await act(async () => {
      root.render(
        <AuthContext.Provider value={{ user: { id: 7 } }}>
          <StoryViewer id={7} />
        </AuthContext.Provider>
      );
    });

    const dots = container.querySelectorAll('.dot');
    expect(dots).toHaveLength(2);
    act(() => {
      dots[1].dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });
    expect(container.querySelector('.story-media')?.getAttribute('src')).toBe(
      'https://media.example/older.jpg'
    );

    await act(async () => {
      container
        .querySelector('.delete-btn')
        .dispatchEvent(new MouseEvent('click', { bubbles: true }));
    });

    expect(mocks.apiFetch).toHaveBeenCalledWith('stories/older', { method: 'DELETE' });
    expect(container.querySelectorAll('.dot')).toHaveLength(1);
    expect(container.querySelector('.story-media')?.getAttribute('src')).toBe(
      'https://media.example/newer.jpg'
    );
  });
});
