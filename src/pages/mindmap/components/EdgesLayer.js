// src/pages/mindmap/components/EdgesLayer.js
import React from 'react';

export default function EdgesLayer({ edges, byId, getCenter, rubber, rubberPath }) {
  return (
    <svg className="mm-edges" aria-hidden>
      {edges.map((edge) => {
        const a = byId[String(edge.fromId)], b = byId[String(edge.toId)];
        if (!a || !b) return null;
        const ac = getCenter(a);
        const bc = getCenter(b);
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
  );
}
