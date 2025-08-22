// src/api/mindmap.js
import { apiFetchRaw } from '../utils/api'; // see note below

export const MindMapAPI = {
  create: (title, rootText) =>
    apiFetchRaw('maps', { method: 'POST', json: { title, rootText } }).then(r => r.json()),

  get: (id) =>
    apiFetchRaw(`maps/${id}`, { method: 'GET' }).then(r => r.json()),

  setShare: (id, isPublic) =>
    apiFetchRaw(`maps/${id}/share`, { method: 'POST', json: { isPublic: !!isPublic } }).then(r => r.json()),

  revokeShare: (id) =>
    apiFetchRaw(`maps/${id}/share/revoke`, { method: 'POST' }).then(r => r.json()),

  exportMarkdown: async (id, nodeId = null) => {
    const r = await apiFetchRaw(`maps/${id}/export/markdown`, { method: 'POST', json: nodeId ? { nodeId } : {} });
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
