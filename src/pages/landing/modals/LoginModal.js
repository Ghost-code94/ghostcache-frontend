import React from 'react';
import Modal from 'react-modal';

export default function LoginModal({
  isOpen, onClose,
  loginData, onChange, onSubmit,
  isSubmitting, responseMessage,
  showResend, onResend,
}) {
  return (
    <Modal
      isOpen={isOpen}
      onRequestClose={onClose}
      contentLabel="Login Modal"
      className="modal-content"
      overlayClassName="modal-overlay"
    >
      <button className="close" onClick={onClose} aria-label="Close Login Modal">&times;</button>
      <h2>Login</h2>

      <form onSubmit={onSubmit}>
        <div className="form-group">
          <label htmlFor="login-email">Email:</label>
          <input id="login-email" type="email" name="email" value={loginData.email}
                 onChange={onChange} required className="form-control" placeholder="you@example.com" />
        </div>
        <div className="form-group">
          <label htmlFor="login-password">Password:</label>
          <input id="login-password" type="password" name="password" value={loginData.password}
                 onChange={onChange} required className="form-control" placeholder="Your password" />
        </div>
        <button type="submit" className="btn btn-success" disabled={isSubmitting}>
          {isSubmitting ? 'Logging in...' : 'Login'}
        </button>
      </form>

      {responseMessage && (
        <p className={`response ${responseMessage.toLowerCase().includes('error') ? 'error' : ''}`} role="alert">
          {responseMessage}
        </p>
      )}

      {showResend && (
        <div className="resend-verification">
          <p>Didn't receive the verification email or link expired?</p>
          <button className="btn btn-secondary" onClick={onResend} disabled={isSubmitting} aria-label="Resend Verification Email">
            Resend Verification Email
          </button>
        </div>
      )}
    </Modal>
  );
}
