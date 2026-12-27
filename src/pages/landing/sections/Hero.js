import React, { useRef, useState } from 'react';
import ghcacheImage from '../../../assets/ghostcache-node-logo.svg';

const HERO_SIGNALS = [
  'Visual planning that stays organized',
  'Live collaboration around the same map',
  'AI that helps move work forward',
];

const TUTORIALS = [
  {
    title: 'Map ideas into action',
    description: 'Create a mind map, connect related thinking, and navigate the plan without losing the thread.',
    src: '/tutorials/create-and-navigate-mind-maps.mp4',
    label: 'How to create and navigate mind maps in GhostCache',
    nextLabel: 'encrypted messaging',
  },
  {
    title: 'Send messages that stay private',
    description: 'See how to start a conversation and send end-to-end encrypted messages inside GhostCache.',
    src: '/tutorials/send-encrypted-messages.mp4',
    label: 'How to send encrypted messages in GhostCache',
    nextLabel: 'mind-map analysis',
  },
  {
    title: 'Turn a mind map into insight',
    description: 'Build out a visual map, then use GhostCache analysis to uncover connections and shape clearer next steps.',
    src: '/tutorials/build-and-analyze-mind-maps.mp4',
    label: 'How to build and analyze mind maps in GhostCache',
    nextLabel: 'mind-map navigation',
  },
];

const SWIPE_DISTANCE = 44;

export default function Hero() {
  const [activeTutorial, setActiveTutorial] = useState(0);
  const touchStartX = useRef(null);
  const videoRef = useRef(null);
  const tutorial = TUTORIALS[activeTutorial];

  const showTutorial = (index) => {
    const wrappedIndex = (index + TUTORIALS.length) % TUTORIALS.length;
    if (videoRef.current && !videoRef.current.paused) videoRef.current.pause();
    setActiveTutorial(wrappedIndex);
  };

  const handleTouchStart = (event) => {
    touchStartX.current = event.changedTouches[0]?.clientX ?? null;
  };

  const handleTouchEnd = (event) => {
    if (touchStartX.current === null) return;

    const distance = (event.changedTouches[0]?.clientX ?? touchStartX.current) - touchStartX.current;
    touchStartX.current = null;

    if (Math.abs(distance) < SWIPE_DISTANCE) return;
    showTutorial(activeTutorial + (distance < 0 ? 1 : -1));
  };

  const handleCarouselKeyDown = (event) => {
    if (event.target instanceof HTMLVideoElement) return;
    if (event.key === 'ArrowRight') {
      event.preventDefault();
      showTutorial(activeTutorial + 1);
    }
    if (event.key === 'ArrowLeft') {
      event.preventDefault();
      showTutorial(activeTutorial - 1);
    }
  };

  return (
    <header className="hero-shell" data-aos="fade-up">
      <div className="ghcache-brandLockup" aria-label="GhostCache">
        <img src={ghcacheImage} alt="" aria-hidden="true" className="ghcache-logo" />
        <span className="ghcache-wordmark">GhostCache</span>
      </div>
      <p className="hero-kicker">Visual Workspace for Teams</p>
      <div className="hero-copy-glass">
        <h1 className="hero-title">
          Turn scattered ideas into a shared map your team can actually execute.
        </h1>
        <p className="hero-subtitle">
          GhostCache gives teams one calm place to map strategy, align in real time, and use AI without losing the
          structure of the work. It is built for turning messy planning into clear next steps.
        </p>
        <section
          className="hero-tutorial"
          aria-label="GhostCache product walkthroughs"
          aria-roledescription="carousel"
          tabIndex="0"
          onKeyDown={handleCarouselKeyDown}
        >
          <div className="hero-tutorial__header">
            <span className="hero-tutorial__eyebrow">Product walkthroughs</span>
            <span className="hero-tutorial__count" aria-hidden="true">
              {String(activeTutorial + 1).padStart(2, '0')} / {String(TUTORIALS.length).padStart(2, '0')}
            </span>
          </div>

          <div
            className="hero-tutorial__viewport"
            onTouchStart={handleTouchStart}
            onTouchEnd={handleTouchEnd}
          >
            <video
              key={tutorial.src}
              ref={videoRef}
              className="hero-tutorial__video"
              src={tutorial.src}
              aria-label={tutorial.label}
              controls
              playsInline
              preload="metadata"
            >
              Your browser does not support MP4 video playback.
            </video>
          </div>

          <div className="hero-tutorial__details" aria-live="polite">
            <div className="hero-tutorial__copy">
              <h2>{tutorial.title}</h2>
              <p>{tutorial.description}</p>
            </div>
            <div className="hero-tutorial__controls">
              <span className="hero-tutorial__swipe-hint" aria-hidden="true">
                Swipe left for {tutorial.nextLabel} →
              </span>
              <div className="hero-tutorial__navigation">
                <button
                  type="button"
                  className="hero-tutorial__arrow"
                  onClick={() => showTutorial(activeTutorial - 1)}
                  aria-label="Previous walkthrough"
                >
                  &#8592;
                </button>
                <div className="hero-tutorial__dots" aria-label="Choose a walkthrough">
                  {TUTORIALS.map((item, index) => (
                    <button
                      key={item.src}
                      type="button"
                      className={`hero-tutorial__dot${index === activeTutorial ? ' is-active' : ''}`}
                      onClick={() => showTutorial(index)}
                      aria-label={`Show walkthrough ${index + 1}: ${item.title}`}
                      aria-current={index === activeTutorial ? 'true' : undefined}
                    />
                  ))}
                </div>
                <button
                  type="button"
                  className="hero-tutorial__arrow"
                  onClick={() => showTutorial(activeTutorial + 1)}
                  aria-label="Next walkthrough"
                >
                  &#8594;
                </button>
              </div>
            </div>
          </div>
        </section>
        <div className="hero-summary" aria-label="GhostCache value summary">
          {HERO_SIGNALS.map((item) => (
            <span key={item} className="hero-summary__chip">{item}</span>
          ))}
        </div>
      </div>

      <div className="hero-proof" aria-label="Trust indicators">
        <span>Plan visually</span>
        <span>Collaborate live</span>
        <span>Keep context in one place</span>
      </div>
    </header>
  );
}
