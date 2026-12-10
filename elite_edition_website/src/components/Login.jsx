import React, { useState, useEffect } from 'react';
import { Eye, EyeOff, AlertCircle } from 'lucide-react';
import { api, fetchCsrfToken } from '../services/api';

export default function Login({ onLoginSuccess, onSwitchToClient }) {
  const [loginMode, setLoginMode] = useState(() => {
    try {
      const hash = (window.location.hash || '').toLowerCase();
      return hash.includes('staff-onboarding') ? 'employee' : 'email';
    } catch {
      return 'email';
    }
  });
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [contactNumber, setContactNumber] = useState(() => {
    try {
      const hash = window.location.hash || '';
      const qIdx = hash.indexOf('?');
      const params = new URLSearchParams(qIdx >= 0 ? hash.slice(qIdx) : window.location.search);
      return params.get('mobile') || '';
    } catch {
      return '';
    }
  });
  const [pin, setPin] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  useEffect(() => {
    fetchCsrfToken().catch(() => {});
  }, []);

  const handleSubmit = async (e) => {
    e.preventDefault();
    setError('');

    if (loginMode === 'employee') {
      if (!contactNumber.trim() || !pin.trim()) {
        setError('Please enter your primary mobile number and PIN.');
        return;
      }
      setLoading(true);
      try {
        await api.employeeLogin(contactNumber.trim(), pin.trim());
        onLoginSuccess();
      } catch (err) {
        setError(err.message || 'Invalid mobile number or PIN.');
      } finally {
        setLoading(false);
      }
      return;
    }

    if (!email || !password) {
      setError('Please enter both email and password.');
      return;
    }

    setLoading(true);
    try {
      await api.login(email, password);
      onLoginSuccess();
    } catch (err) {
      setError(err.message || 'Login failed. Please verify credentials.');
    } finally {
      setLoading(false);
    }
  };

  return (
    <main style={styles.container}>
      <div style={styles.card}>
        <div style={styles.header}>
          <div style={styles.logoCapsule} className="glass-logo-badge">
            <img
              src="/Logo.png"
              alt="Elite Edition"
              style={styles.logo}
              onError={(e) => {
                e.currentTarget.style.display = 'none';
              }}
            />
          </div>
          <h1 style={styles.title}>Elite Edition</h1>
        </div>

        {/* Mode Switcher: ERP Email vs Staff Mobile + PIN */}
        <div
          role="tablist"
          aria-label="Sign in method"
          style={{
            display: 'grid',
            gridTemplateColumns: '1fr 1fr',
            gap: '0.4rem',
            padding: '0.28rem',
            borderRadius: '10px',
            background: 'rgba(15, 23, 42, 0.72)',
            border: '1px solid rgba(148, 163, 184, 0.2)',
            marginBottom: '1rem',
          }}
        >
          <button
            type="button"
            role="tab"
            aria-selected={loginMode === 'email'}
            onClick={() => { setLoginMode('email'); setError(''); }}
            style={{
              padding: '0.46rem 0.6rem',
              borderRadius: '8px',
              border: 'none',
              background: loginMode === 'email' ? '#2563eb' : 'transparent',
              color: loginMode === 'email' ? '#ffffff' : '#cbd5e1',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            ERP Email Login
          </button>
          <button
            type="button"
            role="tab"
            aria-selected={loginMode === 'employee'}
            onClick={() => { setLoginMode('employee'); setError(''); }}
            style={{
              padding: '0.46rem 0.6rem',
              borderRadius: '8px',
              border: 'none',
              background: loginMode === 'employee' ? '#2563eb' : 'transparent',
              color: loginMode === 'employee' ? '#ffffff' : '#cbd5e1',
              fontSize: '0.78rem',
              fontWeight: 700,
              cursor: 'pointer',
            }}
          >
            Staff Mobile + PIN
          </button>
        </div>

        {error && (
          <div role="alert" aria-live="assertive" style={{ ...styles.error, display: 'flex', alignItems: 'center', gap: '8px' }}>
            <AlertCircle size={16} aria-hidden="true" style={{ flexShrink: 0 }} />
            <span>{error}</span>
          </div>
        )}

        <form onSubmit={handleSubmit} noValidate style={styles.form}>
          {loginMode === 'employee' ? (
            <>
              <div style={styles.inputGroup}>
                <label htmlFor="employee-login-mobile" style={styles.label}>Primary Mobile Number</label>
                <input
                  id="employee-login-mobile"
                  name="contactNumber"
                  type="tel"
                  inputMode="numeric"
                  autoComplete="tel-national"
                  value={contactNumber}
                  onChange={(e) => setContactNumber(e.target.value)}
                  placeholder="10-digit mobile number"
                  style={styles.input}
                  required
                />
              </div>

              <div style={styles.inputGroup}>
                <label htmlFor="employee-login-pin" style={styles.label}>Login PIN</label>
                <div style={styles.passwordWrap}>
                  <input
                    id="employee-login-pin"
                    name="pin"
                    type={showPassword ? 'text' : 'password'}
                    inputMode="numeric"
                    autoComplete="one-time-code"
                    maxLength={8}
                    value={pin}
                    onChange={(e) => setPin(e.target.value.replace(/\D/g, ''))}
                    placeholder="Enter 4–8 digit PIN"
                    style={{ ...styles.input, paddingRight: '78px' }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide PIN' : 'Show PIN'}
                    aria-pressed={showPassword}
                    style={styles.toggleBtn}
                  >
                    {showPassword ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                    <span>{showPassword ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
                <span style={{ fontSize: '0.72rem', color: '#cbd5e1', marginTop: '0.2rem' }}>
                  First time onboarding? Try the last 4 digits of your mobile number.
                </span>
              </div>
            </>
          ) : (
            <>
              <div style={styles.inputGroup}>
                <label htmlFor="erp-login-email" style={styles.label}>Email</label>
                <input
                  id="erp-login-email"
                  name="email"
                  type="email"
                  autoComplete="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="name@company.com"
                  style={styles.input}
                  required
                />
              </div>

              <div style={styles.inputGroup}>
                <label htmlFor="erp-login-password" style={styles.label}>Password</label>
                <div style={styles.passwordWrap}>
                  <input
                    id="erp-login-password"
                    name="password"
                    type={showPassword ? 'text' : 'password'}
                    autoComplete="current-password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    style={{ ...styles.input, paddingRight: '78px' }}
                    required
                  />
                  <button
                    type="button"
                    onClick={() => setShowPassword(!showPassword)}
                    aria-label={showPassword ? 'Hide password' : 'Show password'}
                    aria-pressed={showPassword}
                    style={styles.toggleBtn}
                  >
                    {showPassword ? <EyeOff size={14} aria-hidden="true" /> : <Eye size={14} aria-hidden="true" />}
                    <span>{showPassword ? 'Hide' : 'Show'}</span>
                  </button>
                </div>
              </div>
            </>
          )}

          <button
            type="submit"
            className="btn-primary"
            disabled={loading}
            style={styles.submitBtn}
          >
            {loading ? 'Signing in...' : (loginMode === 'employee' ? 'Sign In with PIN' : 'Sign In')}
          </button>
        </form>

        <div style={styles.footer}>
          <button
            type="button"
            className="btn-secondary"
            onClick={onSwitchToClient || (() => { window.location.hash = '#client-login'; })}
            style={styles.switchBtn}
          >
            Client Login
          </button>
        </div>
      </div>
    </main>
  );
}

const styles = {
  container: {
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    minHeight: '100vh',
    padding: '16px',
    background: 'radial-gradient(circle at 20% 20%, rgba(37, 99, 235, 0.22) 0%, rgba(9, 15, 29, 0.98) 48%), linear-gradient(135deg, #090f1d 0%, #0d1527 100%)',
  },
  card: {
    width: '100%',
    maxWidth: '400px',
    padding: '32px 26px',
    backgroundColor: 'rgba(15, 23, 42, 0.82)',
    backdropFilter: 'blur(24px) saturate(180%)',
    WebkitBackdropFilter: 'blur(24px) saturate(180%)',
    border: '1px solid rgba(56, 189, 248, 0.28)',
    borderRadius: '16px',
    boxShadow: '0 20px 50px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.16)',
  },
  header: {
    textAlign: 'center',
    marginBottom: '24px',
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    gap: '12px',
  },
  logoCapsule: {
    height: '54px',
    padding: '8px 20px',
    borderRadius: '14px',
    background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.9) 0%, rgba(11, 17, 32, 0.96) 100%)',
    border: '1px solid rgba(56, 189, 248, 0.45)',
    boxShadow: '0 6px 20px rgba(0, 0, 0, 0.4), 0 0 18px rgba(56, 189, 248, 0.28), inset 0 1px 0 rgba(255, 255, 255, 0.28)',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  logo: {
    height: '34px',
    width: 'auto',
    display: 'block',
    filter: 'drop-shadow(0 2px 8px rgba(251, 191, 36, 0.38)) brightness(1.12)',
  },
  title: {
    fontSize: '1.2rem',
    fontWeight: '800',
    color: '#ffffff',
    margin: 0,
    letterSpacing: '-0.01em',
  },
  form: {
    display: 'flex',
    flexDirection: 'column',
    gap: '16px',
  },
  inputGroup: {
    display: 'flex',
    flexDirection: 'column',
    gap: '4px',
  },
  labelRow: {
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  label: {
    fontSize: '0.75rem',
    fontWeight: '700',
    color: '#cbd5e1',
    marginBottom: '4px',
    textTransform: 'uppercase',
    letterSpacing: '0.04em',
  },
  passwordWrap: {
    position: 'relative',
    display: 'flex',
    alignItems: 'center',
  },
  toggleBtn: {
    position: 'absolute',
    right: '4px',
    top: '50%',
    transform: 'translateY(-50%)',
    background: 'none',
    border: 'none',
    color: '#38bdf8',
    fontSize: '0.75rem',
    fontWeight: '700',
    cursor: 'pointer',
    padding: '0 10px',
    minHeight: '44px',
    minWidth: '44px',
    display: 'inline-flex',
    alignItems: 'center',
    justifyContent: 'center',
    gap: '4px',
    borderRadius: '8px',
  },
  input: {
    width: '100%',
    minHeight: '44px',
    padding: '10px 12px',
    borderRadius: '10px',
    border: '1px solid rgba(255, 255, 255, 0.16)',
    fontSize: '0.88rem',
    color: '#ffffff',
    backgroundColor: 'rgba(11, 17, 32, 0.85)',
    boxSizing: 'border-box',
  },
  submitBtn: {
    width: '100%',
    minHeight: '44px',
    marginTop: '8px',
    fontSize: '0.9rem',
    fontWeight: '700',
    borderRadius: '10px',
  },
  error: {
    backgroundColor: 'rgba(239, 68, 68, 0.16)',
    border: '1px solid rgba(239, 68, 68, 0.42)',
    borderRadius: '10px',
    padding: '8px 12px',
    color: '#fca5a5',
    fontSize: '0.78rem',
    fontWeight: '600',
    marginBottom: '16px',
  },
  footer: {
    marginTop: '24px',
    paddingTop: '16px',
    borderTop: '1px solid rgba(255, 255, 255, 0.12)',
    textAlign: 'center',
  },
  switchBtn: {
    width: '100%',
    minHeight: '44px',
    fontSize: '0.875rem',
    borderRadius: '10px',
  },
};
