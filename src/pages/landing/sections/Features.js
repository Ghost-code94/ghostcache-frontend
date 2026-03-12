import React, { useMemo, useState, useEffect } from 'react';
import AOS from 'aos';

const FEATURE_CATEGORIES = [
  { key: 'all', label: 'All' },
  { key: 'mindmap', label: 'Mindmap' },
  { key: 'security', label: 'Security' },
  { key: 'collab', label: 'Collaboration' },
  { key: 'ai', label: 'AI' },
];

export default function Features() {
  const [active, setActive] = useState('all');
  const [index, setIndex] = useState(0);
  const [direction, setDirection] = useState('next');

  useEffect(() => {
    try {
      AOS.refreshHard();
    } catch {}
  }, []);

  const features = useMemo(
    () => [
      {
        key: 'workspace',
        title: 'Mindmap Workspace for Active Planning',
        category: 'mindmap',
        icon: 'MAP',
        desc: 'Model strategy, execution paths, and dependencies in a format teams can read quickly and update continuously.',
        bullets: ['Visual structure for complex work', 'Centralized context on the canvas', 'Clear relationships between priorities'],
        tag: 'Mindmap',
      },
      {
        key: 'map-actions',
        title: 'Agents That Work Directly on the Map',
        category: 'ai',
        icon: 'AI',
        desc: 'Turn instructions into concrete map changes so the agent can create nodes, reorganize branches, and progress the plan for you.',
        bullets: ['Prompt to mapped updates', 'Create, edit, and connect nodes', 'Maintain structure as work changes'],
        tag: 'Agent Actions',
      },
      {
        key: 'shared-visibility',
        title: 'Collaboration Teams Can Actually See',
        category: 'collab',
        icon: 'TEAM',
        desc: 'Make collaboration visible through live map changes, shared context, and a workspace that keeps everyone aligned on the same view.',
        bullets: ['Real-time updates on shared maps', 'Context stays attached to the work', 'Less ambiguity across collaborators'],
        tag: 'Collaboration',
      },
      {
        key: 'e2ee',
        title: 'End-to-End Encrypted Workspace',
        category: 'security',
        icon: 'SEC',
        desc: 'Protect maps, messages, and agent interactions with privacy controls designed for sensitive planning and collaboration.',
        bullets: ['Client-side key storage', 'Private collaboration by design', 'Encrypted map and messaging flows'],
        tag: 'Security',
      },
      {
        key: 'realtime',
        title: 'Real-Time Collaboration Channels',
        category: 'collab',
        icon: 'RT',
        desc: 'Support decisions with immediate conversation and presence, so collaboration happens next to the work instead of around it.',
        bullets: ['WebSocket collaboration', 'Live activity updates', 'Map-adjacent team communication'],
        tag: 'Realtime',
      },
      {
        key: 'ai',
        title: 'Structured AI Assistance',
        category: 'ai',
        icon: 'OPS',
        desc: 'Use AI for operational support that is visible, traceable, and grounded in the structure of the map.',
        bullets: ['Agent-guided map refinement', 'Visible execution context', 'Assisted workflow progression'],
        tag: 'AI',
      },
      {
        key: 'observability',
        title: 'Observability Built In',
        category: 'security',
        icon: 'OPS',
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
    const timer = setInterval(() => {
      setDirection('next');
      setIndex((prev) => (prev + 1) % visible.length);
    }, 5200);
    return () => clearInterval(timer);
  }, [visible.length]);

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
        <h2 className="features-title">Why teams use Ghostcache</h2>
        <p className="features-subtitle">
          The product message is simple: think on the mindmap, let the agent do work on the map, and give the team a
          clear visual model of collaboration.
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
        <p className="features-cta-text">Create an account to try the mindmap workspace with your team.</p>
        <a className="features-cta-link" href="#home">
          Back to top
        </a>
      </div>
    </section>
  );
}
