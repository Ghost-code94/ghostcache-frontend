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
        desc: 'Your data stays yours. Keys live client-side, Cloud backup available.',
        bullets: ['Client-side key storage', 'Secure sharing patterns', 'Zero-trust friendly'],
        tag: 'Security',
      },
      {
        key: 'session',
        title: 'Patented Session Management System',
        category: 'speed',
        icon: '⚡️',
        desc: 'Low-latency reads and resilient session handling with CSRF protections.',
        bullets: ['Fast session lookups', 'Secure orchestration of services', 'Graceful fallbacks'],
        tag: 'Performance',
      },
      {
        key: 'uploads',
        title: 'Media Uploads + Blob Storage',
        category: 'speed',
        icon: '🗂️',
        desc: 'Upload, stream, and retrieve files without the stress.',
        bullets: ['Secure uploads', 'Storage abstraction'],
        tag: 'Storage',
      },
      {
        key: 'realtime',
        title: 'Real-time Chat via WebSockets',
        category: 'collab',
        icon: '💬',
        desc: 'Instant updates for messages, activity, and live interactions.',
        bullets: ['WebSocket chat', 'Live updates', 'Map collaborations'],
        tag: 'Realtime',
      },
      {
        key: 'ai',
        title: 'AI Integrations',
        category: 'ai',
        icon: '🧠',
        desc: 'Turn prompts into live map updates, create structure, refine nodes, and auto-organize entire boards in seconds.',
        bullets: ['Prompt → map updates', 'Create/edit/connect nodes', 'One-click tidy & layout'],
        tag: 'AI',
      },
      {
        key: 'observability',
        title: 'Observability Built In',
        category: 'security',
        icon: '📈',
        desc: 'Track what matters: uptime, latency, and behavior patterns.',
        bullets: ['OpenTelemetry-ready', 'Observability agent integration', 'Actionable tracing'],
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
          A quick tour of the “capabilities cabinet”.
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
          <article key={f.key} className="feature-card" data-aos="zoom-in">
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

      <div className="features-cta" data-aos="fade-up">
        <p className="features-cta-text">Want the full tour? Create an account and explore.</p>
        <a className="features-cta-link" href="#home">
          Back to top ↑
        </a>
      </div>
    </section>
  );
}
