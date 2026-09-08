import React from 'react';
import AiAvatar from './AiAvatar';

export default function ConversationModal({
  selectedUser,
  replyText,
  isSending,
  isDecrypting,
  hasEncryptedInSelected,
  onChangeReply,
  onDecrypt,
  onDecryptWithPassphrase,
  onSend,
  onClose,
}) {
  const isAi = !!selectedUser?.isAi;
  const title = isAi ? 'GhostCache AI' : `Conversation with ${selectedUser.username}`;

  return (
    <div className="modal-overlay" onClick={onClose}>
      <div
        className="modal-content animate__animated animate__fadeInDown"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 className="modal-header">
          {isAi ? (
            <AiAvatar className="avatar-img" />
          ) : (
            <img className="avatar-img" src={selectedUser.avatarUrl || '/default-avatar.jpg'} alt="avatar" />
          )}
          {title}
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
          placeholder={isAi ? 'Message GhostCache AI…' : 'Type your reply...'}
          value={replyText}
          onChange={(e) => onChangeReply(e.target.value)}
        />

        <div className="modal-actions">
          {!isAi && hasEncryptedInSelected && (
            <button
              className="decrypt-button"
              onClick={onDecrypt}
              disabled={isDecrypting || isSending}
            >
              {isDecrypting ? 'Decrypting...' : 'Decrypt'}
            </button>
          )}
          {!isAi && hasEncryptedInSelected && onDecryptWithPassphrase && (
            <button className="decrypt-button" onClick={onDecryptWithPassphrase} disabled={isDecrypting || isSending}>
              Use encryption passphrase
            </button>
          )}
          <button className="send-reply-button" onClick={onSend} disabled={isSending}>
            {isSending ? (isAi ? 'Thinking...' : 'Sending...') : (isAi ? 'Send to AI' : 'Send Reply')}
          </button>
          <button className="close-modal-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
