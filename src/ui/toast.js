import { toast } from 'react-toastify';
import { UI } from './constants';

const shown = new Map();

/* ---------- symbol system ---------- */
const ICON = {
  success: '✔',
  info: '✦',
  warn: '⚠',
  error: '⚠',
};

const withIcon = (level, msg) => {
  if (!msg) return msg;

  // prevent double-prefix if caller already added symbol
  const trimmed = msg.trim();
  if (/^[✔✦⚠]/.test(trimmed)) return msg;

  return `${ICON[level]} ${msg}`;
};
/* ---------------------------------- */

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
  success: (id, msg, opts = {}) =>
    toast.success(withIcon('success', msg), { ...baseOpts(id), ...opts }),

  error: (id, msg, opts = {}) =>
    toast.error(withIcon('error', msg), { ...baseOpts(id), ...opts }),

  info: (id, msg, opts = {}) =>
    toast.info(withIcon('info', msg), { ...baseOpts(id), ...opts }),

  warn: (id, msg, opts = {}) =>
    toast.warn(withIcon('warn', msg), { ...baseOpts(id), ...opts }),

  once: (key, level, id, msg, ttlMs = 3000, opts = {}) =>
    toastOnce(key, () => notify[level](id, msg, opts), ttlMs),
};