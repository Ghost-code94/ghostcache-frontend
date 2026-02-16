import React, { useId, useState } from 'react';

export default function CollapsibleSection({
  title,
  subtitle,
  defaultOpen = false,
  rightSlot,
  children,
}) {
  const [open, setOpen] = useState(defaultOpen);
  const contentId = useId();

  return (
    <section className={`gc-section ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="gc-section__header"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={contentId}
      >
        <div className="gc-section__headerLeft">
          <div className="gc-section__titleRow">
            <span className="gc-section__title">{title}</span>
            {subtitle ? <span className="gc-section__subtitle">{subtitle}</span> : null}
          </div>
        </div>

        <div className="gc-section__headerRight">
          {rightSlot ? <div className="gc-section__rightSlot">{rightSlot}</div> : null}
          <span className={`gc-section__chev ${open ? 'open' : ''}`} aria-hidden>
            ▾
          </span>
        </div>
      </button>

      <div id={contentId} className="gc-section__bodyWrap" hidden={!open}>
        <div className="gc-section__body">{children}</div>
      </div>
    </section>
  );
}
