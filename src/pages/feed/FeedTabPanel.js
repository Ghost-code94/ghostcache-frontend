// src/pages/feed/FeedTabPanel.js
import React from 'react';
import FeedSection from '../../components/feed/FeedSection';

export default function FeedTabPanel({
  feedItems,
  setFeedItems,
  newPostContent,
  setNewPostContent,
  newPostImageFile,
  newPostImagePreview,
  newPostVideoPreview,
  isPosting,
  handleFileChange,
  handleRemoveFile,
  handlePostFeedItem,
  error,
  successMessage,
  toggleLike,
  handleToggleComments,
  visibleComments,
  currentUserId,
  handleDelete,
  cacheBustValues,
}) {
  return (
    <FeedSection
      feedItems={feedItems}
      setFeedItems={setFeedItems}
      newPostContent={newPostContent}
      setNewPostContent={setNewPostContent}
      newPostImageFile={newPostImageFile}
      newPostImagePreview={newPostImagePreview}
      newPostVideoPreview={newPostVideoPreview}
      isPosting={isPosting}
      handleFileChange={handleFileChange}
      handleRemoveFile={handleRemoveFile}
      handlePostFeedItem={handlePostFeedItem}
      error={error}
      successMessage={successMessage}
      toggleLike={toggleLike}
      handleToggleComments={handleToggleComments}
      visibleComments={visibleComments}
      currentUserId={currentUserId}
      onDelete={handleDelete}
      cacheBustValues={cacheBustValues}
    />
  );
}
