import React, { useState } from 'react';
import { Shield, Lock, Clock, Users, X, Check } from 'lucide-react';
import api from '../../services/api';

const SLOW_MODE_OPTIONS = [
  { label: 'Off', value: 0 },
  { label: '10 sec', value: 10 },
  { label: '30 sec', value: 30 },
  { label: '1 min', value: 60 },
  { label: '5 min', value: 300 },
];

/**
 * Group Admin Restriction & Permissions Modal
 * Controls: Only Admins Can Send, Only Admins Edit Settings, Slow-Mode Cooldown,
 * Approve New Members, and Promote/Demote Group Admins.
 */
export function GroupPermissionsModal({ group, onUpdated, onClose }) {
  const [onlyAdminsCanSend, setOnlyAdminsCanSend] = useState(Boolean(group?.onlyAdminsCanSend));
  const [onlyAdminsEditSettings, setOnlyAdminsEditSettings] = useState(Boolean(group?.onlyAdminsEditSettings));
  const [slowModeSec, setSlowModeSec] = useState(Number(group?.slowModeSec || 0));
  const [requireJoinApproval, setRequireJoinApproval] = useState(Boolean(group?.requireJoinApproval));
  const [groupAdmins, setGroupAdmins] = useState(() =>
    (group?.groupAdmins || []).map((id) => String(id?._id || id))
  );
  const [saving, setSaving] = useState(false);

  const toggleMemberAdmin = (uid) => {
    const idStr = String(uid);
    setGroupAdmins((prev) => (prev.includes(idStr) ? prev.filter((x) => x !== idStr) : [...prev, idStr]));
  };

  const handleSave = async () => {
    setSaving(true);
    try {
      const [resUpdate] = await Promise.all([
        api.updateCommunicationGroup(group._id, {
          onlyAdminsCanSend,
          onlyAdminsEditSettings,
          slowModeSec,
          groupAdmins,
        }),
        requireJoinApproval !== Boolean(group?.requireJoinApproval)
          ? api.updateGroupInviteSettings(group._id, requireJoinApproval).catch(() => null)
          : Promise.resolve(null),
      ]);
      if (onUpdated) {
        onUpdated(resUpdate?.data || {
          ...group,
          onlyAdminsCanSend,
          onlyAdminsEditSettings,
          slowModeSec,
          requireJoinApproval,
          groupAdmins,
        });
      }
      onClose();
    } catch (err) {
      alert(err?.message || 'Only group admins can update group permissions.');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10002,
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '490px',
          maxHeight: '88vh',
          overflowY: 'auto',
          background: '#0f172a',
          border: '1px solid rgba(148,163,184,0.22)',
          borderRadius: '16px',
          padding: '1.2rem',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.85rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Shield size={17} color="#38bdf8" /> Group Permissions — {group?.name}
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {/* Toggle rows */}
        {[
          {
            title: 'Only Admins Can Send Messages',
            desc: 'When enabled, regular members can read messages but only Group Admins can post.',
            val: onlyAdminsCanSend,
            toggle: () => setOnlyAdminsCanSend((v) => !v),
          },
          {
            title: 'Only Admins Can Edit Group Info',
            desc: 'Restricts changing group name, description, and avatar to Group Admins.',
            val: onlyAdminsEditSettings,
            toggle: () => setOnlyAdminsEditSettings((v) => !v),
          },
          {
            title: 'Approve New Participants',
            desc: 'New joiners via invite link wait for admin approval before seeing messages.',
            val: requireJoinApproval,
            toggle: () => setRequireJoinApproval((v) => !v),
          },
        ].map((item) => (
          <div
            key={item.title}
            onClick={item.toggle}
            style={{
              display: 'flex',
              justifyContent: 'space-between',
              alignItems: 'center',
              gap: '0.75rem',
              padding: '0.7rem 0.85rem',
              borderRadius: '11px',
              background: 'rgba(30,41,59,0.55)',
              border: '1px solid rgba(148,163,184,0.16)',
              cursor: 'pointer',
            }}
          >
            <div>
              <div style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 5 }}>
                <Lock size={13} color={item.val ? '#22c55e' : '#94a3b8'} /> {item.title}
              </div>
              <div style={{ fontSize: '0.74rem', color: '#94a3b8', marginTop: 2 }}>{item.desc}</div>
            </div>
            <input type="checkbox" checked={item.val} onChange={() => {}} style={{ width: 17, height: 17, accentColor: '#22c55e', cursor: 'pointer' }} />
          </div>
        ))}

        {/* Slow mode */}
        <div style={{ padding: '0.75rem 0.85rem', borderRadius: '11px', background: 'rgba(30,41,59,0.55)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontWeight: 600, fontSize: '0.85rem', display: 'flex', alignItems: 'center', gap: 5, marginBottom: '0.45rem' }}>
            <Clock size={14} color="#f59e0b" /> Slow Mode Cooldown (Non-Admins)
          </div>
          <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
            {SLOW_MODE_OPTIONS.map((opt) => (
              <button
                key={opt.value}
                type="button"
                onClick={() => setSlowModeSec(opt.value)}
                style={{
                  padding: '0.32rem 0.65rem',
                  borderRadius: '8px',
                  border: slowModeSec === opt.value ? '1px solid #f59e0b' : '1px solid rgba(148,163,184,0.22)',
                  background: slowModeSec === opt.value ? 'rgba(245,158,11,0.18)' : 'transparent',
                  color: slowModeSec === opt.value ? '#fbbf24' : '#cbd5e1',
                  fontSize: '0.76rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                {opt.label}
              </button>
            ))}
          </div>
        </div>

        {/* Group Admins selector */}
        <div style={{ padding: '0.75rem 0.85rem', borderRadius: '11px', background: 'rgba(30,41,59,0.55)', border: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ fontWeight: 600, fontSize: '0.84rem', display: 'flex', alignItems: 'center', gap: 5, marginBottom: '0.45rem' }}>
            <Users size={14} color="#38bdf8" /> Group Admins ({groupAdmins.length})
          </div>
          <div style={{ maxHeight: '150px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
            {(group?.members || []).map((m) => {
              const uid = String(m?._id || m);
              const name = m?.name || m?.username || 'Member';
              const isAdmin = groupAdmins.includes(uid) || (group?.createdBy && String(group.createdBy) === uid);
              return (
                <label
                  key={uid}
                  style={{
                    display: 'flex',
                    justifyContent: 'space-between',
                    alignItems: 'center',
                    fontSize: '0.8rem',
                    padding: '0.25rem 0.35rem',
                    borderRadius: '6px',
                    cursor: 'pointer',
                  }}
                >
                  <span>{name}</span>
                  <input type="checkbox" checked={isAdmin} onChange={() => toggleMemberAdmin(uid)} style={{ accentColor: '#38bdf8' }} />
                </label>
              );
            })}
          </div>
        </div>

        <button
          type="button"
          disabled={saving}
          onClick={handleSave}
          style={{
            width: '100%',
            padding: '0.62rem',
            borderRadius: '10px',
            border: 'none',
            background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.86rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Check size={15} /> {saving ? 'Saving Permissions...' : 'Save Group Permissions'}
        </button>
      </div>
    </div>
  );
}

export default GroupPermissionsModal;
