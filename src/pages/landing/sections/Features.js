import React, { useMemo, useState, useEffect } from 'react';
import AOS from 'aos';

const FEATURE_CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'security', label: 'Security' },
  { key: 'speed', label: 'Speed' },
  { key: 'collab', label: 'Collaboration' },
  { key: 'ai', label: 'AI' },
];

export default function Features() {
  const [active, setActive] = useState('all');
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState('next');
  const [reduceMotion, setReduceMotion] = useState(false);

  useEffect(() => {
    try {
      AOS.refreshHard();
    } catch {}
  }, []);

  useEffect(() => {
    const media = window.matchMedia('(prefers-reduced-motion: reduce)');
    const syncMotionPreference = () => setReduceMotion(media.matches);
    syncMotionPreference();
    media.addEventListener('change', syncMotionPreference);
    return () => media.removeEventListener('change', syncMotionPreference);
  }, []);

  const features = useMemo(
    () => [
      {
        key: 'e2ee',
        title: 'End-to-End Encrypted Messages',
        category: 'security',
        icon: '🔐',
        desc: 'Share sensitive context with confidence while keeping message content private by design.',
        bullets: ['Client-side key storage', 'Zero-trust friendly', 'Encrypted collaboration flows'],
        tag: 'Security',
      },
      {
        key: 'session',
        title: 'Patented Session Management System',
        category: 'speed',
        icon: '⚡️',
        desc: 'Keep users in flow with low-latency auth and resilient session behavior under load.',
        bullets: ['Fast session lookups', 'Resilient auth orchestration', 'Built-in CSRF protections'],
        tag: 'Performance',
      },
      {
        key: 'uploads',
        title: 'Media Uploads + Blob Storage',
        category: 'speed',
        icon: '🗂️',
        desc: 'Capture and retrieve important artifacts quickly without introducing storage complexity.',
        bullets: ['Secure uploads', 'Storage abstraction', 'Production-ready retrieval path'],
        tag: 'Storage',
      },
      {
        key: 'realtime',
        title: 'Real-time Chat via WebSockets',
        category: 'collab',
        icon: '💬',
        desc: 'Collaborate live with updates that appear instantly across users and sessions.',
        bullets: ['WebSocket chat', 'Live activity updates', 'Map collaboration channels'],
        tag: 'Realtime',
      },
      {
        key: 'ai',
        title: 'AI Integrations',
        category: 'ai',
        icon: '🧠',
        desc: 'Convert prompts into concrete actions: update maps, organize structure, and trigger assisted workflows.',
        bullets: ['Prompt → map updates', 'Create/edit/connect nodes', 'One-click tidy + layout'],
        tag: 'AI',
      },
      {
        key: 'observability',
        title: 'Observability Built In',
        category: 'security',
        icon: '📈',
        desc: 'Detect issues early with telemetry and traces that make performance and reliability visible.',
        bullets: ['OpenTelemetry-ready', 'Observability integrations', 'Actionable tracing'],
        tag: 'Ops',
      },
    ],
    []
  );

  const visible = useMemo(
    () => (active === 'all' ? features : features.filter((f) => f.category === active)),
    [active, features]
  );

  useEffect(() => {
    setIndex(0);
  }, [active]);

  useEffect(() => {
    if (visible.length <= 1) return undefined;
    if (reduceMotion) return undefined;

    const timer = setInterval(() => {
      if (document.hidden) return;
      setDirection('next');
      setIndex((prev) => (prev + 1) % visible.length);
    }, 5200);
    return () => clearInterval(timer);
  }, [reduceMotion, visible.length]);

  const current = visible[index] || visible[0];

  const goPrev = () => {
    if (visible.length <= 1) return;
    setDirection('prev');
    setIndex((prev) => (prev - 1 + visible.length) % visible.length);
  };

  const goNext = () => {
    if (visible.length <= 1) return;
    setDirection('next');
    setIndex((prev) => (prev + 1) % visible.length);
  };

  return (
    <section id="features" className="features-section" data-aos="fade-up">
      <div className="features-header">
        <h2 className="features-title">Features</h2>
        <p className="features-subtitle">
          One capability at a time, so the value lands clearly.
          <span className="features-count">{visible.length} in view</span>
        </p>
      </div>

      <div className="features-tabs" role="tablist" aria-label="Ghostcache features">
        {FEATURE_CATEGORIES.map((cat) => (
          <button
            key={cat.key}
            className={`features-tab ${active === cat.key ? 'active' : ''}`}
            onClick={() => setActive(cat.key)}
            role="tab"
            aria-selected={active === cat.key}
            type="button"
          >
            {cat.label}
          </button>
        ))}
      </div>

      {current && (
        <div className="feature-viewport">
          <button className="feature-nav feature-nav--prev" type="button" onClick={goPrev} aria-label="Previous feature">
            ←
          </button>

          <article
            key={`${active}-${current.key}-${index}`}
            className={`feature-spotlight ${direction === 'next' ? 'slide-in-right' : 'slide-in-left'}`}
          >
            <span className="feature-tag">
              <span aria-hidden="true">{current.icon}</span>
              {current.tag}
            </span>

            <h3 className="feature-name">{current.title}</h3>
            <p className="feature-desc">{current.desc}</p>

            <ul className="feature-bullets">
              {current.bullets.map((b, i) => (
                <li key={i}>
                  <span className="check" aria-hidden="true">✓</span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </article>

          <button className="feature-nav feature-nav--next" type="button" onClick={goNext} aria-label="Next feature">
            →
          </button>
        </div>
      )}

      <div className="feature-dots" aria-label="Feature position indicators">
        {visible.map((f, i) => (
          <button
            key={f.key}
            type="button"
            className={`feature-dot ${i === index ? 'active' : ''}`}
            onClick={() => {
              setDirection(i > index ? 'next' : 'prev');
              setIndex(i);
            }}
            aria-label={`Show feature ${i + 1}`}
          />
        ))}
      </div>

      <div className="features-cta">
        <p className="features-cta-text">Want the full tour? Create an account and explore.</p>
        <a className="features-cta-link" href="#home">
          Back to top ↑
        </a>
      </div>
    </section>
  );
}
