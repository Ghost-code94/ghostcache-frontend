import React, { useMemo } from 'react';

// Deterministic, smooth edge routing + "bundling lite" and smart coloring
const DEFAULT_TENSION = 0.42;
const MIN_CP = 32;
const MAX_CP = 320;

// How strongly edges in the same direction get pulled toward a shared feel
const BUNDLE_STRENGTH = 0.35;   // 0..1
const BUNDLE_MIN_GROUP = 2;     // require at least N edges to start bundling

function clampK(dist, stiffness) {
  return Math.min(MAX_CP, Math.max(MIN_CP, dist * stiffness));
}

function cubicPathWithK(ax, ay, bx, by, axis, k) {
  const dx = bx - ax;
  const dy = by - ay;
  let c1x = ax, c1y = ay, c2x = bx, c2y = by;
  if (axis === 'x') {
    const sign = dx >= 0 ? 1 : -1;
    c1x += k * sign;
    c2x -= k * sign;
  } else {
    const sign = dy >= 0 ? 1 : -1;
    c1y += k * sign;
    c2y -= k * sign;
  }
  return `M ${ax} ${ay} C ${c1x} ${c1y}, ${c2x} ${c2y}, ${bx} ${by}`;
}

export default function EdgesLayer({
  edges,
  byId,
  rubber,                 // { fromId, toId, axW, ayW, bxW, byW }
  rubberStiffness = DEFAULT_TENSION,
}) {
  // Precompute node centers (fallback to default node size if unknown)
  const centers = useMemo(() => {
    const m = new Map();
    for (const id in byId) {
      const n = byId[id];
      const w = n.w || 160, h = n.h || 48;
      m.set(String(n.id), { cx: n.x + w/2, cy: n.y + h/2, w, h });
    }
    return m;
  }, [byId]);

  // Build edge metadata and directional groups for bundling
  const meta = useMemo(() => {
    const list = [];
    const groups = new Map(); // key -> { sumK, count }

    for (const e of edges) {
      const a = centers.get(String(e.fromId));
      const b = centers.get(String(e.toId));
      if (!a || !b) continue;
      const dx = b.cx - a.cx;
      const dy = b.cy - a.cy;
      const dist = Math.hypot(dx, dy) || 1;
      const axis = Math.abs(dx) >= Math.abs(dy) ? 'x' : 'y';
      const dir = axis === 'x' ? (dx >= 0 ? 'pos' : 'neg') : (dy >= 0 ? 'pos' : 'neg');
      const kBase = clampK(dist, rubberStiffness);
      const key = `${e.fromId}|${axis}|${dir}`; // group by source + axis + direction

      let g = groups.get(key);
      if (!g) { g = { sumK: 0, count: 0 }; groups.set(key, g); }
      g.sumK += kBase; g.count += 1;

      list.push({ e, a, b, dx, dy, dist, axis, dir, kBase, key });
    }

    // Compute group-mean K
    const meanK = new Map();
    for (const [key, g] of groups) {
      meanK.set(key, g.sumK / g.count);
    }

    return { list, meanK, groups };
  }, [edges, centers, rubberStiffness]);

  const renderEdge = (wrap) => {
    const { e, a, b, dist, axis, kBase, key } = wrap;

    // Blend control distance toward group average when group has enough members
    const groupCount = meta.groups.get(key)?.count || 1;
    const kGroup = meta.meanK.get(key) ?? kBase;
    const blend = groupCount >= BUNDLE_MIN_GROUP ? BUNDLE_STRENGTH : 0;
    const k = kBase * (1 - blend) + kGroup * blend;

    const ax = a.cx, ay = a.cy, bx = b.cx, by = b.cy;
    const d = cubicPathWithK(ax, ay, bx, by, axis, k);

    // Smart coloring: slightly lighter alpha for longer edges; pending stays dashed via class
    const alpha = Math.max(0.75, Math.min(0.95, 0.75 + (dist / 800) * 0.2));
    const stroke = `rgba(180,196,255,${alpha.toFixed(2)})`;

    return (
      <path
        key={e.id != null ? e.id : (e.fromId + '-' + e.toId)}
        d={d}
        className={`mm-edge-line${e._pending ? ' mm-edge--pending' : ''}`}
        style={{ stroke }}
      />
    );
  };

  const renderRubber = () => {
    if (!rubber) return null;
    const a = centers.get(String(rubber.fromId));
    const b = centers.get(String(rubber.toId));

    // If we have full info, follow the same axis rule; otherwise fall back to provided world coords
    if (a && b) {
      const ax = a.cx, ay = a.cy, bx = b.cx, by = b.cy;
      const axis = Math.abs(bx - ax) >= Math.abs(by - ay) ? 'x' : 'y';
      const dist = Math.hypot(bx - ax, by - ay) || 1;
      const k = clampK(dist, rubberStiffness);
      const d = cubicPathWithK(ax, ay, bx, by, axis, k);
      return <path d={d} className="mm-edge-rubber" />;
    }

    const { axW, ayW, bxW, byW } = rubber;
    const axis = Math.abs(bxW - axW) >= Math.abs(byW - ayW) ? 'x' : 'y';
    const dist = Math.hypot(bxW - axW, byW - ayW) || 1;
    const k = clampK(dist, rubberStiffness);
    const d = cubicPathWithK(axW, ayW, bxW, byW, axis, k);
    return <path d={d} className="mm-edge-rubber" />;
  };

  return (
    <svg className="mm-edges" aria-hidden>
      {meta.list.map(renderEdge)}
      {renderRubber()}
    </svg>
  );
}
