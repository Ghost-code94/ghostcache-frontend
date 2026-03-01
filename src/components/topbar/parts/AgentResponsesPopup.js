import React from 'react';
import { FaRobot } from 'react-icons/fa';

export default function AgentResponsesPopup({ innerRef, onClose, onOpenPage }) {
  return (
    <div className="gc-topbar__popup" ref={innerRef}>
      <div className="gc-topbar__overlay" onClick={onClose} aria-hidden="true" />
      <div
        className="gc-topbar__popupCard gc-topbar__agentPopup"
        role="dialog"
        aria-modal="true"
        aria-labelledby="agent-responses-title"
      >
        <button className="gc-topbar__close" onClick={onClose} aria-label="Close AI responses popup" type="button">
          &times;
        </button>

        <div className="gc-topbar__agentHero">
          <div className="gc-topbar__agentIconWrap" aria-hidden="true">
            <FaRobot className="gc-topbar__agentIcon" />
          </div>
          <div>
            <h2 id="agent-responses-title" className="gc-topbar__popupTitle">Agent Response Hub</h2>
            <p className="gc-topbar__agentSub">
              Your latest completed AI runs are stored in one place.
            </p>
          </div>
        </div>

        <div className="gc-topbar__agentBody">
          <div className="gc-topbar__agentRow">
            <span className="gc-topbar__agentChip">Live</span>
            <span>Long-running tasks notify you app-wide when complete.</span>
          </div>
          <div className="gc-topbar__agentRow">
            <span className="gc-topbar__agentChip">Saved</span>
            <span>Open structured responses with full question and output.</span>
          </div>
        </div>

        <div className="gc-topbar__agentActions">
          <button type="button" className="gc-topbar__markAll" onClick={onOpenPage}>
            Open AI Responses
          </button>
        </div>
      </div>
    </div>
  );
}

