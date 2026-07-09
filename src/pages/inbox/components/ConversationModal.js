import React from 'react';
import AiAvatar from './AiAvatar';
import { ASK_AI_MODEL_OPTIONS } from '../../../features/askAi/api/askAiApi';

export default function ConversationModal({
  selectedUser,
  replyText,
  aiModel,
  isSending,
  isDecrypting,
  hasEncryptedInSelected,
  onChangeReply,
  onChangeAiModel,
  onDecrypt,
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

        {isAi && (
          <label className="ai-model-field" htmlFor="inbox-ai-model">
            <span>Model</span>
            <select
              id="inbox-ai-model"
              className="ai-model-select"
              value={aiModel}
              onChange={(e) => onChangeAiModel(e.target.value)}
              disabled={isSending}
            >
              {ASK_AI_MODEL_OPTIONS.map((option) => (
                <option key={option.value} value={option.value}>
                  {option.label}
                </option>
              ))}
            </select>
          </label>
        )}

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
          <button className="send-reply-button" onClick={onSend} disabled={isSending}>
            {isSending ? (isAi ? 'Thinking...' : 'Sending...') : (isAi ? 'Send to AI' : 'Send Reply')}
          </button>
          <button className="close-modal-button" onClick={onClose}>Close</button>
        </div>
      </div>
    </div>
  );
}
