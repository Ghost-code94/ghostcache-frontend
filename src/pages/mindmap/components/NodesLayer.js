// src/pages/mindmap/components/NodesLayer.js
import React from 'react';

export default function NodesLayer({
  nodes,
  readOnly,
  isTouchDevice,
  pendingFromId,
  rubber,
  onNodePointerDown,
  onUpdateNode,
  onDeleteNode,
}) {
  return (
    <>
      {nodes.map((n) => {
        const isRubberTarget = rubber && rubber.toId === n.id;
        const isPendingSel   = pendingFromId === n.id;
        return (
          <div
            key={n.id}
            id={'node-' + n.id}
            className={
              'mm-node' +
              (n._pending ? ' mm-node--pending' : '') +
              (isPendingSel ? ' mm-node--selected' : '') +
              (isRubberTarget ? ' mm-node--magnet' : '')
            }
            style={{ transform: 'translate3d(' + n.x + 'px,' + n.y + 'px,0)' }}
            onPointerDown={onNodePointerDown(n.id)}
          >
            <textarea
              defaultValue={n.text}
              readOnly={readOnly}
              disabled={readOnly}
              onBlur={readOnly ? undefined : (e) => {
                const t = e.target;
                const val = t && typeof t.value === 'string' ? t.value.slice(0, 2000) : '';
                if (onUpdateNode) onUpdateNode(n.id, { text: val });
              }}
            />
            {!readOnly && (
              <>
                <button className="mm-delete" onClick={() => onDeleteNode && onDeleteNode(n.id)} aria-label="Delete node">×</button>
                <div className="mm-node-hint">
                  {isTouchDevice ? 'Tap another node to connect' : (<><kbd>⇧</kbd> click to connect</>)}
                </div>
              </>
            )}
          </div>
        );
      })}
    </>
  );
}
