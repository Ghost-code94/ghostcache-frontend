import React from 'react';

export default function ConversationModal({
  selectedUser,
  replyText,
  isSending,
  onChangeReply,
  onSend,
  onClose,
  // NEW:
  onDecrypt,
  isDecrypting,
}) {
  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content animate__animated animate__fadeInDown"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="modal-header">
          <img className="avatar-img" src={selectedUser.avatarUrl || '/default-avatar.jpg'} alt="avatar" />
          Conversation with {selectedUser.username}
        </h3>

        <div className="modal-message-content">
          {[...selectedUser.messages].reverse().map((msg) => (
            <div key={msg.id} className={`modal-message-item ${msg.type}`}>
              <div className="message-date">{new Date(msg.timestamp).toLocaleString()}</div>
              <div className="message-content">{msg.content}</div>
            </div>
          ))}
        </div>

        <textarea
          className="reply-textarea"
          placeholder="Type your reply..."
          value={replyText}
          onChange={(e) => onChangeReply(e.target.value)}
        />

        <div className="modal-actions" style={{ display:'flex', gap:8, flexWrap:'wrap' }}>
          {/* NEW: Decrypt button */}
          <button
            className="decrypt-button"
            onClick={onDecrypt}
            disabled={isDecrypting}
            title="Enter passphrase to decrypt this conversation"
          >
            {isDecrypting ? 'Decrypting…' : 'Decrypt'}
          </button>

          <button className="send-reply-button" onClick={onSend} disabled={isSending}>
            {isSending ? 'Sending...' : 'Send Reply'}
          </button>
          <button className="close-modal-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
