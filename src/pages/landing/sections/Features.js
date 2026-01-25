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
    // let AOS know new nodes exist
    AOS.refreshHard();
  }, []);

  const features = useMemo(() => ([
    {
      key: 'e2ee',
      title: 'End-to-End Encrypted Notes & Messages',
      category: 'security',
      desc: 'Your data stays yours. Keys live client-side, not on vibes.',
      bullets: ['Client-side key storage', 'Secure sharing patterns', 'Zero-trust friendly'],
      tag: 'Security'
    },
    {
      key: 'redis',
      title: 'Redis-backed Sessions & Caching',
      category: 'speed',
      desc: 'Low-latency reads and resilient session handling for web + mobile.',
      bullets: ['Fast session lookups', 'Cache stats/health checks', 'Graceful fallbacks'],
      tag: 'Performance'
    },
    {
      key: 'uploads',
      title: 'Media Uploads + Blob Storage',
      category: 'speed',
      desc: 'Upload, stream, and retrieve files without the “please don’t crash” prayer.',
      bullets: ['Secure uploads', 'Download routes', 'Storage abstraction'],
      tag: 'Storage'
    },
    {
      key: 'realtime',
      title: 'Real-time Chat via WebSockets',
      category: 'collab',
      desc: 'Instant updates for messages, activity, and live interactions.',
      bullets: ['WebSocket chat', 'Live updates', 'Scales horizontally'],
      tag: 'Realtime'
    },
    {
      key: 'ai',
      title: 'AI Requests + Smart Utilities',
      category: 'ai',
      desc: 'Connect AI workflows to your app features without duct-tape APIs.',
      bullets: ['AI query routes', 'Structured responses', 'Extensible pipelines'],
      tag: 'AI'
    },
    {
      key: 'observability',
      title: 'Observability Built In',
      category: 'security',
      desc: 'Track what matters: uptime, latency, and behavior patterns.',
      bullets: ['OpenTelemetry-ready', 'Health checks', 'Actionable tracing'],
      tag: 'Ops'
    },
  ]), []);

  const visible = active === 'all'
    ? features
    : features.filter(f => f.category === active);

  return (
    <section id="features" className="features-section" data-aos="fade-up">
      <div className="features-header">
        <h2 className="features-title">What Ghostcache can do 👻</h2>
        <p className="features-subtitle">
          A quick tour of the “capabilities cabinet” without the marketing fog machine.
        </p>
      </div>

      <div className="features-tabs" role="tablist" aria-label="Ghostcache features">
        {FEATURE_CATEGORIES.map(cat => (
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
        {visible.map(f => (
          <article key={f.key} className="feature-card" data-aos="zoom-in">
            <div className="feature-top">
              <span className="feature-tag">{f.tag}</span>
              <h3 className="feature-name">{f.title}</h3>
              <p className="feature-desc">{f.desc}</p>
            </div>
            <ul className="feature-bullets">
              {f.bullets.map((b, i) => (
                <li key={i}><span className="check">✓</span> {b}</li>
              ))}
            </ul>
          </article>
        ))}
      </div>

      <div className="features-cta" data-aos="fade-up">
        <p className="features-cta-text">
          Want the full haunted tour? Create an account and explore.
        </p>
        <a className="features-cta-link" href="#home">Back to top</a>
      </div>
    </section>
  );
}
