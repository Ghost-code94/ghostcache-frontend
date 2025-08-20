import React from 'react';

export default function MessageModal({
  selectedUser,
  message,
  onChangeMessage,
  onSend,
  onClose,
  textareaRef,
  maxChars = 100,
}) {
  const remaining = maxChars - (message?.length || 0);
  const warn = remaining <= 10;

  return (
    <div
      className="modal-overlay"
      onClick={onClose}
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-message-title"
    >
      <div className="modal" onClick={(e) => e.stopPropagation()}>
        <h2 id="send-message-title">Send a Message to {selectedUser.name}</h2>
        <textarea
          ref={textareaRef}
          value={message}
          onChange={(e) => onChangeMessage(e.target.value)}
          placeholder="Type your message here..."
          maxLength={maxChars}
          className="message-textarea"
          aria-label={`Message to ${selectedUser.name}`}
        />
        <div className="modal-buttons">
          <button
            onClick={onSend}
            disabled={!message.trim()}
            className="send-button"
            aria-label="Send message"
          >
            Send
          </button>
          <button
            onClick={onClose}
            className="cancel-button"
            aria-label="Cancel sending message"
          >
            Cancel
          </button>
        </div>
        <div className={`char-count ${warn ? 'warning' : ''}`} aria-live="polite">
          {remaining} characters remaining
        </div>
      </div>
    </div>
  );
}
