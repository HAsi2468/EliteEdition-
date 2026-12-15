import React, { useCallback, useEffect, useMemo, useState } from 'react';
import {
  Printer, Flame, Wrench, PauseCircle, Play, ArrowUp, ArrowDown,
  Clock, Zap, RefreshCw, SlidersHorizontal, ArrowRight, Search
} from 'lucide-react';
import { api } from '../../services/api';
import { useSocket } from '../../contexts/SocketContext';
import { triggerEliteAlert } from '../EliteModalDialog';

const STATUS_META = {
  'Running': { bg: 'rgba(34,197,94,0.16)', color: '#4ade80', border: 'rgba(34,197,94,0.45)', icon: Play },
  'Head Cleaning': { bg: 'rgba(245,158,11,0.16)', color: '#fbbf24', border: 'rgba(245,158,11,0.45)', icon: Flame },
  'Maintenance': { bg: 'rgba(239,68,68,0.16)', color: '#f87171', border: 'rgba(239,68,68,0.45)', icon: Wrench },
  'Idle': { bg: 'rgba(148,163,184,0.14)', color: '#cbd5e1', border: 'rgba(148,163,184,0.35)', icon: PauseCircle },
};

const PRIORITY_BADGE = {
  Rush: { bg: '#dc2626', color: '#ffffff' },
  High: { bg: '#ea580c', color: '#ffffff' },
  Normal: { bg: 'rgba(56,189,248,0.18)', color: '#38bdf8' },
  Low: { bg: 'rgba(148,163,184,0.18)', color: '#94a3b8' },
};

function formatDuration(totalMin) {
  const mins = Math.max(0, Math.round(Number(totalMin) || 0));
  if (mins === 0) return '0m';
  const h = Math.floor(mins / 60);
  const m = mins % 60;
  return h > 0 ? `${h}h ${m}m` : `${m}m`;
}

/**
 * Live Machine Queue & Scheduling Board (GRANDO / PRINTDOT + Unassigned Jobs)
 * Supports status updates, 1P/2P machine speed ETA calculation, priority toggles,
 * drag-and-drop + mobile button reordering, and 1-tap start in Printing Entry form.
 */
export function LiveMachineQueueBoard({ onAssignAndStart }) {
  const { socket } = useSocket();
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [board, setBoard] = useState({
    machines: ['GRANDO', 'PRINTDOT'],
    machineStates: [],
    queuesByMachine: { GRANDO: [], PRINTDOT: [] },
    unassignedJobs: [],
    todayStats: {},
  });
  const [searchTerm, setSearchTerm] = useState('');
  const [editingSpeedFor, setEditingSpeedFor] = useState(null);
  const [speedDraft, setSpeedDraft] = useState({ speed1P: 80, speed2P: 45 });
  const [draggedJob, setDraggedJob] = useState(null);

  const loadBoard = useCallback(async (silent = false) => {
    if (!silent) setLoading(true);
    try {
      const res = await api.getPrintMachineBoard();
      if (res?.success && res.data) {
        setBoard(res.data);
      }
    } catch (err) {
      if (!silent) triggerEliteAlert(err?.message || 'Failed to load machine scheduling board.', 'error');
    } finally {
      if (!silent) setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadBoard();
  }, [loadBoard]);

  useEffect(() => {
    if (!socket) return undefined;
    const onUpdate = () => loadBoard(true);
    socket.on('print-machine-board-updated', onUpdate);
    return () => socket.off('print-machine-board-updated', onUpdate);
  }, [socket, loadBoard]);

  const stateByMachine = useMemo(() => {
    const map = {};
    (board.machineStates || []).forEach((s) => {
      map[String(s.machineName || '').toUpperCase()] = s;
    });
    return map;
  }, [board.machineStates]);

  const handleStatusChange = async (machineName, status) => {
    setSaving(true);
    try {
      await api.updatePrintMachineStatus(machineName, { status });
      await loadBoard(true);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Could not update machine status.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleSaveSpeed = async (machineName) => {
    setSaving(true);
    try {
      await api.updatePrintMachineStatus(machineName, {
        speed1PMtrPerHr: Number(speedDraft.speed1P) || 80,
        speed2PMtrPerHr: Number(speedDraft.speed2P) || 45,
      });
      setEditingSpeedFor(null);
      await loadBoard(true);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Could not save machine speeds.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleMoveToMachine = async (job, targetMachine) => {
    setSaving(true);
    try {
      const currentTargetList = targetMachine ? (board.queuesByMachine?.[targetMachine] || []) : [];
      const nextOrder = currentTargetList.length + 1;
      await api.reorderPrintMachineQueue([
        {
          jobCardId: job._id,
          machineName: targetMachine,
          queueOrder: targetMachine ? nextOrder : 0,
        },
      ]);
      await loadBoard(true);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Failed to assign job to machine.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleTogglePriority = async (job) => {
    const cycle = ['Normal', 'High', 'Rush', 'Low'];
    const currentIdx = cycle.indexOf(job.queuePriority || 'Normal');
    const nextPriority = cycle[(currentIdx + 1) % cycle.length];
    setSaving(true);
    try {
      await api.reorderPrintMachineQueue([{ jobCardId: job._id, queuePriority: nextPriority }]);
      await loadBoard(true);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Failed to change priority.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleShiftOrder = async (machineName, index, delta) => {
    const list = [...(board.queuesByMachine?.[machineName] || [])];
    const targetIdx = index + delta;
    if (targetIdx < 0 || targetIdx >= list.length) return;
    const [moved] = list.splice(index, 1);
    list.splice(targetIdx, 0, moved);
    const updates = list.map((item, idx) => ({
      jobCardId: item._id,
      machineName,
      queueOrder: idx + 1,
    }));
    setSaving(true);
    try {
      await api.reorderPrintMachineQueue(updates);
      await loadBoard(true);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Failed to reorder queue.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const handleStartJobOnMachine = async (job, machineName) => {
    setSaving(true);
    try {
      await api.updatePrintMachineStatus(machineName, {
        status: 'Running',
        activeJobCardId: job._id,
        activeJobNo: job.jobNo,
        activeParty: job.party || '',
        activeDesignNo: job.designNo || '',
      });
      await loadBoard(true);
      onAssignAndStart?.(job, machineName);
    } catch (err) {
      triggerEliteAlert(err?.message || 'Failed to start job on machine.', 'error');
    } finally {
      setSaving(false);
    }
  };

  const matchesSearch = (job) => {
    const q = searchTerm.trim().toLowerCase();
    if (!q) return true;
    return [job.jobNo, job.party, job.designNo, job.fabric]
      .filter(Boolean)
      .some((v) => String(v).toLowerCase().includes(q));
  };

  const renderJobCard = (job, idx, machineName, totalInList) => {
    const pStyle = PRIORITY_BADGE[job.queuePriority || 'Normal'] || PRIORITY_BADGE.Normal;
    return (
      <div
        key={job._id}
        draggable
        onDragStart={() => setDraggedJob({ job, fromMachine: machineName })}
        onDragEnd={() => setDraggedJob(null)}
        style={{
          padding: '0.7rem 0.75rem',
          borderRadius: '10px',
          background: 'rgba(15, 23, 42, 0.72)',
          border: job.queuePriority === 'Rush'
            ? '1px solid rgba(239,68,68,0.6)'
            : '1px solid rgba(148,163,184,0.2)',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.45rem',
          cursor: 'grab',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
            <span style={{ fontWeight: 800, fontSize: '0.84rem', color: '#f8fafc' }}>#{job.jobNo}</span>
            <button
              type="button"
              onClick={() => handleTogglePriority(job)}
              style={{
                border: 'none',
                borderRadius: '999px',
                padding: '2px 7px',
                fontSize: '0.67rem',
                fontWeight: 800,
                background: pStyle.bg,
                color: pStyle.color,
                cursor: 'pointer',
              }}
              title="Tap to cycle priority (Normal / High / Rush / Low)"
            >
              {job.queuePriority || 'Normal'}
            </button>
          </div>
          <span style={{ display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.72rem', color: '#fbbf24', fontWeight: 700 }}>
            <Clock size={12} /> ~{formatDuration(job.estimatedMinutes)}
          </span>
        </div>

        <div style={{ fontSize: '0.74rem', color: '#cbd5e1', display: 'flex', flexWrap: 'wrap', gap: '0.35rem' }}>
          <strong>{job.party || 'Party'}</strong>
          <span>•</span>
          <span>{job.fabric || 'Fabric'}</span>
          {job.designNo && (
            <>
              <span>•</span>
              <span style={{ color: '#93c5fd' }}>{job.designNo}</span>
            </>
          )}
        </div>

        <div style={{ fontSize: '0.72rem', color: '#94a3b8', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <span>Rem: <strong style={{ color: '#38bdf8' }}>{Number(job.pendingMtr || 0).toFixed(1)} m</strong> ({job.pass || '1P'})</span>
          {job.printStatus === 'Printing In Progress' && (
            <span style={{ color: '#4ade80', fontWeight: 700 }}>In Progress</span>
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.35rem', marginTop: '0.15rem', flexWrap: 'wrap' }}>
          {machineName ? (
            <>
              <div style={{ display: 'flex', gap: '0.25rem' }}>
                <button
                  type="button"
                  disabled={saving || idx === 0}
                  onClick={() => handleShiftOrder(machineName, idx, -1)}
                  style={{ padding: '4px 7px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.25)', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', opacity: idx === 0 ? 0.35 : 1 }}
                  title="Move Up"
                >
                  <ArrowUp size={13} />
                </button>
                <button
                  type="button"
                  disabled={saving || idx >= totalInList - 1}
                  onClick={() => handleShiftOrder(machineName, idx, 1)}
                  style={{ padding: '4px 7px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.25)', background: 'transparent', color: '#cbd5e1', cursor: 'pointer', opacity: idx >= totalInList - 1 ? 0.35 : 1 }}
                  title="Move Down"
                >
                  <ArrowDown size={13} />
                </button>
                <button
                  type="button"
                  disabled={saving}
                  onClick={() => handleMoveToMachine(job, '')}
                  style={{ padding: '4px 8px', borderRadius: '6px', border: '1px solid rgba(148,163,184,0.25)', background: 'transparent', color: '#94a3b8', fontSize: '0.7rem', cursor: 'pointer' }}
                >
                  Unassign
                </button>
              </div>
              <button
                type="button"
                disabled={saving}
                onClick={() => handleStartJobOnMachine(job, machineName)}
                style={{
                  padding: '4px 10px',
                  borderRadius: '7px',
                  border: 'none',
                  background: 'linear-gradient(135deg, #16a34a, #15803d)',
                  color: '#fff',
                  fontSize: '0.72rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 4,
                }}
              >
                <Play size={11} /> Start Print
              </button>
            </>
          ) : (
            <div style={{ display: 'flex', gap: '0.35rem', width: '100%', flexWrap: 'wrap' }}>
              {(board.machines || ['GRANDO', 'PRINTDOT']).map((m) => (
                <button
                  key={m}
                  type="button"
                  disabled={saving}
                  onClick={() => handleMoveToMachine(job, m)}
                  style={{
                    flex: 1,
                    padding: '5px 8px',
                    borderRadius: '7px',
                    border: '1px solid rgba(56,189,248,0.35)',
                    background: 'rgba(56,189,248,0.12)',
                    color: '#38bdf8',
                    fontSize: '0.71rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: 4,
                  }}
                >
                  <ArrowRight size={11} /> {m}
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    );
  };

  const unassignedFiltered = (board.unassignedJobs || []).filter(matchesSearch);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
      {/* Board Header */}
      <div
        className="glass-panel"
        style={{
          padding: '0.9rem 1.1rem',
          borderLeft: '4px solid #38bdf8',
          display: 'flex',
          flexWrap: 'wrap',
          justifyContent: 'space-between',
          alignItems: 'center',
          gap: '0.75rem',
        }}
      >
        <div>
          <div style={{ fontSize: '0.98rem', fontWeight: 800, color: '#38bdf8', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <Zap size={18} /> Live Machine Queue &amp; Scheduling Board
          </div>
          <div style={{ fontSize: '0.76rem', color: 'var(--text-muted)', marginTop: 2 }}>
            Assign Job Cards to GRANDO / PRINTDOT, drag or reorder priority, track live status &amp; queue ETAs.
          </div>
        </div>

        <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', width: 210 }}>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              type="text"
              value={searchTerm}
              onChange={(e) => setSearchTerm(e.target.value)}
              placeholder="Search job, party, design..."
              style={{ paddingLeft: 30, width: '100%', fontSize: '0.8rem', borderRadius: '8px' }}
            />
          </div>
          <button
            type="button"
            onClick={() => loadBoard()}
            disabled={loading}
            style={{
              padding: '0.45rem 0.85rem',
              borderRadius: '8px',
              border: '1px solid rgba(56,189,248,0.35)',
              background: 'rgba(56,189,248,0.12)',
              color: '#38bdf8',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <RefreshCw size={14} /> Refresh
          </button>
        </div>
      </div>

      {/* Multi-Machine + Unassigned Columns */}
      <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(300px, 1fr))', gap: '1rem', alignItems: 'start' }}>
        {(board.machines || ['GRANDO', 'PRINTDOT']).map((machineName) => {
          const st = stateByMachine[machineName.toUpperCase()] || { status: 'Idle', speed1PMtrPerHr: 80, speed2PMtrPerHr: 45 };
          const statusMeta = STATUS_META[st.status] || STATUS_META.Idle;
          const StatusIcon = statusMeta.icon;
          const queueList = (board.queuesByMachine?.[machineName] || []).filter(matchesSearch);
          const totalQueueMin = queueList.reduce((sum, j) => sum + (Number(j.estimatedMinutes) || 0), 0);
          const totalQueueMtr = queueList.reduce((sum, j) => sum + (Number(j.pendingMtr) || 0), 0);
          const mToday = board.todayStats?.[machineName.toUpperCase()] || { totalMtr: 0, morningMtr: 0, nightMtr: 0 };

          return (
            <div
              key={machineName}
              className="glass-panel"
              onDragOver={(e) => e.preventDefault()}
              onDrop={() => {
                if (draggedJob && draggedJob.fromMachine !== machineName) {
                  handleMoveToMachine(draggedJob.job, machineName);
                }
                setDraggedJob(null);
              }}
              style={{
                padding: '0.95rem',
                borderRadius: '14px',
                border: `1.5px solid ${statusMeta.border}`,
                display: 'flex',
                flexDirection: 'column',
                gap: '0.75rem',
              }}
            >
              {/* Machine Header */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.5rem' }}>
                <div>
                  <div style={{ fontWeight: 900, fontSize: '1rem', color: '#f8fafc', display: 'flex', alignItems: 'center', gap: 6 }}>
                    <Printer size={17} color={statusMeta.color} /> {machineName}
                  </div>
                  <div style={{ fontSize: '0.71rem', color: '#94a3b8', marginTop: 2 }}>
                    Today: <strong style={{ color: '#38bdf8' }}>{Number(mToday.totalMtr || 0).toFixed(0)} m</strong> • Queue: <strong>{totalQueueMtr.toFixed(0)} m</strong> (~{formatDuration(totalQueueMin)})
                  </div>
                </div>
                <span style={{ padding: '3px 9px', borderRadius: '999px', background: statusMeta.bg, color: statusMeta.color, border: `1px solid ${statusMeta.border}`, fontSize: '0.7rem', fontWeight: 800, display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                  <StatusIcon size={12} /> {st.status || 'Idle'}
                </span>
              </div>

              {/* Quick Status Switcher + Speed Editor */}
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center' }}>
                {Object.keys(STATUS_META).map((stName) => (
                  <button
                    key={stName}
                    type="button"
                    disabled={saving}
                    onClick={() => handleStatusChange(machineName, stName)}
                    style={{
                      padding: '3px 8px',
                      borderRadius: '7px',
                      fontSize: '0.69rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      border: st.status === stName ? `1px solid ${STATUS_META[stName].color}` : '1px solid rgba(148,163,184,0.22)',
                      background: st.status === stName ? STATUS_META[stName].bg : 'transparent',
                      color: st.status === stName ? STATUS_META[stName].color : '#94a3b8',
                    }}
                  >
                    {stName}
                  </button>
                ))}
                <button
                  type="button"
                  onClick={() => {
                    if (editingSpeedFor === machineName) {
                      setEditingSpeedFor(null);
                    } else {
                      setSpeedDraft({ speed1P: st.speed1PMtrPerHr || 80, speed2P: st.speed2PMtrPerHr || 45 });
                      setEditingSpeedFor(machineName);
                    }
                  }}
                  style={{ marginLeft: 'auto', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 3, fontSize: '0.7rem' }}
                  title="Edit 1P/2P speed for ETA"
                >
                  <SlidersHorizontal size={12} /> {st.speed1PMtrPerHr || 80}/{st.speed2PMtrPerHr || 45} m/h
                </button>
              </div>

              {editingSpeedFor === machineName && (
                <div style={{ display: 'flex', gap: '0.45rem', alignItems: 'center', background: 'rgba(15,23,42,0.7)', padding: '0.5rem', borderRadius: '8px' }}>
                  <label style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
                    1P m/hr
                    <input
                      type="number"
                      min="1"
                      value={speedDraft.speed1P}
                      onChange={(e) => setSpeedDraft((p) => ({ ...p, speed1P: e.target.value }))}
                      style={{ width: 64, marginLeft: 4, padding: '2px 5px', fontSize: '0.76rem' }}
                    />
                  </label>
                  <label style={{ fontSize: '0.7rem', color: '#cbd5e1' }}>
                    2P m/hr
                    <input
                      type="number"
                      min="1"
                      value={speedDraft.speed2P}
                      onChange={(e) => setSpeedDraft((p) => ({ ...p, speed2P: e.target.value }))}
                      style={{ width: 64, marginLeft: 4, padding: '2px 5px', fontSize: '0.76rem' }}
                    />
                  </label>
                  <button
                    type="button"
                    onClick={() => handleSaveSpeed(machineName)}
                    style={{ marginLeft: 'auto', padding: '4px 10px', borderRadius: '6px', border: 'none', background: '#2563eb', color: '#fff', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                  >
                    Save
                  </button>
                </div>
              )}

              {st.status === 'Running' && st.activeJobNo && (
                <div style={{ padding: '0.5rem 0.65rem', borderRadius: '8px', background: 'rgba(34,197,94,0.1)', border: '1px solid rgba(34,197,94,0.35)', fontSize: '0.75rem', color: '#bbf7d0' }}>
                  Active Job: <strong>#{st.activeJobNo}</strong> {st.activeParty ? `(${st.activeParty})` : ''}
                </div>
              )}

              {/* Queue List */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', maxHeight: '460px', overflowY: 'auto' }}>
                {queueList.length === 0 ? (
                  <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.76rem', color: '#64748b', border: '1px dashed rgba(148,163,184,0.22)', borderRadius: '10px' }}>
                    Drop or assign pending Job Cards here
                  </div>
                ) : (
                  queueList.map((job, idx) => renderJobCard(job, idx, machineName, queueList.length))
                )}
              </div>
            </div>
          );
        })}

        {/* Unassigned Pending Jobs Column */}
        <div
          className="glass-panel"
          onDragOver={(e) => e.preventDefault()}
          onDrop={() => {
            if (draggedJob && draggedJob.fromMachine) {
              handleMoveToMachine(draggedJob.job, '');
            }
            setDraggedJob(null);
          }}
          style={{
            padding: '0.95rem',
            borderRadius: '14px',
            border: '1.5px solid rgba(148,163,184,0.28)',
            display: 'flex',
            flexDirection: 'column',
            gap: '0.75rem',
          }}
        >
          <div>
            <div style={{ fontWeight: 900, fontSize: '0.95rem', color: '#f8fafc' }}>
              Unassigned Pending Jobs ({unassignedFiltered.length})
            </div>
            <div style={{ fontSize: '0.71rem', color: '#94a3b8', marginTop: 2 }}>
              Tap a machine button or drag onto GRANDO / PRINTDOT to schedule.
            </div>
          </div>

          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', maxHeight: '520px', overflowY: 'auto' }}>
            {unassignedFiltered.length === 0 ? (
              <div style={{ padding: '1rem', textAlign: 'center', fontSize: '0.76rem', color: '#64748b', border: '1px dashed rgba(148,163,184,0.22)', borderRadius: '10px' }}>
                No unassigned pending Job Cards
              </div>
            ) : (
              unassignedFiltered.map((job, idx) => renderJobCard(job, idx, '', unassignedFiltered.length))
            )}
          </div>
        </div>
      </div>
    </div>
  );
}

export default LiveMachineQueueBoard;
