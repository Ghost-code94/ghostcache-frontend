import React, { useContext, useState, useRef, useEffect } from 'react';
import PropTypes from 'prop-types';
import './MindMap.css';
import { ThemeContext } from '../../context/ThemeContext';
import { WebSocketContext } from '../../context/WebSocketContext';

function MindMap({ centralUser, connectedUsers, blinkingUsers = new Set(), onMessageRead, onViewStory }) {
  useEffect(() => {
    console.log('🔍 MindMap received onViewStory:', onViewStory);
  }, [onViewStory]);
  const { theme } = useContext(ThemeContext);
  const { cacheBustValues } = useContext(WebSocketContext);

  // Context menu state
  const [menuState, setMenuState] = useState({ userId: null, x: 0, y: 0 });
  const menuRef = useRef(null);

  // Close menu on outside click
  useEffect(() => {
    function handleClickOutside(event) {
      if (menuRef.current && !menuRef.current.contains(event.target)) {
        setMenuState({ userId: null, x: 0, y: 0 });
      }
    }
    document.addEventListener('mousedown', handleClickOutside);
    return () => document.removeEventListener('mousedown', handleClickOutside);
  }, []);

  const buildAvatarUrl = (userId, baseUrl) => {
    const cacheBustValue = cacheBustValues[String(userId)] || '';
    const actualBase = baseUrl || '/default-avatar.jpg';
    const separator = actualBase.includes('?') ? '&' : '?';
    return cacheBustValue
      ? `${actualBase}${separator}cacheBust=${cacheBustValue}`
      : actualBase;
  };

  const handleUserClick = (user, e) => {
    e.stopPropagation();
    setMenuState({ userId: user.id, x: e.clientX, y: e.clientY });
  };

  const handleCentralUserClick = (e) => {
    e.stopPropagation();
    onViewStory?.(centralUser.id);   // same callback you already pass for others
  };

  const handleViewProfile = () => {
    window.location.href = `/shared-feed/${menuState.userId}`;
    setMenuState({ userId: null, x: 0, y: 0 });
  };

  // Call parent callback to open modal
  const handleViewStory = (e) => {
    e.stopPropagation();  // prevent the grid’s onClick from firing
    console.log("⚡️ handleViewStory got:", menuState.userId);
    if (onViewStory) {
      onViewStory(menuState.userId);
    }
    setMenuState({ userId: null, x: 0, y: 0 });
  };

  return (
    <div className={`grid-container ${theme}-grid`} onClick={() => setMenuState({ userId: null, x: 0, y: 0 })}>
      {/* Central User Card */}
      <div className="leader-card" onClick={handleCentralUserClick}>
        {centralUser.avatarUrl ? (
          <img
            src={buildAvatarUrl(centralUser.id, centralUser.avatarUrl)}
            alt={centralUser.name}
            className="avatar leader-avatar"
          />
        ) : (
          <div className="avatar-placeholder leader-placeholder">
            {centralUser.name.charAt(0)}
          </div>
        )}
        <div className="user-label">{centralUser.name}</div>
      </div>

      {/* Connected Users Grid */}
      <div className="users-grid">
        {connectedUsers.map(user => {
          const isBlinking = blinkingUsers.has(user.id);
          return (
            <div
              key={user.id}
              className={`grid-item ${isBlinking ? 'blinking' : ''}`}
              onClick={e => handleUserClick(user, e)}
            >
              {user.avatarUrl ? (
                <img
                  src={buildAvatarUrl(user.id, user.avatarUrl)}
                  alt={user.name}
                  className="avatar"
                />
              ) : (
                <div className="avatar-placeholder">
                  {user.name.charAt(0)}
                </div>
              )}
              <div className="user-label">{user.name}</div>
            </div>
          );
        })}
      </div>

      {/* Context Menu */}
      {menuState.userId && (
        <div ref={menuRef} className="dropdown-menu" style={{ top: menuState.y, left: menuState.x }}>
          <button onClick={handleViewProfile}>View Profile</button>
          <button onClick={handleViewStory}>View Story</button>
        </div>
      )}
    </div>
  );
}

MindMap.propTypes = {
  centralUser: PropTypes.shape({
    id: PropTypes.number.isRequired,
    name: PropTypes.string.isRequired,
    avatarUrl: PropTypes.string,
  }).isRequired,
  connectedUsers: PropTypes.arrayOf(
    PropTypes.shape({
      id: PropTypes.number.isRequired,
      name: PropTypes.string.isRequired,
      avatarUrl: PropTypes.string,
    })
  ).isRequired,
  blinkingUsers: PropTypes.instanceOf(Set),
  onMessageRead: PropTypes.func,
  onViewStory: PropTypes.func.isRequired,
};

export default MindMap;
