// src/pages/mindmap/components/NodesLayer.js
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { notify } from '../../../ui/toast';
import {
  completeAgentJob,
  failAgentJob,
  upsertAgentJob,
} from '../../../features/askAi/jobCenterStore';
import {
  approveAacRun,
  cancelAacRun,
  createAacRun,
  getAacRun,
  listAacRuns,
  rollbackAacRun,
} from '../../../features/askAi/api/askAiApi';

const AAC_TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);
const AAC_ACTIVE_VISUAL_STATUSES = new Set(['approved', 'running']);

function isTerminalStatus(status) {
  return AAC_TERMINAL_STATUSES.has(String(status || '').toLowerCase());
}

function parseRollbackSourceRunId(objective) {
  const text = String(objective || '').trim();
  const m = /^ROLLBACK_OF_RUN:(\d+)/i.exec(text);
  return m ? Number(m[1]) : 0;
}

function getUiNodeId(id) {
  return String(id);
}

function executionVisualCopy(status) {
  const normalized = String(status || '').toLowerCase();
  if (normalized === 'running') {
    return {
      eyebrow: 'Agent Working',
      title: 'Execution in progress',
      detail: 'Codex is working through this node and the worker is waiting for the callback.',
    };
  }
  return {
    eyebrow: 'Queued for Worker',
    title: 'Execution staged',
    detail: 'This run is approved and waiting for the AAC worker to pick it up.',
  };
}

function mergeRunForUi(existing, incoming) {
  if (!incoming) return existing || null;
  if (!existing) return incoming;

  const existingStatus = String(existing?.status || '').toLowerCase();
  const incomingStatus = String(incoming?.status || '').toLowerCase();

  // Once the UI has observed a run as running, do not regress it back to
  // approved on a stale poll response. Terminal states still win.
  if (existingStatus === 'running' && incomingStatus === 'approved') {
    return { ...incoming, status: 'running' };
  }

  return incoming;
}

export default function NodesLayer({
  mapId,
  nodes,
  readOnly,
  isTouchDevice,
  pendingFromId,
  rubber,
  onNodePointerDown,
  onUpdateNode,
  onDeleteNode,
}) {
  const [actionTrayNodeId, setActionTrayNodeId] = useState(null);
  const [openAacNodeId, setOpenAacNodeId] = useState(null);
  const [editingNodeId, setEditingNodeId] = useState(null);
  const [objectiveByNode, setObjectiveByNode] = useState({});
  const [runByNode, setRunByNode] = useState({});
  const [busyByNode, setBusyByNode] = useState({});
  const pollingRef = useRef(false);
  const hydratedAacMapsRef = useRef(new Set());
  const nodeTextareaRefs = useRef(new Map());
  const seenRunStatusesRef = useRef(new Map());

  const nodeById = useMemo(
    () => Object.fromEntries((nodes || []).map((n) => [Number(n.id), n])),
    [nodes]
  );

  useEffect(() => {
    const liveNumeric = new Set((nodes || []).map((n) => Number(n.id)));
    const liveUi = new Set((nodes || []).map((n) => getUiNodeId(n.id)));
    setObjectiveByNode((prev) => {
      const next = {};
      Object.keys(prev).forEach((k) => {
        const id = Number(k);
        if (liveNumeric.has(id)) next[id] = prev[k];
      });
      return next;
    });
    setRunByNode((prev) => {
      const next = {};
      Object.keys(prev).forEach((k) => {
        const id = Number(k);
        if (liveNumeric.has(id)) next[id] = prev[k];
      });
      return next;
    });
    setActionTrayNodeId((prev) => (prev != null && !liveUi.has(String(prev)) ? null : prev));
    setOpenAacNodeId((prev) => (prev != null && !liveUi.has(String(prev)) ? null : prev));
    setEditingNodeId((prev) => (prev != null && !liveUi.has(String(prev)) ? null : prev));
  }, [nodes]);

  useEffect(() => {
    if (editingNodeId == null) return;
    const el = nodeTextareaRefs.current.get(editingNodeId);
    if (!el) return;
    el.focus();
    const end = typeof el.value === 'string' ? el.value.length : 0;
    el.setSelectionRange?.(end, end);
  }, [editingNodeId]);

  useEffect(() => {
    const numericMapId = Number(mapId || 0);
    const liveNodeIds = new Set((nodes || []).map((n) => Number(n.id)).filter((id) => id > 0));
    if (numericMapId <= 0 || liveNodeIds.size === 0 || openAacNodeId == null) return undefined;
    if (hydratedAacMapsRef.current.has(numericMapId)) return undefined;
    let cancelled = false;

    (async () => {
      try {
        const runs = await listAacRuns({ mapId: numericMapId, limit: 500 });
        hydratedAacMapsRef.current.add(numericMapId);
        if (cancelled || !Array.isArray(runs) || runs.length === 0) return;
        const latestByNode = {};
        runs.forEach((run) => {
          const nodeId = Number(run?.nodeId || 0);
          if (!nodeId || !liveNodeIds.has(nodeId)) return;
          if (!latestByNode[nodeId]) latestByNode[nodeId] = run;
        });
        if (cancelled) return;
        if (!Object.keys(latestByNode).length) return;
        setRunByNode((prev) => {
          const next = { ...prev };
          Object.entries(latestByNode).forEach(([key, incoming]) => {
            const nodeId = Number(key);
            const existing = next[nodeId];
            if (!existing || Number(incoming?.runId || 0) >= Number(existing?.runId || 0)) {
              next[nodeId] = mergeRunForUi(existing, incoming);
            }
          });
          return next;
        });
      } catch (_) {}
    })();

    return () => {
      cancelled = true;
    };
  }, [mapId, nodes, openAacNodeId]);

  useEffect(() => {
    const runIds = Object.values(runByNode)
      .map((r) => Number(r?.runId || 0))
      .filter((id) => id > 0);
    if (!runIds.length) return undefined;

    let stopped = false;
    const tick = async () => {
      if (stopped || pollingRef.current) return;
      pollingRef.current = true;
      try {
        const updates = await Promise.all(
          Object.entries(runByNode)
            .filter(([, run]) => run && !isTerminalStatus(run.status))
            .map(async ([nodeId, run]) => {
              const fresh = await getAacRun(run.runId);
              return [Number(nodeId), fresh];
            })
        );
        if (stopped) return;
        if (updates.length) {
          setRunByNode((prev) => {
            const next = { ...prev };
            updates.forEach(([nodeId, run]) => {
              if (run) next[nodeId] = mergeRunForUi(prev[nodeId], run);
            });
            return next;
          });
        }
      } catch (_) {
      } finally {
        pollingRef.current = false;
      }
    };
    const interval = setInterval(tick, 3000);
    tick();
    return () => {
      stopped = true;
      clearInterval(interval);
    };
  }, [runByNode]);

  useEffect(() => {
    const nextSeen = new Map();

    Object.values(runByNode).forEach((run) => {
      const runId = Number(run?.runId || 0);
      if (!runId) return;

      const status = String(run?.status || '').toLowerCase();
      const prevStatus = seenRunStatusesRef.current.get(runId) || '';
      const question = String(run?.objective || '').trim() || `AAC run #${runId}`;
      const summary = String(run?.assistantSummary || '').trim();
      const failureText = String(run?.errorText || '').trim();

      nextSeen.set(runId, status);

      if (!status) return;

      if (status === 'needs_approval') {
        upsertAgentJob({
          runId,
          source: 'aac',
          question,
          status: 'running',
          viewed: false,
          lastEvent: 'thread.started',
          lastDetail: 'Awaiting approval',
        });
        return;
      }

      if (status === 'approved' || status === 'running') {
        upsertAgentJob({
          runId,
          source: 'aac',
          question,
          status: 'running',
          viewed: false,
          lastEvent: status === 'running' ? 'tool.call' : 'thread.started',
          lastDetail: status === 'running' ? 'Execution in progress' : 'Queued for worker',
        });
        return;
      }

      if (status === 'succeeded' && prevStatus !== 'succeeded') {
        completeAgentJob(runId, {
          source: 'aac',
          question,
          viewed: prevStatus === '',
          response: summary || 'Execution completed.',
          lastEvent: 'thread.done',
          lastDetail: run?.prUrl ? 'Analysis ready with PR' : 'Analysis ready',
        });
        return;
      }

      if (status === 'failed' && prevStatus !== 'failed') {
        failAgentJob(runId, {
          source: 'aac',
          question,
          viewed: prevStatus === '',
          error: failureText || 'AAC run failed',
          lastEvent: 'thread.error',
          lastDetail: failureText || 'AAC run failed',
        });
      }
    });

    seenRunStatusesRef.current = nextSeen;
  }, [runByNode]);

  useEffect(() => {
    setObjectiveByNode((prev) => {
      let changed = false;
      const next = { ...prev };

      Object.entries(runByNode).forEach(([key, run]) => {
        const nodeId = Number(key);
        const objective = String(run?.objective || '').trim();
        if (!nodeId || !objective) return;
        if (String(next[nodeId] || '').trim() === objective) return;
        if (!String(next[nodeId] || '').trim()) {
          next[nodeId] = objective;
          changed = true;
        }
      });

      return changed ? next : prev;
    });
  }, [runByNode]);

  const stopNodeEvent = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const setNodeBusy = (nodeId, value) => {
    setBusyByNode((prev) => ({ ...prev, [nodeId]: value }));
  };

  const toggleAacTray = (nodeId) => {
    setActionTrayNodeId(nodeId);
    setOpenAacNodeId((prev) => (prev === nodeId ? null : nodeId));
  };

  const beginTextEdit = (nodeId) => {
    setActionTrayNodeId(nodeId);
    setEditingNodeId(nodeId);
  };

  const endTextEdit = (nodeId = editingNodeId) => {
    if (nodeId == null) return;
    const el = nodeTextareaRefs.current.get(String(nodeId));
    el?.blur?.();
    setEditingNodeId((prev) => (prev === nodeId ? null : prev));
  };

  const executeNode = async (node) => {
    const nodeId = Number(node?.id || 0);
    if (!mapId || !nodeId) return;
    endTextEdit(nodeId);
    if (node?._pending) {
      notify.error(`aac-node-pending-${String(node?.id || 'unknown')}`, 'Wait for the node to finish saving, then try again.');
      return;
    }
    const objective = String(objectiveByNode[nodeId] || node?.text || '').trim();
    if (!objective) {
      notify.error(`aac-node-objective-${nodeId}`, 'Node objective is required.');
      return;
    }
    const existingRun = runByNode[nodeId];
    const objectiveNorm = objective.toLowerCase();
    const existingObjectiveNorm = String(existingRun?.objective || '').trim().toLowerCase();
    if (String(existingRun?.status || '').toLowerCase() === 'succeeded' && objectiveNorm === existingObjectiveNorm) {
      notify.error(`aac-node-duplicate-${nodeId}`, 'This objective already succeeded for this node.');
      return;
    }
    setNodeBusy(nodeId, true);
    try {
      const created = await createAacRun({
        mapId: Number(mapId),
        nodeId,
        objective,
        idempotencyKey: `node-${mapId}-${nodeId}-${Date.now()}`,
      });
      setObjectiveByNode((prev) => ({ ...prev, [nodeId]: objective }));
      setRunByNode((prev) => ({ ...prev, [nodeId]: created || null }));
      upsertAgentJob({
        runId: created?.runId,
        source: 'aac',
        question: objective,
        status: 'running',
        viewed: false,
        lastEvent: String(created?.status || '').toLowerCase() === 'needs_approval' ? 'thread.started' : 'tool.call',
        lastDetail:
          String(created?.status || '').toLowerCase() === 'needs_approval'
            ? 'Awaiting approval'
            : 'Queued for worker',
      });
      notify.success(`aac-node-exec-${nodeId}`, `Node ${nodeId} queued (run #${created?.runId || '?'})`);
    } catch (err) {
      notify.error(`aac-node-exec-fail-${nodeId}`, err?.message || 'Failed to execute node.');
    } finally {
      setNodeBusy(nodeId, false);
    }
  };

  const approveNodeRun = async (nodeId) => {
    const runId = Number(runByNode[nodeId]?.runId || 0);
    if (!runId) return;
    endTextEdit(nodeId);
    setNodeBusy(nodeId, true);
    try {
      await approveAacRun(runId);
      setRunByNode((prev) => {
        const current = prev[nodeId];
        if (!current) return prev;
        return {
          ...prev,
          [nodeId]: {
            ...current,
            status: 'running',
          },
        };
      });
      const fresh = await getAacRun(runId);
      setRunByNode((prev) => ({
        ...prev,
        [nodeId]: mergeRunForUi(prev[nodeId], fresh || prev[nodeId]),
      }));
      notify.success(`aac-node-approve-${nodeId}`, `Run #${runId} approved.`);
    } catch (err) {
      notify.error(`aac-node-approve-fail-${nodeId}`, err?.message || 'Failed to approve run.');
    } finally {
      setNodeBusy(nodeId, false);
    }
  };

  const cancelNodeRun = async (nodeId) => {
    const runId = Number(runByNode[nodeId]?.runId || 0);
    if (!runId) return;
    endTextEdit(nodeId);
    setNodeBusy(nodeId, true);
    try {
      await cancelAacRun(runId);
      const fresh = await getAacRun(runId);
      setRunByNode((prev) => ({ ...prev, [nodeId]: fresh || prev[nodeId] }));
      notify.success(`aac-node-cancel-${nodeId}`, `Run #${runId} cancelled.`);
    } catch (err) {
      notify.error(`aac-node-cancel-fail-${nodeId}`, err?.message || 'Failed to cancel run.');
    } finally {
      setNodeBusy(nodeId, false);
    }
  };

  const rollbackNodeRun = async (nodeId) => {
    const runId = Number(runByNode[nodeId]?.runId || 0);
    if (!runId) return;
    endTextEdit(nodeId);
    setNodeBusy(nodeId, true);
    try {
      const created = await rollbackAacRun(runId);
      setRunByNode((prev) => ({ ...prev, [nodeId]: created || prev[nodeId] }));
      notify.success(
        `aac-node-rollback-${nodeId}`,
        `Rollback queued (run #${created?.runId || '?'}) for source run #${runId}.`
      );
    } catch (err) {
      notify.error(`aac-node-rollback-fail-${nodeId}`, err?.message || 'Failed to queue rollback.');
    } finally {
      setNodeBusy(nodeId, false);
    }
  };

  return (
    <>
      {nodes.map((n) => {
        const uiNodeId = getUiNodeId(n.id);
        const isRubberTarget = rubber && rubber.toId === n.id;
        const isPendingSel = pendingFromId === n.id;
        const isRoot = n.parentId == null;
        const nodeId = Number(n.id);
        const run = runByNode[nodeId] || null;
        const isActionTrayOpen = actionTrayNodeId === uiNodeId;
        const isOpen = openAacNodeId === uiNodeId;
        const isTextEditing = editingNodeId === uiNodeId;
        const isBusy = !!busyByNode[nodeId];
        const objective = objectiveByNode[nodeId] ?? String(run?.objective || n.text || '');
        const objectiveNorm = String(objective || '').trim().toLowerCase();
        const runObjectiveNorm = String(run?.objective || '').trim().toLowerCase();
        const rollbackSourceRunId = parseRollbackSourceRunId(run?.objective);
        const isRollbackRun = rollbackSourceRunId > 0;
        const hasSucceeded = String(run?.status || '').toLowerCase() === 'succeeded';
        const runStatus = String(run?.status || '').toLowerCase();
        const showExecutionNode = AAC_ACTIVE_VISUAL_STATUSES.has(runStatus);
        const isCompletedObjective = hasSucceeded && !isRollbackRun && objectiveNorm && objectiveNorm === runObjectiveNorm;
        const isRollbackSucceeded = hasSucceeded && isRollbackRun;
        const executeDisabled = isBusy || isCompletedObjective;
        const executionCopy = executionVisualCopy(runStatus);

        return (
          <React.Fragment key={n.id}>
            <div
              id={'node-' + n.id}
              className={
                'mm-node' +
                (isRoot ? ' mm-node--root' : '') +
                (n._pending ? ' mm-node--pending' : '') +
                (isPendingSel ? ' mm-node--selected' : '') +
                (isRubberTarget ? ' mm-node--magnet' : '')
              }
              style={{ transform: 'translate3d(' + n.x + 'px,' + n.y + 'px,0)' }}
              onPointerDown={onNodePointerDown(n.id)}
              onClick={
                readOnly
                  ? undefined
                  : () => {
                      setActionTrayNodeId(uiNodeId);
                    }
              }
            >
              <div className="mm-node__top">
                <div className="mm-node__pill">{isRoot ? 'Root' : 'Node'}</div>
                <div className="mm-node__meta">
                  {readOnly ? 'View only' : (isTouchDevice ? 'Tap to connect' : '⇧ click to connect')}
                </div>
                {isCompletedObjective && (
                  <div className="mm-node__statusSuccess" title="AAC objective completed">
                    <span className="mm-node__statusSuccessMark" aria-hidden="true">✓</span>
                    <span>Done</span>
                  </div>
                )}
                {isRollbackSucceeded && (
                  <div className="mm-node__statusRollback" title="AAC objective rolled back">
                    <span className="mm-node__statusSuccessMark" aria-hidden="true">↺</span>
                    <span>Rolled back</span>
                  </div>
                )}
              </div>

              <textarea
                ref={(el) => {
                  if (el) nodeTextareaRefs.current.set(uiNodeId, el);
                  else nodeTextareaRefs.current.delete(uiNodeId);
                }}
                className={isTouchDevice && !isTextEditing ? 'mm-node__text mm-node__text--tapOnly' : 'mm-node__text'}
                defaultValue={n.text}
                readOnly={readOnly || (isTouchDevice && !isTextEditing)}
                disabled={readOnly}
                placeholder={readOnly ? '' : 'Type…'}
                onBlur={
                  readOnly
                    ? undefined
                    : (e) => {
                        const t = e.target;
                        const val = t && typeof t.value === 'string' ? t.value.slice(0, 2000) : '';
                        if (onUpdateNode) onUpdateNode(n.id, { text: val });
                        if (isTouchDevice) setEditingNodeId((prev) => (prev === uiNodeId ? null : prev));
                      }
                }
              />

              {!readOnly && (
                <>
                  <div className="mm-node-hint">
                    {isTouchDevice ? (
                      'Tap another node to connect'
                    ) : (
                      <>
                        Hold <kbd>⇧</kbd> and click another node to connect
                      </>
                    )}
                  </div>

                  {isActionTrayOpen && (
                    <div
                      className="mm-node__actionTray"
                      onPointerDown={stopNodeEvent}
                      onClick={(e) => e.stopPropagation()}
                    >
                      {isTouchDevice && (
                        <button
                          type="button"
                          className="mm-node__actionBtn"
                          onClick={() => beginTextEdit(uiNodeId)}
                        >
                          Edit Text
                        </button>
                      )}
                      <button
                        type="button"
                        className="mm-node__actionBtn"
                        onClick={() => {
                          endTextEdit(uiNodeId);
                          toggleAacTray(uiNodeId);
                        }}
                      >
                        {isOpen ? 'Hide AAC' : 'Open AAC'}
                      </button>
                      <button
                        type="button"
                        className="mm-node__actionBtn mm-node__actionBtn--danger"
                        onClick={() => {
                          endTextEdit(uiNodeId);
                          onDeleteNode && onDeleteNode(n.id);
                        }}
                      >
                        Delete Node
                      </button>
                    </div>
                  )}

                  {isOpen && (
                    <div
                      className="mm-node__aacTray"
                      onPointerDown={stopNodeEvent}
                      onClick={(e) => e.stopPropagation()}
                    >
                      <label className="mm-node__aacLabel" htmlFor={`aac-objective-${nodeId}`}>
                        Node Objective
                      </label>
                      <textarea
                        id={`aac-objective-${nodeId}`}
                        className="mm-node__aacObjective"
                        value={objective}
                        onChange={(e) =>
                          setObjectiveByNode((prev) => ({ ...prev, [nodeId]: e.target.value }))
                        }
                        rows={3}
                      />

                      <div className="mm-node__aacActions">
                        <button
                            type="button"
                            className="mm-node__aacBtn mm-node__aacBtn--primary"
                            disabled={executeDisabled || n._pending}
                            onClick={() => executeNode(n)}
                          >
                          {n._pending ? 'Saving…' : (isBusy ? 'Working…' : (isCompletedObjective ? 'Completed' : 'Execute'))}
                        </button>
                        {run?.status === 'needs_approval' && (
                          <button
                            type="button"
                            className="mm-node__aacBtn"
                            disabled={isBusy}
                            onClick={() => approveNodeRun(nodeId)}
                          >
                            Approve Run
                          </button>
                        )}
                        {run && !isTerminalStatus(run.status) && (
                          <button
                            type="button"
                            className="mm-node__aacBtn"
                            disabled={isBusy}
                            onClick={() => cancelNodeRun(nodeId)}
                          >
                            Cancel Run
                          </button>
                        )}
                        {run?.status === 'succeeded' && !isRollbackRun && (
                          <button
                            type="button"
                            className="mm-node__aacBtn"
                            disabled={isBusy || !String(run?.commitSha || '').trim()}
                            onClick={() => rollbackNodeRun(nodeId)}
                          >
                            Rollback
                          </button>
                        )}
                      </div>

                      {run && (
                        <div className="mm-node__aacMeta">
                          <span>Run #{run.runId}</span>
                          <span className="mm-node__aacDot">·</span>
                          <span>{run.status || 'unknown'}</span>
                          {isCompletedObjective ? (
                            <>
                              <span className="mm-node__aacDot">·</span>
                              <span>Objective complete</span>
                            </>
                          ) : null}
                          {isRollbackRun ? (
                            <>
                              <span className="mm-node__aacDot">·</span>
                              <span>Rollback of run #{rollbackSourceRunId}</span>
                            </>
                          ) : null}
                          {run?.prUrl ? (
                            <>
                              <span className="mm-node__aacDot">·</span>
                              <a href={run.prUrl} target="_blank" rel="noreferrer">
                                Review PR
                              </a>
                            </>
                          ) : null}
                        </div>
                      )}
                    </div>
                  )}
                </>
              )}
            </div>

            {showExecutionNode && (
              <div
                className={`mm-node mm-node--execution mm-node--execution-${runStatus}`}
                style={{ transform: `translate3d(${n.x + 228}px,${n.y + 8}px,0)` }}
                aria-hidden="true"
              >
                <div className="mm-node__executionGlow" />
                <div className="mm-node__executionEyebrow">{executionCopy.eyebrow}</div>
                <div className="mm-node__executionTitle">{executionCopy.title}</div>
                <div className="mm-node__executionDetail">{executionCopy.detail}</div>
                <div className="mm-node__executionPulse" role="presentation">
                  <span />
                  <span />
                  <span />
                </div>
                <div className="mm-node__executionMeta">
                  <span>Run #{run?.runId}</span>
                  <span className="mm-node__aacDot">·</span>
                  <span>{runStatus}</span>
                </div>
              </div>
            )}
          </React.Fragment>
        );
      })}
    </>
  );
}
