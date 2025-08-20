import { useState, useEffect, useMemo, useRef, useContext, useCallback } from 'react';
import { useNavigate } from 'react-router-dom';
import { toast } from 'react-toastify';
import { apiFetch } from '../../utils/api';
import { WebSocketContext } from '../../context/WebSocketContext';
import { AuthContext } from '../../context/AuthContext';
import { groupMessagesByPartner } from './utils/groupMessages';

export function useInbox() {
  const [inboxMessages, setInboxMessages] = useState([]);
  const [sentMessages, setSentMessages] = useState([]);
  const [mergedMessages, setMergedMessages] = useState([]);
  const [selectedUser, setSelectedUser] = useState(null);
  const [showModal, setShowModal] = useState(false);
  const [replyText, setReplyText] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isSending, setIsSending] = useState(false);
  const [swipeOffsets, setSwipeOffsets] = useState({});

  const touchStartX = useRef(null);
  const navigate = useNavigate();

  const { user } = useContext(AuthContext);
  useContext(WebSocketContext); // currently unused here; kept if you need it later

  const fetchData = useCallback(async () => {
    setIsLoading(true);
    try {
      const [inboxData, sentData] = await Promise.all([
        apiFetch('messages/inbox'),
        apiFetch('messages/sent'),
      ]);
      setInboxMessages(inboxData.messages || []);
      setSentMessages(sentData.messages || []);
    } catch (error) {
      console.error('Error fetching messages:', error);
      if (error.status === 401) navigate('/login');
    } finally {
      setIsLoading(false);
    }
  }, [navigate]);

  useEffect(() => { fetchData(); }, [fetchData]);

  useEffect(() => {
    const combined = [
      ...inboxMessages.map((m) => ({ ...m, type: 'received' })),
      ...sentMessages.map((m) => ({ ...m, type: 'sent' })),
    ].sort((a, b) => new Date(b.timestamp) - new Date(a.timestamp));
    setMergedMessages(combined);
  }, [inboxMessages, sentMessages]);

  const groupedMessages = useMemo(() => {
    if (!user) return [];
    return groupMessagesByPartner(mergedMessages, user);
  }, [mergedMessages, user]);

  const handleSelectUser = useCallback((group) => {
    setSelectedUser(group);
    setShowModal(true);
    setReplyText('');
  }, []);

  const closeModal = useCallback(() => {
    setShowModal(false);
    setSelectedUser(null);
    setReplyText('');
  }, []);

  const handleReplySend = useCallback(async () => {
    if (!replyText.trim()) {
      toast.error('Please enter a message.');
      return;
    }
    setIsSending(true);
    try {
      await apiFetch('messages/send', {
        method: 'POST',
        body: { recipientId: selectedUser.userId, content: replyText },
      });
      toast.success('Message sent!');
      setReplyText('');
      await fetchData();
    } catch (error) {
      console.error('Error sending message:', error);
      toast.error('Failed to send message.');
    } finally {
      setIsSending(false);
    }
  }, [replyText, selectedUser, fetchData]);

  const handleDeleteGroup = useCallback(async (group) => {
    const messageIds = group.messages.map((m) => m.id);
    try {
      await Promise.all(messageIds.map((id) => apiFetch(`messages/${id}`, { method: 'DELETE' })));
      toast.success('Conversation deleted!');
      await fetchData();
    } catch (error) {
      console.error('Failed to delete conversation:', error);
      toast.error('Failed to delete conversation.');
    }
  }, [fetchData]);

  // Touch swipe handlers
  const handleTouchStart = useCallback((e, groupId) => {
    touchStartX.current = e.touches[0].clientX;
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: 0 }));
  }, []);
  const handleTouchMove = useCallback((e, groupId) => {
    const currentX = e.touches[0].clientX;
    const diff = (touchStartX.current ?? currentX) - currentX;
    const offset = diff > 0 ? Math.min(diff, 150) : 0;
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: offset }));
  }, []);
  const handleTouchEnd = useCallback((e, group) => {
    const groupId = group.userId;
    const offset = swipeOffsets[groupId] || 0;
    if (offset > 100 && window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
    setSwipeOffsets((prev) => ({ ...prev, [groupId]: 0 }));
  }, [swipeOffsets, handleDeleteGroup]);

  // Non-touch delete
  const handleDeleteClick = useCallback((e, group) => {
    e.stopPropagation();
    if (window.confirm('Delete this conversation?')) {
      handleDeleteGroup(group);
    }
  }, [handleDeleteGroup]);

  return {
    // data
    groupedMessages,

    // ui state
    isLoading,
    showModal,
    selectedUser,
    replyText,
    isSending,
    swipeOffsets,

    // setters
    setReplyText,

    // handlers
    handleSelectUser,
    closeModal,
    handleReplySend,
    handleTouchStart,
    handleTouchMove,
    handleTouchEnd,
    handleDeleteClick,
  };
}
