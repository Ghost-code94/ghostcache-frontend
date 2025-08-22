// src/api/mindmap.js
import { apiFetch } from '../utils/api';

export const MindMapAPI = {
  create: (title = 'Untitled Map', rootText = 'Central Idea') =>
    apiFetch('maps', { method: 'POST', body: JSON.stringify({ title, rootText }) }),
  get:   (id) => apiFetch(`maps/${id}`, { method: 'GET' }),

  addNode: (id, { text, x, y, parentId = null }) =>
    apiFetch(`maps/${id}/nodes`, { method: 'POST', body: JSON.stringify({ text, x, y, parentId }) }),
  updateNode: (id, nodeId, patch) =>
    apiFetch(`maps/${id}/nodes/${nodeId}`, { method: 'PUT', body: JSON.stringify(patch) }),
  deleteNode: (id, nodeId) =>
    apiFetch(`maps/${id}/nodes/${nodeId}`, { method: 'DELETE' }),

  addEdge: (id, { fromId, toId }) =>
    apiFetch(`maps/${id}/edges`, { method: 'POST', body: JSON.stringify({ fromId, toId }) }),
  deleteEdge: (id, edgeId) =>
    apiFetch(`maps/${id}/edges/${edgeId}`, { method: 'DELETE' }),

  setShare: (id, isPublic) =>
    apiFetch(`maps/${id}/share`, { method: 'POST', body: JSON.stringify({ isPublic }) }),
  revokeShare: (id) =>
    apiFetch(`maps/${id}/share/revoke`, { method: 'POST' }),

  exportMarkdown: (id, nodeId = null) =>
    apiFetch(`maps/${id}/export/markdown`, {
      method: 'POST',
      body: JSON.stringify({ nodeId }),
      rawText: true, // make apiFetch return text
    }),
};
