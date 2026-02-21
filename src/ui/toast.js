import { toast } from 'react-toastify';
import { UI } from './constants';

const shown = new Map(); // key -> timestamp

const baseOpts = (toastId) => ({
  containerId: UI.toastContainer.containerId,
  toastId,
  ...UI.toast,
});

function toastOnce(key, fn, ttlMs = 3000) {
  const now = Date.now();
  const last = shown.get(key) || 0;
  if (now - last < ttlMs) return;
  shown.set(key, now);
  fn();
}

export const notify = {
  success: (id, msg, opts = {}) => toast.success(msg, { ...baseOpts(id), ...opts }),
  error: (id, msg, opts = {}) => toast.error(msg, { ...baseOpts(id), ...opts }),
  info: (id, msg, opts = {}) => toast.info(msg, { ...baseOpts(id), ...opts }),
  warn: (id, msg, opts = {}) => toast.warn(msg, { ...baseOpts(id), ...opts }),

  once: (key, level, id, msg, ttlMs = 3000, opts = {}) =>
    toastOnce(key, () => notify[level](id, msg, opts), ttlMs),
};