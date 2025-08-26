import React from 'react';

export default function EdgesLayer({
  edges,
  byId,
  computeAnchorPair,
  rubber,                 // { fromId, toId, axW, ayW, bxW, byW }
  rubberStiffness = 0.25, // keep in sync with canvas constant
}) {
  const renderEdge = (edge) => {
    const a = byId[String(edge.fromId)];
    const b = byId[String(edge.toId)];
    if (!a || !b) return null;

    // Anchor to nearest side ports (top/right/bottom/left)
    const pair = computeAnchorPair(a, b);
    if (!pair) return null;

    const ax = pair.axW, ay = pair.ayW, bx = pair.bxW, by = pair.byW;
    const cx = ax + (bx - ax) * 0.25;
    const cy = ay + (by - ay) * 0.25;

    return (
      <path
        key={edge.id != null ? edge.id : (edge.fromId + '-' + edge.toId)}
        d={`M ${ax} ${ay} Q ${cx} ${cy} ${bx} ${by}`}
        className={`mm-edge-line${edge._pending ? ' mm-edge--pending' : ''}`}
      />
    );
  };

  const renderRubber = () => {
    if (!rubber) return null;
    const { axW, ayW, bxW, byW } = rubber;
    const cx = axW + (bxW - axW) * rubberStiffness;
    const cy = ayW + (byW - ayW) * rubberStiffness;
    return <path d={`M ${axW} ${ayW} Q ${cx} ${cy} ${bxW} ${byW}`} className="mm-edge-rubber" />;
  };

  return (
    <svg className="mm-edges" aria-hidden>
      {edges.map(renderEdge)}
      {renderRubber()}
    </svg>
  );
}
