// src/pages/mindmap/components/NodesLayer.js
import React, { useEffect, useMemo, useRef, useState } from 'react';
import { notify } from '../../../ui/toast';
import {
  approveAacRun,
  cancelAacRun,
  createAacRun,
  getAacRun,
} from '../../../features/askAi/api/askAiApi';

const AAC_TERMINAL_STATUSES = new Set(['succeeded', 'failed', 'cancelled']);

function isTerminalStatus(status) {
  return AAC_TERMINAL_STATUSES.has(String(status || '').toLowerCase());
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
  const [openNodeId, setOpenNodeId] = useState(null);
  const [objectiveByNode, setObjectiveByNode] = useState({});
  const [targetEnvByNode, setTargetEnvByNode] = useState({});
  const [runByNode, setRunByNode] = useState({});
  const [busyByNode, setBusyByNode] = useState({});
  const pollingRef = useRef(false);

  const nodeById = useMemo(
    () => Object.fromEntries((nodes || []).map((n) => [Number(n.id), n])),
    [nodes]
  );

  useEffect(() => {
    const live = new Set((nodes || []).map((n) => Number(n.id)));
    setObjectiveByNode((prev) => {
      const next = {};
      Object.keys(prev).forEach((k) => {
        const id = Number(k);
        if (live.has(id)) next[id] = prev[k];
      });
      return next;
    });
    setTargetEnvByNode((prev) => {
      const next = {};
      Object.keys(prev).forEach((k) => {
        const id = Number(k);
        if (live.has(id)) next[id] = prev[k];
      });
      return next;
    });
    setRunByNode((prev) => {
      const next = {};
      Object.keys(prev).forEach((k) => {
        const id = Number(k);
        if (live.has(id)) next[id] = prev[k];
      });
      return next;
    });
  }, [nodes]);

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
              if (run) next[nodeId] = run;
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

  const stopNodeEvent = (e) => {
    e.preventDefault();
    e.stopPropagation();
  };

  const setNodeBusy = (nodeId, value) => {
    setBusyByNode((prev) => ({ ...prev, [nodeId]: value }));
  };

  const toggleTray = (nodeId) => {
    setOpenNodeId((prev) => (prev === nodeId ? null : nodeId));
  };

  const executeNode = async (node) => {
    const nodeId = Number(node?.id || 0);
    if (!mapId || !nodeId) return;
    const objective = String(objectiveByNode[nodeId] || node?.text || '').trim();
    if (!objective) {
      notify.error(`aac-node-objective-${nodeId}`, 'Node objective is required.');
      return;
    }
    const targetEnv = String(targetEnvByNode[nodeId] || 'dev').trim();
    setNodeBusy(nodeId, true);
    try {
      const created = await createAacRun({
        mapId: Number(mapId),
        nodeId,
        objective,
        targetEnv: targetEnv || null,
        idempotencyKey: `node-${mapId}-${nodeId}-${Date.now()}`,
      });
      setRunByNode((prev) => ({ ...prev, [nodeId]: created || null }));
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
    setNodeBusy(nodeId, true);
    try {
      await approveAacRun(runId);
      const fresh = await getAacRun(runId);
      setRunByNode((prev) => ({ ...prev, [nodeId]: fresh || prev[nodeId] }));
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

  return (
    <>
      {nodes.map((n) => {
        const isRubberTarget = rubber && rubber.toId === n.id;
        const isPendingSel = pendingFromId === n.id;
        const isRoot = n.parentId == null;
        const nodeId = Number(n.id);
        const run = runByNode[nodeId] || null;
        const isOpen = openNodeId === nodeId;
        const isBusy = !!busyByNode[nodeId];
        const objective = objectiveByNode[nodeId] ?? String(n.text || '');
        const targetEnv = targetEnvByNode[nodeId] ?? 'dev';

        return (
          <div
            key={n.id}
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
          >
            {/* premium top row */}
            <div className="mm-node__top">
              <div className="mm-node__pill">{isRoot ? 'Root' : 'Node'}</div>
              <div className="mm-node__meta">
                {readOnly ? 'View only' : (isTouchDevice ? 'Tap to connect' : '⇧ click to connect')}
              </div>
              {!readOnly && (
                <button
                  type="button"
                  className="mm-node__aacToggle"
                  aria-label={isOpen ? 'Close AAC tray' : 'Open AAC tray'}
                  onPointerDown={stopNodeEvent}
                  onClick={(e) => {
                    stopNodeEvent(e);
                    toggleTray(nodeId);
                  }}
                >
                  {isOpen ? '×' : 'AAC'}
                </button>
              )}
            </div>

            <textarea
              defaultValue={n.text}
              readOnly={readOnly}
              disabled={readOnly}
              placeholder={readOnly ? '' : 'Type…'}
              onBlur={
                readOnly
                  ? undefined
                  : (e) => {
                      const t = e.target;
                      const val = t && typeof t.value === 'string' ? t.value.slice(0, 2000) : '';
                      if (onUpdateNode) onUpdateNode(n.id, { text: val });
                    }
              }
            />

            {!readOnly && (
              <>
                <button
                  className="mm-delete"
                  onClick={() => onDeleteNode && onDeleteNode(n.id)}
                  aria-label="Delete node"
                  type="button"
                >
                  ×
                </button>

                <div className="mm-node-hint">
                  {isTouchDevice ? (
                    'Tap another node to connect'
                  ) : (
                    <>
                      Hold <kbd>⇧</kbd> and click another node to connect
                    </>
                  )}
                </div>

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

                    <div className="mm-node__aacRow">
                      <label className="mm-node__aacLabel" htmlFor={`aac-target-${nodeId}`}>
                        Env
                      </label>
                      <select
                        id={`aac-target-${nodeId}`}
                        className="mm-node__aacEnv"
                        value={targetEnv}
                        onChange={(e) =>
                          setTargetEnvByNode((prev) => ({ ...prev, [nodeId]: e.target.value }))
                        }
                      >
                        <option value="dev">dev</option>
                        <option value="staging">staging</option>
                        <option value="prod">prod</option>
                      </select>
                    </div>

                    <div className="mm-node__aacActions">
                      <button
                        type="button"
                        className="mm-node__aacBtn mm-node__aacBtn--primary"
                        disabled={isBusy}
                        onClick={() => executeNode(n)}
                      >
                        {isBusy ? 'Working…' : 'Execute'}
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
                    </div>

                    {run && (
                      <div className="mm-node__aacMeta">
                        <span>Run #{run.runId}</span>
                        <span className="mm-node__aacDot">·</span>
                        <span>{run.status || 'unknown'}</span>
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
        );
      })}
    </>
  );
}
