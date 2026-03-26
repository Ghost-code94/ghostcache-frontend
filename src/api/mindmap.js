// src/api/mindmap.js
import { apiFetch } from '../utils/api';
import { getAcceptedConnectionsCached } from '../utils/acceptedConnectionsCache';
import { clearAccessibleMapsCache, getAccessibleMapsCached, refreshAccessibleMapsCached } from '../utils/mapsCache';

/**
 * MindMap REST wrapper (idempotent-safe).
 * NOTE: apiFetch already returns parsed JSON (or raw text when rawText: true).
 * Do NOT call .json() or .text() on its return value.
 *
 * REACT_APP_API_URL should point at /api base (e.g. https://ghostcache.app/api)
 * so these endpoints become /api/...
 */

function isDuplicateEdgeError(err) {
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
  let path = res?.shareUrlPath || '';
  if (!path && res?.shareToken) path = `/maps/view/${encodeURIComponent(res.shareToken)}`;
  if (!path) return null;
  if (path.startsWith('/api/')) path = path.replace(/^\/api\//, '/');
  const base = typeof window !== 'undefined' ? window.location.origin : '';
  return `${base}${path}`;
}

function apiBaseWithFallback() {
  const raw = String(import.meta.env.REACT_APP_API_URL || '').trim();
  if (raw) return raw.replace(/\/+$/, '');
  return '/api';
}

async function fetchJsonWithCookies(url) {
  const res = await fetch(url, {
    method: 'GET',
    credentials: 'include',
    headers: { Accept: 'application/json, text/plain;q=0.5' },
  });
  if (!res.ok) {
    let errMsg = `Request failed (${res.status})`;
    try {
      const ct = res.headers.get('content-type') || '';
      if (ct.includes('application/json')) {
        const body = await res.json();
        errMsg = body?.error || body?.message || errMsg;
      } else {
        const txt = await res.text();
        if (txt) errMsg = txt;
      }
    } catch {}
    const err = new Error(errMsg);
    err.status = res.status;
    throw err;
  }
  const contentType = res.headers.get('content-type') || '';
  if (!contentType.includes('application/json')) {
    const err = new Error('Unexpected response type while loading shared map.');
    err.status = res.status;
    throw err;
  }
  return res.json();
}

export const MindMapAPI = {
  async getPublicByToken(token) {
    const t = Date.now();
    const base = apiBaseWithFallback();
    const url = `${base}/maps/view/${encodeURIComponent(token)}?t=${t}`;
    return fetchJsonWithCookies(url);
  },

  async create(title = 'My Map', rootText = 'Central Idea') {
    const created = await apiFetch('maps', {
      method: 'POST',
      json: { title, rootText },
    });
    refreshAccessibleMapsCached().catch(() => {});
    return created;
  },

  async get(id) {
    return apiFetch(`maps/${id}`, { method: 'GET' });
  },

  async updateTitle(id, title) {
    const updated = await apiFetch(`maps/${id}`, {
      method: 'PUT',
      json: { title },
    });
    refreshAccessibleMapsCached().catch(() => {});
    return updated;
  },

  async updateSettings(id, settings = {}) {
    return apiFetch(`maps/${id}`, {
      method: 'PUT',
      json: settings,
    });
  },

  async delete(id) {
    const deleted = await apiFetch(`maps/${id}`, { method: 'DELETE' });
    refreshAccessibleMapsCached().catch(() => {});
    return deleted;
  },

  async addNode(id, { text, x = 0, y = 0, parentId = null }) {
    return apiFetch(`maps/${id}/nodes`, {
      method: 'POST',
      json: { text, x, y, parentId },
    });
  },

  async updateNode(id, nodeId, patch) {
    return apiFetch(`maps/${id}/nodes/${nodeId}`, {
      method: 'PUT',
      json: patch,
    });
  },

  async deleteNode(id, nodeId) {
    return apiFetch(`maps/${id}/nodes/${nodeId}`, { method: 'DELETE' });
  },

  /**
   * Idempotent-safe edge creation (guards dupes/self-edge; recovers existing).
   */
  async addEdge(id, fromId, toId, opts = {}) {
    const { existingEdges } = opts;

    if (fromId === toId) {
      const err = new Error('Cannot connect a node to itself.');
      err.status = 400;
      throw err;
    }

    if (Array.isArray(existingEdges) && hasEdgeUndirected(existingEdges, fromId, toId)) {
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
      if (isDuplicateEdgeError(err)) {
        try {
          const map = await apiFetch(`maps/${id}`, { method: 'GET' });
          const existing = (map?.edges || []).find(e =>
            (e.fromId === fromId && e.toId === toId) || (e.fromId === toId && e.toId === fromId)
          );
          if (existing) return existing;
        } catch { /* fall through */ }
      }
      throw err;
    }
  },

  async deleteEdge(id, edgeId) {
    return apiFetch(`maps/${id}/edges/${edgeId}`, { method: 'DELETE' });
  },

  async setShare(id, isPublic = true) {
    return apiFetch(`maps/${id}/share`, {
      method: 'POST',
      json: { isPublic: !!isPublic },
    });
  },

  async revokeShare(id) {
    return apiFetch(`maps/${id}/share/revoke`, { method: 'POST' });
  },

  async exportMarkdown(id, nodeId = null, includeEdges = false) {
    const body = nodeId !== null || includeEdges ? { nodeId, includeEdges } : {};
    return apiFetch(`maps/${id}/export/markdown`, {
      method: 'POST',
      rawText: true,
      json: body,
    });
  },

  /**
   * Save by diffing client state vs baseline and applying REST ops.
   * Returns fresh canonical map from server.
   */
  async saveDiff(mapId, {
    prevNodes = [],
    prevEdges = [],
    nextNodes = [],
    nextEdges = [],
  }) {
    const byId = (arr) => {
      const m = new Map();
      arr.forEach(n => { if (n?.id != null) m.set(Number(n.id), n); });
      return m;
    };
    const prevNodeById = byId(prevNodes);
    const nextNodeById = byId(nextNodes);

    const tempNodes = nextNodes.filter(n => n.id == null || isNaN(Number(n.id)));
    const keptOrUpdated = nextNodes.filter(n => n.id != null && !isNaN(Number(n.id)));
    const deletedNodeIds = prevNodes
      .filter(n => n.id != null && !nextNodeById.has(Number(n.id)))
      .map(n => Number(n.id));

    const key = (e) => {
      const a = Number(e.fromId), b = Number(e.toId);
      return a < b ? `${a}-${b}` : `${b}-${a}`;
    };
    const prevEdgesKey = new Set(prevEdges.map(key));
    const nextEdgesKey = new Set(nextEdges.map(key));
    const toAddEdges   = nextEdges.filter(e => !prevEdgesKey.has(key(e)));
    const toDelEdges   = prevEdges.filter(e => !nextEdgesKey.has(key(e)));

    // 3) create new nodes
    const tempIdMap = new Map();
    for (const n of tempNodes) {
      const parentIdIsTemp = n.parentId != null && (n.parentId == null || isNaN(Number(n.parentId)));
      const parentId = parentIdIsTemp ? null : (n.parentId ?? null);

      const server = await this.addNode(mapId, {
        text: n.text ?? 'New Node',
        x: Number.isFinite(n.x) ? n.x : 0,
        y: Number.isFinite(n.y) ? n.y : 0,
        parentId,
      });
      tempIdMap.set(n.id, server.id);
    }

    // 4) update existing nodes (text/pos/parent)
    const isDifferent = (a, b, fields) => fields.some(f => (a?.[f] ?? null) !== (b?.[f] ?? null));
    for (const n of keptOrUpdated) {
      const id = Number(n.id);
      const prev = prevNodeById.get(id);
      if (!prev) continue;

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

    // 5) fix parents for newly-created nodes whose parent was also new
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

    // 6) add edges
    for (const e of toAddEdges) {
      const from = tempIdMap.has(e.fromId) ? tempIdMap.get(e.fromId) : Number(e.fromId);
      const to   = tempIdMap.has(e.toId)   ? tempIdMap.get(e.toId)   : Number(e.toId);
      if (!Number.isInteger(from) || !Number.isInteger(to)) continue;
      if (from === to) continue;
      try {
        await this.addEdge(mapId, from, to, { existingEdges: [] });
      } catch (_) { /* ignore dupes */ }
    }

    // 7) delete edges
    for (const e of toDelEdges) {
      if (e.id != null) {
        await this.deleteEdge(mapId, e.id);
      }
    }

    // 8) delete nodes last
    for (const nodeId of deletedNodeIds) {
      await this.deleteNode(mapId, nodeId);
    }

    // 9) return fresh snapshot
    return this.get(mapId);
  },

  /** Optional dedicated collaborators endpoints (if you expose them). */
  async listCollaborators(id) {
    // If you have GET /api/maps/{id}/collaborators on the server:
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

/**
 * Maps the current user can access (owner or collaborator).
 * Expecting server route GET /api/maps to return { maps: MapSummaryDTO[] }.
 */
export async function listAccessibleMaps() {
  return getAccessibleMapsCached();
}

export { clearAccessibleMapsCache };

/** For completeness if you still use tokens elsewhere */
export async function resolveMapIdFromToken(token) {
  if (!token) throw new Error('Missing token');
  const base = apiBaseWithFallback();
  const dto = await fetchJsonWithCookies(`${base}/maps/view/${encodeURIComponent(token)}`);
  if (!dto?.id) throw new Error('Invalid share token');
  return dto.id;
}

/* =======================================================================
 * 👇 Your requested helpers (thin wrappers) for convenience in the UI
 * ======================================================================= */

/** List accepted connections to choose from when adding collaborators. */
export async function listAcceptedConnections() {
  return getAcceptedConnectionsCached();
}

/** Add / remove collaborators on a map (UI-friendly wrappers). */
export async function addCollaborator(mapId, userId, role = 'editor') {
  return MindMapAPI.upsertCollaborator(mapId, userId, role);
}

export async function removeCollaborator(mapId, userId) {
  return MindMapAPI.removeCollaborator(mapId, userId);
}

/**
 * (Optional) list collaborators to show current people on this map.
 * Prefers collaborators from the map DTO; falls back to the dedicated route.
 */
export async function listCollaborators(mapId) {
  try {
    const dto = await MindMapAPI.get(mapId);
    if (Array.isArray(dto?.collaborators)) return dto.collaborators;
  } catch {
    // ignore and try fallback
  }
  // fallback if your backend exposes /maps/{id}/collaborators
  try {
    const res = await MindMapAPI.listCollaborators(mapId);
    if (Array.isArray(res)) return res;
    if (Array.isArray(res?.collaborators)) return res.collaborators;
    return [];
  } catch {
    return [];
  }
}
