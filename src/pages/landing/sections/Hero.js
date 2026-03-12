import React from 'react';
import ghcacheImage from '../../../assets/ghostcachelogo_new.png';

const HERO_PILLARS = [
  {
    eyebrow: 'Mindmap-first planning',
    title: 'Keep strategy, decisions, and next steps in one live visual system.',
  },
  {
    eyebrow: 'Agent execution on the map',
    title: 'Let the agent expand nodes, organize work, and push execution forward from the same canvas.',
  },
  {
    eyebrow: 'Visible team collaboration',
    title: 'Give every teammate a shared view of progress, ownership, and changing context in real time.',
  },
];

export default function Hero() {
  return (
    <header className="hero-shell" data-aos="fade-up">
      <img src={ghcacheImage} alt="Ghostcache" className="ghcache-logo" />
      <p className="hero-kicker">Mindmap Workspace for Teams and Agents</p>
      <div className="hero-copy-glass">
        <h1 className="hero-title">
          Turn the mindmap into the operating surface for planning, execution, and collaboration.
        </h1>
        <p className="hero-subtitle">
          Ghostcache gives teams a professional visual workspace where strategy becomes structured, agents can do work
          directly on the map, and collaborators stay aligned as the plan evolves. Maps, messages, and agent activity
          remain end-to-end encrypted so the workspace stays private to your team.
        </p>
        <div className="hero-pillars" aria-label="Ghostcache value pillars">
          {HERO_PILLARS.map((pillar) => (
            <article key={pillar.eyebrow} className="hero-pillar">
              <p className="hero-pillar__eyebrow">{pillar.eyebrow}</p>
              <p className="hero-pillar__title">{pillar.title}</p>
            </article>
          ))}
        </div>
      </div>

      <div className="hero-proof" aria-label="Trust indicators">
        <span>Live mindmaps with agent actions</span>
        <span>Shared visibility across the team</span>
        <span>End-to-end encrypted collaboration</span>
      </div>
    </header>
  );
}
