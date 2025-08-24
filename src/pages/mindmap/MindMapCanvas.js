// src/pages/mindmap/MindMapCanvas.jsx
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './MindMapCanvas.css';

const NEAR_THRESHOLD = 140;     // px distance to consider "near"
const RUBBER_STIFFNESS = 0.25;  // 0..1 blend for control points

export default function MindMapCanvas({
  nodes,
  edges,
  onAddNode,
  onUpdateNode,
  onDeleteNode,
  onAddEdge,
  sendCursor,
  readOnly = false
}) {
  const containerRef = useRef(null);
  const [drag, setDrag] = useState(null); // { id, dx, dy }
  const [pendingFromId, setPendingFromId] = useState(null); // shift-connect
  const [rubber, setRubber] = useState(null); // { fromId, toId, ax, ay, bx, by }
  const nodeSizeRef = useRef(new Map()); // id -> { w, h }

  const byId = useMemo(
    () => Object.fromEntries(nodes.map(n => [String(n.id), n])),
    [nodes]
  );

  // build quick edge existence lookup to avoid duplicates
  const hasEdge = useCallback((a, b) => {
    const aid = Number(a), bid = Number(b);
    return edges.some(e =>
      (e.fromId === aid && e.toId === bid) || (e.fromId === bid && e.toId === aid)
    );
  }, [edges]);

  // Measure node sizes whenever nodes render
  const measureAll = useCallback(() => {
    const m = nodeSizeRef.current;
    nodes.forEach(n => {
      const el = document.getElementById(`node-${n.id}`);
      if (el) {
        const rect = el.getBoundingClientRect();
        m.set(String(n.id), { w: rect.width, h: rect.height });
      }
    });
  }, [nodes]);

  useEffect(() => { measureAll(); }, [measureAll]);
  useEffect(() => {
    const onResize = () => measureAll();
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, [measureAll]);

  const handleDoubleClick = useCallback((e) => {
    if (readOnly) return;
    if (!containerRef.current) return;
    const rect = containerRef.current.getBoundingClientRect();
    const x = Math.round(e.clientX - rect.left);
    const y = Math.round(e.clientY - rect.top);
    onAddNode?.({ text: 'New Node', x, y, parentId: null });
  }, [onAddNode, readOnly]);

  const centerOf = useCallback((n) => {
    const size = nodeSizeRef.current.get(String(n.id)) || { w: 160, h: 48 };
    return { cx: n.x + size.w / 2, cy: n.y + size.h / 2 };
  }, []);

  const nearestNodeToPoint = useCallback((x, y, excludeId) => {
    let best = null, bestD2 = Infinity;
    for (const n of nodes) {
      if (n.id === excludeId) continue;
      const { cx, cy } = centerOf(n);
      const dx = cx - x, dy = cy - y;
      const d2 = dx*dx + dy*dy;
      if (d2 < bestD2) { bestD2 = d2; best = { n, d2 }; }
    }
    return best;
  }, [nodes, centerOf]);

  const onPointerDown = (id) => (e) => {
    if (readOnly) return;

    // Shift+click connect
    if (e.shiftKey) {
      if (pendingFromId == null) {
        setPendingFromId(id);
      } else if (pendingFromId !== id) {
        if (!hasEdge(pendingFromId, id)) onAddEdge?.({ fromId: pendingFromId, toId: id });
        setPendingFromId(null);
      } else {
        setPendingFromId(null);
      }
      return;
    }

    const n = byId[String(id)];
    if (!n) return;
    setDrag({ id, dx: e.clientX - n.x, dy: e.clientY - n.y });
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (readOnly) return;

    if (!drag) {
      sendCursor?.({ x: e.clientX, y: e.clientY });
      return;
    }
    // local smooth drag
    const x = Math.round(e.clientX - drag.dx);
    const y = Math.round(e.clientY - drag.dy);
    const id = drag.id;
    const el = document.getElementById(`node-${id}`);
    if (el) el.style.transform = `translate(${x}px, ${y}px)`;

    // rubber band: compute centers of moving node and nearest neighbor
    const moving = byId[String(id)];
    if (!moving) return;
    const size = nodeSizeRef.current.get(String(id)) || { w:160, h:48 };
    const ax = x + size.w / 2;
    const ay = y + size.h / 2;

    const nearest = nearestNodeToPoint(ax, ay, id);
    if (nearest) {
      const dist = Math.sqrt(nearest.d2);
      if (dist <= NEAR_THRESHOLD) {
        const { cx: bx, cy: by } = centerOf(nearest.n);
        setRubber({ fromId: id, toId: nearest.n.id, ax, ay, bx, by, dist });
      } else {
        setRubber(null);
      }
    } else {
      setRubber(null);
    }
  };

  const onPointerUp = (e) => {
    if (readOnly) return;
    if (!drag) return;

    const x = Math.round(e.clientX - drag.dx);
    const y = Math.round(e.clientY - drag.dy);
    onUpdateNode?.(drag.id, { x, y });
    setDrag(null);

    // finalize rubber edge if still valid and not duplicate
    if (rubber && rubber.fromId === drag.id) {
      const { fromId, toId, ax, ay, bx, by } = rubber;
      // re-check final distance
      const dx = bx - ax, dy = by - ay;
      const dist = Math.hypot(dx, dy);
      if (dist <= NEAR_THRESHOLD && !hasEdge(fromId, toId)) {
        onAddEdge?.({ fromId, toId });
      }
    }
    setRubber(null);

    // re-measure in case size changed
    const el = document.getElementById(`node-${drag.id}`);
    if (el) {
      const rect = el.getBoundingClientRect();
      nodeSizeRef.current.set(String(drag.id), { w: rect.width, h: rect.height });
    }
  };

  // path d for a smooth, rubbery quadratic curve
  const rubberPath = useMemo(() => {
    if (!rubber) return null;
    const { ax, ay, bx, by } = rubber;
    // control point: a blended point that pulls the curve slightly
    const cx = ax + (bx - ax) * RUBBER_STIFFNESS;
    const cy = ay + (by - ay) * RUBBER_STIFFNESS;
    return `M ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`;
  }, [rubber]);

  return (
    <div
      ref={containerRef}
      className={`mm-canvas ${readOnly ? 'mm-canvas--readonly' : ''}`}
      onDoubleClick={handleDoubleClick}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
    >
      {/* Existing edges */}
      <svg className="mm-edges" aria-hidden>
        {edges.map((edge) => {
          const a = byId[String(edge.fromId)], b = byId[String(edge.toId)];
          if (!a || !b) return null;
          const { cx: ax, cy: ay } = centerOf(a);
          const { cx: bx, cy: by } = centerOf(b);
          // draw slightly curved static edges too (looks nicer with dynamic one)
          const cx = ax + (bx - ax) * 0.25;
          const cy = ay + (by - ay) * 0.25;
          return (
            <path
              key={edge.id ?? `${edge.fromId}-${edge.toId}`}
              d={`M ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`}
              className="mm-edge-line"
            />
          );
        })}

        {/* Rubber band preview while dragging */}
        {rubber && rubberPath && (
          <path d={rubberPath} className="mm-edge-rubber" />
        )}
      </svg>

      {/* Nodes */}
      {nodes.map((n) => {
        const isRubberTarget = rubber && rubber.toId === n.id;
        const isPending = pendingFromId === n.id;
        return (
          <div
            key={n.id}
            id={`node-${n.id}`}
            className={`mm-node ${isPending ? 'mm-node--pending' : ''} ${isRubberTarget ? 'mm-node--magnet' : ''}`}
            style={{ transform: `translate(${n.x}px, ${n.y}px)` }}
            onPointerDown={onPointerDown(n.id)}
          >
            <textarea
              defaultValue={n.text}
              readOnly={readOnly}
              disabled={readOnly}
              onBlur={readOnly ? undefined : (e) =>
                onUpdateNode?.(n.id, { text: e.target.value.slice(0, 2000) })
              }
            />
            {!readOnly && (
              <>
                <button className="mm-delete" onClick={() => onDeleteNode?.(n.id)}>×</button>
                <div className="mm-node-hint"><kbd>⇧</kbd> click to connect</div>
              </>
            )}
          </div>
        );
      })}
    </div>
  );
}
