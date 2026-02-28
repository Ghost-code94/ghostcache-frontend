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

  useEffect(() => {
    // If AOS is present, refresh once this section is mounted.
    // (Safe even if AOS is already initialized elsewhere.)
    try {
      AOS.refreshHard();
    } catch {}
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

  const visible = active === 'all' ? features : features.filter((f) => f.category === active);

  return (
    <section id="features" className="features-section" data-aos="fade-up">
      <div className="features-header">
        <h2 className="features-title">Features</h2>
        <p className="features-subtitle">
          Everything needed to move from private planning to coordinated execution.
          <span className="features-count">{visible.length} shown</span>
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

      <div className="features-grid">
        {visible.map((f) => (
          <article key={f.key} className="feature-card">
            <div className="feature-top">
              <span className="feature-tag">
                <span aria-hidden="true">{f.icon}</span>
                {f.tag}
              </span>
              <h3 className="feature-name">{f.title}</h3>
              <p className="feature-desc">{f.desc}</p>
            </div>

            <ul className="feature-bullets">
              {f.bullets.map((b, i) => (
                <li key={i}>
                  <span className="check" aria-hidden="true">
                    ✓
                  </span>
                  <span>{b}</span>
                </li>
              ))}
            </ul>
          </article>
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
