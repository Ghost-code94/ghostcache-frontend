import { getAcceptedConnectionsCached, refreshAcceptedConnectionsCached } from '../utils/acceptedConnectionsCache';

export const ConnectionsAPI = {
  async getAccepted() {
    const acceptedConnections = await getAcceptedConnectionsCached();
    return { acceptedConnections };
  },

  async refreshAccepted() {
    const acceptedConnections = await refreshAcceptedConnectionsCached();
    return { acceptedConnections };
  },
};
