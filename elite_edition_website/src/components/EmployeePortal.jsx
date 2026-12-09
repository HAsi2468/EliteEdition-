import React, { useState, useEffect, useCallback } from 'react';
import { api } from '../services/api';
import EmployeeOnboardingForm from './EmployeeOnboardingForm';
import { triggerPushNotification } from './NotificationToast';
import {
  CheckCircle2,
  Clock,
  AlertCircle,
  KeyRound,
  LogOut,
  X,
  UserCheck,
  ShieldAlert,
  RotateCw
} from 'lucide-react';

const STATUS_BADGES = {
  pending_submission: {
    label: 'Profile Incomplete — Fill & Submit Below',
    bg: 'rgba(245, 158, 11, 0.16)',
    border: 'rgba(245, 158, 11, 0.4)',
    color: '#fcd34d',
    icon: AlertCircle,
  },
  submitted: {
    label: 'Submitted — Waiting for Admin Verification',
    bg: 'rgba(56, 189, 248, 0.16)',
    border: 'rgba(56, 189, 248, 0.4)',
    color: '#7dd3fc',
    icon: Clock,
  },
  approved: {
    label: 'Verified & Approved by Admin',
    bg: 'rgba(16, 185, 129, 0.16)',
    border: 'rgba(16, 185, 129, 0.4)',
    color: '#6ee7b7',
    icon: CheckCircle2,
  },
  rejected: {
    label: 'Changes Requested by Admin',
    bg: 'rgba(239, 68, 68, 0.16)',
    border: 'rgba(239, 68, 68, 0.4)',
    color: '#fca5a5',
    icon: ShieldAlert,
  },
};

export default function EmployeePortal({
  currentUser,
  onLogout,
  embedded = false,
  onClose,
  onStatusUpdated,
}) {
  const [loading, setLoading] = useState(true);
  const [employee, setEmployee] = useState(null);
  const [userSeed, setUserSeed] = useState(null);
  const [positions, setPositions] = useState([]);
  const [showPinBox, setShowPinBox] = useState(false);
  const [currentPin, setCurrentPin] = useState('');
  const [newPin, setNewPin] = useState('');
  const [pinLoading, setPinLoading] = useState(false);
  const [pinMessage, setPinMessage] = useState('');
  const [pinError, setPinError] = useState('');

  const loadData = useCallback(async () => {
    setLoading(true);
    try {
      const [meRes, posRes] = await Promise.all([
        api.getMyEmployeeOnboarding(),
        api.getPositions(false),
      ]);
      setEmployee(meRes?.employee || null);
      setUserSeed(meRes?.userSeed || null);
      setPositions(Array.isArray(posRes?.data) ? posRes.data : []);
      if (meRes?.employee && onStatusUpdated) {
        onStatusUpdated(meRes.employee);
      }
    } catch (err) {
      triggerPushNotification('Onboarding Error', err.message || 'Failed to load profile.', 'error');
    } finally {
      setLoading(false);
    }
  }, [onStatusUpdated]);

  useEffect(() => {
    loadData();
  }, [loadData]);

  const handleSaved = async (savedEmp, actionType) => {
    setEmployee(savedEmp);
    setUserSeed(null);
    if (onStatusUpdated) onStatusUpdated(savedEmp);
    triggerPushNotification(
      actionType === 'submit' ? 'Profile Submitted' : 'Draft Saved',
      actionType === 'submit'
        ? 'Your details have been submitted to Admin for approval.'
        : 'Your onboarding draft has been saved.',
      'success'
    );
  };

  const handleChangePin = async (e) => {
    e.preventDefault();
    setPinError('');
    setPinMessage('');
    if (!/^\d{4,8}$/.test(newPin.trim())) {
      setPinError('New PIN must be 4 to 8 digits.');
      return;
    }
    setPinLoading(true);
    try {
      await api.changeMyEmployeePin(currentPin.trim(), newPin.trim());
      setPinMessage('PIN updated successfully!');
      setCurrentPin('');
      setNewPin('');
      await loadData();
    } catch (err) {
      setPinError(err.message || 'Failed to change PIN.');
    } finally {
      setPinLoading(false);
    }
  };

  const statusKey = employee?.onboardingStatus || 'pending_submission';
  const badge = STATUS_BADGES[statusKey] || STATUS_BADGES.pending_submission;
  const BadgeIcon = badge.icon;
  const mustChangePin = Boolean(employee?.mustChangePin ?? currentUser?.mustChangePin);

  return (
    <div style={{
      minHeight: embedded ? 'auto' : '100vh',
      background: embedded
        ? 'transparent'
        : 'radial-gradient(circle at 15% 15%, rgba(37, 99, 235, 0.18) 0%, #090f1d 55%), linear-gradient(135deg, #090f1d 0%, #0f172a 100%)',
      color: '#f8fafc',
      padding: embedded ? '0.25rem' : '1rem',
    }}>
      <div style={{ maxWidth: '940px', margin: '0 auto' }}>
        {/* Header Bar */}
        <div style={{
          display: 'flex',
          flexWrap: 'wrap',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '0.75rem',
          padding: '0.9rem 1.1rem',
          borderRadius: '14px',
          background: 'rgba(15, 23, 42, 0.85)',
          border: '1px solid rgba(148, 163, 184, 0.2)',
          marginBottom: '0.9rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
            <div style={{
              width: 42,
              height: 42,
              borderRadius: '12px',
              background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
            }}>
              <UserCheck size={20} color="#fff" />
            </div>
            <div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flexWrap: 'wrap' }}>
                <h2 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800 }}>
                  Employee Self-Onboarding & Profile
                </h2>
                {(employee?.employeeCode || currentUser?.employeeCode) && (
                  <span style={{
                    fontSize: '0.72rem',
                    fontWeight: 800,
                    padding: '0.15rem 0.55rem',
                    borderRadius: '999px',
                    background: 'rgba(59, 130, 246, 0.2)',
                    color: '#93c5fd',
                    border: '1px solid rgba(59, 130, 246, 0.35)',
                  }}>
                    {employee?.employeeCode || currentUser?.employeeCode}
                  </span>
                )}
              </div>
              <p style={{ margin: '2px 0 0 0', fontSize: '0.78rem', color: '#94a3b8' }}>
                {employee?.name || currentUser?.name || 'Fill your personal, bank, reference, experience & document details'}
              </p>
            </div>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {employee && (
              <button
                type="button"
                onClick={() => setShowPinBox((v) => !v)}
                style={{
                  padding: '0.45rem 0.8rem',
                  borderRadius: '9px',
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  background: 'rgba(30, 41, 59, 0.8)',
                  color: '#e2e8f0',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <KeyRound size={14} />
                <span>{showPinBox ? 'Hide PIN' : 'Change PIN'}</span>
              </button>
            )}

            {embedded && onClose && (
              <button
                type="button"
                onClick={onClose}
                style={{
                  padding: '0.45rem 0.8rem',
                  borderRadius: '9px',
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  background: 'rgba(30, 41, 59, 0.8)',
                  color: '#e2e8f0',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <X size={14} />
                <span>Close</span>
              </button>
            )}

            {!embedded && onLogout && (
              <button
                type="button"
                onClick={onLogout}
                style={{
                  padding: '0.45rem 0.85rem',
                  borderRadius: '9px',
                  border: '1px solid rgba(239, 68, 68, 0.35)',
                  background: 'rgba(239, 68, 68, 0.15)',
                  color: '#fca5a5',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <LogOut size={14} />
                <span>Sign Out</span>
              </button>
            )}
          </div>
        </div>

        {/* Status Banner */}
        <div style={{
          padding: '0.78rem 1rem',
          borderRadius: '12px',
          background: badge.bg,
          border: `1px solid ${badge.border}`,
          color: badge.color,
          marginBottom: '0.9rem',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.25rem',
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem', fontWeight: 800, fontSize: '0.86rem' }}>
            <BadgeIcon size={17} />
            <span>{badge.label}</span>
            {employee && (
              <span style={{ marginLeft: 'auto', fontSize: '0.78rem', opacity: 0.9 }}>
                Completion: {employee.profileCompletion || 0}%
              </span>
            )}
          </div>
          {statusKey === 'rejected' && employee?.reviewNote && (
            <div style={{ fontSize: '0.8rem', color: '#fee2e2', paddingLeft: '1.65rem' }}>
              Admin Note: {employee.reviewNote}
            </div>
          )}
        </div>

        {/* First-time Default PIN Warning / Change PIN Box */}
        {(mustChangePin || showPinBox) && employee && (
          <form
            onSubmit={handleChangePin}
            style={{
              padding: '0.85rem 1rem',
              borderRadius: '12px',
              background: 'rgba(30, 41, 59, 0.72)',
              border: `1px solid ${mustChangePin ? 'rgba(245, 158, 11, 0.45)' : 'rgba(148, 163, 184, 0.24)'}`,
              marginBottom: '0.9rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontSize: '0.84rem', fontWeight: 700, color: mustChangePin ? '#fcd34d' : '#e2e8f0' }}>
              <KeyRound size={16} />
              <span>
                {mustChangePin
                  ? 'Security Tip: Please replace your temporary default PIN with your own 4–8 digit PIN.'
                  : 'Update Your Login PIN'}
              </span>
            </div>

            {pinError && <div style={{ fontSize: '0.78rem', color: '#fca5a5' }}>{pinError}</div>}
            {pinMessage && <div style={{ fontSize: '0.78rem', color: '#6ee7b7' }}>{pinMessage}</div>}

            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.55rem', alignItems: 'center' }}>
              {!mustChangePin && (
                <input
                  type="password"
                  inputMode="numeric"
                  maxLength={8}
                  placeholder="Current PIN"
                  value={currentPin}
                  onChange={(e) => setCurrentPin(e.target.value.replace(/\D/g, ''))}
                  style={{
                    padding: '0.48rem 0.7rem',
                    borderRadius: '8px',
                    border: '1px solid rgba(148, 163, 184, 0.28)',
                    background: '#0f172a',
                    color: '#fff',
                    width: 150,
                  }}
                />
              )}
              <input
                type="password"
                inputMode="numeric"
                maxLength={8}
                placeholder="New 4–8 digit PIN"
                value={newPin}
                onChange={(e) => setNewPin(e.target.value.replace(/\D/g, ''))}
                style={{
                  padding: '0.48rem 0.7rem',
                  borderRadius: '8px',
                  border: '1px solid rgba(148, 163, 184, 0.28)',
                  background: '#0f172a',
                  color: '#fff',
                  width: 175,
                }}
              />
              <button
                type="submit"
                disabled={pinLoading}
                className="btn-primary"
                style={{ padding: '0.48rem 0.95rem', borderRadius: '8px', fontSize: '0.8rem' }}
              >
                {pinLoading ? 'Updating...' : 'Save New PIN'}
              </button>
            </div>
          </form>
        )}

        {loading ? (
          <div style={{ padding: '2.5rem', textAlign: 'center', color: '#94a3b8' }}>
            <RotateCw size={26} className="spin-loader" />
            <p style={{ marginTop: '0.6rem' }}>Loading your onboarding profile...</p>
          </div>
        ) : (
          <EmployeeOnboardingForm
            mode="self"
            initialData={employee}
            userSeed={userSeed}
            positions={positions}
            onSaved={handleSaved}
          />
        )}
      </div>
    </div>
  );
}
