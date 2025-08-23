// src/api/mindmap.js
import { apiFetch } from '../utils/api';

/**
 * MindMap REST wrapper.
 * NOTE: apiFetch already returns parsed JSON (or raw text when rawText: true).
 * Do NOT call .json() or .text() on its return value.
 *
 * Your REACT_APP_API_URL should already point at the /api base, e.g.
 *   REACT_APP_API_URL=https://ghostcache.app/api
 * so these endpoints become /api/maps/...
 */
export const MindMapAPI = {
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

  async addEdge(id, fromId, toId) {
    return apiFetch(`maps/${id}/edges`, {
      method: 'POST',
      json: { fromId, toId },
    });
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
