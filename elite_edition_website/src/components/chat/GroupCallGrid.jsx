import React, { useEffect, useRef, useState } from 'react';
import { UserPlus, PhoneIncoming, PhoneOff, Check, MicOff, User, X } from 'lucide-react';

function RemotePeerTile({ participant, isVideoCall }) {
  const videoRef = useRef(null);

  useEffect(() => {
    if (videoRef.current && participant?.stream) {
      videoRef.current.srcObject = participant.stream;
    }
  }, [participant?.stream]);

  return (
    <div
      style={{
        position: 'relative',
        borderRadius: '12px',
        overflow: 'hidden',
        background: '#1e293b',
        border: '1px solid rgba(148,163,184,0.25)',
        minHeight: '130px',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
      }}
    >
      {participant?.stream && isVideoCall ? (
        <video ref={videoRef} autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: 6, color: '#cbd5e1' }}>
          <div style={{ width: 46, height: 46, borderRadius: '50%', background: 'linear-gradient(135deg, #2563eb, #0284c7)', display: 'flex', alignItems: 'center', justifyContent: 'center', fontWeight: 700, color: '#fff' }}>
            {(participant?.name || 'U').charAt(0).toUpperCase()}
          </div>
          <span style={{ fontSize: '0.8rem', fontWeight: 600 }}>{participant?.name || 'Participant'}</span>
          {participant?.stream && <audio ref={videoRef} autoPlay style={{ display: 'none' }} />}
        </div>
      )}
      <div
        style={{
          position: 'absolute',
          bottom: 6,
          left: 8,
          background: 'rgba(2,6,23,0.72)',
          color: '#f8fafc',
          padding: '2px 8px',
          borderRadius: '999px',
          fontSize: '0.72rem',
          fontWeight: 600,
          display: 'inline-flex',
          alignItems: 'center',
          gap: 4,
        }}
      >
        <User size={11} /> {participant?.name || 'Staff'}
        {participant?.muted && <MicOff size={11} color="#f87171" />}
      </div>
    </div>
  );
}

/**
 * Multi-Participant WebRTC Group Call Tile Grid & Add-Person Drawer
 */
export function GroupCallGrid({ participants = [], isVideoCall = true, staffDirectory = [], onInviteUser }) {
  const [showInvite, setShowInvite] = useState(false);

  const activeIds = new Set(participants.map((p) => String(p.userId)));

  return (
    <div style={{ width: '100%', display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
      <div
        style={{
          display: 'grid',
          gridTemplateColumns: participants.length <= 1 ? '1fr' : 'repeat(auto-fit, minmax(150px, 1fr))',
          gap: '0.5rem',
          width: '100%',
        }}
      >
        {participants.map((p) => (
          <RemotePeerTile key={p.userId} participant={p} isVideoCall={isVideoCall} />
        ))}
      </div>

      {onInviteUser && (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <button
            type="button"
            onClick={() => setShowInvite((v) => !v)}
            style={{
              alignSelf: 'center',
              padding: '0.35rem 0.85rem',
              borderRadius: '999px',
              border: '1px solid rgba(56,189,248,0.4)',
              background: 'rgba(56,189,248,0.16)',
              color: '#38bdf8',
              fontWeight: 700,
              fontSize: '0.76rem',
              cursor: 'pointer',
              display: 'inline-flex',
              alignItems: 'center',
              gap: 5,
            }}
          >
            <UserPlus size={13} /> {showInvite ? 'Close Invite List' : 'Add Person to Call'}
          </button>

          {showInvite && (
            <div style={{ maxHeight: '130px', overflowY: 'auto', background: 'rgba(15,23,42,0.9)', border: '1px solid rgba(148,163,184,0.22)', borderRadius: '10px', padding: '0.45rem' }}>
              {staffDirectory
                .filter((u) => !activeIds.has(String(u._id || u.id)))
                .slice(0, 20)
                .map((u) => {
                  const uid = String(u._id || u.id);
                  return (
                    <div key={uid} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.28rem 0.45rem', fontSize: '0.78rem' }}>
                      <span style={{ color: '#e2e8f0' }}>{u.name || u.username}</span>
                      <button
                        type="button"
                        onClick={() => {
                          onInviteUser(u);
                          setShowInvite(false);
                        }}
                        style={{ padding: '2px 8px', borderRadius: '6px', border: 'none', background: '#16a34a', color: '#fff', fontSize: '0.72rem', fontWeight: 600, cursor: 'pointer' }}
                      >
                        Ring
                      </button>
                    </div>
                  );
                })}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/**
 * Call Waiting Incoming Second Call Banner (Hold & Switch or Decline Busy)
 */
export function CallWaitingBanner({ callWaiting, onHoldAndAccept, onDeclineBusy }) {
  if (!callWaiting) return null;
  return (
    <div
      style={{
        position: 'fixed',
        top: 16,
        right: 16,
        zIndex: 10030,
        background: '#0f172a',
        border: '1px solid #38bdf8',
        borderRadius: '14px',
        padding: '0.75rem 1rem',
        boxShadow: '0 16px 40px rgba(0,0,0,0.55)',
        color: '#f8fafc',
        maxWidth: '340px',
        display: 'flex',
        flexDirection: 'column',
        gap: '0.55rem',
      }}
    >
      <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
        <PhoneIncoming size={17} color="#38bdf8" />
        <div style={{ flex: 1 }}>
          <div style={{ fontWeight: 700, fontSize: '0.84rem' }}>Call Waiting · {callWaiting.callerName}</div>
          <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
            Incoming {callWaiting.callType === 'video' ? 'video' : 'voice'} call while you are on a call
          </div>
        </div>
        <button type="button" onClick={onDeclineBusy} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
          <X size={15} />
        </button>
      </div>
      <div style={{ display: 'flex', gap: '0.45rem' }}>
        <button
          type="button"
          onClick={onHoldAndAccept}
          style={{ flex: 1, padding: '0.42rem', borderRadius: '8px', border: 'none', background: '#16a34a', color: '#fff', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
        >
          <Check size={13} /> End Current & Accept
        </button>
        <button
          type="button"
          onClick={onDeclineBusy}
          style={{ flex: 1, padding: '0.42rem', borderRadius: '8px', border: 'none', background: '#dc2626', color: '#fff', fontWeight: 700, fontSize: '0.76rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center', gap: 4 }}
        >
          <PhoneOff size={13} /> Busy / Decline
        </button>
      </div>
    </div>
  );
}

export default GroupCallGrid;
