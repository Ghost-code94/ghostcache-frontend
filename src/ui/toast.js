import { toast } from 'react-toastify';
import { UI } from '../ui/constants';

const baseOpts = (toastId) => ({
  containerId: UI.toastContainer.containerId, // 'root-toaster'
  toastId,
  ...UI.toast, // position/autoClose/hideProgressBar
});

export const notify = {
  success: (id, msg, opts = {}) => toast.success(msg, { ...baseOpts(id), ...opts }),
  error:   (id, msg, opts = {}) => toast.error(msg,   { ...baseOpts(id), ...opts }),
  info:    (id, msg, opts = {}) => toast.info(msg,    { ...baseOpts(id), ...opts }),
  warn:    (id, msg, opts = {}) => toast.warn(msg,    { ...baseOpts(id), ...opts }),

  // optional: generic
  show: (msg, opts = {}) => toast(msg, { ...baseOpts(opts.toastId), ...opts }),
};