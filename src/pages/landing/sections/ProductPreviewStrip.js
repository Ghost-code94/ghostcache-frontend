import React from 'react';

const PREVIEWS = [
  {
    label: 'Live Mindmap',
    title: 'Organize plans, decisions, and dependencies in one visual workspace',
    metric: 'One shared source of truth',
  },
  {
    label: 'Agent on Canvas',
    title: 'Use the agent to add structure, expand workstreams, and move the map forward',
    metric: 'From prompt to mapped action',
  },
  {
    label: 'Team Visibility',
    title: 'See collaboration, ownership, and changes unfold in real time across the map',
    metric: 'Shared situational awareness',
  },
];

export default function ProductPreviewStrip() {
  return (
    <section className="preview-strip" aria-label="Ghostcache product highlights" data-aos="fade-up" data-aos-delay="100">
      {PREVIEWS.map((item) => (
        <article className="preview-card" key={item.label}>
          <p className="preview-label">{item.label}</p>
          <h3 className="preview-title">{item.title}</h3>
          <p className="preview-metric">{item.metric}</p>
        </article>
      ))}
    </section>
  );
}
