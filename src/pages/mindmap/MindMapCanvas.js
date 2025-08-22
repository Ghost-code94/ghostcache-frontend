// src/pages/mindmap/MindMapCanvas.jsx
import React, { useCallback, useMemo, useRef, useState } from 'react';
import './MindMapCanvas.css';

export default function MindMapCanvas({ nodes, edges, onAddNode, onUpdateNode, onDeleteNode, onAddEdge, sendCursor }) {
  const containerRef = useRef(null);
  const [drag, setDrag] = useState(null); // { id, dx, dy }

  const byId = useMemo(() => Object.fromEntries(nodes.map(n => [String(n.id), n])), [nodes]);

  const handleDoubleClick = useCallback((e) => {
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    onAddNode({ text: 'New Node', x, y, parentId: null });
  }, [onAddNode]);

  const onPointerDown = (id) => (e) => {
    const n = byId[String(id)];
    if (!n) return;
    setDrag({ id, dx: e.clientX - n.x, dy: e.clientY - n.y });
    e.currentTarget.setPointerCapture(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!drag) {
      sendCursor?.({ x: e.clientX, y: e.clientY });
      return;
    }
    const x = Math.round(e.clientX - drag.dx);
    const y = Math.round(e.clientY - drag.dy);
    // local move for smoothness
    const id = drag.id;
    const el = document.getElementById(`node-${id}`);
    if (el) el.style.transform = `translate(${x}px, ${y}px)`;
  };

  const onPointerUp = (e) => {
    if (!drag) return;
    const x = Math.round(e.clientX - drag.dx);
    const y = Math.round(e.clientY - drag.dy);
    onUpdateNode(drag.id, { x, y });
    setDrag(null);
  };

  return (
    <div
      ref={containerRef}
      className="mm-canvas"
      onDoubleClick={handleDoubleClick}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {/* Edges */}
      <svg className="mm-edges">
        {edges.map((edge) => {
          const a = byId[String(edge.fromId)], b = byId[String(edge.toId)];
          if (!a || !b) return null;
          const ax = a.x + 80, ay = a.y + 24; // node size offset
          const bx = b.x + 80, by = b.y + 24;
          return <line key={edge.id} x1={ax} y1={ay} x2={bx} y2={by} strokeWidth="2" />;
        })}
      </svg>

      {/* Nodes */}
      {nodes.map((n) => (
        <div
          key={n.id}
          id={`node-${n.id}`}
          className="mm-node"
          style={{ transform: `translate(${n.x}px, ${n.y}px)` }}
          onPointerDown={onPointerDown(n.id)}
        >
          <textarea
            defaultValue={n.text}
            onBlur={(e) => onUpdateNode(n.id, { text: e.target.value.slice(0, 2000) })}
          />
          <button className="mm-delete" onClick={() => onDeleteNode(n.id)}>×</button>
        </div>
      ))}
    </div>
  );
}
