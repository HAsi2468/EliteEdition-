import React, { Suspense } from 'react';
import { RefreshCw } from 'lucide-react';
import { api } from '../../api';
import Login from '../Login';
import SystemMaintenanceLockScreen from '../SystemMaintenanceLockScreen';

const LoadingFallback = ({ background = '#f0f4f8', color = '#2563eb' }) => (
  <div style={{ minHeight: '100vh', background, display: 'flex', alignItems: 'center', justifyContent: 'center', color }}>
    <RefreshCw size={32} className="spin-loader" />
  </div>
);

/**
 * AuthGateShell
 * Renders system maintenance lock screen, staff/client logins, or role-isolated
 * Client/Employee portals cleanly before entering the full ERP workspace shell.
 */
export function AuthGateShell({
  isSystemLocked,
  isSuperOrAdmin,
  systemLockData,
  setCurrentUser,
  setIsAuthenticated,
  isAuthenticated,
  isClientPortalMode,
  setIsClientPortalMode,
  handleLoginSuccess,
  handleLogout,
  currentUser,
  ClientLogin,
  ClientPortal,
  EmployeePortal,
}) {
  if (isSystemLocked && !isSuperOrAdmin) {
    return (
      <SystemMaintenanceLockScreen
        lockData={systemLockData}
        onAdminAuthSuccess={(adminUser) => {
          setCurrentUser(adminUser);
          setIsAuthenticated(true);
        }}
      />
    );
  }

  if (!isAuthenticated) {
    if (isClientPortalMode) {
      return (
        <Suspense fallback={<LoadingFallback />}>
          <ClientLogin
            onLoginSuccess={handleLoginSuccess}
            onSwitchToStaff={() => {
              if (window.location.hash.includes('client')) {
                window.location.hash = '';
              }
              setIsClientPortalMode(false);
            }}
          />
        </Suspense>
      );
    }
    return (
      <Login
        onLoginSuccess={handleLoginSuccess}
        onSwitchToClient={() => {
          window.location.hash = '#client-login';
          setIsClientPortalMode(true);
        }}
      />
    );
  }

  if (api.isClientUser() || currentUser?.isClient || currentUser?.role === 'Client') {
    const activeClient = (currentUser && (currentUser._id || currentUser.companyName || currentUser.companyCode))
      ? currentUser
      : api.getClientData();
    return (
      <Suspense fallback={<LoadingFallback />}>
        <ClientPortal client={activeClient} onLogout={handleLogout} />
      </Suspense>
    );
  }

  if (currentUser?.isEmployee || currentUser?.role === 'employee') {
    return (
      <Suspense fallback={<LoadingFallback background="#090f1d" color="#38bdf8" />}>
        <EmployeePortal currentUser={currentUser} onLogout={handleLogout} />
      </Suspense>
    );
  }

  return null;
}

export default AuthGateShell;
