import React from 'react';

const VALUE_PILLARS = [
  {
    eyebrow: 'Map The Work',
    title: 'See the plan instead of chasing it across docs, chats, and loose ideas.',
    body: 'GhostCache keeps priorities, dependencies, and next steps in one visual system your team can read fast.',
  },
  {
    eyebrow: 'Stay Aligned',
    title: 'Make collaboration visible instead of hoping everyone is on the same page.',
    body: 'Updates, context, and ownership stay attached to the work so teams can move without losing the thread.',
  },
  {
    eyebrow: 'Use AI With Context',
    title: 'Bring AI into the flow of work instead of treating it like a separate tab.',
    body: 'Ask questions, get guidance, and move planning forward from inside the workspace itself.',
  },
];

const WORKFLOW = [
  'Create a map for the project, initiative, or decision you are trying to structure.',
  'Use the shared workspace to keep teammates aligned around the same context.',
  'Use GhostCache AI to help clarify next steps, answer questions, and keep momentum.',
];

export default function Features() {
  return (
    <section id="features" className="features-section" data-aos="fade-up">
      <div className="features-header">
        <p className="features-eyebrow">Why it feels easier</p>
        <h2 className="features-title">GhostCache reduces noise, then helps the team move.</h2>
        <p className="features-subtitle">
          The product should feel simple the moment you land on it: one shared map, one live workspace, and one place
          to turn planning into action.
        </p>
      </div>

      <div className="value-grid" aria-label="GhostCache value pillars">
        {VALUE_PILLARS.map((pillar) => (
          <article className="value-card" key={pillar.eyebrow}>
            <p className="value-card__eyebrow">{pillar.eyebrow}</p>
            <h3 className="value-card__title">{pillar.title}</h3>
            <p className="value-card__body">{pillar.body}</p>
          </article>
        ))}
      </div>

      <div className="workflow-panel">
        <div className="workflow-copy">
          <p className="workflow-eyebrow">How teams use it</p>
          <h3 className="workflow-title">A cleaner flow from idea to execution.</h3>
          <p className="workflow-text">
            Instead of forcing people to jump between planning tools, notes, and AI chats, GhostCache keeps the full
            flow inside one workspace.
          </p>
        </div>

        <ol className="workflow-list">
          {WORKFLOW.map((item) => (
            <li key={item} className="workflow-step">
              <span className="workflow-step__dot" aria-hidden="true" />
              <span>{item}</span>
            </li>
          ))}
        </ol>
      </div>

      <div className="features-cta">
        <p className="features-cta-text">Start with a map, invite the team, and let the workspace do more of the organizing.</p>
        <a className="features-cta-link" href="#home">
          Back to top
        </a>
      </div>
    </section>
  );
}
