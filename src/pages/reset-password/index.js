import React from 'react';
import { ToastContainer } from 'react-toastify';
import 'react-toastify/dist/ReactToastify.css';
import './ResetPassword.css';

import { useResetPassword } from './useResetPassword';
import TokenGuard from './components/TokenGuard';
import PasswordField from './components/PasswordField';
import SubmitButton from './components/SubmitButton';
import ResponseMessage from './components/ResponseMessage';

export default function ResetPasswordPage() {
  const s = useResetPassword();

  return (
    <div className="reset-password-page">
      <form onSubmit={s.handleSubmit} className="reset-password-form" aria-label="Reset Password Form">
        <h2>Reset Your Password</h2>

        <TokenGuard token={s.token} invalidMessage={s.invalidTokenMessage} />

        {s.token && (
          <>
            <PasswordField
              value={s.newPassword}
              onChange={s.handlePasswordChange}
              strength={s.strength}
            />

            <SubmitButton
              disabled={s.isSubmitting || !s.newPassword || !s.isPasswordAcceptable}
              isSubmitting={s.isSubmitting}
            />
          </>
        )}

        <ResponseMessage message={s.responseMessage} />
      </form>

      <ToastContainer
        position="top-center"
        newestOnTop
        autoClose={4500}
        hideProgressBar
        theme="dark"
        toastClassName="gcToast"
        bodyClassName="gcToastBody"
      />
    </div>
  );
}
