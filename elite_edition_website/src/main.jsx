import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { QueryClientProvider } from '@tanstack/react-query'
import { erpQueryClient, AppStateProvider, SocketProvider } from './state'
import './styles/tokens.css'
import './index.css'
import App from './App.jsx'
import { RootErrorBoundary } from './components/RootErrorBoundary'
import { HotkeyProvider } from './keyboard-engine'
import { installGlobalDialogInterceptors } from './services/dialogService.js'
import { setupGlobalCrashListeners } from './utils/globalCrashListeners'
import { initERPTelemetry } from './telemetry/deviceTelemetry'
import axios from 'axios'
import './services/telemetryService.ts'
import { ENV, containsLegacyHost } from './config/env'
import { initCrossTabSync } from './utils/crossTabSync'
import { enforceGlobalDDMMYYYYFormat } from './utils/dateUtils'
import './styles/glassmorphicTheme.css'
import './styles/advancedAnimations.css'
import './styles/lightTheme.css'
import './styles/liquidGlassEffects.css'
import './styles/eyeComfortGlass.css'
import './styles/smoothInteractions.css'

// Enforce withCredentials: true globally across all HTTP network clients
axios.defaults.withCredentials = true;
axios.interceptors.request.use((config) => {
  config.withCredentials = true;
  if (typeof document !== 'undefined') {
    const match = document.cookie.match(/(?:^|;\s*)(?:XSRF-TOKEN|csrf_token)=([^;]+)/);
    if (match && match[1]) {
      try {
        config.headers['X-CSRF-Token'] = decodeURIComponent(match[1]);
      } catch (e) {
        config.headers['X-CSRF-Token'] = match[1];
      }
    }
  }
  return config;
});

// Hydrate saved Eye Comfort, Calm Mode & Reading Size immediately at boot (all screens incl. Login & Client Portal)
try {
  const root = document.documentElement;
  root.setAttribute('data-eye-comfort', localStorage.getItem('elite_erp_eye_comfort') || 'off');
  root.setAttribute('data-calm-mode', localStorage.getItem('elite_erp_calm_mode') || 'off');
  root.setAttribute('data-text-density', localStorage.getItem('elite_erp_text_density') || 'comfort');
} catch (_) {}

// Initialize device & hardware telemetry, enterprise dialog, global error and cross-tab sync listeners
initERPTelemetry()
installGlobalDialogInterceptors()
setupGlobalCrashListeners()
initCrossTabSync()
enforceGlobalDDMMYYYYFormat()

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <RootErrorBoundary>
      <QueryClientProvider client={erpQueryClient}>
        <AppStateProvider>
          <SocketProvider>
            <HotkeyProvider>
              <App />
            </HotkeyProvider>
          </SocketProvider>
        </AppStateProvider>
      </QueryClientProvider>
    </RootErrorBoundary>
  </StrictMode>,
)


// Strict Host Verification: Ensure users are never stranded on raw IP address
if (containsLegacyHost(window.location.hostname) || /^(\d{1,3}\.){3}\d{1,3}$/.test(window.location.hostname)) {
  if ('serviceWorker' in navigator) {
    navigator.serviceWorker.getRegistrations().then((registrations) => {
      registrations.forEach((r) => r.unregister());
    });
  }
  if ('caches' in window) {
    caches.keys().then((keys) => keys.forEach((key) => caches.delete(key)));
  }
  window.location.replace(ENV.APP_URL + window.location.pathname + window.location.search + window.location.hash);
}

// Register service worker for PWA support on official domain and localhost
const isAllowedPwaHost = window.location.hostname.includes('eliteedition.in') ||
                         window.location.hostname === ENV.APP_DOMAIN ||
                         window.location.hostname === 'localhost' ||
                         window.location.hostname === '127.0.0.1';

if ('serviceWorker' in navigator && isAllowedPwaHost) {
  window.addEventListener('load', () => {
    navigator.serviceWorker.register('/sw.js', { scope: '/' })
      .then((reg) => {
        console.log('PWA Service Worker registered successfully:', reg.scope);

        // Check if an update is already waiting
        if (reg.waiting) {
          window.dispatchEvent(new CustomEvent('pwa-update-available', { detail: { registration: reg } }));
        }

        // Listen for new service worker being installed
        reg.addEventListener('updatefound', () => {
          const newWorker = reg.installing;
          if (newWorker) {
            newWorker.addEventListener('statechange', () => {
              if (newWorker.state === 'installed' && navigator.serviceWorker.controller) {
                window.dispatchEvent(new CustomEvent('pwa-update-available', { detail: { registration: reg } }));
              }
            });
          }
        });
      })
      .catch((err) => {
        console.error('PWA Service Worker registration failed:', err);
      });
  });

  // Reload page ONLY when the user explicitly clicked "Update Now"
  let refreshing = false;
  navigator.serviceWorker.addEventListener('controllerchange', () => {
    const userRequested = sessionStorage.getItem('elite_user_requested_update') === '1';
    if (!refreshing && userRequested) {
      refreshing = true;
      sessionStorage.removeItem('elite_user_requested_update');
      window.location.reload();
    } else if (!userRequested) {
      window.dispatchEvent(new CustomEvent('elite-optional-update-available'));
    }
  });
}

// Auto-heal Vite dynamic chunk loading errors on new deployments
window.addEventListener('vite:preloadError', (event) => {
  const storageKey = 'last_chunk_reload_time';
  const now = Date.now();
  const lastReload = Number(sessionStorage.getItem(storageKey) || 0);
  if (now - lastReload > 8000) {
    sessionStorage.setItem(storageKey, String(now));
    window.location.reload();
  }
});

// Auto-heal dynamic import chunk errors after new deployments
window.addEventListener('unhandledrejection', (event) => {
  const msg = event?.reason?.message || '';
  if (msg.includes('dynamically imported module') || msg.includes('Importing a module script failed') || msg.includes('Failed to fetch')) {
    const storageKey = 'last_chunk_reload_time';
    const now = Date.now();
    const lastReload = Number(sessionStorage.getItem(storageKey) || 0);
    if (now - lastReload > 8000) {
      sessionStorage.setItem(storageKey, String(now));
      window.location.reload();
    }
  }
});

