// src/pages/mindmap/MindMapCanvas.js
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import './MindMapCanvas.css';

const NEAR_THRESHOLD   = 140;    // px (screen space) to consider "near"
const RUBBER_STIFFNESS = 0.25;   // 0..1 blend for control points

// Touch-friendly gesture thresholds
const DRAG_START_PX   = 6;       // start dragging after this move
const TAP_MAX_MOVE    = 6;       // treat as tap if moved less than this
const TAP_MAX_MS      = 250;     // tap time window
const DOUBLE_TAP_MS   = 300;     // double-tap detection on canvas (touch)
const LONG_PRESS_MS   = 450;     // long-press on empty canvas to add node

// View (pan/zoom) limits
const MIN_SCALE = 0.25;
const MAX_SCALE = 3.0;
const WHEEL_ZOOM_STEP = 1.1;     // zoom speed per wheel "notch"

// ──────────────────────────────────────────────────────────────────────
// Minimap (internal component)
// ──────────────────────────────────────────────────────────────────────
function Minimap({
  nodes,
  edges,
  nodeSizeRef,
  view,
  setView,
  containerW,
  containerH,
  width = 168,
  height = 128,
  padding = 8,
}) {
  const boxW = width;
  const boxH = height;
  const innerW = boxW - padding * 2;
  const innerH = boxH - padding * 2;

  // World content bounds (with padding)
  const bounds = useMemo(() => {
    if (!nodes || nodes.length === 0) {
      return { x: 0, y: 0, w: 1, h: 1 };
    }
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      const key = String(n.id);
      const sz = (nodeSizeRef && nodeSizeRef.current && nodeSizeRef.current.get(key)) || { w: 160, h: 48 };
      const x0 = n.x;
      const y0 = n.y;
      const x1 = n.x + sz.w;
      const y1 = n.y + sz.h;
      if (x0 < minX) minX = x0;
      if (y0 < minY) minY = y0;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
    }
    const pad = 40;
    const x = minX - pad;
    const y = minY - pad;
    const w = Math.max(1, (maxX - minX) + pad * 2);
    const h = Math.max(1, (maxY - minY) + pad * 2);
    return { x, y, w, h };
  }, [nodes, nodeSizeRef]);

  const miniScale = Math.min(innerW / bounds.w, innerH / bounds.h);

  const toMini = useCallback((wx, wy) => {
    return {
      x: padding + (wx - bounds.x) * miniScale,
      y: padding + (wy - bounds.y) * miniScale,
    };
  }, [bounds, miniScale, padding]);

  const fromMini = useCallback((mx, my) => {
    return {
      x: bounds.x + (mx - padding) / miniScale,
      y: bounds.y + (my - padding) / miniScale,
    };
  }, [bounds, miniScale, padding]);

  // Current world viewport -> mini rect
  const worldX0 = (-view.tx) / (view.scale || 1);
  const worldY0 = (-view.ty) / (view.scale || 1);
  const worldW  = (containerW > 0 ? containerW : 1) / (view.scale || 1);
  const worldH  = (containerH > 0 ? containerH : 1) / (view.scale || 1);

  const tl = toMini(worldX0, worldY0);
  const br = toMini(worldX0 + worldW, worldY0 + worldH);
  const vp = { x: tl.x, y: tl.y, w: br.x - tl.x, h: br.y - tl.y };

  // Drag-to-pan in minimap
  const draggingRef = useRef(false);

  const centerToMiniPoint = useCallback((mx, my) => {
    const world = fromMini(mx, my);
    const cx = containerW / 2;
    const cy = containerH / 2;
    const s  = view.scale || 1;
    const tx = cx - s * world.x;
    const ty = cy - s * world.y;
    setView({ scale: s, tx, ty });
  }, [containerH, containerW, fromMini, setView, view.scale]);

  const onPointerDown = useCallback((e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    draggingRef.current = true;
    centerToMiniPoint(mx, my);
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
    e.preventDefault();
  }, [centerToMiniPoint]);

  const onPointerMove = useCallback((e) => {
    if (!draggingRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    centerToMiniPoint(e.clientX - rect.left, e.clientY - rect.top);
    e.preventDefault();
  }, [centerToMiniPoint]);

  const onPointerUp = useCallback((e) => {
    draggingRef.current = false;
    e.preventDefault();
  }, []);

  // Wheel zoom in minimap (zoom around wheel position)
  const onWheelMini = useCallback((e) => {
    e.preventDefault();
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;

    // mini -> world focal
    const focalW = fromMini(mx, my);

    // zoom factor
    const dir = e.deltaY < 0 ? 1 : -1;
    const factor = dir > 0 ? WHEEL_ZOOM_STEP : (1 / WHEEL_ZOOM_STEP);
    const s0 = view.scale || 1;
    let s1 = Math.min(MAX_SCALE, Math.max(MIN_SCALE, s0 * factor));

    // keep focal under cursor stable
    const tx = (mx) - (s1 * (focalW.x - bounds.x) * miniScale) - padding + (padding - (bounds.x * miniScale)) /* canceling extra terms */;
    // The above gets complicated because we're mixing mini coords; instead compute with main canvas math:
    // We want local = tx' + s' * world. local should equal the main canvas local at (cx,cy).
    // Use main approach: position focal at same screen center:
    const cx = containerW / 2;
    const cy = containerH / 2;
    const newTx = cx - s1 * focalW.x;
    const newTy = cy - s1 * focalW.y;

    setView({ scale: s1, tx: newTx, ty: newTy });
  }, [bounds, containerH, containerW, fromMini, setView, view.scale]);

  // Simple pinch-to-zoom inside the minimap
  const touchesRef = useRef(new Map());
  const pinchStartRef = useRef(null);

  const beginPinchMini = useCallback((p1, p2) => {
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const dx = p2.x - p1.x; const dy = p2.y - p1.y;
    const d0 = Math.max(10, Math.hypot(dx, dy));
    const s0 = view.scale || 1;
    // world focal under minimap point (cx,cy)
    const world = fromMini(cx, cy);
    pinchStartRef.current = { d0, s0, cx, cy, world };
  }, [fromMini, view.scale]);

  const applyPinchMini = useCallback((p1, p2) => {
    if (!pinchStartRef.current) return;
    const ps = pinchStartRef.current;
    const dx = p2.x - p1.x; const dy = p2.y - p1.y;
    const d  = Math.max(10, Math.hypot(dx, dy));
    let s1 = Math.min(MAX_SCALE, Math.max(MIN_SCALE, ps.s0 * (d / ps.d0)));

    const cx = containerW / 2;
    const cy = containerH / 2;
    const tx = cx - s1 * ps.world.x;
    const ty = cy - s1 * ps.world.y;
    setView({ scale: s1, tx, ty });
  }, [containerW, containerH, setView]);

  const onMiniPointerDown = useCallback((e) => {
    if (e.pointerType === 'touch') {
      const rect = e.currentTarget.getBoundingClientRect();
      touchesRef.current.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
      if (touchesRef.current.size === 2) {
        const pts = Array.from(touchesRef.current.values());
        beginPinchMini(pts[0], pts[1]);
      }
    }
  }, [beginPinchMini]);

  const onMiniPointerMove = useCallback((e) => {
    if (e.pointerType === 'touch' && touchesRef.current.has(e.pointerId)) {
      const rect = e.currentTarget.getBoundingClientRect();
      touchesRef.current.set(e.pointerId, { x: e.clientX - rect.left, y: e.clientY - rect.top });
      if (touchesRef.current.size === 2) {
        const pts = Array.from(touchesRef.current.values());
        applyPinchMini(pts[0], pts[1]);
        e.preventDefault();
      }
    }
  }, [applyPinchMini]);

  const onMiniPointerUp = useCallback((e) => {
    if (e.pointerType === 'touch') {
      touchesRef.current.delete(e.pointerId);
      if (touchesRef.current.size < 2) {
        pinchStartRef.current = null;
      }
    }
  }, []);

  return (
    <div
      style={{
        position: 'absolute',
        right: 12,
        bottom: 12,
        width: boxW,
        height: boxH,
        background: 'rgba(0,0,0,0.35)',
        border: '1px solid #26314f',
        borderRadius: 8,
        backdropFilter: 'blur(2px)',
        touchAction: 'none',
        zIndex: 5
      }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      onWheel={onWheelMini}
      onPointerDownCapture={onMiniPointerDown}
      onPointerMoveCapture={onMiniPointerMove}
      onPointerUpCapture={onMiniPointerUp}
      aria-label="Minimap"
    >
      <svg width={boxW} height={boxH} style={{ display: 'block' }}>
        {/* content frame */}
        <rect x={padding} y={padding} width={innerW} height={innerH}
              fill="#0b1020" stroke="rgba(180,196,255,0.25)"/>
        {/* edges (tiny strokes) */}
        {edges.map((e, i) => {
          const a = nodes.find(n => n.id === e.fromId);
          const b = nodes.find(n => n.id === e.toId);
          if (!a || !b) return null;
          const aw = toMini(a.x + 80, a.y + 24);
          const bw = toMini(b.x + 80, b.y + 24);
          return (
            <line
              key={'mini-e-' + i}
              x1={aw.x}
              y1={aw.y}
              x2={bw.x}
              y2={bw.y}
              stroke="rgba(180,196,255,0.35)"
              strokeWidth="1"
            />
          );
        })}
        {/* nodes */}
        {nodes.map((n) => {
          const key = String(n.id);
          const sz = (nodeSizeRef && nodeSizeRef.current && nodeSizeRef.current.get(key)) || { w: 160, h: 48 };
          const p  = toMini(n.x, n.y);
          const w  = Math.max(12, sz.w * miniScale);
          const h  = Math.max(8,  sz.h * miniScale);
          return (
            <rect
              key={'mini-n-' + n.id}
              x={p.x}
              y={p.y}
              width={w}
              height={h}
              rx="2"
              ry="2"
              fill="#11182b"
              stroke="#26314f"
            />
          );
        })}
        {/* viewport */}
        <rect
          x={vp.x}
          y={vp.y}
          width={Math.max(6, vp.w)}
          height={Math.max(6, vp.h)}
          fill="rgba(106,166,255,0.15)"
          stroke="#6aa6ff"
          strokeWidth="1"
        />
      </svg>
    </div>
  );
}

// ──────────────────────────────────────────────────────────────────────
// Main Canvas
// ──────────────────────────────────────────────────────────────────────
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
  const viewportRef  = useRef(null); // translate layer
  const stageRef     = useRef(null); // scale layer

  // Node size cache in WORLD units (pre-scale)
  const nodeSizeRef  = useRef(new Map()); // id -> { w, h }

  // View transform (pan/zoom)
  const [view, _setView] = useState({ scale: 1, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  const setView = useCallback((v) => {
    viewRef.current = typeof v === 'function' ? v(viewRef.current) : v;
    _setView(viewRef.current);
  }, []);

  // Container size (for viewport calculations / minimap)
  const [containerSize, setContainerSize] = useState({ w: 0, h: 0 });
  useEffect(() => {
    const el = containerRef.current;
    if (!el) return;
    const ro = new ResizeObserver(() => {
      setContainerSize({ w: el.clientWidth, h: el.clientHeight });
    });
    ro.observe(el);
    setContainerSize({ w: el.clientWidth, h: el.clientHeight });
    return () => ro.disconnect();
  }, []);

  const [pendingFromId, setPendingFromId] = useState(null); // connect source
  const [rubber, setRubber]               = useState(null);  // { fromId, toId, axW, ayW, bxW, byW } (WORLD)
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
    target: 'none',        // 'node' | 'canvas' | 'pinch' | 'none'
    activeNodeId: null,    // node we pressed on
    draggingNodeId: null,  // node id when dragging after threshold

    // For node drag (WORLD delta at pointer down)
    dxW: 0,
    dyW: 0,

    // For canvas pan
    panStartTx: 0,
    panStartTy: 0,

    // For pinch
    pinchStart: null,      // { scale0, tx0, ty0, d0, cx, cy, worldAtFocal }

    // Touch add helpers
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

  // ──────────────────────────────────────────────────────────────────────
  // Helpers: coords & transforms
  // ──────────────────────────────────────────────────────────────────────
  const clampScale = (s) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

  const toLocal = useCallback((clientX, clientY) => {
    const rect = containerRef.current ? containerRef.current.getBoundingClientRect() : null;
    if (!rect) return { x: clientX, y: clientY };
    return { x: Math.round(clientX - rect.left), y: Math.round(clientY - rect.top) };
  }, []);

  // Local screen -> WORLD
  const localToWorld = useCallback((lx, ly) => {
    const v = viewRef.current;
    const s = v.scale || 1;
    return { x: (lx - v.tx) / s, y: (ly - v.ty) / s };
  }, []);

  // WORLD -> Local screen
  const worldToLocal = useCallback((wx, wy) => {
    const v = viewRef.current;
    const s = v.scale || 1;
    return { x: v.tx + s * wx, y: v.ty + s * wy };
  }, []);

  // Measure node sizes (WORLD units). Divide by current scale since DOM reports post-transform pixels.
  const measureAll = useCallback(() => {
    const m = nodeSizeRef.current;
    const s = viewRef.current.scale || 1;
    nodes.forEach(n => {
      const el = document.getElementById('node-' + n.id);
      if (el) {
        const rect = el.getBoundingClientRect();
        m.set(String(n.id), { w: rect.width / s, h: rect.height / s });
      }
    });
  }, [nodes]);

  useEffect(() => { measureAll(); }, [measureAll]);

  // Upgrade measuring to react to element size changes
  useEffect(() => {
    const ro = new ResizeObserver(entries => {
      const s = viewRef.current.scale || 1;
      entries.forEach(({ target, contentRect }) => {
        const id = target.id ? target.id.replace('node-', '') : null;
        if (id) nodeSizeRef.current.set(String(id), { w: contentRect.width / s, h: contentRect.height / s });
      });
    });
    nodes.forEach(n => {
      const el = document.getElementById('node-' + n.id);
      if (el) ro.observe(el);
    });
    return () => ro.disconnect();
  }, [nodes]);

  const centerOfWorld = useCallback((n) => {
    const size = nodeSizeRef.current.get(String(n.id)) || { w: 160, h: 48 };
    return { cxW: n.x + size.w / 2, cyW: n.y + size.h / 2 };
  }, []);

  const nearestNodeToPointScreen = useCallback((mx, my, excludeId) => {
    // Find nearest by SCREEN distance so threshold is consistent under zoom
    let best = null, bestD2 = Infinity;
    for (const n of nodes) {
      if (n.id === excludeId) continue;
      const c = centerOfWorld(n);
      const p = worldToLocal(c.cxW, c.cyW);
      const dx = p.x - mx, dy = p.y - my;
      const d2 = dx*dx + dy*dy;
      if (d2 < bestD2) { bestD2 = d2; best = { n, d2, screen: p }; }
    }
    return best;
  }, [nodes, centerOfWorld, worldToLocal]);

  // ──────────────────────────────────────────────────────────────────────
  // Desktop: double-click add node. (Touch uses long-press / double-tap)
  // ──────────────────────────────────────────────────────────────────────
  const handleDoubleClick = useCallback((e) => {
    if (readOnly) return;
    const maybeTouch = (e.nativeEvent && typeof e.nativeEvent.pointerType === 'string')
      ? (e.nativeEvent.pointerType === 'touch')
      : false;
    if (maybeTouch) return;

    const p = toLocal(e.clientX, e.clientY);
    const w = localToWorld(p.x, p.y);
    if (onAddNode) onAddNode({ text: 'New Node', x: w.x, y: w.y, parentId: null });
  }, [onAddNode, readOnly, toLocal, localToWorld]);

  // ──────────────────────────────────────────────────────────────────────
  // Node gestures (tap / drag / connect)
  // ──────────────────────────────────────────────────────────────────────
  const startNodeGesture = useCallback((id, e) => {
    const g = gestureRef.current;
    const n = byId[String(id)];
    if (!n) return;

    const local = toLocal(e.clientX, e.clientY);
    const world = localToWorld(local.x, local.y);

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
    g.dxW = world.x - n.x; // WORLD delta at touch-down
    g.dyW = world.y - n.y;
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
  }, [byId, hasEdge, isTouchDevice, onAddEdge, pendingFromId, toLocal, localToWorld]);

  const onNodePointerDown = (id) => (e) => {
    if (readOnly) return;
    if (e.pointerType === 'touch') e.preventDefault(); // prevent page scroll during gesture
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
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
      const local = toLocal(e.clientX, e.clientY);
      const world = localToWorld(local.x, local.y);
      const xW = Math.round(world.x - g.dxW);
      const yW = Math.round(world.y - g.dyW);

      // Visual move (world coords; stage scaling handles the rest)
      const el = document.getElementById('node-' + id);
      if (el) el.style.transform = 'translate3d(' + xW + 'px, ' + yW + 'px, 0)';

      const moving = byId[String(id)];
      if (!moving) return;

      // Rubber band: compute moving center (SCREEN) and nearest neighbor (SCREEN)
      const size = nodeSizeRef.current.get(String(id)) || { w: 160, h: 48 };
      const ac = worldToLocal(xW + size.w / 2, yW + size.h / 2); // SCREEN

      const nearest = nearestNodeToPointScreen(ac.x, ac.y, id);
      if (nearest) {
        const dist = Math.sqrt(nearest.d2);
        if (dist <= NEAR_THRESHOLD) {
          const nbC = centerOfWorld(nearest.n);
          setRubber({
            fromId: id,
            toId: nearest.n.id,
            axW: xW + size.w / 2,
            ayW: yW + size.h / 2,
            bxW: nbC.cxW,
            byW: nbC.cyW,
          });
        } else {
          setRubber(null);
        }
      } else {
        setRubber(null);
      }

      if (e.pointerType === 'touch') e.preventDefault(); // avoid page scroll while dragging
    }
  }, [byId, centerOfWorld, nearestNodeToPointScreen, readOnly, sendCursor, toLocal, localToWorld, worldToLocal]);

  const finishNodeGesture = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;

    const now = performance.now();
    const dt = now - g.downAt;
    const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

    if (g.draggingNodeId != null) {
      // finalize move
      const id = g.draggingNodeId;
      const local = toLocal(e.clientX, e.clientY);
      const world = localToWorld(local.x, local.y);
      const xW = Math.round(world.x - g.dxW);
      const yW = Math.round(world.y - g.dyW);
      if (onUpdateNode) onUpdateNode(id, { x: xW, y: yW });

      // finalize rubber edge if close enough (threshold uses screen px)
      if (rubber && rubber.fromId === id) {
        const aS = worldToLocal(rubber.axW, rubber.ayW);
        const bS = worldToLocal(rubber.bxW, rubber.byW);
        const dist = Math.hypot(bS.x - aS.x, bS.y - aS.y);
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
        const s = viewRef.current.scale || 1;
        nodeSizeRef.current.set(String(id), { w: rect.width / s, h: rect.height / s });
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
      dxW: 0, dyW: 0, panStartTx: 0, panStartTy: 0,
      pinchStart: null, longPressTimer: null, longPressFired: false
    };
  }, [hasEdge, onAddEdge, onUpdateNode, pendingFromId, readOnly, rubber, toLocal, localToWorld, worldToLocal]);

  // ──────────────────────────────────────────────────────────────────────
  // Canvas gestures — pan (1-finger), pinch zoom (2-finger), long-press/double-tap add
  // ──────────────────────────────────────────────────────────────────────
  const beginPan = useCallback(() => {
    const g = gestureRef.current;
    g.panStartTx = viewRef.current.tx;
    g.panStartTy = viewRef.current.ty;
    g.target = 'canvas';
  }, []);

  const beginPinch = useCallback((p1, p2) => {
    // p1, p2 are LOCAL coords
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const d0 = Math.hypot(dx, dy);
    const v0 = viewRef.current;

    // snapshot world focal under cx,cy (for translate compensation)
    const worldAtFocal = localToWorld(cx, cy);

    gestureRef.current.pinchStart = {
      scale0: v0.scale,
      tx0: v0.tx,
      ty0: v0.ty,
      d0,
      cx,
      cy,
      worldAtFocal,
    };
    gestureRef.current.target = 'pinch';
  }, [localToWorld]);

  const applyPinch = useCallback((p1, p2) => {
    const ps = gestureRef.current.pinchStart;
    if (!ps) return;
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const d = Math.max(10, Math.hypot(dx, dy));
    let s = clampScale(ps.scale0 * (d / Math.max(10, ps.d0)));

    // keep the world point under the pinch center stable
    const tx = ps.cx - s * ps.worldAtFocal.x;
    const ty = ps.cy - s * ps.worldAtFocal.y;

    setView({ scale: s, tx, ty });
  }, [setView]);

  const onCanvasPointerDown = useCallback((e) => {
    if (readOnly) return;
    // Only start canvas gesture if pointerdown hits the canvas itself
    if (e.target !== e.currentTarget) return;

    const g = gestureRef.current;
    g.pointerId   = e.pointerId;
    g.pointerType = e.pointerType || (isTouchDevice ? 'touch' : 'mouse');
    g.downAt      = performance.now();
    g.startX      = e.clientX;
    g.startY      = e.clientY;
    g.lastX       = e.clientX;
    g.lastY       = e.clientY;
    g.moved       = false;
    g.activeNodeId   = null;
    g.draggingNodeId = null;
    g.longPressFired = false;
    g.pinchStart     = null;

    // On touch: set timer for long-press add; switch to pan if move exceeds threshold
    if (g.pointerType === 'touch') {
      const local = toLocal(e.clientX, e.clientY);
      g.longPressTimer = window.setTimeout(() => {
        g.longPressFired = true;
        const w = localToWorld(local.x, local.y);
        if (onAddNode) onAddNode({ text: 'New Node', x: w.x, y: w.y, parentId: null });
      }, LONG_PRESS_MS);
      e.preventDefault();
    }

    // We don't commit to pan yet; wait for movement
    g.target = 'canvas';
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
    beginPan();
  }, [beginPan, localToWorld, onAddNode, readOnly, toLocal, isTouchDevice]);

  const onCanvasPointerMove = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;
    if (g.pointerId !== e.pointerId) return;

    const dx = e.clientX - g.startX;
    const dy = e.clientY - g.startY;
    const movedDist = Math.hypot(dx, dy);

    if (g.target === 'pinch') return;

    // Pan starts after tiny movement
    if (g.target === 'canvas' && movedDist >= DRAG_START_PX) {
      g.moved = true;
      if (g.longPressTimer) { clearTimeout(g.longPressTimer); g.longPressTimer = null; }
      // Apply pan in LOCAL px (translate layer is in local px)
      const tx = g.panStartTx + dx;
      const ty = g.panStartTy + dy;
      setView((v) => ({ ...v, tx, ty }));
      if (e.pointerType === 'touch') e.preventDefault();
    }

    // broadcast cursor even when on canvas
    if (sendCursor) sendCursor({ x: e.clientX, y: e.clientY });
  }, [readOnly, sendCursor, setView]);

  const onCanvasPointerUp = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;
    if (e.target !== e.currentTarget) return;

    const now = performance.now();
    const dt  = now - g.downAt;
    const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

    if (g.longPressTimer) { clearTimeout(g.longPressTimer); g.longPressTimer = null; }

    if (g.longPressFired) {
      // already added node via long-press
    } else if (g.pointerType === 'touch' && movedDist <= TAP_MAX_MOVE && dt <= TAP_MAX_MS) {
      // double-tap to add (LOCAL -> WORLD)
      const last = lastTapRef.current;
      const local = toLocal(e.clientX, e.clientY);
      const timeOk = now - last.t <= DOUBLE_TAP_MS;
      const spatialOk = Math.hypot(local.x - last.x, local.y - last.y) <= TAP_MAX_MOVE;
      if (timeOk && spatialOk) {
        const w = localToWorld(local.x, local.y);
        if (onAddNode) onAddNode({ text: 'New Node', x: w.x, y: w.y, parentId: null });
        lastTapRef.current = { t: 0, x: 0, y: 0 };
      } else {
        lastTapRef.current = { t: now, x: local.x, y: local.y };
      }
    }

    // reset canvas gesture state
    gestureRef.current.target = 'none';
  }, [localToWorld, onAddNode, readOnly, toLocal]);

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
      dxW: 0, dyW: 0, panStartTx: 0, panStartTy: 0,
      pinchStart: null, longPressTimer: null, longPressFired: false
    };
  }, []);

  // ──────────────────────────────────────────────────────────────────────
  // Global wheel zoom on container (zoom to pointer)
  // ──────────────────────────────────────────────────────────────────────
  const onWheel = useCallback((e) => {
    if (readOnly) return;
    e.preventDefault();

    const local = toLocal(e.clientX, e.clientY);
    const w = localToWorld(local.x, local.y);

    // Compute zoom factor
    const dir = e.deltaY < 0 ? 1 : -1;
    const factor = dir > 0 ? WHEEL_ZOOM_STEP : (1 / WHEEL_ZOOM_STEP);
    const s0 = viewRef.current.scale || 1;
    const s1 = clampScale(s0 * factor);

    // Adjust translate so the world point under cursor stays fixed
    const tx = local.x - s1 * w.x;
    const ty = local.y - s1 * w.y;
    setView({ scale: s1, tx, ty });
  }, [localToWorld, readOnly, setView, toLocal]);

  // ──────────────────────────────────────────────────────────────────────
  // Multi-touch pinch: detect second pointer on the container
  // ──────────────────────────────────────────────────────────────────────
  const activeTouchesRef = useRef(new Map()); // id -> { x, y }

  const onContainerPointerDownCapture = useCallback((e) => {
    if (readOnly) return;
    if (e.pointerType !== 'touch') return;

    const local = toLocal(e.clientX, e.clientY);
    activeTouchesRef.current.set(e.pointerId, local);

    if (activeTouchesRef.current.size === 2) {
      // Begin pinch
      const pts = Array.from(activeTouchesRef.current.values());
      beginPinch(pts[0], pts[1]);
      // Cancel any long-press
      if (gestureRef.current.longPressTimer) {
        clearTimeout(gestureRef.current.longPressTimer);
        gestureRef.current.longPressTimer = null;
      }
    }
  }, [beginPinch, readOnly, toLocal]);

  const onContainerPointerMoveCapture = useCallback((e) => {
    if (readOnly) return;
    if (e.pointerType !== 'touch') return;
    if (!activeTouchesRef.current.has(e.pointerId)) return;

    const local = toLocal(e.clientX, e.clientY);
    activeTouchesRef.current.set(e.pointerId, local);

    if (activeTouchesRef.current.size === 2 && gestureRef.current.target === 'pinch') {
      const pts = Array.from(activeTouchesRef.current.values());
      applyPinch(pts[0], pts[1]);
      e.preventDefault(); // prevent browser zoom/pan
    }
  }, [applyPinch, readOnly, toLocal]);

  const onContainerPointerUpCapture = useCallback((e) => {
    if (readOnly) return;
    if (e.pointerType !== 'touch') return;

    activeTouchesRef.current.delete(e.pointerId);

    if (activeTouchesRef.current.size < 2 && gestureRef.current.target === 'pinch') {
      // End pinch
      gestureRef.current.target = 'none';
      gestureRef.current.pinchStart = null;
    }
  }, [readOnly]);

  // ──────────────────────────────────────────────────────────────────────
  // Fit / Reset helpers (also handy with minimap)
  // ──────────────────────────────────────────────────────────────────────
  const contentBounds = useMemo(() => {
    if (!nodes || nodes.length === 0) return { x: 0, y: 0, w: 1, h: 1 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      const sz = nodeSizeRef.current.get(String(n.id)) || { w: 160, h: 48 };
      const x0 = n.x;
      const y0 = n.y;
      const x1 = n.x + sz.w;
      const y1 = n.y + sz.h;
      if (x0 < minX) minX = x0;
      if (y0 < minY) minY = y0;
      if (x1 > maxX) maxX = x1;
      if (y1 > maxY) maxY = y1;
    }
    const pad = 60;
    const x = minX - pad;
    const y = minY - pad;
    const w = Math.max(1, (maxX - minX) + pad * 2);
    const h = Math.max(1, (maxY - minY) + pad * 2);
    return { x, y, w, h };
  }, [nodes]);

  const fitToContent = useCallback(() => {
    const cw = containerSize.w;
    const ch = containerSize.h;
    if (!cw || !ch) return;
    const scale = clampScale(Math.min(cw / contentBounds.w, ch / contentBounds.h) * 0.9);
    const cx = cw / 2;
    const cy = ch / 2;
    const centerX = contentBounds.x + contentBounds.w / 2;
    const centerY = contentBounds.y + contentBounds.h / 2;
    const tx = cx - scale * centerX;
    const ty = cy - scale * centerY;
    setView({ scale, tx, ty });
  }, [containerSize.h, containerSize.w, contentBounds, setView]);

  const resetView = useCallback(() => {
    setView({ scale: 1, tx: 0, ty: 0 });
  }, [setView]);

  // ──────────────────────────────────────────────────────────────────────
  // Path d for smooth, rubbery quadratic curve (WORLD coords)
  // ──────────────────────────────────────────────────────────────────────
  const rubberPath = useMemo(() => {
    if (!rubber) return null;
    const ax = rubber.axW, ay = rubber.ayW, bx = rubber.bxW, by = rubber.byW;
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
      onDoubleClick={handleDoubleClick}
      onPointerDown={onCanvasPointerDown}
      onPointerMove={(e) => { onGlobalPointerMove(e); onCanvasPointerMove(e); }}
      onPointerUp={(e) => { finishNodeGesture(e); onCanvasPointerUp(e); }}
      onPointerCancel={onPointerCancel}
      onWheel={onWheel}
      onPointerDownCapture={onContainerPointerDownCapture}
      onPointerMoveCapture={onContainerPointerMoveCapture}
      onPointerUpCapture={onContainerPointerUpCapture}
    >
      {/* Translate layer */}
      <div
        ref={viewportRef}
        className="mm-viewport"
        style={{ transform: 'translate3d(' + view.tx + 'px,' + view.ty + 'px,0)' }}
      >
        {/* Scale layer */}
        <div
          ref={stageRef}
          className="mm-stage"
          style={{ transform: 'scale(' + view.scale + ')' }}
        >
          {/* Edges (WORLD coords; stage scaling applies) */}
          <svg className="mm-edges" aria-hidden>
            {edges.map((edge) => {
              const a = byId[String(edge.fromId)], b = byId[String(edge.toId)];
              if (!a || !b) return null;
              const ac = centerOfWorld(a);
              const bc = centerOfWorld(b);
              const cx = ac.cxW + (bc.cxW - ac.cxW) * 0.25;
              const cy = ac.cyW + (bc.cyW - ac.cyW) * 0.25;
              return (
                <path
                  key={edge.id != null ? edge.id : (edge.fromId + '-' + edge.toId)}
                  d={'M ' + ac.cxW + ' ' + ac.cyW + ' Q ' + cx + ' ' + cy + ' ' + bc.cxW + ' ' + bc.cyW}
                  className={'mm-edge-line' + (edge._pending ? ' mm-edge--pending' : '')}
                />
              );
            })}
            {rubber && rubberPath && (
              <path d={rubberPath} className="mm-edge-rubber" />
            )}
          </svg>

          {/* Nodes (WORLD positioning via translate; stage scales) */}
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
                    const hasTarget = !!e.target;
                    const val = hasTarget && typeof e.target.value === 'string' ? e.target.value.slice(0, 2000) : '';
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
      </div>

      {/* Minimap overlay */}
      <Minimap
        nodes={nodes}
        edges={edges}
        nodeSizeRef={nodeSizeRef}
        view={view}
        setView={setView}
        containerW={containerSize.w}
        containerH={containerSize.h}
      />

      {/* Tiny view tools (inline styles to avoid CSS changes) */}
      <div
        style={{
          position: 'absolute',
          right: 12,
          bottom: 12 + 128 + 8, // just above the minimap
          display: 'flex',
          gap: 8,
          zIndex: 6
        }}
      >
        <button
          type="button"
          onClick={fitToContent}
          title="Fit to content"
          style={{
            background: '#11182b',
            color: '#e6ebff',
            border: '1px solid #26314f',
            borderRadius: 6,
            padding: '6px 10px',
            cursor: 'pointer'
          }}
        >
          Fit
        </button>
        <button
          type="button"
          onClick={resetView}
          title="Reset view"
          style={{
            background: '#11182b',
            color: '#e6ebff',
            border: '1px solid #26314f',
            borderRadius: 6,
            padding: '6px 10px',
            cursor: 'pointer'
          }}
        >
          Reset
        </button>
      </div>
    </div>
  );
}
