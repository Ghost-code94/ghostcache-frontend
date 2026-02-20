// src/ui/constants.js

export const toastDefaults = {
  position: 'top-right',
  autoClose: 5000,
  hideProgressBar: true,
};

export const UI = {
  toast: toastDefaults,

  // root ToastContainer config (global)
  toastContainer: {
    containerId: 'root-toaster',
    ...toastDefaults,
    newestOnTop: true,
    closeOnClick: true,
    pauseOnFocusLoss: true,
    draggable: true,
    pauseOnHover: true,
    style: { zIndex: 2147483647 },
  },

  searchResults: {
    messageMaxChars: 100,
  },
};
