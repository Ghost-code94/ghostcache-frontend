import React from 'react';

const STEPS = [
  {
    label: '1. Capture',
    title: 'Start with a map that turns rough ideas into a visible plan.',
    metric: 'No more scattered notes or disconnected docs',
  },
  {
    label: '2. Align',
    title: 'Keep teammates, context, and decisions in the same live workspace.',
    metric: 'Everyone works from the same picture',
  },
  {
    label: '3. Move',
    title: 'Use AI and structured workflows to push the work forward without losing clarity.',
    metric: 'From planning into action',
  },
];

export default function ProductPreviewStrip() {
  return (
    <section className="preview-strip" aria-label="How GhostCache works" data-aos="fade-up" data-aos-delay="100">
      {STEPS.map((item) => (
        <article className="preview-card" key={item.label}>
          <p className="preview-label">{item.label}</p>
          <h3 className="preview-title">{item.title}</h3>
          <p className="preview-metric">{item.metric}</p>
        </article>
      ))}
    </section>
  );
}
