// src/api/mindmap.js
import { apiFetch } from '../utils/api'; // see note below

export const MindMapAPI = {
  create: (title, rootText) =>
    apiFetch('maps', { method: 'POST', json: { title, rootText } }).then(r => r.json()),

  get: (id) =>
    apiFetch(`maps/${id}`, { method: 'GET' }).then(r => r.json()),

  setShare: (id, isPublic) =>
    apiFetch(`maps/${id}/share`, { method: 'POST', json: { isPublic: !!isPublic } }).then(r => r.json()),

  revokeShare: (id) =>
    apiFetch(`maps/${id}/share/revoke`, { method: 'POST' }).then(r => r.json()),

  exportMarkdown: async (id, nodeId = null) => {
    const r = await apiFetch(`maps/${id}/export/markdown`, { method: 'POST', json: nodeId ? { nodeId } : {} });
    // server returns text/markdown
    if (!r.ok) {
      const msg = await r.text().catch(() => '');
      const err = new Error(msg || 'Export failed');
      err.status = r.status;
      throw err;
    }
    return r.text();
  },
};
