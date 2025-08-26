// src/pages/mindmap/MindMapCanvas.js
import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import Minimap from './components/Minimap';
import EdgesLayer from './components/EdgesLayer';
import NodesLayer from './components/NodesLayer';
import ViewControls from './components/ViewControls';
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
    dxW: 0, dyW: 0,        // WORLD delta at pointer down
    panStartTx: 0, panStartTy: 0,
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

  // ───────────────────────── helpers: coords & transforms ─────────────────────────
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

  // size cache in WORLD units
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

  const centerOfWorld = useCallback((n) => {
    const size = nodeSizeRef.current.get(String(n.id)) || { w: 160, h: 48 };
    return { cxW: n.x + size.w / 2, cyW: n.y + size.h / 2 };
  }, []);

  const nearestNodeToPointScreen = useCallback((mx, my, excludeId) => {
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

  // ───────────────────────── double-click add (desktop) ─────────────────────────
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

  // ───────────────────────── node gestures (drag / connect) ──────────────────────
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
      const xW = Math.round(world.x - g.dxW);
      const yW = Math.round(world.y - g.dyW);

      const el = document.getElementById('node-' + id);
      if (el) el.style.transform = 'translate3d(' + xW + 'px, ' + yW + 'px, 0)';

      const moving = byId[String(id)];
      if (!moving) return;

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

      if (e.pointerType === 'touch') e.preventDefault();
    }
  }, [byId, centerOfWorld, nearestNodeToPointScreen, readOnly, sendCursor, toLocal, localToWorld, worldToLocal]);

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
  }, [hasEdge, onAddEdge, onUpdateNode, pendingFromId, readOnly, rubber, toLocal, localToWorld, worldToLocal]);

  // ───────────────────────── canvas gestures: pan / pinch / add ──────────────────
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

    gestureRef.current.pinchStart = {
      scale0: v0.scale,
      tx0: v0.tx,
      ty0: v0.ty,
      d0, cx, cy, worldAtFocal,
    };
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
    setView({ scale: s, tx, ty });
  }, [setView]);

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

    if (g.target === 'canvas' && movedDist >= DRAG_START_PX) {
      g.moved = true;
      if (g.longPressTimer) { clearTimeout(g.longPressTimer); g.longPressTimer = null; }
      const tx = g.panStartTx + dx;
      const ty = g.panStartTy + dy;
      setView((v) => ({ ...v, tx, ty }));
      if (e.pointerType === 'touch') e.preventDefault();
    }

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
      // node added via long-press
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

  // ───────────────────────── wheel zoom ─────────────────────────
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

  // ───────────────────────── pinch (capture) ─────────────────────────
  const activeTouchesRef = useRef(new Map()); // id -> { x, y }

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

  // ───────────────────────── fit/reset helpers ─────────────────────────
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

  // rubber path (WORLD coords)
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
          <EdgesLayer
            edges={edges}
            byId={byId}
            getCenter={centerOfWorld}
            rubber={rubber}
            rubberPath={rubberPath}
          />

          <NodesLayer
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

      <Minimap
        nodes={nodes}
        edges={edges}
        view={view}
        setView={setView}
        containerW={containerSize.w}
        containerH={containerSize.h}
      />

      <ViewControls
        onFit={fitToContent}
        onReset={resetView}
        // Position just above minimap (assumes minimap height 120)
        style={{ right: 12, bottom: 12 + 120 + 8 }}
      />
    </div>
  );
}
