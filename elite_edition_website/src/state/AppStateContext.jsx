import React, { createContext, useContext, useState, useEffect, useCallback, useMemo } from 'react';
import { invalidateShortGetCache } from '../api';
import { erpQueryClient } from '../lib/queryClient';

const AppStateContext = createContext(null);

function readStoredUser() {
  if (typeof localStorage === 'undefined') return null;
  try {
    const raw = localStorage.getItem('elite_user');
    return raw ? JSON.parse(raw) : null;
  } catch {
    return null;
  }
}

function readStoredCompany() {
  if (typeof localStorage === 'undefined') return 'digital_print';
  return localStorage.getItem('elite_active_department') || 'digital_print';
}

/**
 * Centralized UI & Session State Provider
 * Unifies active user metadata, selected company entity/department, active hash tab,
 * and cross-module data refresh coordination cleanly outside UI panels.
 */
export function AppStateProvider({ children }) {
  const [user, setUserState] = useState(readStoredUser);
  const [activeCompany, setActiveCompanyState] = useState(readStoredCompany);
  const [activeTab, setActiveTabState] = useState(() =>
    typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : ''
  );

  const setUser = useCallback((nextUser) => {
    setUserState(nextUser || null);
    if (typeof localStorage !== 'undefined') {
      if (nextUser) {
        localStorage.setItem('elite_user', JSON.stringify(nextUser));
      } else {
        localStorage.removeItem('elite_user');
      }
    }
  }, []);

  const setActiveCompany = useCallback((companyId) => {
    const clean = companyId || 'digital_print';
    setActiveCompanyState(clean);
    if (typeof localStorage !== 'undefined') {
      localStorage.setItem('elite_active_department', clean);
    }
    invalidateShortGetCache();
    erpQueryClient.invalidateQueries();
  }, []);

  const navigateToTab = useCallback((tabId) => {
    const clean = String(tabId || '').replace(/^#/, '');
    setActiveTabState(clean);
    if (typeof window !== 'undefined' && clean && window.location.hash !== `#${clean}`) {
      window.location.hash = `#${clean}`;
    }
  }, []);

  const clearSessionState = useCallback(() => {
    setUserState(null);
    invalidateShortGetCache();
    erpQueryClient.clear();
  }, []);

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;

    const handleHashChange = () => {
      setActiveTabState(window.location.hash.replace(/^#/, ''));
    };

    const handleStorage = (e) => {
      if (e.key === 'elite_user') {
        setUserState(readStoredUser());
      } else if (e.key === 'elite_active_department') {
        setActiveCompanyState(readStoredCompany());
        invalidateShortGetCache();
      }
    };

    const handleGlobalRefresh = () => {
      invalidateShortGetCache();
      erpQueryClient.invalidateQueries();
    };

    window.addEventListener('hashchange', handleHashChange);
    window.addEventListener('storage', handleStorage);
    window.addEventListener('elite-data-refresh', handleGlobalRefresh);

    return () => {
      window.removeEventListener('hashchange', handleHashChange);
      window.removeEventListener('storage', handleStorage);
      window.removeEventListener('elite-data-refresh', handleGlobalRefresh);
    };
  }, []);

  const value = useMemo(
    () => ({
      user,
      activeCompany,
      activeTab,
      isAdmin: Boolean(user?.role === 'admin' || user?.isAdmin || user?.isMainAdmin),
      setUser,
      setActiveCompany,
      navigateToTab,
      clearSessionState,
    }),
    [user, activeCompany, activeTab, setUser, setActiveCompany, navigateToTab, clearSessionState]
  );

  return <AppStateContext.Provider value={value}>{children}</AppStateContext.Provider>;
}

/**
 * Returns global ERP UI/session state. Safe to invoke even in isolated component tests.
 */
export function useAppState() {
  const ctx = useContext(AppStateContext);
  if (ctx) return ctx;
  return {
    user: readStoredUser(),
    activeCompany: readStoredCompany(),
    activeTab: typeof window !== 'undefined' ? window.location.hash.replace(/^#/, '') : '',
    isAdmin: false,
    setUser: () => {},
    setActiveCompany: () => {},
    navigateToTab: () => {},
    clearSessionState: () => {},
  };
}
