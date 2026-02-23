// src/ui/constants.js

export const toastDefaults = {
  position: "top-right",
  autoClose: 3500,
  hideProgressBar: false,
  closeOnClick: true,
  pauseOnHover: true,
  draggable: true,
  theme: "dark",
};

export const UI = {
  // per-toast defaults (used by notify.baseOpts)
  toast: toastDefaults,

  // root ToastContainer config (global)
  toastContainer: {
    containerId: "root-toaster",
    ...toastDefaults,
    newestOnTop: true,
    pauseOnFocusLoss: true,
    style: { zIndex: 2147483647 },
  },

  searchResults: {
    messageMaxChars: 100,
  },
};