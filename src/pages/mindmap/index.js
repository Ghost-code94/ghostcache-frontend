import React from 'react';
import MindMap from '../../components/mindmap/MindMap'; // your existing component
import StoryModal from './components/StoryModal';
import MindMapHeader from './components/MindMapHeader';
import Loading from './components/Loading';
import EmptyState from './components/EmptyState';
import ErrorState from './components/ErrorState';
import { useMindMapPage } from './useMindMapPage';

export default function MindMapPage() {
  const s = useMindMapPage();

  if (s.isLoading) return <Loading />;
  if (s.error) return <ErrorState message={s.error} />;
  if (!s.connectedUsers.length) return <EmptyState />;

  return (
    <div>
      <MindMapHeader title="My MindMap of Accepted Connections" />

      <MindMap
        centralUser={s.centralUser}
        connectedUsers={s.connectedUsers}
        blinkingUsers={s.blinkingUsers}
        onMessageRead={s.handleMarkUserAsRead}
        onViewStory={s.openStoryModal}
      />

      {s.showStoryModal && (
        <StoryModal
          storyUserId={s.storyUserId}
          canDeleteOwnStory={s.canDeleteOwnStory}
          onClose={s.closeStoryModal}
        />
      )}
    </div>
  );
}
