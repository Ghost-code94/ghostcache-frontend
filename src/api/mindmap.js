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
    const t = Date.now();
    return apiFetch(`maps/view/${encodeURIComponent(token)}?t=${t}`, { method: 'GET' });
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

  async saveDiff(mapId, {
    prevNodes = [],
    prevEdges = [],
    nextNodes = [],
    nextEdges = [],
  }) {
    // Quick index helpers
    const byId = (arr) => {
      const m = new Map();
      arr.forEach(n => { if (n?.id != null) m.set(Number(n.id), n); });
      return m;
    };
    const prevNodeById = byId(prevNodes);
    const nextNodeById = byId(nextNodes);

    // 1) figure out new vs updated vs deleted nodes
    const tempNodes = nextNodes.filter(n => n.id == null || isNaN(Number(n.id)));
    const keptOrUpdated = nextNodes.filter(n => n.id != null && !isNaN(Number(n.id)));
    const deletedNodeIds = prevNodes
      .filter(n => n.id != null && !nextNodeById.has(Number(n.id)))
      .map(n => Number(n.id));

    // 2) figure out edges
    const key = (e) => {
      const a = Number(e.fromId), b = Number(e.toId);
      return a < b ? `${a}-${b}` : `${b}-${a}`;
    };
    const prevEdgesKey = new Set(prevEdges.map(key));
    const nextEdgesKey = new Set(nextEdges.map(key));
    const toAddEdges   = nextEdges.filter(e => !prevEdgesKey.has(key(e)));
    const toDelEdges   = prevEdges.filter(e => !nextEdgesKey.has(key(e)));

    // 3) Create new nodes first, record tempId -> serverId mapping
    const tempIdMap = new Map(); // any (string/neg/undefined) -> server int id
    for (const n of tempNodes) {
      // If parent is also new, we’ll set parent later in an update
      const parentIdIsTemp = n.parentId != null && (n.parentId == null || isNaN(Number(n.parentId)));
      const parentId = parentIdIsTemp ? null : (n.parentId ?? null);

      const server = await this.addNode(mapId, {
        text: n.text ?? 'New Node',
        x: Number.isFinite(n.x) ? n.x : 0,
        y: Number.isFinite(n.y) ? n.y : 0,
        parentId,
      });
      tempIdMap.set(n.id, server.id); // n.id may be undefined or a temp key
    }

    // 4) Update nodes that exist (pos/text/parent), including fixing parent for newly-added parents
    const isDifferent = (a, b, fields) => fields.some(f => (a?.[f] ?? null) !== (b?.[f] ?? null));

    for (const n of keptOrUpdated) {
      const id = Number(n.id);
      const prev = prevNodeById.get(id);
      if (!prev) continue;

      // Map parent if it refers to a temp node
      let parentId = n.parentId ?? prev.parentId ?? null;
      if (parentId != null && (isNaN(Number(parentId)) || !Number.isInteger(Number(parentId)))) {
        const mapped = tempIdMap.get(parentId);
        parentId = mapped ?? null;
      }

      const patch = {};
      if (isDifferent(n, prev, ['text'])) patch.text = n.text ?? '';
      if (isDifferent(n, prev, ['x']))    patch.x    = Number.isFinite(n.x) ? n.x : prev.x;
      if (isDifferent(n, prev, ['y']))    patch.y    = Number.isFinite(n.y) ? n.y : prev.y;
      if ((prev.parentId ?? null) !== (parentId ?? null)) patch.parentId = parentId;

      if (Object.keys(patch).length > 0) {
        await this.updateNode(mapId, id, patch);
      }
    }

    // 5) Fix parents for newly-created nodes whose parent was also new
    for (const n of tempNodes) {
      if (n.parentId == null) continue;
      const newId = tempIdMap.get(n.id);
      const maybeParent = n.parentId;
      if (maybeParent == null) continue;
      const mappedParent = isNaN(Number(maybeParent)) ? tempIdMap.get(maybeParent) : Number(maybeParent);
      if (mappedParent != null) {
        await this.updateNode(mapId, newId, { parentId: mappedParent });
      }
    }

    // 6) Add edges (map endpoints if they used temp ids)
    for (const e of toAddEdges) {
      const from = tempIdMap.has(e.fromId) ? tempIdMap.get(e.fromId) : Number(e.fromId);
      const to   = tempIdMap.has(e.toId)   ? tempIdMap.get(e.toId)   : Number(e.toId);
      if (!Number.isInteger(from) || !Number.isInteger(to)) continue;
      if (from === to) continue;
      try {
        await this.addEdge(mapId, from, to, { existingEdges: [] });
      } catch (_) {
        // ignore duplicate errors; server wrapper handles this too
      }
    }

    // 7) Delete edges
    // NOTE: we need real ids to delete; if your EdgeDTO always has id, great.
    for (const e of toDelEdges) {
      if (e.id != null) {
        await this.deleteEdge(mapId, e.id);
      }
    }

    // 8) Delete nodes LAST (safe to remove after we’ve created new edges)
    for (const nodeId of deletedNodeIds) {
      await this.deleteNode(mapId, nodeId);
    }

    // 9) Reload from server to return a canonical snapshot
    return this.get(mapId);
  },

  async listCollaborators(id) {
    return apiFetch(`maps/${id}/collaborators`, { method: 'GET' });
  },

  async upsertCollaborator(id, userId, role = 'editor') {
    return apiFetch(`maps/${id}/collaborators`, {
      method: 'POST',
      json: { userId, role },
    });
  },

  async removeCollaborator(id, userId) {
    return apiFetch(`maps/${id}/collaborators/${userId}`, { method: 'DELETE' });
  },
};

export async function listAccessibleMaps() {
  const res = await apiFetch('maps', { method: 'GET' });
  // returns { maps: MapSummaryDTO[] }
  return res?.maps || [];
}

/** For completeness if you still use tokens elsewhere */
export async function resolveMapIdFromToken(token) {
  if (!token) throw new Error('Missing token');
  const dto = await apiFetch(`maps/view/${token}`, { method: 'GET' });
  if (!dto?.id) throw new Error('Invalid share token');
  return dto.id;
}
