// src/pages/mindmap/components/Minimap.jsx
import React, { useMemo, useRef, useCallback } from 'react';

export default function Minimap({
  nodes, edges,
  view, setView,
  containerW, containerH,
  width = 160, height = 120, padding = 8,
}) {
  const bounds = useMemo(() => {
    if (!nodes.length) return { x: 0, y: 0, w: 1, h: 1 };
    let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
    for (const n of nodes) {
      const w = 160, h = 48;
      minX = Math.min(minX, n.x);
      minY = Math.min(minY, n.y);
      maxX = Math.max(maxX, n.x + w);
      maxY = Math.max(maxY, n.y + h);
    }
    const w = Math.max(1, maxX - minX), h = Math.max(1, maxY - minY);
    return { x: minX, y: minY, w, h };
  }, [nodes]);

  const innerW = width - padding * 2;
  const innerH = height - padding * 2;
  const miniScale = Math.min(innerW / bounds.w, innerH / bounds.h);

  const toMini = useCallback(
    (wx, wy) => ({
      x: padding + (wx - bounds.x) * miniScale,
      y: padding + (wy - bounds.y) * miniScale,
    }),
    [bounds, miniScale, padding]
  );

  const worldX0 = (-view.tx) / view.scale;
  const worldY0 = (-view.ty) / view.scale;
  const worldW = containerW / view.scale;
  const worldH = containerH / view.scale;
  const topLeft = toMini(worldX0, worldY0);
  const botRight = toMini(worldX0 + worldW, worldY0 + worldH);
  const vp = { x: topLeft.x, y: topLeft.y, w: botRight.x - topLeft.x, h: botRight.y - topLeft.y };

  const dragRef = useRef(false);

  const setCenterAtMiniPoint = (mx, my) => {
    const wx = bounds.x + (mx - padding) / miniScale;
    const wy = bounds.y + (my - padding) / miniScale;
    const cx = containerW / 2, cy = containerH / 2;
    setView((v) => ({ ...v, tx: cx - v.scale * wx, ty: cy - v.scale * wy }));
  };

  const onPointerDown = (e) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const mx = e.clientX - rect.left;
    const my = e.clientY - rect.top;
    dragRef.current = true;
    setCenterAtMiniPoint(mx, my);
    e.currentTarget.setPointerCapture?.(e.pointerId);
  };

  const onPointerMove = (e) => {
    if (!dragRef.current) return;
    const rect = e.currentTarget.getBoundingClientRect();
    setCenterAtMiniPoint(e.clientX - rect.left, e.clientY - rect.top);
  };

  const onPointerUp = () => {
    dragRef.current = false;
  };

  return (
    <div
      className="mm-minimapShell"
      style={{ width, height }}
      onPointerDown={onPointerDown}
      onPointerMove={onPointerMove}
      onPointerUp={onPointerUp}
      aria-label="Minimap"
      role="application"
    >
      <div className="mm-minimapTitle">Map</div>

      <svg width={width} height={height} className="mm-minimapSvg" style={{ display: 'block' }}>
        {/* content frame */}
        <rect
          x={padding}
          y={padding}
          width={innerW}
          height={innerH}
          className="mm-miniFrame"
        />

        {/* edges */}
        {edges.map((e, i) => {
          const a = nodes.find((n) => n.id === e.fromId);
          const b = nodes.find((n) => n.id === e.toId);
          if (!a || !b) return null;
          const aC = toMini(a.x + 80, a.y + 24);
          const bC = toMini(b.x + 80, b.y + 24);
          return (
            <line
              key={i}
              x1={aC.x}
              y1={aC.y}
              x2={bC.x}
              y2={bC.y}
              className="mm-miniEdge"
            />
          );
        })}

        {/* nodes */}
        {nodes.map((n) => {
          const p = toMini(n.x, n.y);
          return (
            <rect
              key={n.id}
              x={p.x}
              y={p.y}
              width={Math.max(16, 160 * miniScale)}
              height={Math.max(8, 48 * miniScale)}
              rx={3}
              ry={3}
              className="mm-miniNode"
            />
          );
        })}

        {/* viewport */}
        <rect
          x={vp.x}
          y={vp.y}
          width={vp.w}
          height={vp.h}
          className="mm-miniViewport"
        />
      </svg>
    </div>
  );
}