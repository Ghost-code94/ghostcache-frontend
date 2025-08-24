// src/api/mindmap.js
import { apiFetch } from '../utils/api';

/**
 * MindMap REST wrapper (idempotent-safe).
 * NOTE: apiFetch already returns parsed JSON (or raw text when rawText: true).
 * Do NOT call .json() or .text() on its return value.
 *
 * REACT_APP_API_URL should point at /api base (e.g. https://ghostcache.app/api)
 * so these endpoints become /api/maps/...
 */

function isDuplicateEdgeError(err) {
  // Heuristics: servers may return 409, 400 with a constraint message, or even 500 on unique violation
  const msg = (err?.message || '').toLowerCase();
  return (
    err?.status === 409 ||
    (err?.status === 400 && (msg.includes('duplicate') || msg.includes('already') || msg.includes('exists'))) ||
    (err?.status === 500 && (msg.includes('duplicate') || msg.includes('unique') || msg.includes('already')))
  );
}

/** Return true if a (fromId,toId) edge exists in either direction in a list. */
function hasEdgeUndirected(edges = [], a, b) {
  return edges?.some(e =>
    (e.fromId === a && e.toId === b) || (e.fromId === b && e.toId === a)
  );
}

/** Build absolute share URL from server payload. */
export function buildShareUrl(res) {
  if (!res?.shareUrlPath) return null;
  let path = res.shareUrlPath || '';
  // If backend ever returns an API path, convert to front-route
  if (path.startsWith('/api/')) path = path.replace(/^\/api\//, '/');
  const base = typeof window !== 'undefined' ? window.location.origin : '';
  return `${base}${path}`;
}

export const MindMapAPI = {
  async getPublicByToken(token) {
    // apiFetch base is /api, so this hits GET /api/maps/view/:token
    return apiFetch(`maps/view/${token}`, { method: 'GET' });
  },
  async create(title = 'My Map', rootText = 'Central Idea') {
    return apiFetch('maps', {
      method: 'POST',
      json: { title, rootText },
    });
  },

  async get(id) {
    return apiFetch(`maps/${id}`, { method: 'GET' });
  },

  async updateTitle(id, title) {
    return apiFetch(`maps/${id}`, {
      method: 'PUT',
      json: { title },
    });
  },

  async delete(id) {
    return apiFetch(`maps/${id}`, { method: 'DELETE' });
  },

  async addNode(id, { text, x = 0, y = 0, parentId = null }) {
    return apiFetch(`maps/${id}/nodes`, {
      method: 'POST',
      json: { text, x, y, parentId },
    });
  },

  async updateNode(id, nodeId, patch /* { text?, x?, y?, parentId? } */) {
    return apiFetch(`maps/${id}/nodes/${nodeId}`, {
      method: 'PUT',
      json: patch,
    });
  },

  async deleteNode(id, nodeId) {
    return apiFetch(`maps/${id}/nodes/${nodeId}`, { method: 'DELETE' });
  },

  /**
   * Idempotent-safe edge creation.
   * - Guards against self-edge.
   * - Skips duplicate if `existingEdges` says it’s already present.
   * - If server returns a duplicate/constraint error, re-fetches the map and
   *   returns the existing edge if found.
   *
   * @param {number} id          Map id
   * @param {number} fromId
   * @param {number} toId
   * @param {object} [opts]
   * @param {Array}  [opts.existingEdges] Optional list to pre-check duplicates locally
   * @returns {Promise<{id:number, fromId:number, toId:number}>}
   */
  async addEdge(id, fromId, toId, opts = {}) {
    const { existingEdges } = opts;

    if (fromId === toId) {
      const err = new Error('Cannot connect a node to itself.');
      err.status = 400;
      throw err;
    }

    // Local duplicate check if the caller provided edges
    if (Array.isArray(existingEdges) && hasEdgeUndirected(existingEdges, fromId, toId)) {
      // find & return the existing edge if possible
      const found = existingEdges.find(e =>
        (e.fromId === fromId && e.toId === toId) || (e.fromId === toId && e.toId === fromId)
      );
      return found || { fromId, toId };
    }

    try {
      return await apiFetch(`maps/${id}/edges`, {
        method: 'POST',
        json: { fromId, toId },
      });
    } catch (err) {
      // If the server says "duplicate" (or unique violation), try to return the existing edge
      if (isDuplicateEdgeError(err)) {
        try {
          const map = await apiFetch(`maps/${id}`, { method: 'GET' });
          const existing = (map?.edges || []).find(e =>
            (e.fromId === fromId && e.toId === toId) || (e.fromId === toId && e.toId === fromId)
          );
          if (existing) return existing;
        } catch {
          // swallow and rethrow original error
        }
      }
      throw err;
    }
  },

  async deleteEdge(id, edgeId) {
    return apiFetch(`maps/${id}/edges/${edgeId}`, { method: 'DELETE' });
  },

  async setShare(id, isPublic = true) {
    // Server returns { shareUrlPath, shareToken } when public;
    // or { message } when set private in other flows.
    return apiFetch(`maps/${id}/share`, {
      method: 'POST',
      json: { isPublic: !!isPublic },
    });
  },

  async revokeShare(id) {
    return apiFetch(`maps/${id}/share/revoke`, { method: 'POST' });
  },

  async exportMarkdown(id, nodeId = null, includeEdges = false) {
    // Returns a **string** (text/markdown)
    const body =
      nodeId !== null || includeEdges ? { nodeId, includeEdges } : {};
    return apiFetch(`maps/${id}/export/markdown`, {
      method: 'POST',
      rawText: true,
      json: body,
    });
  },
};
