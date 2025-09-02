import React, { useMemo } from 'react';

export default function EdgesLayer({
  edges,
  byId,
  computeAnchorPair,      // kept for compatibility; no longer used for routing
  rubber,                 // { fromId, toId, axW, ayW, bxW, byW }
  rubberStiffness = 0.42, // slightly higher default for smoother flow
}) {
  // ───────────────── helpers: measure scale + node sizes in WORLD units ─────────────────
  const stageScale = useMemo(() => {
    const el = document.querySelector('.mm-stage');
    if (!el) return 1;
    const t = getComputedStyle(el).transform;
    if (!t || t === 'none') return 1;
    // matrix(a, b, c, d, tx, ty) -> scale ~ sqrt(a^2 + b^2); with pure scale, a === d === s
    const m = t.match(/matrix\(([^)]+)\)/);
    if (!m) return 1;
    const [a, b] = m[1].split(',').map(Number);
    const s = Math.sqrt((a || 1) * (a || 1) + (b || 0) * (b || 0)) || 1;
    return s;
  }, []);

  const getSizeWorld = (id) => {
    const el = document.getElementById('node-' + id);
    if (!el) return { w: 160, h: 48 }; // fallback matches canvas default
    const rect = el.getBoundingClientRect();
    const s = stageScale || 1;
    return { w: rect.width / s, h: rect.height / s };
  };

  const getPortsWorld = (node) => {
    const sz = getSizeWorld(node.id);
    const x = node.x, y = node.y, w = sz.w, h = sz.h;
    return {
      top:    { x: x + w / 2, y: y },
      right:  { x: x + w,     y: y + h / 2 },
      bottom: { x: x + w / 2, y: y + h },
      left:   { x: x,         y: y + h / 2 },
      w, h,
    };
  };

  // Choose ports deterministically based on relative center deltas
  const choosePorts = (aNode, bNode) => {
    const aPorts = getPortsWorld(aNode);
    const bPorts = getPortsWorld(bNode);
    const aCx = aNode.x + aPorts.w / 2;
    const aCy = aNode.y + aPorts.h / 2;
    const bCx = bNode.x + bPorts.w / 2;
    const bCy = bNode.y + bPorts.h / 2;

    const dx = bCx - aCx;
    const dy = bCy - aCy;

    if (Math.abs(dx) >= Math.abs(dy)) {
      // Horizontal-dominant connection
      return {
        from: dx >= 0 ? aPorts.right : aPorts.left,
        to:   dx >= 0 ? bPorts.left  : bPorts.right,
        axis: 'x',
      };
    }
    // Vertical-dominant connection
    return {
      from: dy >= 0 ? aPorts.bottom : aPorts.top,
      to:   dy >= 0 ? bPorts.top    : bPorts.bottom,
      axis: 'y',
    };
  };

  // Cubic Bézier with axis-aware control points for graceful flow
  const pathCubic = (from, to, axis, stiffness = rubberStiffness) => {
    const dx = to.x - from.x;
    const dy = to.y - from.y;
    const dist = Math.hypot(dx, dy);
    const MIN_CP = 32, MAX_CP = 320;
    const k = Math.min(MAX_CP, Math.max(MIN_CP, dist * (stiffness ?? 0.42)));

    let c1x = from.x, c1y = from.y, c2x = to.x, c2y = to.y;
    if (axis === 'x') {
      const sign = dx >= 0 ? 1 : -1;
      c1x += k * sign;
      c2x -= k * sign;
    } else {
      const sign = dy >= 0 ? 1 : -1;
      c1y += k * sign;
      c2y -= k * sign;
    }
    return `M ${from.x} ${from.y} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${to.x} ${to.y}`;
  };

  const renderEdge = (edge) => {
    const a = byId[String(edge.fromId)];
    const b = byId[String(edge.toId)];
    if (!a || !b) return null;

    const { from, to, axis } = choosePorts(a, b);
    return (
      <path
        key={edge.id != null ? edge.id : (edge.fromId + '-' + edge.toId)}
        d={pathCubic(from, to, axis)}
        className={`mm-edge-line${edge._pending ? ' mm-edge--pending' : ''}`}
        filter="url(#edgeGreenGlow)"         // <── subtle green glow
      />
    );
  };

  const renderRubber = () => {
    if (!rubber) return null;
    const { axW, ayW, bxW, byW } = rubber;
    const from = { x: axW, y: ayW };
    const to   = { x: bxW, y: byW };
    const axis = Math.abs(bxW - axW) >= Math.abs(byW - ayW) ? 'x' : 'y';
    return (
      <path
        d={pathCubic(from, to, axis, rubberStiffness)}
        className="mm-edge-rubber"
        filter="url(#edgeGreenGlow)"         // keep rubber line consistent
      />
    );
  };

  return (
    <svg className="mm-edges" aria-hidden>
      {/* ── defs: lightweight, layered glow using feDropShadow ─────────────── */}
      <defs>
        <filter id="edgeGreenGlow" x="-75%" y="-75%" width="250%" height="250%">
          {/* inner soft halo */}
          <feDropShadow dx="0" dy="0" stdDeviation="1.2" floodColor="#22c55e" floodOpacity="0.45"/>
          {/* mid halo */}
          <feDropShadow dx="0" dy="0" stdDeviation="2.4" floodColor="#22c55e" floodOpacity="0.30"/>
          {/* outer faint halo */}
          <feDropShadow dx="0" dy="0" stdDeviation="4.2" floodColor="#22c55e" floodOpacity="0.18"/>
        </filter>
      </defs>

      {edges.map(renderEdge)}
      {renderRubber()}
    </svg>
  );
}
