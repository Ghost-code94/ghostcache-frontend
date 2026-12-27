import React, { act } from 'react';
import { createRoot } from 'react-dom/client';
import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import Hero from '../sections/Hero';

describe('landing walkthrough carousel', () => {
  let container;
  let root;

  beforeEach(() => {
    globalThis.IS_REACT_ACT_ENVIRONMENT = true;
    container = document.createElement('div');
    document.body.appendChild(container);
    root = createRoot(container);
    act(() => root.render(<Hero />));
  });

  afterEach(() => {
    act(() => root.unmount());
    container.remove();
    globalThis.IS_REACT_ACT_ENVIRONMENT = false;
  });

  const activeVideoSource = () => container.querySelector('.hero-tutorial__video')?.getAttribute('src');

  it('moves to the encrypted messaging walkthrough with the next control', () => {
    const nextButton = container.querySelector('[aria-label="Next walkthrough"]');
    act(() => nextButton.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(activeVideoSource()).toBe('/tutorials/send-encrypted-messages.mp4');
    expect(container.querySelector('.hero-tutorial__copy h2')?.textContent).toBe(
      'Send messages that stay private'
    );
  });

  it('supports a left swipe and keyboard navigation', () => {
    const viewport = container.querySelector('.hero-tutorial__viewport');
    act(() => {
      viewport.dispatchEvent(new TouchEvent('touchstart', {
        bubbles: true,
        changedTouches: [{ clientX: 180 }],
      }));
      viewport.dispatchEvent(new TouchEvent('touchend', {
        bubbles: true,
        changedTouches: [{ clientX: 90 }],
      }));
    });
    expect(activeVideoSource()).toBe('/tutorials/send-encrypted-messages.mp4');

    const carousel = container.querySelector('[aria-roledescription="carousel"]');
    act(() => carousel.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowLeft', bubbles: true })));
    expect(activeVideoSource()).toBe('/tutorials/create-and-navigate-mind-maps.mp4');
  });

  it('continues to the mind-map analysis walkthrough and wraps to the first video', () => {
    const nextButton = container.querySelector('[aria-label="Next walkthrough"]');

    act(() => nextButton.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    act(() => nextButton.dispatchEvent(new MouseEvent('click', { bubbles: true })));

    expect(activeVideoSource()).toBe('/tutorials/build-and-analyze-mind-maps.mp4');
    expect(container.querySelector('.hero-tutorial__copy h2')?.textContent).toBe(
      'Turn a mind map into insight'
    );
    expect(container.querySelector('.hero-tutorial__count')?.textContent).toContain('03 / 03');

    act(() => nextButton.dispatchEvent(new MouseEvent('click', { bubbles: true })));
    expect(activeVideoSource()).toBe('/tutorials/create-and-navigate-mind-maps.mp4');
  });
});
