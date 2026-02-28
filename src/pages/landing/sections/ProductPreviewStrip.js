import React from 'react';

const PREVIEWS = [
  {
    label: 'Map Agent',
    title: 'Prompt to structured mind maps in seconds',
    metric: '3x faster planning',
  },
  {
    label: 'Email Agent',
    title: 'Turn context into polished stakeholder updates',
    metric: 'Zero context switching',
  },
  {
    label: 'Realtime Sync',
    title: 'Collaborators see updates as they happen',
    metric: '<250ms collaboration loop',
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
