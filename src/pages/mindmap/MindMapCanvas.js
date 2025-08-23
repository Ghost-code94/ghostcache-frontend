import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './MindMapCanvas.css';

export default function MindMapCanvas({
  nodes,
  edges,
  onAddNode,
  onUpdateNode,
  onDeleteNode,
  onAddEdge,
  sendCursor
}) {
  const containerRef = useRef(null);
  const [drag, setDrag] = useState(null); // { id, dx, dy }
  const [pendingFromId, setPendingFromId] = useState(null); // for creating edges with Shift+click
  const nodeSizeRef = useRef(new Map()); // id -> { w, h }

  const byId = useMemo(
    () => Object.fromEntries(nodes.map(n => [String(n.id), n])),
    [nodes]
  );

  // Measure node sizes whenever nodes change
  useEffect(() => {
    const m = nodeSizeRef.current;
    nodes.forEach(n => {
      const el = document.getElementById(`node-${n.id}`);
      if (el) {
        const rect = el.getBoundingClientRect();
        m.set(String(n.id), { w: rect.width, h: rect.height });
      }
    });
  }, [nodes]);

  // Also re-measure when window resizes
  useEffect(() => {
    const onResize = () => {
      const m = nodeSizeRef.current;
      nodes.forEach(n => {
        const el = document.getElementById(`node-${n.id}`);
        if (el) {
          const rect = el.getBoundingClientRect();
          m.set(String(n.id), { w: rect.width, h: rect.height });
        }
      });
    };
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [nodes]);

  const handleDoubleClick = useCallback((e) => {
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    onAddNode?.({ text: 'New Node', x, y, parentId: null });
  }, [onAddNode]);

  const onPointerDown = (id) => (e) => {
    // Edge-creation: Shift+click logic
    if (e.shiftKey) {
      if (pendingFromId == null) {
        setPendingFromId(id);
      } else if (pendingFromId !== id) {
        onAddEdge?.({ fromId: pendingFromId, toId: id });
        setPendingFromId(null);
      } else {
        // clicked same node; cancel
        setPendingFromId(null);
      }
      return; // don't start drag on shift-click
    }

    const n = byId[String(id)];
    if (!n) return;
    setDrag({ id, dx: e.clientX - n.x, dy: e.clientY - n.y });
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!drag) {
      sendCursor?.({ x: e.clientX, y: e.clientY });
      return;
    }
    const x = Math.round(e.clientX - drag.dx);
    const y = Math.round(e.clientY - drag.dy);
    // Local move for smoothness
    const id = drag.id;
    const el = document.getElementById(`node-${id}`);
    if (el) el.style.transform = `translate(${x}px, ${y}px)`;
  };

  const onPointerUp = (e) => {
    if (!drag) return;
    const x = Math.round(e.clientX - drag.dx);
    const y = Math.round(e.clientY - drag.dy);
    onUpdateNode?.(drag.id, { x, y });
    setDrag(null);

    // re-measure this node in case size changed after text wrapping on drop
    const el = document.getElementById(`node-${drag.id}`);
    if (el) {
      const rect = el.getBoundingClientRect();
      nodeSizeRef.current.set(String(drag.id), { w: rect.width, h: rect.height });
    }
  };

  // Helper: center of a node in canvas coords
  const centerOf = (n) => {
    const size = nodeSizeRef.current.get(String(n.id)) || { w: 160, h: 48 }; // fallback
    return { cx: n.x + size.w / 2, cy: n.y + size.h / 2 };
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
      <svg className="mm-edges" aria-hidden>
        {edges.map((edge) => {
          const a = byId[String(edge.fromId)], b = byId[String(edge.toId)];
          if (!a || !b) return null;
          const { cx: ax, cy: ay } = centerOf(a);
          const { cx: bx, cy: by } = centerOf(b);
          return (
            <line
              key={edge.id ?? `${edge.fromId}-${edge.toId}`}
              x1={ax} y1={ay} x2={bx} y2={by}
              strokeWidth="2"
              stroke="currentColor"
              className="mm-edge-line"
            />
          );
        })}
      </svg>

      {/* Nodes */}
      {nodes.map((n) => (
        <div
          key={n.id}
          id={`node-${n.id}`}
          className={`mm-node ${pendingFromId === n.id ? 'mm-node--pending' : ''}`}
          style={{ transform: `translate(${n.x}px, ${n.y}px)` }}
          onPointerDown={onPointerDown(n.id)}
        >
          <textarea
            defaultValue={n.text}
            onBlur={(e) => onUpdateNode?.(n.id, { text: e.target.value.slice(0, 2000) })}
          />
          <button className="mm-delete" onClick={() => onDeleteNode?.(n.id)}>×</button>
          <div className="mm-node-hint">
            <kbd>⇧</kbd> click to connect
          </div>
        </div>
      ))}
    </div>
  );
}
