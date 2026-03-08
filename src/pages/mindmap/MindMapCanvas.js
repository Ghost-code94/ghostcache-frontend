import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Minimap from './components/Minimap';
import EdgesLayer from './components/EdgesLayer';
import NodesLayer from './components/NodesLayer';
import ViewControls from './components/ViewControls';
import './MindMapCanvas.css';

const NEAR_THRESHOLD   = 140;    // px (screen space) to consider "near"
const RUBBER_STIFFNESS = 0.25;   // 0..1 blend for control points

// Touch-friendly gesture thresholds
const DRAG_START_PX   = 6;       // start dragging node after this move
const CANVAS_DRAG_START_PX_TOUCH = 2; // touch pan should start almost immediately
const TAP_MAX_MOVE    = 6;       // treat as tap if moved less than this
const TAP_MAX_MS      = 250;     // tap time window
const DOUBLE_TAP_MS   = 300;     // double-tap detection on canvas (touch)
const LONG_PRESS_MS   = 450;     // long-press on empty canvas to add node
const LONG_PRESS_CANCEL_MOVE_PX_TOUCH = 2; // cancel long-press as soon as finger starts moving

// View (pan/zoom) limits
const MIN_SCALE = 0.25;
const MAX_SCALE = 3.0;
const WHEEL_ZOOM_STEP = 1.1;     // zoom speed per wheel "notch"
const INTERACTIVE_TARGET_SELECTOR = 'textarea, input, button, select, option, a, [contenteditable="true"]';

// ────────────────────────────────────────────────────────────────
// Anti-overlap seater (world units)
// ────────────────────────────────────────────────────────────────
const PACK_NODE_W = 160;  // fallback if not measured yet
const PACK_NODE_H = 60;   // fallback if not measured yet
const PACK_GAP_X  = 48;
const PACK_GAP_Y  = 28;
const PACK_RINGS  = 30;

const STEP_X = PACK_NODE_W + PACK_GAP_X;
const STEP_Y = PACK_NODE_H + PACK_GAP_Y;

const rectIntersects = (a, b) =>
  !(a.x + a.w <= b.x || b.x + b.w <= a.x || a.y + a.h <= b.y || b.y + b.h <= a.y);

function collides(occ, x, y, w, h) {
  const me = { x, y, w, h };
  return occ.some(r => rectIntersects(me, r));
}

function spiralFindFree(occ, baseX, baseY, w, h) {
  const snap = (v, step) => Math.round(v / step) * step;
  const sx = snap(baseX, STEP_X);
  const sy = snap(baseY, STEP_Y);

  if (!collides(occ, sx, sy, w, h)) return { x: sx, y: sy };

  for (let r = 1; r <= PACK_RINGS; r++) {
    // top / bottom rows
    for (let dx = -r; dx <= r; dx++) {
      const cx1 = sx + dx * STEP_X, cy1 = sy + r * STEP_Y;
      const cx2 = sx + dx * STEP_X, cy2 = sy - r * STEP_Y;
      if (!collides(occ, cx1, cy1, w, h)) return { x: cx1, y: cy1 };
      if (!collides(occ, cx2, cy2, w, h)) return { x: cx2, y: cy2 };
    }
    // left / right columns (skip corners already checked)
    for (let dy = -(r - 1); dy <= (r - 1); dy++) {
      const cx1 = sx + r * STEP_X, cy1 = sy + dy * STEP_Y;
      const cx2 = sx - r * STEP_X, cy2 = sy + dy * STEP_Y;
      if (!collides(occ, cx1, cy1, w, h)) return { x: cx1, y: cy1 };
      if (!collides(occ, cx2, cy2, w, h)) return { x: cx2, y: cy2 };
    }
  }
  return { x: sx, y: sy };
}

export default function MindMapCanvas({
  mapId,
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
  const viewportRef  = useRef(null);
  const stageRef     = useRef(null);

  const nodeSizeRef  = useRef(new Map()); // id -> { w, h } in WORLD units

  const [view, _setView] = useState({ scale: 1, tx: 0, ty: 0 });
  const viewRef = useRef(view);
  const rafViewRef = useRef({ rafId: null, nextView: null });
  const setView = useCallback((v) => {
    viewRef.current = typeof v === 'function' ? v(viewRef.current) : v;
    _setView(viewRef.current);
  }, []);
  const setViewRaf = useCallback((v) => {
    const next = typeof v === 'function' ? v(viewRef.current) : v;
    rafViewRef.current.nextView = next;
    if (rafViewRef.current.rafId != null) return;
    rafViewRef.current.rafId = window.requestAnimationFrame(() => {
      rafViewRef.current.rafId = null;
      const pending = rafViewRef.current.nextView;
      if (!pending) return;
      viewRef.current = pending;
      _setView(pending);
    });
  }, []);
  useEffect(() => () => {
    if (rafViewRef.current.rafId != null) {
      window.cancelAnimationFrame(rafViewRef.current.rafId);
      rafViewRef.current.rafId = null;
    }
  }, []);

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

  const [pendingFromId, setPendingFromId] = useState(null);
  const [rubber, setRubber]               = useState(null);  // { fromId, toId, axW, ayW, bxW, byW }
  const [isDragging, setIsDragging]       = useState(false);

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
    activeNodeId: null,
    draggingNodeId: null,
    dxW: 0,
    dyW: 0,
    panStartTx: 0,
    panStartTy: 0,
    pinchStart: null,      // { scale0, tx0, ty0, d0, cx, cy, worldAtFocal }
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

  // ───────────────── helpers: coords, sizes, ports ─────────────────

  const clampScale = (s) => Math.min(MAX_SCALE, Math.max(MIN_SCALE, s));

  const toLocal = useCallback((clientX, clientY) => {
    const rect = containerRef.current ? containerRef.current.getBoundingClientRect() : null;
    if (!rect) return { x: clientX, y: clientY };
    return { x: Math.round(clientX - rect.left), y: Math.round(clientY - rect.top) };
  }, []);

  const localToWorld = useCallback((lx, ly) => {
    const v = viewRef.current;
    const s = v.scale || 1;
    return { x: (lx - v.tx) / s, y: (ly - v.ty) / s };
  }, []);

  const worldToLocal = useCallback((wx, wy) => {
    const v = viewRef.current;
    const s = v.scale || 1;
    return { x: v.tx + s * wx, y: v.ty + s * wy };
  }, []);

  const getSize = useCallback((id) => {
    return nodeSizeRef.current.get(String(id)) || { w: 160, h: 48 };
  }, []);

  const getPortsWorld = useCallback((node, posOverride) => {
    const sz = getSize(node.id);
    const x = (posOverride ? posOverride.x : node.x);
    const y = (posOverride ? posOverride.y : node.y);
    return [
      { name: 'top',    xW: x + sz.w / 2, yW: y },
      { name: 'right',  xW: x + sz.w,     yW: y + sz.h / 2 },
      { name: 'bottom', xW: x + sz.w / 2, yW: y + sz.h },
      { name: 'left',   xW: x,            yW: y + sz.h / 2 },
    ];
  }, [getSize]);

  const computeAnchorPair = useCallback((nodeA, nodeB, posAOverride, posBOverride) => {
    const portsA = getPortsWorld(nodeA, posAOverride);
    const portsB = getPortsWorld(nodeB, posBOverride);
    let best = null;
    let bestD2 = Infinity;

    for (const a of portsA) {
      const aS = worldToLocal(a.xW, a.yW);
      for (const b of portsB) {
        const bS = worldToLocal(b.xW, b.yW);
        const dx = aS.x - bS.x;
        const dy = aS.y - bS.y;
        const d2 = dx*dx + dy*dy;
        if (d2 < bestD2) {
          bestD2 = d2;
          best = { a, b, d2 };
        }
      }
    }
    return best ? { axW: best.a.xW, ayW: best.a.yW, bxW: best.b.xW, byW: best.b.yW, d2: best.d2 } : null;
  }, [getPortsWorld, worldToLocal]);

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

  // ────────────────────────────────────────────────────────────────
  // Anti-overlap seater: seat newly-added nodes without moving old ones
  // ────────────────────────────────────────────────────────────────
  const prevIdsRef   = useRef(new Set()); // previous render's node ids
  const packTimerRef = useRef(null);

  useEffect(() => {
    if (readOnly) return;

    const prevIds = prevIdsRef.current;
    const currentIds = new Set(nodes.map(n => n.id));
    const newlyAdded = nodes.filter(n => !prevIds.has(n.id));

    // update snapshot for next render
    prevIdsRef.current = currentIds;

    if (newlyAdded.length === 0) return;

    // debounce a single pass for the batch
    if (packTimerRef.current) clearTimeout(packTimerRef.current);
    packTimerRef.current = window.setTimeout(() => {
      // 1) occupancy from existing nodes only (do not move them)
      const newSet = new Set(newlyAdded.map(n => n.id));
      const occupancy = [];

      for (const n of nodes) {
        if (newSet.has(n.id)) continue;
        const sz = getSize(n.id) || { w: PACK_NODE_W, h: PACK_NODE_H };
        const w = sz.w || PACK_NODE_W;
        const h = sz.h || PACK_NODE_H;
        occupancy.push({ x: n.x, y: n.y, w, h });
      }

      // 2) place each new node near its intended/parent position
      const patches = [];

      for (const n of newlyAdded) {
        const sz = getSize(n.id) || { w: PACK_NODE_W, h: PACK_NODE_H };
        const w = sz.w || PACK_NODE_W;
        const h = sz.h || PACK_NODE_H;

        let baseX = n.x;
        let baseY = n.y;
        if (n.parentId != null && byId[String(n.parentId)]) {
          const p = byId[String(n.parentId)];
          baseX = (p?.x ?? 0) + w + PACK_GAP_X; // to the right of parent
          baseY = (p?.y ?? 0);
        }

        let targetX = baseX;
        let targetY = baseY;

        if (collides(occupancy, targetX, targetY, w, h)) {
          const pos = spiralFindFree(occupancy, baseX, baseY, w, h);
          targetX = pos.x;
          targetY = pos.y;
        }

        targetX = Math.round(targetX);
        targetY = Math.round(targetY);

        if (targetX !== n.x || targetY !== n.y) {
          patches.push({ id: n.id, x: targetX, y: targetY });
        }

        // extend occupancy so subsequent new nodes don't collide with this one
        occupancy.push({ x: targetX, y: targetY, w, h });
      }

      // 3) send minimal patches
      for (const p of patches) {
        onUpdateNode && onUpdateNode(p.id, { x: p.x, y: p.y });
      }
    }, 0);

    return () => {
      if (packTimerRef.current) {
        clearTimeout(packTimerRef.current);
        packTimerRef.current = null;
      }
    };
  }, [nodes, byId, getSize, readOnly, onUpdateNode]);

  // ───────────── double-click add (desktop) ─────────────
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

  // ───────────── node gestures (drag / connect) ─────────────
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
    g.dxW = world.x - n.x;
    g.dyW = world.y - n.y;
    g.longPressFired = false;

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
    const target = e.target;
    if (target instanceof Element && target.closest(INTERACTIVE_TARGET_SELECTOR)) {
      return;
    }
    if (e.pointerType === 'touch') e.preventDefault();
    e.currentTarget.setPointerCapture && e.currentTarget.setPointerCapture(e.pointerId);
    startNodeGesture(id, e);
  };

  const onGlobalPointerMove = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;

    if (!g.draggingNodeId && g.target !== 'node' && sendCursor) {
      sendCursor({ x: e.clientX, y: e.clientY });
    }
    if (g.target !== 'node' || g.pointerId !== e.pointerId) return;

    const movedX = e.clientX - g.startX;
    const movedY = e.clientY - g.startY;
    const movedDist = Math.hypot(movedX, movedY);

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
      const moveXW = Math.round(world.x - g.dxW);
      const moveYW = Math.round(world.y - g.dyW);

      const el = document.getElementById('node-' + id);
      if (el) el.style.transform = `translate3d(${moveXW}px, ${moveYW}px, 0)`;

      // find best side-port pair in SCREEN px
      let best = null;
      let bestDistSq = Infinity;
      const movingNode = byId[String(id)];
      for (const n of nodes) {
        if (n.id === id) continue;
        const pair = computeAnchorPair(movingNode, n, { x: moveXW, y: moveYW }, undefined);
        if (!pair) continue;
        if (pair.d2 < bestDistSq) {
          bestDistSq = pair.d2;
          best = { toId: n.id, axW: pair.axW, ayW: pair.ayW, bxW: pair.bxW, byW: pair.byW };
        }
      }
      if (best) {
        const dist = Math.sqrt(bestDistSq);
        if (dist <= NEAR_THRESHOLD) {
          setRubber({ fromId: id, toId: best.toId, axW: best.axW, ayW: best.ayW, bxW: best.bxW, byW: best.byW });
        } else {
          setRubber(null);
        }
      } else {
        setRubber(null);
      }

      if (e.pointerType === 'touch') e.preventDefault();
    }
  }, [byId, nodes, readOnly, sendCursor, toLocal, localToWorld, computeAnchorPair]);

  const finishNodeGesture = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;

    const now = performance.now();
    const dt = now - g.downAt;
    const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

    if (g.draggingNodeId != null) {
      const id = g.draggingNodeId;
      const local = toLocal(e.clientX, e.clientY);
      const world = localToWorld(local.x, local.y);
      const xW = Math.round(world.x - g.dxW);
      const yW = Math.round(world.y - g.dyW);
      if (onUpdateNode) onUpdateNode(id, { x: xW, y: yW });

      let connected = false;

      // 1) connect if rubber is active & close
      if (rubber && rubber.fromId === id) {
        const aS = worldToLocal(rubber.axW, rubber.ayW);
        const bS = worldToLocal(rubber.bxW, rubber.byW);
        const dist = Math.hypot(bS.x - aS.x, bS.y - aS.y);
        if (dist <= NEAR_THRESHOLD && !hasEdge(rubber.fromId, rubber.toId) && onAddEdge) {
          onAddEdge({ fromId: rubber.fromId, toId: rubber.toId });
          connected = true;
        }
      }

      // 2) fallback: recompute best pair at final position and connect if close
      if (!connected) {
        let bestId = null;
        let bestPair = null;
        let bestDist = Infinity;
        const movingNode = byId[String(id)];

        for (const n of nodes) {
          if (n.id === id) continue;
          const pair = computeAnchorPair(movingNode, n, { x: xW, y: yW }, undefined);
          if (!pair) continue;
          const aS = worldToLocal(pair.axW, pair.ayW);
          const bS = worldToLocal(pair.bxW, pair.byW);
          const d = Math.hypot(bS.x - aS.x, bS.y - aS.y);
          if (d < bestDist) { bestDist = d; bestId = n.id; bestPair = pair; }
        }

        if (bestPair && bestDist <= NEAR_THRESHOLD && !hasEdge(id, bestId) && onAddEdge) {
          onAddEdge({ fromId: id, toId: bestId });
        }
      }

      setRubber(null);
      setIsDragging(false);

      const el = document.getElementById('node-' + id);
      if (el) {
        const rect = el.getBoundingClientRect();
        const s = viewRef.current.scale || 1;
        nodeSizeRef.current.set(String(id), { w: rect.width / s, h: rect.height / s });
      }
    } else if (g.target === 'node' && movedDist <= TAP_MAX_MOVE && dt <= TAP_MAX_MS) {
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

    if (g.longPressTimer) { clearTimeout(g.longPressTimer); }
    gestureRef.current = {
      pointerId: null, pointerType: '', downAt: 0,
      startX: 0, startY: 0, lastX: 0, lastY: 0,
      moved: false, target: 'none',
      activeNodeId: null, draggingNodeId: null,
      dxW: 0, dyW: 0, panStartTx: 0, panStartTy: 0,
      pinchStart: null, longPressTimer: null, longPressFired: false
    };
  }, [byId, computeAnchorPair, hasEdge, nodes, onAddEdge, onUpdateNode, readOnly, rubber, toLocal, localToWorld, worldToLocal]);

  // ───────────── canvas gestures: pan / pinch / add ─────────────
  const beginPan = useCallback(() => {
    const g = gestureRef.current;
    g.panStartTx = viewRef.current.tx;
    g.panStartTy = viewRef.current.ty;
    g.target = 'canvas';
  }, []);

  const beginPinch = useCallback((p1, p2) => {
    const cx = (p1.x + p2.x) / 2;
    const cy = (p1.y + p2.y) / 2;
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const d0 = Math.hypot(dx, dy);
    const v0 = viewRef.current;
    const worldAtFocal = localToWorld(cx, cy);
    gestureRef.current.pinchStart = { scale0: v0.scale, tx0: v0.tx, ty0: v0.ty, d0, cx, cy, worldAtFocal };
    gestureRef.current.target = 'pinch';
  }, [localToWorld]);

  const applyPinch = useCallback((p1, p2) => {
    const ps = gestureRef.current.pinchStart;
    if (!ps) return;
    const dx = p2.x - p1.x, dy = p2.y - p1.y;
    const d = Math.max(10, Math.hypot(dx, dy));
    let s = clampScale(ps.scale0 * (d / Math.max(10, ps.d0)));
    const tx = ps.cx - s * ps.worldAtFocal.x;
    const ty = ps.cy - s * ps.worldAtFocal.y;
    setViewRaf({ scale: s, tx, ty });
  }, [setViewRaf]);

  const onCanvasPointerDown = useCallback((e) => {
    if (readOnly) return;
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

    if (g.pointerType === 'touch') {
      const local = toLocal(e.clientX, e.clientY);
      g.longPressTimer = window.setTimeout(() => {
        g.longPressFired = true;
        const w = localToWorld(local.x, local.y);
        if (onAddNode) onAddNode({ text: 'New Node', x: w.x, y: w.y, parentId: null });
      }, LONG_PRESS_MS);
      e.preventDefault();
    }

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

    if (
      g.pointerType === 'touch' &&
      g.longPressTimer &&
      movedDist >= LONG_PRESS_CANCEL_MOVE_PX_TOUCH
    ) {
      clearTimeout(g.longPressTimer);
      g.longPressTimer = null;
    }

    const panThreshold = g.pointerType === 'touch' ? CANVAS_DRAG_START_PX_TOUCH : DRAG_START_PX;
    if (g.target === 'canvas' && movedDist >= panThreshold) {
      g.moved = true;
      if (g.longPressTimer) { clearTimeout(g.longPressTimer); g.longPressTimer = null; }
      const tx = g.panStartTx + dx;
      const ty = g.panStartTy + dy;
      setViewRaf((v) => ({ ...v, tx, ty }));
      if (e.pointerType === 'touch') e.preventDefault();
    }

    if (sendCursor) sendCursor({ x: e.clientX, y: e.clientY });
  }, [readOnly, sendCursor, setViewRaf]);

  const onCanvasPointerUp = useCallback((e) => {
    const g = gestureRef.current;
    if (readOnly) return;
    if (e.target !== e.currentTarget) return;

    const now = performance.now();
    const dt  = now - g.downAt;
    const movedDist = Math.hypot(e.clientX - g.startX, e.clientY - g.startY);

    if (g.longPressTimer) { clearTimeout(g.longPressTimer); g.longPressTimer = null; }

    if (g.longPressFired) {
      // already added via long-press
    } else if (g.pointerType === 'touch' && movedDist <= TAP_MAX_MOVE && dt <= TAP_MAX_MS) {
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

  // ───────────── wheel zoom ─────────────
  const onWheel = useCallback((e) => {
    if (readOnly) return;
    e.preventDefault();

    const local = toLocal(e.clientX, e.clientY);
    const w = localToWorld(local.x, local.y);

    const dir = e.deltaY < 0 ? 1 : -1;
    const factor = dir > 0 ? WHEEL_ZOOM_STEP : (1 / WHEEL_ZOOM_STEP);
    const s0 = viewRef.current.scale || 1;
    const s1 = clampScale(s0 * factor);

    const tx = local.x - s1 * w.x;
    const ty = local.y - s1 * w.y;
    setView({ scale: s1, tx, ty });
  }, [localToWorld, readOnly, setView, toLocal]);

  // ───────────── pinch (capture) ─────────────
  const activeTouchesRef = useRef(new Map()); // id -> { x, y }
  const touchPinchRef = useRef({ active: false, start: null });

  const onContainerPointerDownCapture = useCallback((e) => {
    if (readOnly) return;
    if (e.pointerType !== 'touch') return;

    const local = toLocal(e.clientX, e.clientY);
    activeTouchesRef.current.set(e.pointerId, local);

    if (activeTouchesRef.current.size === 2) {
      const pts = Array.from(activeTouchesRef.current.values());
      beginPinch(pts[0], pts[1]);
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
      e.preventDefault();
    }
  }, [applyPinch, readOnly, toLocal]);

  const onContainerPointerUpCapture = useCallback((e) => {
    if (readOnly) return;
    if (e.pointerType !== 'touch') return;

    activeTouchesRef.current.delete(e.pointerId);

    if (activeTouchesRef.current.size < 2 && gestureRef.current.target === 'pinch') {
      gestureRef.current.target = 'none';
      gestureRef.current.pinchStart = null;
    }
  }, [readOnly]);

  // ───────────── pinch fallback (native touch events) ─────────────
  useEffect(() => {
    const el = containerRef.current;
    if (!el || readOnly) return;

    const getLocal = (touch) => toLocal(touch.clientX, touch.clientY);

    const onTouchStartNative = (e) => {
      if (e.touches.length !== 2) return;

      const p1 = getLocal(e.touches[0]);
      const p2 = getLocal(e.touches[1]);
      const cx = (p1.x + p2.x) / 2;
      const cy = (p1.y + p2.y) / 2;
      const d0 = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const v0 = viewRef.current;
      const worldAtFocal = localToWorld(cx, cy);

      touchPinchRef.current = {
        active: true,
        start: { scale0: v0.scale, d0, cx, cy, worldAtFocal },
      };

      // Keep gesture state aligned with pointer path to avoid contention.
      gestureRef.current.target = 'pinch';
      gestureRef.current.pinchStart = null;

      if (gestureRef.current.longPressTimer) {
        clearTimeout(gestureRef.current.longPressTimer);
        gestureRef.current.longPressTimer = null;
      }
      e.preventDefault();
    };

    const onTouchMoveNative = (e) => {
      const pinch = touchPinchRef.current;
      if (!pinch.active || e.touches.length !== 2) return;

      const p1 = getLocal(e.touches[0]);
      const p2 = getLocal(e.touches[1]);
      const d = Math.max(10, Math.hypot(p2.x - p1.x, p2.y - p1.y));
      const s = clampScale(pinch.start.scale0 * (d / pinch.start.d0));
      const tx = pinch.start.cx - s * pinch.start.worldAtFocal.x;
      const ty = pinch.start.cy - s * pinch.start.worldAtFocal.y;

      setViewRaf({ scale: s, tx, ty });
      e.preventDefault();
    };

    const onTouchEndNative = (e) => {
      if (e.touches.length >= 2) return;
      touchPinchRef.current = { active: false, start: null };
      if (gestureRef.current.target === 'pinch') {
        gestureRef.current.target = 'none';
        gestureRef.current.pinchStart = null;
      }
    };

    el.addEventListener('touchstart', onTouchStartNative, { passive: false });
    el.addEventListener('touchmove', onTouchMoveNative, { passive: false });
    el.addEventListener('touchend', onTouchEndNative, { passive: false });
    el.addEventListener('touchcancel', onTouchEndNative, { passive: false });
    return () => {
      el.removeEventListener('touchstart', onTouchStartNative);
      el.removeEventListener('touchmove', onTouchMoveNative);
      el.removeEventListener('touchend', onTouchEndNative);
      el.removeEventListener('touchcancel', onTouchEndNative);
    };
  }, [localToWorld, readOnly, setViewRaf, toLocal]);

  // ───────────── fit/reset helpers ─────────────
  const contentBounds = useMemo(() => {
    if (!nodes || nodes.length === 0) return { x: 0, y: 0, w: 1, h: 1 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      const sz = getSize(n.id);
      const x0 = n.x, y0 = n.y, x1 = n.x + sz.w, y1 = n.y + sz.h;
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
  }, [nodes, getSize]);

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
      <div
        ref={viewportRef}
        className="mm-viewport"
        style={{ transform: `translate3d(${view.tx}px, ${view.ty}px, 0)` }}
      >
        <div
          ref={stageRef}
          className="mm-stage"
          style={{ transform: `scale(${view.scale})` }}
        >
          <EdgesLayer
            edges={edges}
            byId={byId}
            computeAnchorPair={computeAnchorPair}
            rubber={rubber}
            rubberStiffness={RUBBER_STIFFNESS}
          />

          <NodesLayer
            mapId={mapId}
            nodes={nodes}
            readOnly={readOnly}
            isTouchDevice={isTouchDevice}
            pendingFromId={pendingFromId}
            rubber={rubber}
            onNodePointerDown={onNodePointerDown}
            onUpdateNode={onUpdateNode}
            onDeleteNode={onDeleteNode}
          />
        </div>
      </div>

      <div className="mm-minimap">
        <Minimap
          nodes={nodes}
          edges={edges}
          view={view}
          setView={setView}
          containerW={containerSize.w}
          containerH={containerSize.h}
        />
      </div>


      <ViewControls
        onFit={fitToContent}
        onReset={resetView}
        style={{ right: 12, bottom: 12 + 120 + 8 }}
      />
    </div>
  );
}
