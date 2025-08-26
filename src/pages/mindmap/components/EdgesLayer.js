import React from 'react';

export default function EdgesLayer({ edges, byId, computeAnchorPair }) {
  return (
    <svg className="mm-edges" aria-hidden>
      {edges.map((edge) => {
        const a = byId[String(edge.fromId)];
        const b = byId[String(edge.toId)];
        if (!a || !b) return null;

        // Anchor to nearest side-to-side ports (top/right/bottom/left)
        const pair = computeAnchorPair(a, b);
        if (!pair) return null;
        const ax = pair.axW, ay = pair.ayW, bx = pair.bxW, by = pair.byW;

        // Subtle curve toward the target
        const cx = ax + (bx - ax) * 0.25;
        const cy = ay + (by - ay) * 0.25;

        return (
          <path
            key={edge.id != null ? edge.id : (edge.fromId + '-' + edge.toId)}
            d={'M ' + ax + ' ' + ay + ' Q ' + cx + ' ' + cy + ' ' + bx + ' ' + by}
            className={'mm-edge-line' + (edge._pending ? ' mm-edge--pending' : '')}
          />
        );
      })}
    </svg>
  );
}
