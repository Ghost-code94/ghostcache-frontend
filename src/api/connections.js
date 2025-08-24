import { apiFetch } from '../utils/api';

export const ConnectionsAPI = {
  async getAccepted() {
    // returns { acceptedConnections: [{ id, name, email, avatarUrl }] }
    return apiFetch('connections/accepted', { method: 'GET' });
  },
};
