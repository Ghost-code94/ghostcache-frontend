import React, { useId, useState } from 'react';

export default function CollapsibleSection({
  title,
  subtitle,
  defaultOpen = false,
  children,
  rightSlot,
  className = '',
}) {
  const [open, setOpen] = useState(defaultOpen);
  const id = useId();

  return (
    <section className={`gc-collapsible ${className} ${open ? 'is-open' : ''}`}>
      <button
        type="button"
        className="gc-collapsible__header"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls={id}
      >
        <div className="gc-collapsible__left">
          <div className="gc-collapsible__titleRow">
            <span className="gc-collapsible__title">{title}</span>
            {subtitle ? <span className="gc-collapsible__subtitle">{subtitle}</span> : null}
          </div>
        </div>

        <div className="gc-collapsible__right">
          {rightSlot ? <div className="gc-collapsible__rightSlot">{rightSlot}</div> : null}
          <span className={`gc-collapsible__chev ${open ? 'open' : ''}`} aria-hidden>
            ▾
          </span>
        </div>
      </button>

      <div id={id} className="gc-collapsible__body" hidden={!open}>
        {children}
      </div>
    </section>
  );
}
