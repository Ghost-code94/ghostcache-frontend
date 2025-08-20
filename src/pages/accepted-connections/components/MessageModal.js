import React from 'react';

export default function MessageModal({
  styles,
  selectedUser,
  message,
  textareaRef,
  onChangeMessage,
  onSend,
  onClose,
}) {
  return (
    <div
      className={styles.modalOverlay}
      role="dialog"
      aria-modal="true"
      aria-labelledby="send-message-title"
      onClick={onClose}
    >
      <div className={styles.modal} onClick={(e) => e.stopPropagation()}>
        <button className={styles.closeModalButton} onClick={onClose} aria-label="Close message modal">
          &times;
        </button>

        <h2 id="send-message-title">Send a Message to {selectedUser.name}</h2>

        <textarea
          ref={textareaRef}
          value={message}
          onChange={(e) => onChangeMessage(e.target.value)}
          placeholder="Type your message here..."
          maxLength={1000}
          rows={5}
          aria-label={`Message to ${selectedUser.name}`}
          className={styles.messageTextarea}
        />

        <div className={styles.modalButtons}>
          <button onClick={onSend} disabled={!message.trim()} className={styles.sendButton} aria-label="Send message">
            Send
          </button>
          <button onClick={onClose} className={styles.cancelButton} aria-label="Cancel sending message">
            Cancel
          </button>
        </div>

        <div
          className={`${styles.charCount} ${1000 - message.length <= 100 ? styles.warning : ''}`}
          aria-live="polite"
        >
          {1000 - message.length} characters remaining
        </div>
      </div>
    </div>
  );
}
