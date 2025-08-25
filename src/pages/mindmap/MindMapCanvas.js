// src/pages/mindmap/MindMapCanvas.js
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './MindMapCanvas.css';

const NEAR_THRESHOLD   = 140;   // px distance to consider "near"
const RUBBER_STIFFNESS = 0.25;  // 0..1 blend for control points

// Touch-friendly gesture thresholds
const DRAG_START_PX   = 6;      // start dragging after this move
const TAP_MAX_MOVE    = 6;      // treat as tap if moved less than this
const TAP_MAX_MS      = 250;    // tap time window
const DOUBLE_TAP_MS   = 300;    // double-tap detection on canvas (touch)
const LONG_PRESS_MS   = 450;    // long-press on empty canvas to add node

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
  const nodeSizeRef  = useRef(new Map()); // id -> { w, h }

  const [pendingFromId, setPendingFromId] = useState(null); // connect source
  const [rubber, setRubber]               = useState(null); // { fromId, toId, ax, ay, bx, by }
  const [isDragging, setIsDragging]       = useState(false);

  // Single place to track the active gesture
  const gestureRef = useRef({
    pointerId: null,
    pointerType: '',
    downAt: 0,
    startX: 0,
    startY: 0,
    lastX: 0,
    lastY: 0,
    moved: false,
    target: 'none',        // 'node' | 'canvas' | 'none'
    activeNodeId: null,    // node we pressed on
    draggingNodeId: null,  // node we actually drag after threshold
    dx: 0,
    dy: 0,
    longPressTimer: null,
    longPressFired: false,
  });

  const lastTapRef = useRef({ t: 0, x: 0, y: 0 });

  const isTouchDevice =
    typeof navigator !== 'undefined' && typeof navigator.maxTouchPoints === 'number'
      ? navigator.maxTouchPoints > 0
      : false;

  const byId = useMemo(
    () => Object.fromEntries(nodes.map(n => [String(n.id), n])),
    [nodes]
  );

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
      const el = document.getElementById('node-' + n.id);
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

  const toLocal = useCallback((clientX, clientY) => {
    const rect = containerRef.current ? containerRef.current.getBoundingClientRect() : null;
    if (!rect) return { x: clientX, y: clientY };
    return { x: Math.round(clientX - rect.left), y: Math.round(clientY - rect.top) };
  }, []);

  // Desktop: double-click add node. (Touch uses long-press / double-tap)
  const handleDoubleClick = useCallback((e) => {
    if (readOnly) return;
    // On touch screens, we handle double-tap ourselves to avoid double adds
    const maybeTouch = e.nativeEvent && typeof e.nativeEvent.pointerType === 'string'
      ? e.nativeEvent.pointerType === 'touch'
      : false;
    if (maybeTouch) return;

    const p = toLocal(e.clientX, e.clientY);
    onAddNode && onAddNode({ text: 'New Node', x: p.x, y: p.y, parentId: null });
  }, [onAddNode, readOnly, toLocal]);

  // ──────────────────────────────────────────────────────────────────────
  // Node gestures (tap / drag / connect)
  // ──────────────────────────────────────────────────────────────────────
  const startNodeGesture = useCallback((id, e) => {
    const g = gestureRef.current;
    const n = byId[String(id)];
    if (!n) return;

    g.pointerId   = e.pointerId;
    g.pointerType = e.pointerType || (isTouchDevice ? 'touch' : 'mouse');
    g.downAt      = performance.now();
    g.startX      = e.clientX;
    g.startY      = e.clientY;
    g.lastX       = e.clientX;
    g.lastY       = e.clientY;
    g.moved       = false;
    g.target      = 'node';
    g.activeNodeId   = id;
    g.draggingNodeId = null;
    g.dx = e.clientX - n.x;
    g.dy = e.clientY - n.y;
    g.longPressFired = false;

    // Desktop: Shift+click to connect (preserve old UX)
    if (!isTouchDevice && e.shiftKey) {
      if (pendingFromId == null) setPendingFromId(id);
      else if (pendingFromId !== id) {
        if (!hasEdge(pendingFromId, id) && onAddEdge) onAddEdge({ fromId: pendingFromId, toId: id });
        setPendingFromId(null);
      } else {
        setPendingFromId(null);
      }
      return;
    }
  }, [byId, hasEdge, isTouchDevice, onAddEdge, pendingFromId]);

  const onNodePointerDown = (id) => (e) => {
    if (readOnly) return;
    if (e.pointerType === 'touch') e.preventDefault(); // prevent page scroll during gesture
    startNodeGesture(id, e);
  };

  const onGlobalPointerMove = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;

    // Broadcast cursor when nothing active
    if (!g.draggingNodeId && g.target !== 'node' && sendCursor) {
      sendCursor({ x: e.clientX, y: e.clientY });
    }

    if (g.target !== 'node' || g.pointerId !== e.pointerId) return;

    const movedX = e.clientX - g.startX;
    const movedY = e.clientY - g.startY;
    const movedDist = Math.hypot(movedX, movedY);

    // Start dragging after threshold
    if (g.draggingNodeId == null && movedDist >= DRAG_START_PX) {
      g.draggingNodeId = g.activeNodeId;
      setIsDragging(true);
    }

    g.moved = g.moved || movedDist > 0.5;
    g.lastX = e.clientX; g.lastY = e.clientY;

    if (g.draggingNodeId != null) {
      const id = g.draggingNodeId;
      const x = Math.round(e.clientX - g.dx);
      const y = Math.round(e.clientY - g.dy);

      const el = document.getElementById('node-' + id);
      if (el) el.style.transform = 'translate(' + x + 'px, ' + y + 'px)';

      const moving = byId[String(id)];
      if (!moving) return;

      const size = nodeSizeRef.current.get(String(id)) || { w: 160, h: 48 };
      const ax = x + size.w / 2;
      const ay = y + size.h / 2;

      const nearest = nearestNodeToPoint(ax, ay, id);
      if (nearest) {
        const dist = Math.sqrt(nearest.d2);
        if (dist <= NEAR_THRESHOLD) {
          const b = centerOf(nearest.n);
          setRubber({ fromId: id, toId: nearest.n.id, ax, ay, bx: b.cx, by: b.cy, dist });
        } else {
          setRubber(null);
        }
      } else {
        setRubber(null);
      }

      if (e.pointerType === 'touch') e.preventDefault(); // avoid page scroll while dragging
    }
  }, [byId, centerOf, nearestNodeToPoint, readOnly, sendCursor]);

  const finishNodeGesture = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;

    const now = performance.now();
    const dt = now - g.downAt;
    const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

    if (g.draggingNodeId != null) {
      // finalize move
      const id = g.draggingNodeId;
      const x = Math.round(e.clientX - g.dx);
      const y = Math.round(e.clientY - g.dy);
      if (onUpdateNode) onUpdateNode(id, { x, y });

      // finalize rubber edge if close enough
      if (rubber && rubber.fromId === id) {
        const dx = rubber.bx - rubber.ax;
        const dy = rubber.by - rubber.ay;
        const dist = Math.hypot(dx, dy);
        if (dist <= NEAR_THRESHOLD && !hasEdge(rubber.fromId, rubber.toId) && onAddEdge) {
          onAddEdge({ fromId: rubber.fromId, toId: rubber.toId });
        }
      }
      setRubber(null);
      setIsDragging(false);

      // re-measure in case size changed
      const el = document.getElementById('node-' + id);
      if (el) {
        const rect = el.getBoundingClientRect();
        nodeSizeRef.current.set(String(id), { w: rect.width, h: rect.height });
      }
    } else if (g.target === 'node' && movedDist <= TAP_MAX_MOVE && dt <= TAP_MAX_MS) {
      // TAP on a node → tap-to-connect for touch (and mouse w/o Shift)
      const tappedId = g.activeNodeId;
      if (tappedId != null) {
        if (pendingFromId == null) {
          setPendingFromId(tappedId);
        } else if (pendingFromId !== tappedId) {
          if (!hasEdge(pendingFromId, tappedId) && onAddEdge) onAddEdge({ fromId: pendingFromId, toId: tappedId });
          setPendingFromId(null);
        } else {
          setPendingFromId(null);
        }
      }
    }

    // clear gesture
    if (g.longPressTimer) { clearTimeout(g.longPressTimer); }
    gestureRef.current = {
      pointerId: null, pointerType: '', downAt: 0,
      startX: 0, startY: 0, lastX: 0, lastY: 0,
      moved: false, target: 'none',
      activeNodeId: null, draggingNodeId: null,
      dx: 0, dy: 0, longPressTimer: null, longPressFired: false
    };
  }, [hasEdge, onAddEdge, onUpdateNode, pendingFromId, readOnly, rubber]);

  // ──────────────────────────────────────────────────────────────────────
  // Canvas (empty area) gestures — long-press / double-tap to add
  // ──────────────────────────────────────────────────────────────────────
  const onCanvasPointerDown = useCallback((e) => {
    if (readOnly) return;
    if (e.target !== e.currentTarget) return; // ignore children

    const g = gestureRef.current;
    g.pointerId   = e.pointerId;
    g.pointerType = e.pointerType || (isTouchDevice ? 'touch' : 'mouse');
    g.downAt      = performance.now();
    g.startX      = e.clientX;
    g.startY      = e.clientY;
    g.lastX       = e.clientX;
    g.lastY       = e.clientY;
    g.moved       = false;
    g.target      = 'canvas';
    g.activeNodeId   = null;
    g.draggingNodeId = null;
    g.dx = 0; g.dy = 0;
    g.longPressFired = false;

    // Touch: long-press to add
    if (g.pointerType === 'touch') {
      const local = toLocal(e.clientX, e.clientY);
      g.longPressTimer = window.setTimeout(() => {
        g.longPressFired = true;
        if (onAddNode) onAddNode({ text: 'New Node', x: local.x, y: local.y, parentId: null });
      }, LONG_PRESS_MS);
      e.preventDefault();
    }
  }, [onAddNode, readOnly, toLocal, isTouchDevice]);

  const onCanvasPointerMove = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;
    if (g.target !== 'canvas' || g.pointerId !== e.pointerId) return;

    const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);
    if (movedDist > TAP_MAX_MOVE && g.longPressTimer) {
      clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }
    if (sendCursor) sendCursor({ x: e.clientX, y: e.clientY });
  }, [readOnly, sendCursor]);

  const onCanvasPointerUp = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;
    if (e.target !== e.currentTarget) return;

    const now = performance.now();
    const dt  = now - g.downAt;
    const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

    if (g.longPressTimer) { clearTimeout(g.longPressTimer); g.longPressTimer = null; }

    if (g.longPressFired) {
      // already added node
    } else if (g.pointerType === 'touch' && movedDist <= TAP_MAX_MOVE && dt <= TAP_MAX_MS) {
      // double-tap to add
      const last = lastTapRef.current;
      const local = toLocal(e.clientX, e.clientY);
      const timeOk = now - last.t <= DOUBLE_TAP_MS;
      const spatialOk = Math.hypot(local.x - last.x, local.y - last.y) <= TAP_MAX_MOVE;
      if (timeOk && spatialOk) {
        if (onAddNode) onAddNode({ text: 'New Node', x: local.x, y: local.y, parentId: null });
        lastTapRef.current = { t: 0, x: 0, y: 0 };
      } else {
        lastTapRef.current = { t: now, x: local.x, y: local.y };
      }
    }

    // reset canvas gesture state
    gestureRef.current.target = 'none';
  }, [onAddNode, readOnly, toLocal]);

  const onPointerCancel = useCallback(() => {
    const g = gestureRef.current;
    if (g.longPressTimer) { clearTimeout(g.longPressTimer); }
    setRubber(null);
    setIsDragging(false);
    gestureRef.current = {
      pointerId: null, pointerType: '', downAt: 0,
      startX: 0, startY: 0, lastX: 0, lastY: 0,
      moved: false, target: 'none',
      activeNodeId: null, draggingNodeId: null,
      dx: 0, dy: 0, longPressTimer: null, longPressFired: false
    };
  }, []);

  // Path d for smooth, rubbery quadratic curve
  const rubberPath = useMemo(() => {
    if (!rubber) return null;
    const ax = rubber.ax, ay = rubber.ay, bx = rubber.bx, by = rubber.by;
    const cx = ax + (bx - ax) * RUBBER_STIFFNESS;
    const cy = ay + (by - ay) * RUBBER_STIFFNESS;
    return 'M ' + ax + ' ' + ay + ' Q ' + cx + ' ' + cy + ' ' + bx + ' ' + by;
  }, [rubber]);

  return (
    <div
      ref={containerRef}
      className={
        'mm-canvas' +
        (readOnly ? ' mm-canvas--readonly' : '') +
        (isDragging ? ' mm-canvas--dragging' : '') +
        (isTouchDevice ? ' mm-canvas--touch' : '')
      }
      onDoubleClick={handleDoubleClick}                 // desktop dblclick add
      onPointerDown={onCanvasPointerDown}               // empty area press
      onPointerMove={(e) => { onGlobalPointerMove(e); onCanvasPointerMove(e); }}
      onPointerUp={(e) => { finishNodeGesture(e); onCanvasPointerUp(e); }}
      onPointerCancel={onPointerCancel}
    >
      {/* Edges */}
      <svg className="mm-edges" aria-hidden>
        {edges.map((edge) => {
          const a = byId[String(edge.fromId)], b = byId[String(edge.toId)];
          if (!a || !b) return null;
          const ac = centerOf(a);
          const bc = centerOf(b);
          const cx = ac.cx + (bc.cx - ac.cx) * 0.25;
          const cy = ac.cy + (bc.cy - ac.cy) * 0.25;
          return (
            <path
              key={edge.id != null ? edge.id : (edge.fromId + '-' + edge.toId)}
              d={'M ' + ac.cx + ' ' + ac.cy + ' Q ' + cx + ' ' + cy + ' ' + bc.cx + ' ' + bc.cy}
              className={'mm-edge-line' + (edge._pending ? ' mm-edge--pending' : '')}
            />
          );
        })}
        {rubber && rubberPath && (
          <path d={rubberPath} className="mm-edge-rubber" />
        )}
      </svg>

      {/* Nodes */}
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
            style={{ transform: 'translate(' + n.x + 'px, ' + n.y + 'px)' }}
            onPointerDown={onNodePointerDown(n.id)}
          >
            <textarea
              defaultValue={n.text}
              readOnly={readOnly}
              disabled={readOnly}
              onBlur={readOnly ? undefined : (e) => {
                const val = (e.target && typeof e.target.value === 'string') ? e.target.value.slice(0, 2000) : '';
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
    </div>
  );
}
