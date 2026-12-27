import React from 'react';
import Modal from 'react-modal';

export default function CreateAccountModal({
  isOpen, onClose,
  formData, onChange, onSubmit,
  isSubmitting, responseMessage, responseIsError = false
}) {
  return (
    <Modal
      isOpen={isOpen}
      onRequestClose={onClose}
      contentLabel="Create Account Modal"
      className="modal-content"
      overlayClassName="modal-overlay"
    >
      <button className="close" onClick={onClose} aria-label="Close Create Account Modal">&times;</button>
      <h2 className="modal-title">Create your account</h2>

      <form onSubmit={onSubmit} className="auth-form">
        <div className="form-group">
          <label htmlFor="create-name">Name</label>
          <input id="create-name" type="text" name="name" value={formData.name}
                 onChange={onChange} required className="form-control"
                 placeholder="Your Name" autoComplete="name" />
        </div>

        <div className="form-group">
          <label htmlFor="create-email">Email</label>
          <input id="create-email" type="email" name="email" value={formData.email}
                 onChange={onChange} required className="form-control"
                 placeholder="you@example.com" autoComplete="email" />
        </div>

        <div className="form-group">
          <label htmlFor="create-password">Password</label>
          <input id="create-password" type="password" name="password" value={formData.password}
                 onChange={onChange} required className="form-control"
                 placeholder="Enter a secure password" autoComplete="new-password" />
        </div>

        <button type="submit" className="btn btn-primary btn-full" disabled={isSubmitting}>
          {isSubmitting ? 'Creating...' : 'Create Account'}
        </button>
      </form>

      {responseMessage && (
        <p className={`response ${responseIsError ? 'error' : 'success'}`} role="alert">
          {responseMessage}
        </p>
      )}
    </Modal>
  );
}
