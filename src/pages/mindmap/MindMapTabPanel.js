import React from 'react';
import MindMap from '../../components/mindmap/MindMap';

export default function MindMapTabPanel({ centralUser, connectedUsers, onViewStory }) {
  return (
    <div className="mind-map-section" role="tabpanel" aria-labelledby="tab-mind-map">
      <h2>Mind Map</h2>
      <MindMap
        centralUser={centralUser}
        connectedUsers={connectedUsers}
        onViewStory={onViewStory}
      />
    </div>
  );
}
