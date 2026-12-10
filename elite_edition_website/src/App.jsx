import React, { useState, useEffect, useRef, lazy, Suspense } from 'react';
import ReactDOM from 'react-dom';
import { api, getBaseUrl, setBaseUrl } from './services/api';
import { loadModuleCache, saveModuleCache, getActiveCacheUserId } from './services/erpDB';
import { soundEffects } from './services/soundEffects';
import { dispatchErpDeepLink, resolveModuleRouteTarget, getEntityRoutes } from './utils/erpDeepLink';
import Login from './components/Login';

// Dynamic code-splitting with auto-retry and chunk recovery
const lazyWithRetry = (componentImport) =>
  lazy(() =>
    new Promise((resolve, reject) => {
      let attempts = 0;
      const execute = () => {
        attempts++;
        componentImport()
          .then(resolve)
          .catch((error) => {
            const msg = String(error?.message || '');
            const isChunkOrFetchError =
              msg.includes('dynamically imported module') ||
              msg.includes('Loading chunk') ||
              msg.includes('Failed to fetch') ||
              msg.includes('Importing a module script failed');

            if (attempts < 3) {
              setTimeout(execute, 500 * attempts);
            } else if (isChunkOrFetchError && typeof window !== 'undefined') {
              const storageKey = 'elite_last_chunk_reload';
              const lastReload = Number(sessionStorage.getItem(storageKey) || 0);
              const now = Date.now();
              if (now - lastReload > 12000) {
                sessionStorage.setItem(storageKey, String(now));
                window.location.reload();
              } else {
                reject(error);
              }
            } else {
              reject(error);
            }
          });
      };
      execute();
    })
  );

const ClientLogin = lazyWithRetry(() => import('./components/ClientLogin'));
const ClientPortal = lazyWithRetry(() => import('./components/ClientPortal'));
const EmployeePortal = lazyWithRetry(() => import('./components/EmployeePortal'));
const DashboardStats = lazyWithRetry(() => import('./components/DashboardStats'));
const InventoryGrid = lazyWithRetry(() => import('./components/InventoryGrid'));
const ProductCatalogGrid = lazyWithRetry(() => import('./components/ProductCatalogGrid'));
const InventoryForm = lazyWithRetry(() => import('./components/InventoryForm'));
const BulkInwardModal = lazyWithRetry(() => import('./components/BulkInwardModal'));
const SalesGrid = lazyWithRetry(() => import('./components/SalesGrid'));
const StockOutForm = lazyWithRetry(() => import('./components/StockOutForm'));
const CatalogManagerModal = lazyWithRetry(() => import('./components/CatalogManagerModal'));
const JobCardPanel = lazyWithRetry(() => import('./components/JobCardPanel'));
const StitchingSettings = lazyWithRetry(() => import('./components/StitchingSettings'));
const AdminPanel = lazyWithRetry(() => import('./components/AdminPanel'));
const Workspace = lazyWithRetry(() => import('./components/Workspace'));
const CommunicationPanel = lazyWithRetry(() => import('./components/CommunicationPanel'));
const TaskManagerPanel = lazyWithRetry(() => import('./components/TaskManagerPanel'));
const CompanySettingsPanel = lazyWithRetry(() => import('./components/CompanySettingsPanel'));
const DocumentDesignStudio = lazyWithRetry(() => import('./components/DesignStudio/DocumentDesignStudio'));
const EliteBillingDepartment = lazyWithRetry(() => import('./components/EliteBillingDepartment'));
const RawMaterialsPanel = lazyWithRetry(() => import('./components/RawMaterialsPanel'));
const YamunajiRfdPanel = lazyWithRetry(() => import('./components/YamunajiRfdPanel'));
const CompanyDevelopmentWorkspace = lazyWithRetry(() => import('./components/CompanyDevelopmentWorkspace'));
const DigitalPrintComplainModule = lazyWithRetry(() => import('./components/DigitalPrintComplainModule'));
const DigitalPrintExpenseModule = lazyWithRetry(() => import('./components/DigitalPrintExpenseModule'));
const CompanyDedicatedDashboard = lazyWithRetry(() => import('./components/CompanyDedicatedDashboard'));
const GarmentJobCardDashboard = lazyWithRetry(() => import('./components/GarmentJobCardDashboard'));
const StitchingHubPanel = lazyWithRetry(() => import('./components/StitchingHubPanel'));
const JobChallanPanel = lazyWithRetry(() => import('./components/JobChallanPanel'));
const CrmPanel = lazyWithRetry(() => import('./components/CrmPanel'));
const BusinessConnectionPanel = lazyWithRetry(() => import('./components/BusinessConnectionPanel'));
const ReportsCenter = lazyWithRetry(() => import('./components/ReportsCenter'));
const UnicommerceHub = lazyWithRetry(() => import('./components/UnicommerceHub'));
const MyntraHub = lazyWithRetry(() => import('./components/MyntraHub'));
const ReturnsManager = lazyWithRetry(() => import('./components/ReturnsManager'));
const ScanAndPackScreen = lazyWithRetry(() => import('./components/ScanAndPackScreen'));
const DesignerModule = lazyWithRetry(() => import('./components/DesignerModule'));
const DesignerScreen = lazyWithRetry(() => import('./components/DesignerScreen'));
const DesignCatalogue = lazyWithRetry(() => import('./components/DesignCatalogue'));

import EliteModalDialog from './components/EliteModalDialog';
import { triggerEliteAlert, triggerEliteConfirm } from './services/dialogService';
import PdfPreviewModal from './components/PdfPreviewModal';
import PrintOptionsModal from './components/PrintOptionsModal';
import AutoUpdateNotification from './components/AutoUpdateNotification';
import LiquidGlassInteractionEngine from './components/common/LiquidGlassInteractionEngine';
import MobileGestureEngine from './components/common/MobileGestureEngine';
import ToggleSwitch from './components/common/ToggleSwitch';
import SpotlightCommandPalette from './components/common/SpotlightCommandPalette';
const SmartJobQrScannerModal = lazyWithRetry(() => import('./components/SmartJobQrScannerModal'));
import { webPushClient } from './services/webPushClient';
import { matchSkuOrBrandCode } from './utils/skuHelper';
import { COMPANIES, getCompanyById } from './config/companiesConfig';
import {
  LogOut,
  LayoutDashboard,
  Database,
  RefreshCw,
  Server,
  ShoppingBag,
  BarChart3,
  Palette,
  Check,
  Printer,
  ShieldAlert,
  AlertTriangle,
  PackageMinus,
  PackageCheck,
  ChevronDown,
  ChevronRight,
  Store,
  MessageSquare,
  BookOpen,
  Layers,
  Settings,
  FileText,
  Wallet,
  ShieldCheck,
  Flame,
  Menu,
  X,
  Bell,
  BellRing,
  Users,
  Scissors,
  Building,
  Receipt,
  TrendingUp,
  PanelLeftClose,
  PanelLeftOpen,
  Clock,
  Sparkles,
  Sliders,
  Bot,
  Phone,
  PhoneOff,
  Search,
  MoreHorizontal,
  CheckSquare,
  Lock,
  Unlock,
  Scale,
  Plus,
  HelpCircle,
  Sun,
  Moon,
  Crown,
  QrCode
} from 'lucide-react';

import NotificationToastContainer, { triggerPushNotification, triggerGlobalDataRefresh, requestNotificationPermission, NotificationHistoryDrawer, getNotificationHistory } from './components/NotificationToast';
import WebDevicePermissionsModal from './components/WebDevicePermissionsModal';
import PermissionHelpModal from './components/PermissionHelpModal';
import SystemMaintenanceLockScreen from './components/SystemMaintenanceLockScreen';
import { useSocket } from './contexts/SocketContext';
import { socketManager } from './services/socketManager';
import GlobalSearchModal from './components/common/GlobalSearchModal';
import OfflineSyncBadge from './components/common/OfflineSyncBadge';
import AIMeasurementAgentModal from './components/common/AIMeasurementAgentModal';
import MobileBottomNav from './components/common/MobileBottomNav';
import UndoToastContainer from './components/common/UndoToast';
import ErrorBoundary from './components/common/ErrorBoundary';
import OfflineBanner from './components/common/OfflineBanner';
import IosInstallPrompt from './components/common/IosInstallPrompt';
import PullToRefresh from './components/common/PullToRefresh';
import { DashboardSkeleton } from './components/common/Skeleton';
import BarcodeSnifferHUD from './components/common/BarcodeSnifferHUD';
import { ZenFocusModeController } from './components/common/ZenFocusModeController';
import { TableContextMenu } from './components/common/TableContextMenu';
import { KeyboardShortcutModal } from './components/common/KeyboardShortcutModal';
import { StickyScrollShadowTracker } from './components/common/StickyScrollShadowTracker';
import { runViewTransition } from './utils/appleMotion';
import SpotlightSearchModal from './components/SpotlightSearchModal';
import CompanySwitchCurtain from './components/CompanySwitchCurtain';
import { EnterpriseHUDThemeController } from './components/common/EnterpriseHUDThemeController';
import { ChangelogDrawer } from './components/common/ChangelogDrawer';
import { EyeComfortControl } from './components/common/EyeComfortControl';
import { TopProgressBar } from './components/common/TopProgressBar';
import { QuickTipPill } from './components/common/QuickTipPill';
import { GuidedTourController } from './components/common/GuidedTourController';
import GlobalQuickActions from './components/common/GlobalQuickActions';
import {
  HotkeyHUD,
  ShortcutCheatSheetModal,
  KeyboardNavOnboardingBanner,
  useHotkeys,
  VoucherEntryExample,
} from './keyboard-engine';



export const ROUTE_ALIASES = {
  'dashboard': { tab: 'dashboard', dept: null },
  'tasks': { tab: 'task_management', dept: null },
  'task': { tab: 'task_management', dept: null },
  'task-manager': { tab: 'task_management', dept: null },
  'task_management': { tab: 'task_management', dept: null },
  'printing': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'printing_log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'printing-log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'printlog': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'print_log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'jobcards_printing_log': { tab: 'jobcards_printing_log', dept: 'digital_print' },
  'fusing': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'fusing_log': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'fusing-log': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'jobcards_fusing_log': { tab: 'jobcards_fusing_log', dept: 'digital_print' },
  'costing': { tab: 'jobcards_costing', dept: 'digital_print' },
  'jobcards_costing': { tab: 'jobcards_costing', dept: 'digital_print' },
  'jobcards-costing': { tab: 'jobcards_costing', dept: 'digital_print' },
  'fabric': { tab: 'jobcards_fabric', dept: 'digital_print' },
  'challans': { tab: 'jobcards_challan', dept: 'digital_print' },
  'challan': { tab: 'jobcards_challan', dept: 'digital_print' },
  'jobcards_challan': { tab: 'jobcards_challan', dept: 'digital_print' },
  'jobcards_fabric': { tab: 'jobcards_fabric', dept: 'digital_print' },
  'finance': { tab: 'ee_invoices', dept: 'elite_edition' },
  'gst': { tab: 'ee_invoices', dept: 'elite_edition' },
  'gstr1': { tab: 'ee_invoices', dept: 'elite_edition' },
  'gstr3b': { tab: 'ee_invoices', dept: 'elite_edition' },
  'billing': { tab: 'ee_invoices', dept: 'elite_edition' },
  'invoices': { tab: 'ee_invoices', dept: 'elite_edition' },
  'invoice': { tab: 'ee_invoices', dept: 'elite_edition' },
  'ee_invoices': { tab: 'ee_invoices', dept: 'elite_edition' },
  'ee_stitching': { tab: 'ee_stitching', dept: 'elite_edition' },
  'ee-stitching': { tab: 'ee_stitching', dept: 'elite_edition' },
  'stitching': { tab: 'ee_stitching', dept: 'elite_edition' },
  'ew_invoices': { tab: 'ew_invoices', dept: 'ethno_wear' },
  'ew_design': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew-design': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew_catalogue': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew-catalogue': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew_design_room': { tab: 'ew_design', dept: 'ethno_wear' },
  'ew-design-room': { tab: 'ew_design', dept: 'ethno_wear' },
  'ethno_wear': { tab: 'ew_invoices', dept: 'ethno_wear' },
  'yj_invoices': { tab: 'yj_invoices', dept: 'yamunaji' },
  'yamunaji': { tab: 'yj_invoices', dept: 'yamunaji' },
  'yj': { tab: 'yj_invoices', dept: 'yamunaji' },
  'yj_rfd': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yj-fabric-process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yj_fabric_process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'rfd': { tab: 'yj_rfd', dept: 'yamunaji' },
  'fabric_process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'fabric-process': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yamunaji_rfd': { tab: 'yj_rfd', dept: 'yamunaji' },
  'yj_dashboard': { tab: 'yj_dashboard', dept: 'yamunaji' },
  'yj_settings': { tab: 'yj_settings', dept: 'yamunaji' },
  'yj_complaints': { tab: 'yj_complaints', dept: 'yamunaji' },
  'yj_expenses': { tab: 'yj_expenses', dept: 'yamunaji' },
  'jobcards': { tab: 'jobcards_list', dept: 'digital_print' },
  'jobcard': { tab: 'jobcards_list', dept: 'digital_print' },
  'jobcards_list': { tab: 'jobcards_list', dept: 'digital_print' },
  'jobcards_crm': { tab: 'jobcards_crm', dept: 'digital_print' },
  'crm': { tab: 'jobcards_crm', dept: 'digital_print' },
  'jobcards_billing': { tab: 'jobcards_billing', dept: 'digital_print' },
  'jobcards-billing': { tab: 'jobcards_billing', dept: 'digital_print' },
  'design': { tab: 'jobcards_catalogue', dept: 'digital_print' },
  'designs': { tab: 'jobcards_catalogue', dept: 'digital_print' },
  'catalogue': { tab: 'jobcards_catalogue', dept: 'digital_print' },
  'dispatch': { tab: 'jobcards_dispatch', dept: 'digital_print' },
  'jobcards_dispatch': { tab: 'jobcards_dispatch', dept: 'digital_print' },
  'inventory': { tab: 'inventory', dept: 'elite_online' },
  'store': { tab: 'inventory', dept: 'elite_online' },
  'sales': { tab: 'sales', dept: 'elite_online' },
  'catalog': { tab: 'catalog', dept: 'elite_online' },
  'returns': { tab: 'returns', dept: 'elite_online' },
  'complaints': { tab: 'eo_complaints', dept: 'elite_online' },
  'complaint': { tab: 'eo_complaints', dept: 'elite_online' },
  'users': { tab: 'admin', dept: null },
  'user-accounts': { tab: 'admin', dept: null },
  'user_accounts': { tab: 'admin', dept: null },
  'stock-ledger': { tab: 'inventory', dept: 'elite_online' },
  'stock_ledger': { tab: 'inventory', dept: 'elite_online' },
  'ee_complaints': { tab: 'ee_complaints', dept: 'elite_edition' },
  'reports': { tab: 'reports', dept: 'elite_online' },
  'communication': { tab: 'communication', dept: null },
  'chat': { tab: 'communication', dept: null },
  'workspace': { tab: 'workspace', dept: null },
  'raw_materials': { tab: 'raw_materials', dept: null },
  'raw-materials': { tab: 'raw_materials', dept: null },
  'eo-raw-materials': { tab: 'eo_raw_materials', dept: 'elite_online' },
  'eo_raw_materials': { tab: 'eo_raw_materials', dept: 'elite_online' },
  'ee-raw-materials': { tab: 'ee_raw_materials', dept: 'elite_edition' },
  'ee_raw_materials': { tab: 'ee_raw_materials', dept: 'elite_edition' },
  'ef-raw-materials': { tab: 'ef_raw_materials', dept: 'elite_fabtex' },
  'ef_raw_materials': { tab: 'ef_raw_materials', dept: 'elite_fabtex' },
  'ef_rfd': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'ef-rfd': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'ef_fabric_process': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'ef-fabric-process': { tab: 'ef_rfd', dept: 'elite_fabtex' },
  'so-raw-materials': { tab: 'so_raw_materials', dept: 'sobise' },
  'so_raw_materials': { tab: 'so_raw_materials', dept: 'sobise' },
  'ew-raw-materials': { tab: 'ew_raw_materials', dept: 'ethno_wear' },
  'ew_raw_materials': { tab: 'ew_raw_materials', dept: 'ethno_wear' },
  'yj-raw-materials': { tab: 'yj_raw_materials', dept: 'yamunaji' },
  'yj_raw_materials': { tab: 'yj_raw_materials', dept: 'yamunaji' },
  'es-raw-materials': { tab: 'es_raw_materials', dept: 'stitching' },
  'es_raw_materials': { tab: 'es_raw_materials', dept: 'stitching' },
  'es_invoices': { tab: 'es_invoices', dept: 'stitching' },
  'es-invoices': { tab: 'es_invoices', dept: 'stitching' },
  'es_finance': { tab: 'es_invoices', dept: 'stitching' },
  'es-finance': { tab: 'es_invoices', dept: 'stitching' },
  'stitching_invoices': { tab: 'es_invoices', dept: 'stitching' },
  'stitching-invoices': { tab: 'es_invoices', dept: 'stitching' },
  'stitching_finance': { tab: 'es_invoices', dept: 'stitching' },
  'stitching-finance': { tab: 'es_invoices', dept: 'stitching' },
  'eo_invoices': { tab: 'eo_invoices', dept: 'elite_online' },
  'eo_expenses': { tab: 'eo_expenses', dept: 'elite_online' },
  'exedp_dashboard': { tab: 'exedp_dashboard', dept: 'exedp' },
  'exedp_invoices': { tab: 'exedp_invoices', dept: 'exedp' },
  'exedp_finance': { tab: 'exedp_invoices', dept: 'exedp' },
  'exedp_expenses': { tab: 'exedp_expenses', dept: 'exedp' },
  'exedp': { tab: 'exedp_invoices', dept: 'exedp' },
  'voucher': { tab: 'voucher_entry', dept: null },
  'voucher_entry': { tab: 'voucher_entry', dept: null },
  'admin': { tab: 'admin', dept: null }
};

export const ALL_KNOWN_ERP_TABS = new Set([
  'dashboard', 'workspace', 'communication', 'chat', 'task_management', 'tasks', 'task', 'task-manager',
  'elite_online', 'inventory', 'catalog', 'returns', 'sales', 'reports', 'unicommerce', 'myntra', 'admin',
  'ee_dashboard', 'ee_rfd', 'ee_stitching', 'ee_invoices', 'ee_settings', 'ee_complaints', 'ee_expenses', 'ee_raw_materials',
  'ef_dashboard', 'ef_rfd', 'ef_invoices', 'ef_settings', 'ef_complaints', 'ef_expenses', 'ef_raw_materials',
  'so_dashboard', 'so_rfd', 'so_invoices', 'so_settings', 'so_complaints', 'so_expenses', 'so_raw_materials',
  'ew_dashboard', 'ew_rfd', 'ew_invoices', 'ew_settings', 'ew_complaints', 'ew_expenses', 'ew_raw_materials',
  'ew_dashboard', 'ew_design', 'ew_rfd', 'ew_invoices', 'ew_settings', 'ew_complaints', 'ew_expenses', 'ew_raw_materials',
  'yj_dashboard', 'yj_invoices', 'yj_settings', 'yj_complaints', 'yj_expenses', 'yj_raw_materials', 'yj_rfd',
  'es_dashboard', 'es_invoices', 'es_finance', 'stitching_invoices', 'stitching_finance', 'es_settings', 'es_complaints', 'es_expenses', 'es_raw_materials',
  'eo_scan_pack', 'eo_complaints', 'eo_expenses', 'eo_settings', 'eo_raw_materials', 'eo_invoices',
  'exedp_dashboard', 'exedp_invoices', 'exedp_expenses',
  'raw_materials', 'job_challan', 'jobcards', 'jobcards_list', 'jobcards_catalogue', 'jobcards_tracking', 'jobcards_master',
  'jobcards_fabric', 'jobcards_raw_materials', 'jobcards_settings', 'jobcards_stitching_challan',
  'jobcards_stitching_settings', 'jobcards_printing_log', 'jobcards_fusing_log', 'jobcards_print_entry',
  'jobcards_billing', 'jobcards_costing', 'jobcards_engine', 'jobcards_split_view', 'jobcards_challan',
  'jobcards_complain', 'jobcards_complaints', 'jobcards_expense', 'jobcards_expenses', 'expense_dashboard',
  'expense_create', 'expenses', 'jobcards_qa', 'qa', 'qa_dashboard', 'jobcards_crm', 'crm_department', 'crm',
  'crm_profiles', 'crm_leads', 'jobcards_master_ai', 'master_ai_agent', 'jobcards_business_connection',
  'business_connection', 'complaint_dashboard', 'complaint_create', 'designer_screen', 'designer_module',
  'designer', 'reconciliation', 'ledger-reconciliation', 'voucher', 'voucher_entry', 'stitching_jobcards',
  'stitching_design', 'stitching_fabric', 'stitching_settings', 'stitching'
]);

export function getDepartmentForTab(tab) {
  if (!tab) return null;
  if (tab.startsWith('jobcards') || ['designer_screen', 'designer_module', 'designer', 'expense_dashboard', 'expense_create', 'expenses', 'qa', 'qa_dashboard', 'crm_department', 'crm', 'crm_profiles', 'crm_leads', 'master_ai_agent', 'business_connection', 'complaint_dashboard', 'complaint_create'].includes(tab)) return 'digital_print';
  if (tab === 'raw_materials') {
    const saved = typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '';
    return saved || 'digital_print';
  }
  if (tab.startsWith('es_') || tab.startsWith('stitching')) return 'stitching';
  if (tab.startsWith('eo_') || ['dashboard', 'inventory', 'catalog', 'returns', 'sales', 'reports', 'unicommerce', 'myntra', 'elite_online'].includes(tab)) return 'elite_online';
  if (tab.startsWith('ee_')) return 'elite_edition';
  if (tab.startsWith('ef_')) return 'elite_fabtex';
  if (tab.startsWith('so_')) return 'sobise';
  if (tab.startsWith('ew_')) return 'ethno_wear';
  if (tab.startsWith('yj_')) return 'yamunaji';
  if (tab.startsWith('exedp_')) return 'exedp';
  return null;
}

export function parseHashRoute(hashStr = '') {
  let clean = (hashStr || '').replace(/^#\/?/, '').trim();
  if (!clean && typeof window !== 'undefined' && window.location.pathname && window.location.pathname !== '/' && window.location.pathname !== '/index.html') {
    clean = window.location.pathname.replace(/^\//, '').trim();
  }
  if (!clean) return { path: '', query: {}, queryString: '' };
  const [pathPart, queryPart] = clean.split('?');
  const path = (pathPart || '').trim().toLowerCase();
  const query = {};
  if (queryPart) {
    const params = new URLSearchParams(queryPart);
    for (const [k, v] of params.entries()) {
      query[k] = v;
    }
  }
  return { path, query, queryString: queryPart ? `?${queryPart}` : '' };
}

export function resolveActiveRoute(hashStr = '') {
  const { path, query, queryString } = parseHashRoute(hashStr);
  if (!path) return { tab: null, dept: null, query, queryString, path };

  // Context-aware generic GST / Finance hash routing
  if (path === 'gst' || path === 'gst-summary' || path === 'balance-sheet') {
    const activeDept = query.dept || (typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '');
    if (activeDept === 'digital_print') return { tab: 'jobcards_billing', dept: 'digital_print', query, queryString, path };
    if (activeDept === 'stitching') return { tab: 'es_invoices', dept: 'stitching', query, queryString, path };
    if (activeDept === 'elite_edition') return { tab: 'ee_invoices', dept: 'elite_edition', query, queryString, path };
    if (activeDept === 'elite_fabtex') return { tab: 'ef_invoices', dept: 'elite_fabtex', query, queryString, path };
    if (activeDept === 'sobise') return { tab: 'so_invoices', dept: 'sobise', query, queryString, path };
    if (activeDept === 'ethno_wear') return { tab: 'ew_invoices', dept: 'ethno_wear', query, queryString, path };
    if (activeDept === 'yamunaji') return { tab: 'yj_invoices', dept: 'yamunaji', query, queryString, path };
    if (activeDept === 'exedp') return { tab: 'exedp_invoices', dept: 'exedp', query, queryString, path };
    return { tab: 'eo_invoices', dept: 'elite_online', query, queryString, path };
  }

  // Context-aware generic raw-materials hash routing
  if (path === 'raw-materials' || path === 'raw_materials') {
    const activeDept = query.dept || (typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '');
    if (activeDept === 'elite_online') return { tab: 'eo_raw_materials', dept: 'elite_online', query, queryString, path };
    if (activeDept === 'elite_edition') return { tab: 'ee_raw_materials', dept: 'elite_edition', query, queryString, path };
    if (activeDept === 'elite_fabtex') return { tab: 'ef_raw_materials', dept: 'elite_fabtex', query, queryString, path };
    if (activeDept === 'sobise') return { tab: 'so_raw_materials', dept: 'sobise', query, queryString, path };
    if (activeDept === 'ethno_wear') return { tab: 'ew_raw_materials', dept: 'ethno_wear', query, queryString, path };
    if (activeDept === 'yamunaji') return { tab: 'yj_raw_materials', dept: 'yamunaji', query, queryString, path };
    if (activeDept === 'stitching') return { tab: 'es_raw_materials', dept: 'stitching', query, queryString, path };
    return { tab: 'raw_materials', dept: activeDept || null, query, queryString, path };
  }

  // Context-aware generic fabric-process hash routing
  if (path === 'fabric-process' || path === 'fabric_process' || path === 'rfd') {
    const activeDept = query.dept || (typeof localStorage !== 'undefined' ? (localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department')) : '');
    if (activeDept === 'elite_fabtex') return { tab: 'ef_rfd', dept: 'elite_fabtex', query, queryString, path };
    if (activeDept === 'sobise') return { tab: 'so_rfd', dept: 'sobise', query, queryString, path };
    if (activeDept === 'elite_edition') return { tab: 'ee_rfd', dept: 'elite_edition', query, queryString, path };
    if (activeDept === 'ethno_wear') return { tab: 'ew_rfd', dept: 'ethno_wear', query, queryString, path };
    return { tab: 'yj_rfd', dept: 'yamunaji', query, queryString, path };
  }

  const alias = ROUTE_ALIASES[path] || ROUTE_ALIASES[path.replace(/-/g, '_')] || ROUTE_ALIASES[path.replace(/_/g, '-')];
  if (alias) {
    return { tab: alias.tab, dept: alias.dept, query, queryString, path };
  }

  if (path === 'staff-onboarding' || path === 'staff_onboarding') {
    return { tab: 'dashboard', dept: null, query, queryString, path, openStaffOnboarding: true };
  }

  // Check if it is a known system tab directly
  const normalizedUnder = path.replace(/-/g, '_');
  if (ALL_KNOWN_ERP_TABS.has(path) || ALL_KNOWN_ERP_TABS.has(normalizedUnder)) {
    const tabName = ALL_KNOWN_ERP_TABS.has(normalizedUnder) ? normalizedUnder : path;
    const dept = getDepartmentForTab(tabName);
    return { tab: tabName, dept, query, queryString, path };
  }

  // Check if valid screen or return 404 not-found
  return { tab: 'not-found', dept: null, query, queryString, path, isNotFound: true };
}

export function getCanonicalHashForTab(tab, queryString = '') {
  let alias = tab;
  if (tab === 'task_management') alias = 'tasks';
  else if (tab === 'jobcards_billing') alias = 'jobcards_billing';
  else if (tab === 'ee_invoices') alias = 'finance';
  else if (tab === 'jobcards_printing_log') alias = 'printing';
  else if (tab === 'jobcards_fusing_log') alias = 'fusing';
  else if (tab === 'jobcards_fabric') alias = 'fabric';
  else if (tab === 'jobcards_challan') alias = 'challans';
  else if (tab === 'jobcards_dispatch') alias = 'dispatch';
  else if (tab === 'jobcards_list') alias = 'jobcards';
  else if (tab === 'jobcards_catalogue') alias = 'design';
  else if (tab === 'stock_ledger') alias = 'stock-ledger';
  else if (tab === 'eo_raw_materials') alias = 'eo-raw-materials';
  else if (tab === 'ee_raw_materials') alias = 'ee-raw-materials';
  else if (tab === 'ee_stitching') alias = 'ee-stitching';
  else if (tab === 'ef_raw_materials') alias = 'ef-raw-materials';
  else if (tab === 'ef_rfd') alias = 'ef-fabric-process';
  else if (tab === 'so_raw_materials') alias = 'so-raw-materials';
  else if (tab === 'ew_raw_materials') alias = 'ew-raw-materials';
  else if (tab === 'ew_design') alias = 'ew-design';
  else if (tab === 'yj_raw_materials') alias = 'yj-raw-materials';
  else if (tab === 'yj_rfd') alias = 'yj-fabric-process';
  else if (tab === 'es_raw_materials') alias = 'es-raw-materials';
  else if (tab === 'raw_materials') alias = 'raw-materials';
  return `#${alias}${queryString}`;
}

export default function App() {
  const getSavedNavState = () => {
    let savedTab = '';
    let savedDept = '';
    try {
      if (typeof window !== 'undefined' && (window.location.hash || (window.location.pathname && window.location.pathname !== '/' && window.location.pathname !== '/index.html'))) {
        const route = resolveActiveRoute(window.location.hash || window.location.pathname);
        if (route.tab) {
          savedTab = route.tab;
          if (route.dept) savedDept = route.dept;
        }
        window.__ELITE_ROUTER_QUERY = route.query;
      }
      if (!savedTab && typeof localStorage !== 'undefined') {
        const storedTab = localStorage.getItem('elite_active_tab') || '';
        const route = resolveActiveRoute(storedTab);
        savedTab = route.tab || storedTab;
      }
      if (typeof localStorage !== 'undefined' && !savedDept) {
        savedDept = localStorage.getItem('elite_active_dept') || localStorage.getItem('elite_active_department') || '';
      }
    } catch (e) { }

    return {
      tab: savedTab || 'jobcards',
      dept: savedDept || 'digital_print'
    };
  };

  const initialNav = getSavedNavState();
  const socket = useSocket();
  const [connectionStatus, setConnectionStatus] = useState(() => socketManager.getStatus());
  const [conflictRecord, setConflictRecord] = useState(null);
  const [isAuthenticated, setIsAuthenticated] = useState(api.isAuthenticated());
  const [currentUser, setCurrentUser] = useState(() => api.getCurrentUser());

  useEffect(() => {
    return socketManager.onStatusChange((newStatus) => {
      setConnectionStatus(newStatus);
    });
  }, []);

  // System Maintenance Lock & Unlock State Sync
  const [isSystemLocked, setIsSystemLocked] = useState(false);
  const [systemLockData, setSystemLockData] = useState(null);

  useEffect(() => {
    let isMounted = true;
    if (isAuthenticated) {
      api.getSystemLockStatus().then((res) => {
        if (isMounted && res) {
          setIsSystemLocked(Boolean(res.isSystemLocked));
          setSystemLockData(res);
        }
      }).catch(() => { });
    }

    const unsubSocket = socketManager.onSystemLockChange((payload) => {
      if (isMounted && payload) {
        setIsSystemLocked(Boolean(payload.isSystemLocked));
        setSystemLockData(payload);
      }
    });

    const handleLockEvent = (e) => {
      if (isMounted && e.detail) {
        setIsSystemLocked(Boolean(e.detail.isSystemLocked));
        setSystemLockData(e.detail);
      }
    };
    window.addEventListener('elite-system-lock-status', handleLockEvent);

    return () => {
      isMounted = false;
      unsubSocket();
      window.removeEventListener('elite-system-lock-status', handleLockEvent);
    };
  }, [isAuthenticated]);

  const handleQuickAdminUnlock = async () => {
    if (!window.confirm('🔓 Unlock ERP system for all non-admin users now?')) return;
    try {
      const res = await api.setSystemLockStatus(false);
      if (res && res.success !== false) {
        setIsSystemLocked(false);
        setSystemLockData((prev) => (prev ? { ...prev, isSystemLocked: false } : { isSystemLocked: false }));
        triggerPushNotification('System Unlocked', 'System is now accessible to all users.', 'success');
      }
    } catch (err) {
      alert(err?.message || 'Failed to unlock system');
    }
  };

  const checkIsClientUrl = () => {
    try {
      if (typeof window === 'undefined') return false;
      const hash = (window.location.hash || '').toLowerCase();
      const path = (window.location.pathname || '').toLowerCase();
      const search = new URLSearchParams(window.location.search || '');
      return (
        hash === '#client-login' ||
        hash === '#client' ||
        hash === '#/client-login' ||
        hash === '#/client' ||
        path.startsWith('/client') ||
        search.get('portal') === 'client' ||
        search.get('client') === 'true'
      );
    } catch (e) {
      return false;
    }
  };

  const [isClientPortalMode, setIsClientPortalMode] = useState(() => checkIsClientUrl() || api.isClientUser());

  useEffect(() => {
    const handleUrlChange = () => {
      const isClient = checkIsClientUrl();
      if (isClient || api.isClientUser()) {
        setIsClientPortalMode(true);
      } else {
        setIsClientPortalMode(false);
      }
    };
    window.addEventListener('hashchange', handleUrlChange);
    window.addEventListener('popstate', handleUrlChange);
    return () => {
      window.removeEventListener('hashchange', handleUrlChange);
      window.removeEventListener('popstate', handleUrlChange);
    };
  }, []);

  // Handle QR code scan redirect to public Job Card viewer
  useEffect(() => {
    if (typeof window === 'undefined') return;
    const search = new URLSearchParams(window.location.search || '');
    const hash = window.location.hash || '';
    let jcId = search.get('id') || search.get('jobNo') || search.get('jobcard');
    if (!jcId && (hash.startsWith('#jobcard_') || hash.startsWith('#jc_'))) {
      jcId = hash.replace(/^#(jobcard_|jc_)/, '').split('?')[0];
    }
    if ((search.get('view') === 'jobcard' || hash.includes('jobcard_view')) && jcId) {
      window.location.replace(`/verify/jobcard/${encodeURIComponent(jcId)}`);
    }
  }, []);

  const [showSmartQrModal, setShowSmartQrModal] = useState(false);
  const [smartQrInitialCode, setSmartQrInitialCode] = useState('');

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const applyQrParamsFromLocation = () => {
      const hashStr = window.location.hash || '';
      const qIdx = hashStr.indexOf('?');
      const hashQuery = qIdx >= 0 ? hashStr.slice(qIdx + 1) : '';
      const params = new URLSearchParams(hashQuery || window.location.search || '');
      const qrScan = params.get('qrScan');
      const qrJob = params.get('qrJob');
      const qrAction = params.get('qrAction');
      if (qrScan) {
        setSmartQrInitialCode(String(qrScan).trim());
        setShowSmartQrModal(true);
      } else if (qrJob) {
        const cleanTab = hashStr.replace(/^#/, '').split('?')[0].toLowerCase();
        const modKey = cleanTab.includes('fusing')
          ? 'fusing_log'
          : cleanTab.includes('fabric')
            ? 'fabric'
            : (cleanTab.includes('tracking') || cleanTab.includes('jobcard'))
              ? 'jobcards'
              : 'printing_log';
        dispatchErpDeepLink({
          tab: activeTabRef.current,
          department: 'digital_print',
          companyEntity: 'Elite Digital Prints',
          moduleKey: modKey,
          action: qrAction || (modKey === 'fabric' ? 'open_challan' : 'qr_stage_route'),
          recordRef: String(qrJob).trim(),
          jobNo: String(qrJob).trim(),
          docNumber: String(qrJob).trim(),
          autoFocus: true,
        });
      }
    };
    const timer = setTimeout(applyQrParamsFromLocation, 250);
    const onOpenQrEvent = (e) => {
      const initCode = e?.detail?.initialCode || '';
      setSmartQrInitialCode(initCode);
      setShowSmartQrModal(true);
    };
    window.addEventListener('hashchange', applyQrParamsFromLocation);
    window.addEventListener('elite-open-smart-qr-scanner', onOpenQrEvent);
    return () => {
      clearTimeout(timer);
      window.removeEventListener('hashchange', applyQrParamsFromLocation);
      window.removeEventListener('elite-open-smart-qr-scanner', onOpenQrEvent);
    };
  }, []);

  const [activeTab, setActiveTab] = useState(initialNav.tab);
  const [notFoundHash, setNotFoundHash] = useState(() => (typeof window !== 'undefined' ? window.location.hash || '' : ''));
  const activeTabRef = useRef(initialNav.tab);
  useEffect(() => {
    activeTabRef.current = activeTab;
  }, [activeTab]);
  const [items, setItems] = useState([]);
  const [catalogItems, setCatalogItems] = useState([]);
  const [sales, setSales] = useState([]);
  const [salesSummary, setSalesSummary] = useState(null);
  const [parties, setParties] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

  // Notification Toasts state
  const [toasts, setToasts] = useState([]);
  const [globalIncomingCall, setGlobalIncomingCall] = useState(null);
  const [showPermHelpModal, setShowPermHelpModal] = useState(false);
  const [permSnoozedSession, setPermSnoozedSession] = useState(() => {
    try {
      return localStorage.getItem('elite_perm_snoozed') === 'true' || sessionStorage.getItem('elite_perm_snoozed_session') === 'true';
    } catch {
      return false;
    }
  });

  // Chat unread count tracking for notification badges
  const [chatUnreadCount, setChatUnreadCount] = useState(0);
  const [hasVisitedCommunication, setHasVisitedCommunication] = useState(() => (
    initialNav.tab === 'communication' || initialNav.tab === 'workspace'
  ));
  useEffect(() => {
    if (activeTab === 'communication' || activeTab === 'workspace') {
      setHasVisitedCommunication(true);
    }
  }, [activeTab]);

  // Global AI Measurement Agent modal state
  const [globalAiMeasurement, setGlobalAiMeasurement] = useState({ isOpen: false, initialData: {}, onApply: null });

  useEffect(() => {
    const handleOpenAi = (e) => {
      const { initialData = {}, onApply = null } = e?.detail || {};
      setGlobalAiMeasurement({ isOpen: true, initialData, onApply });
    };
    window.addEventListener('open-ai-measurement', handleOpenAi);
    return () => window.removeEventListener('open-ai-measurement', handleOpenAi);
  }, []);

  const [showStaffOnboardingModal, setShowStaffOnboardingModal] = useState(() => {
    try {
      return (window.location.hash || '').toLowerCase().includes('staff-onboarding');
    } catch {
      return false;
    }
  });
  const [myOnboardingStatus, setMyOnboardingStatus] = useState(null); // null | 'pending_submission' | 'submitted' | 'approved' | 'rejected'
  const [onboardingBannerDismissed, setOnboardingBannerDismissed] = useState(false);

  useEffect(() => {
    if (!isAuthenticated || !currentUser || currentUser.isClient || currentUser.role === 'Client' || currentUser.isEmployee || currentUser.role === 'employee') {
      setMyOnboardingStatus(null);
      return;
    }
    api.getMyEmployeeOnboarding()
      .then((res) => {
        const st = res?.employee?.onboardingStatus || 'pending_submission';
        setMyOnboardingStatus(st);
      })
      .catch(() => { });
  }, [isAuthenticated, currentUser?.id, currentUser?._id]);

  useEffect(() => {
    const onHashStaffCheck = () => {
      if ((window.location.hash || '').toLowerCase().includes('staff-onboarding')) {
        setShowStaffOnboardingModal(true);
      }
    };
    window.addEventListener('hashchange', onHashStaffCheck);
    return () => window.removeEventListener('hashchange', onHashStaffCheck);
  }, []);

  useEffect(() => {
    if (!isAuthenticated) return;
    api.getCommunicationGroups()
      .then((res) => {
        const groupsList = res?.data || (Array.isArray(res) ? res : []);
        const total = groupsList.reduce((acc, g) => acc + (Number(g.unreadCount) || 0), 0);
        setChatUnreadCount(total);
      })
      .catch(() => { });
  }, [isAuthenticated]);

  useEffect(() => {
    const handleUnreadEvent = (e) => {
      if (e.detail && typeof e.detail.count === 'number') {
        setChatUnreadCount(e.detail.count);
      }
    };
    window.addEventListener('chat-unread-count-change', handleUnreadEvent);
    return () => window.removeEventListener('chat-unread-count-change', handleUnreadEvent);
  }, []);

  // Listen for broadcast session expiration (silent refresh failure / 401 unrecoverable)
  useEffect(() => {
    const handleExpired = (e) => {
      const reason = e?.detail?.reason;
      socketManager.disconnect();
      // Never re-call POST /auth/logout or re-broadcast AUTH_LOGOUT when session already expired
      // or came from another tab — prevents the infinite cross-tab logout ping-pong storm.
      api.logout({ skipRemote: true, skipBroadcast: true });
      setIsAuthenticated(false);
      setCurrentUser(null);
      setItems([]);
      setCatalogItems([]);
      setSales([]);
      setParties([]);
      try {
        if ('caches' in window) {
          caches.keys().then((keys) => {
            keys.forEach((key) => {
              if (key.includes('runtime') || key.includes('user') || key.includes('api')) {
                caches.delete(key);
              }
            });
          });
        }
        sessionStorage.clear();
      } catch (e) { }
    };
    window.addEventListener('elite-session-expired', handleExpired);
    return () => window.removeEventListener('elite-session-expired', handleExpired);
  }, []);

  // Department state (digital_print vs elite_edition vs stitching)
  const [activeDepartment, setActiveDepartment] = useState(initialNav.dept);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [showCompanyQuickSheet, setShowCompanyQuickSheet] = useState(false);
  const [isMobile, setIsMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth <= 850);
  const [isCompactMobile, setIsCompactMobile] = useState(() => typeof window !== 'undefined' && window.innerWidth < 430);
  const [showGlobalSearch, setShowGlobalSearch] = useState(false);
  const [showSpotlightSearch, setShowSpotlightSearch] = useState(false);
  const [adminBroadcastBanner, setAdminBroadcastBanner] = useState(null);
  const [companyCurtain, setCompanyCurtain] = useState(null);
  const curtainTimersRef = useRef([]);

  useEffect(() => {
    const onKeyDown = (e) => {
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === 'k') {
        e.preventDefault();
        setShowSpotlightSearch((prev) => !prev);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, []);
  const [showQuickActions, setShowQuickActions] = useState(false);

  // Global Priority-Based Hotkey Dispatcher Registrations
  useHotkeys([
    {
      combo: 'ctrl+k',
      handler: () => {
        setShowGlobalSearch((prev) => !prev);
        return true;
      },
      priority: 10,
      description: 'Universal Search',
    },
    {
      combo: 'alt+e',
      handler: () => {
        setShowCompanyQuickSheet((prev) => !prev);
        return true;
      },
      priority: 10,
      description: 'Company Switcher',
    },
    {
      combo: 'alt+v',
      handler: () => {
        setActiveTab('voucher_entry');
        return true;
      },
      priority: 10,
      description: 'Interactive Voucher Entry Engine',
    },
    {
      combo: 'f4',
      handler: () => {
        if (typeof window !== 'undefined' && window.showToast) {
          window.showToast('Contra Voucher Mode', 'info');
        }
        return true;
      },
      priority: 10,
      description: 'Contra Voucher',
    },
    {
      combo: 'f5',
      handler: () => {
        setActiveTab('ee_expenses');
        return true;
      },
      priority: 10,
      description: 'Payment Voucher / Expenses',
    },
    {
      combo: 'f6',
      handler: () => {
        setActiveTab('ee_invoices');
        return true;
      },
      priority: 10,
      description: 'Receipts Voucher',
    },
    {
      combo: 'f8',
      handler: () => {
        setActiveTab('voucher_entry');
        return true;
      },
      priority: 10,
      description: 'Sales Voucher',
    },
    {
      combo: 'f9',
      handler: () => {
        setActiveTab('inventory');
        return true;
      },
      priority: 10,
      description: 'Purchase Voucher',
    },
  ]);

  // Dark / Light Theme Mode (respects manual toggle, otherwise tracks OS prefers-color-scheme & defaults to 'dark')
  const [themeMode, setThemeMode] = useState(() => {
    try {
      const isManual = localStorage.getItem('elite_erp_theme_manual') === '1';
      const saved = localStorage.getItem('elite_erp_theme');
      const sysDark = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-color-scheme: dark)').matches;
      if (isManual && (saved === 'light' || saved === 'dark')) return saved;
      if (sysDark) return 'dark';
      return saved === 'light' ? 'light' : 'dark';
    } catch (e) {
      return 'dark';
    }
  });

  useEffect(() => {
    if (typeof window === 'undefined' || !window.matchMedia) return;
    const mq = window.matchMedia('(prefers-color-scheme: dark)');
    const handleOsThemeChange = (ev) => {
      try {
        if (localStorage.getItem('elite_erp_theme_manual') === '1') return;
      } catch (e) {}
      setThemeMode(ev.matches ? 'dark' : 'light');
    };
    mq.addEventListener?.('change', handleOsThemeChange);
    return () => mq.removeEventListener?.('change', handleOsThemeChange);
  }, []);

  const resetAllViewScrolls = () => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    const doReset = () => {
      try {
        window.scrollTo(0, 0);
        document.documentElement.scrollTop = 0;
        document.body.scrollTop = 0;
        document.body.classList.remove('is-scrolled-y');
        document.querySelectorAll('.content-area-wrap, .main-layout-container > section, .table-container, .table-responsive-wrapper').forEach((el) => {
          if (el && typeof el.scrollTop === 'number') el.scrollTop = 0;
        });
      } catch (e) {}
    };
    doReset();
    if (typeof requestAnimationFrame === 'function') {
      requestAnimationFrame(doReset);
    }
  };

  useEffect(() => {
    setShowNotificationDrawer(false);
    setMobileHeaderMoreOpen(false);
    setShowQuickActions(false);
    resetAllViewScrolls();
  }, [activeTab, activeDepartment]);

  useEffect(() => {
    const handleNavigateTabEvent = (e) => {
      const targetTab = e?.detail?.tab;
      if (targetTab) {
        setActiveTab(targetTab);
      }
    };
    window.addEventListener('elite-navigate-tab', handleNavigateTabEvent);
    return () => window.removeEventListener('elite-navigate-tab', handleNavigateTabEvent);
  }, []);

  const applyThemeDom = (mode) => {
    if (typeof document === 'undefined') return;
    const root = document.documentElement;
    root.setAttribute('data-theme', mode);
    root.style.colorScheme = mode;
    if (mode === 'light') {
      document.body.classList.remove('glass-theme-active');
      document.body.classList.add('light-theme-active');
    } else {
      document.body.classList.add('glass-theme-active');
      document.body.classList.remove('light-theme-active');
    }
    const metaTheme = document.querySelector('meta[name="theme-color"]');
    if (metaTheme) {
      metaTheme.setAttribute('content', mode === 'light' ? '#e2ebf8' : '#090f1d');
    }
  };

  useEffect(() => {
    applyThemeDom(themeMode);
    try {
      localStorage.setItem('elite_erp_theme', themeMode);
    } catch (e) { }
  }, [themeMode]);

  const toggleThemeMode = (e) => {
    const nextTheme = themeMode === 'dark' ? 'light' : 'dark';
    try {
      localStorage.setItem('elite_erp_theme_manual', '1');
    } catch (err) { }
    const reduceMotion = typeof window !== 'undefined' && window.matchMedia && window.matchMedia('(prefers-reduced-motion: reduce)').matches;
    if (typeof document !== 'undefined' && typeof document.startViewTransition === 'function' && !reduceMotion) {
      const rect = e?.currentTarget?.getBoundingClientRect?.();
      const x = rect ? rect.left + rect.width / 2 : (typeof e?.clientX === 'number' ? e.clientX : window.innerWidth / 2);
      const y = rect ? rect.top + rect.height / 2 : (typeof e?.clientY === 'number' ? e.clientY : window.innerHeight / 2);
      document.documentElement.style.setProperty('--vt-x', `${Math.round(x)}px`);
      document.documentElement.style.setProperty('--vt-y', `${Math.round(y)}px`);
      document.startViewTransition(() => {
        applyThemeDom(nextTheme);
        if (typeof ReactDOM.flushSync === 'function') {
          ReactDOM.flushSync(() => setThemeMode(nextTheme));
        } else {
          setThemeMode(nextTheme);
        }
      });
      return;
    }
    if (typeof document !== 'undefined' && !reduceMotion) {
      document.documentElement.classList.add('theme-switching');
      window.setTimeout(() => {
        document.documentElement.classList.remove('theme-switching');
      }, 520);
    }
    setThemeMode(nextTheme);
  };

  // Global 60fps pointer-reactive specular spotlight for Liquid Glass cards (Dark & Light)
  useEffect(() => {
    if (typeof window === 'undefined' || typeof document === 'undefined') return;
    if (window.matchMedia && (window.matchMedia('(pointer: coarse)').matches || window.matchMedia('(prefers-reduced-motion: reduce)').matches)) {
      return;
    }
    const CARD_SELECTOR = '.glass-card-item, .glass-calc-card, .ent-stat-card, .stat-card, .metric-card, .fusing-metric-card, .phoenix-card, .phoenix-kpi-card, .task-card';
    let rafId = null;
    let lastEvent = null;

    const updateSpecular = () => {
      rafId = null;
      const ev = lastEvent;
      if (!ev || !ev.target || typeof ev.target.closest !== 'function') return;
      const card = ev.target.closest(CARD_SELECTOR);
      if (!card) return;
      const rect = card.getBoundingClientRect();
      if (!rect.width || !rect.height) return;
      card.style.setProperty('--glass-mx', `${Math.round(ev.clientX - rect.left)}px`);
      card.style.setProperty('--glass-my', `${Math.round(ev.clientY - rect.top)}px`);
    };

    const onPointerMove = (ev) => {
      lastEvent = ev;
      if (rafId === null) {
        rafId = window.requestAnimationFrame(updateSpecular);
      }
    };

    document.addEventListener('pointermove', onPointerMove, { passive: true });
    return () => {
      document.removeEventListener('pointermove', onPointerMove);
      if (rafId !== null) window.cancelAnimationFrame(rafId);
    };
  }, []);

  // Prevent mouse-wheel / trackpad scrolling from accidentally changing focused <input type="number"> values project-wide
  useEffect(() => {
    if (typeof document === 'undefined') return;
    const onWheel = (ev) => {
      const active = document.activeElement;
      if (
        active &&
        active.tagName === 'INPUT' &&
        active.type === 'number' &&
        (ev.target === active || active.contains?.(ev.target))
      ) {
        active.blur();
      }
    };
    document.addEventListener('wheel', onWheel, { capture: true, passive: true });
    return () => {
      document.removeEventListener('wheel', onWheel, { capture: true });
    };
  }, []);

  // Dynamically bind Multi-Entity Visual Accents to document :root
  useEffect(() => {
    const comp = getCompanyById(activeDepartment);
    if (!comp || typeof document === 'undefined') return;
    const root = document.documentElement;
    const color = comp.badgeColor || comp.iconColor || '#2563eb';
    const hex = color.replace('#', '');
    const r = parseInt(hex.substring(0, 2), 16) || 37;
    const g = parseInt(hex.substring(2, 4), 16) || 99;
    const b = parseInt(hex.substring(4, 6), 16) || 235;

    root.style.setProperty('--entity-accent', color);
    root.style.setProperty('--entity-accent-rgb', `${r}, ${g}, ${b}`);
    root.style.setProperty('--entity-gradient', comp.gradient || `linear-gradient(135deg, ${color}, #1d4ed8)`);
    root.style.setProperty('--entity-code', comp.code);
    root.style.setProperty('--entity-name', comp.name);
  }, [activeDepartment]);

  // Global listener for opening search from Barcode Sniffer HUD or external actions
  useEffect(() => {
    const handleOpenSearchEvent = () => {
      setShowGlobalSearch(true);
    };
    window.addEventListener('elite:open-global-search', handleOpenSearchEvent);
    return () => window.removeEventListener('elite:open-global-search', handleOpenSearchEvent);
  }, []);

  const handleSelectSearchResult = (item) => {
    if (!item) return;

    if (item.action === 'new_jobcard') {
      handleNavClick('jobcards_list', 'digital_print');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('elite-create-job-card'));
      }, 100);
    } else if (item.action === 'new_inward') {
      setIsBulkInwardOpen(true);
    } else if (item.action === 'view_stock') {
      if (activeDepartment === 'digital_print') {
        handleNavClick('jobcards_fabric', 'digital_print');
      } else {
        handleNavClick('inventory', 'elite_online');
      }
    } else if (item.action === 'new_invoice') {
      const entityRoute = getEntityRoutes(activeDepartment);
      dispatchErpDeepLink({
        moduleKey: 'billing',
        companyEntity: entityRoute.entity,
        subTab: 'create',
      });
      handleNavClick(entityRoute.billingTab, entityRoute.department);
    } else if (item.action === 'stitching_challan') {
      handleNavClick('jobcards_stitching_challan', 'stitching');
    } else if (item.action === 'refresh_data') {
      fetchData();
      triggerGlobalDataRefresh();
      if (typeof window !== 'undefined' && window.showToast) {
        window.showToast('Data refreshed successfully', 'success');
      }
    } else if (item.action === 'nav_approvals') {
      handleNavClick('admin');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('elite-switch-admin-tab', { detail: { tab: 'approvals' } }));
      }, 100);
    } else if (item.action === 'nav_backup') {
      handleNavClick('admin');
      setTimeout(() => {
        window.dispatchEvent(new CustomEvent('elite-switch-admin-tab', { detail: { tab: 'backup' } }));
      }, 100);
    } else if (item.tab) {
      handleNavClick(item.tab);
    } else if (item.type === 'jobcard') {
      const jobNo = item.recordRef || item.item?.jobNo || '';
      dispatchErpDeepLink({
        moduleKey: 'jobcards',
        companyEntity: item.companyEntity || 'Elite Digital Prints',
        docId: item.id || item.item?._id || '',
        recordId: item.id || item.item?._id || '',
        recordRef: jobNo,
        docNumber: jobNo,
        doc: item.item || null,
      });
      handleNavClick('jobcards_list', 'digital_print');
    } else if (item.type === 'invoice') {
      const invNo = item.recordRef || item.item?.invoiceNo || '';
      const target = resolveModuleRouteTarget({
        module: 'Billing',
        companyEntity: item.companyEntity || item.item?.companyEntity || activeDepartment,
        docType: 'invoice',
        recordRef: invNo,
      });
      dispatchErpDeepLink({
        ...target,
        docType: 'invoice',
        docId: item.id || item.item?._id || '',
        recordId: item.id || item.item?._id || '',
        recordRef: invNo,
        docNumber: invNo,
        doc: item.item?._id ? item.item : null,
      });
      handleNavClick(target.tab, target.department);
    } else if (item.type === 'party') {
      const partyRef = item.recordRef || item.item?.partyName || item.item?.name || '';
      dispatchErpDeepLink({
        moduleKey: 'crm',
        docId: item.id || '',
        recordId: item.id || '',
        recordRef: partyRef,
      });
      handleNavClick('jobcards_crm', activeDepartment || 'digital_print');
    } else if (item.type === 'inventory') {
      const skuRef = item.recordRef || item.item?.sku || item.item?.productName || '';
      dispatchErpDeepLink({
        moduleKey: 'inventory',
        docId: item.id || '',
        recordId: item.id || '',
        recordRef: skuRef,
      });
      handleNavClick('inventory', 'elite_online');
    } else if (item.route) {
      const parsed = resolveActiveRoute(item.route);
      if (parsed.tab && !parsed.isNotFound) {
        handleNavClick(parsed.tab, parsed.dept || null);
      } else {
        window.location.hash = item.route;
      }
    }
  };

  // PWA & Native App State Management
  const [deferredInstallPrompt, setDeferredInstallPrompt] = useState(null);
  const [isStandalone, setIsStandalone] = useState(() => {
    if (typeof window === 'undefined') return false;
    return window.matchMedia('(display-mode: standalone)').matches || Boolean(window.navigator.standalone);
  });
  const [showIosInstallHint, setShowIosInstallHint] = useState(() => {
    if (typeof window === 'undefined') return false;
    const isIos = /iPad|iPhone|iPod/.test(navigator.userAgent) && !window.MSStream;
    const isSafari = /Safari/.test(navigator.userAgent) && !/CriOS|FxiOS/.test(navigator.userAgent);
    const standalone = window.matchMedia('(display-mode: standalone)').matches || Boolean(window.navigator.standalone);
    const dismissed = localStorage.getItem('dismissed_ios_install_hint');
    return isIos && isSafari && !standalone && !dismissed;
  });
  const [isOnline, setIsOnline] = useState(() => (typeof navigator !== 'undefined' ? navigator.onLine : true));
  const [updateWaitingWorker, setUpdateWaitingWorker] = useState(null);

  // Capture beforeinstallprompt and appinstalled
  useEffect(() => {
    const handleBeforeInstall = (e) => {
      e.preventDefault();
      setDeferredInstallPrompt(e);
    };
    const handleAppInstalled = () => {
      setDeferredInstallPrompt(null);
      setIsStandalone(true);
    };
    window.addEventListener('beforeinstallprompt', handleBeforeInstall);
    window.addEventListener('appinstalled', handleAppInstalled);
    return () => {
      window.removeEventListener('beforeinstallprompt', handleBeforeInstall);
      window.removeEventListener('appinstalled', handleAppInstalled);
    };
  }, []);

  // Monitor Network Connectivity (Offline status)
  useEffect(() => {
    const handleOnline = () => setIsOnline(true);
    const handleOffline = () => setIsOnline(false);
    window.addEventListener('online', handleOnline);
    window.addEventListener('offline', handleOffline);
    return () => {
      window.removeEventListener('online', handleOnline);
      window.removeEventListener('offline', handleOffline);
    };
  }, []);

  // Monitor Service Worker Updates
  useEffect(() => {
    const handlePwaUpdate = (e) => {
      const reg = e.detail?.registration;
      if (reg && reg.waiting) {
        setUpdateWaitingWorker(reg.waiting);
      }
    };
    window.addEventListener('pwa-update-available', handlePwaUpdate);
    return () => window.removeEventListener('pwa-update-available', handlePwaUpdate);
  }, []);

  // Mobile / PWA Back-Gesture & Edge-Swipe Protection (prevents accidental app exit on left-to-right swipe)
  const mobileTabHistoryRef = useRef([]);
  const prevTabForHistoryRef = useRef(activeTab);
  const lastMobileExitSwipeRef = useRef(0);
  const isPoppingHistoryTabRef = useRef(false);
  const lastKnownHashRef = useRef(typeof window !== 'undefined' ? window.location.hash : '');
  const [showExitSwipeHint, setShowExitSwipeHint] = useState(false);

  const syncHashWithoutPopstate = (targetHash) => {
    if (typeof window === 'undefined' || !targetHash) return;
    lastKnownHashRef.current = targetHash;
    const currentState = window.history.state;
    const isMobileOrPwaNow =
      window.innerWidth <= 1024 ||
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true;
    const nextState = currentState && typeof currentState === 'object'
      ? currentState
      : (isMobileOrPwaNow ? { eliteAppGuard: true } : null);
    try {
      window.history.replaceState(nextState, '', targetHash);
    } catch (_) {
      window.location.hash = targetHash;
    }
  };

  useEffect(() => {
    const prev = prevTabForHistoryRef.current;
    if (prev && prev !== activeTab) {
      if (!isPoppingHistoryTabRef.current) {
        const stack = mobileTabHistoryRef.current;
        if (stack[stack.length - 1] !== prev) {
          stack.push(prev);
          if (stack.length > 15) stack.shift();
        }
      }
      isPoppingHistoryTabRef.current = false;
      prevTabForHistoryRef.current = activeTab;
    }
  }, [activeTab]);

  useEffect(() => {
    if (typeof window === 'undefined') return;
    const isMobileOrPwa = () =>
      window.innerWidth <= 1024 ||
      window.matchMedia?.('(display-mode: standalone)')?.matches ||
      window.navigator?.standalone === true;

    // Seed a single root history guard entry on mobile/PWA so 1 accidental swipe never exits the app
    if (isMobileOrPwa() && !window.history.state?.eliteAppGuard && !window.history.state?.eliteChatRoom) {
      try {
        window.history.pushState({ eliteAppGuard: true }, '');
      } catch (_) { }
    }

    const handlePopState = (e) => {
      // Programmatic window.location.hash assignments emit a synthetic popstate (state: null)
      // with a changed hash; never mistake them for a hardware/swipe Back press.
      if (window.location.hash !== lastKnownHashRef.current) {
        lastKnownHashRef.current = window.location.hash;
        if (isMobileOrPwa() && !e.state?.eliteAppGuard) {
          try { window.history.replaceState({ eliteAppGuard: true }, '', window.location.href); } catch (_) { }
        }
        return;
      }

      // If an open chat room inside Communication is being closed by Back, NEVER leave Communication
      if (
        window.__eliteChatRoomOpen ||
        (Date.now() - (window.__eliteChatConsumedBackAt || 0) < 450)
      ) {
        if (isMobileOrPwa() && !window.history.state?.eliteAppGuard) {
          try { window.history.pushState({ eliteAppGuard: true }, ''); } catch (_) { }
        }
        return;
      }

      // If we just popped back from a sub-view (like an open chat room) onto our guard state, let that view handle it
      if (e.state?.eliteAppGuard) {
        return;
      }

      if (mobileMenuOpen) {
        setMobileMenuOpen(false);
        if (isMobileOrPwa()) {
          try { window.history.pushState({ eliteAppGuard: true }, ''); } catch (_) { }
        }
        return;
      }

      if (showCompanyQuickSheet) {
        setShowCompanyQuickSheet(false);
        if (isMobileOrPwa()) {
          try { window.history.pushState({ eliteAppGuard: true }, ''); } catch (_) { }
        }
        return;
      }

      if (!isMobileOrPwa()) return;

      // Navigate back to previous in-app tab if history exists
      if (mobileTabHistoryRef.current.length > 0) {
        const previousTab = mobileTabHistoryRef.current.pop();
        if (previousTab && previousTab !== activeTabRef.current) {
          isPoppingHistoryTabRef.current = true;
          setActiveTab(previousTab);
          try { window.history.pushState({ eliteAppGuard: true }, ''); } catch (_) { }
          return;
        }
      }

      // At root screen: require a second Back swipe/press within 2.2s to exit app
      const now = Date.now();
      if (now - lastMobileExitSwipeRef.current < 2200) {
        setShowExitSwipeHint(false);
        return; // Allow OS/browser to exit
      }

      lastMobileExitSwipeRef.current = now;
      try { window.history.pushState({ eliteAppGuard: true }, ''); } catch (_) { }
      setShowExitSwipeHint(true);
      setTimeout(() => {
        if (Date.now() - lastMobileExitSwipeRef.current >= 2100) {
          setShowExitSwipeHint(false);
        }
      }, 2200);
    };

    // Prevent iOS Safari left-edge swipe from triggering OS back-snapshot accidentally
    const handleEdgeTouchStart = (e) => {
      if (!isMobileOrPwa()) return;
      if (e.touches && e.touches.length === 1) {
        const x = e.touches[0].clientX;
        const tag = e.target?.tagName;
        if (x >= 0 && x <= 26 && tag !== 'INPUT' && tag !== 'TEXTAREA' && tag !== 'SELECT') {
          e.preventDefault();
        }
      }
    };

    window.addEventListener('popstate', handlePopState);
    window.addEventListener('touchstart', handleEdgeTouchStart, { passive: false });
    return () => {
      window.removeEventListener('popstate', handlePopState);
      window.removeEventListener('touchstart', handleEdgeTouchStart);
    };
  }, [mobileMenuOpen, showCompanyQuickSheet]);

  // Keep navigation in app scope: external links open in browser
  useEffect(() => {
    const handleExternalLinks = (e) => {
      const anchor = e.target.closest('a');
      if (anchor && anchor.href) {
        try {
          const url = new URL(anchor.href, window.location.origin);
          if (url.origin !== window.location.origin) {
            anchor.target = '_blank';
            anchor.rel = 'noopener noreferrer';
          }
        } catch (err) { }
      }
    };
    document.addEventListener('click', handleExternalLinks);
    return () => document.removeEventListener('click', handleExternalLinks);
  }, []);

  const handleInstallClick = async () => {
    if (!deferredInstallPrompt) return;
    deferredInstallPrompt.prompt();
    const { outcome } = await deferredInstallPrompt.userChoice;
    if (outcome === 'accepted') {
      setDeferredInstallPrompt(null);
    }
  };

  const handleApplyUpdate = () => {
    try {
      sessionStorage.setItem('elite_user_requested_update', '1');
    } catch (_) {}
    if (updateWaitingWorker) {
      updateWaitingWorker.postMessage({ type: 'SKIP_WAITING' });
    } else {
      window.location.reload();
    }
  };

  // Lock body scroll when mobile drawer or company quick sheet is open
  useEffect(() => {
    if (mobileMenuOpen || showCompanyQuickSheet) {
      document.body.classList.add('body-scroll-lock');
    } else {
      document.body.classList.remove('body-scroll-lock');
    }
    return () => {
      document.body.classList.remove('body-scroll-lock');
    };
  }, [mobileMenuOpen, showCompanyQuickSheet]);

  const handleMenuButtonClick = (e) => {
    if (e && e.preventDefault) e.preventDefault();
    setMobileMenuOpen(prev => !prev);
  };

  // Preserve activeTab and activeDepartment across hard refreshes and browser history
  useEffect(() => {
    if (!isAuthenticated) {
      if (typeof document !== 'undefined') {
        const hash = String(window.location.hash || '').toLowerCase();
        document.title = (isClientPortalMode || hash.includes('client'))
          ? 'Client Login · Elite Edition ERP'
          : 'Sign In · Elite Edition ERP';
      }
      return;
    }

    if (isClientPortalMode) {
      if (typeof document !== 'undefined') {
        document.title = 'Client Portal · Elite Edition ERP';
      }
      return;
    }

    if (activeTab) {
      if (activeTab !== 'not-found' && activeTab !== 'no-access') {
        localStorage.setItem('elite_active_tab', activeTab);
        const { queryString } = parseHashRoute(window.location.hash);
        const targetHash = getCanonicalHashForTab(activeTab, queryString);
        const currentRoute = resolveActiveRoute(window.location.hash);
        if (currentRoute.tab !== activeTab) {
          syncHashWithoutPopstate(targetHash);
        } else {
          lastKnownHashRef.current = window.location.hash;
        }
      }
      if (typeof document !== 'undefined') {
        const unreadPrefix = chatUnreadCount > 0 ? `(${chatUnreadCount}) ` : '';
        const titleLabel = activeTab === 'not-found'
          ? '404 - Page Not Found'
          : activeTab === 'no-access'
            ? 'Access Restricted'
            : activeTab.replace(/^(ee|eo|ef|so|ew|yj|es|exedp)_/, '').replace(/_/g, ' ').replace(/\b\w/g, c => c.toUpperCase());
        document.title = `${unreadPrefix}${titleLabel} · Elite Edition ERP`;
      }
    }
  }, [isAuthenticated, isClientPortalMode, activeTab, chatUnreadCount]);

  useEffect(() => {
    if (activeDepartment) {
      localStorage.setItem('elite_active_dept', activeDepartment);
      localStorage.setItem('elite_active_department', activeDepartment);
    }
  }, [activeDepartment]);

  useEffect(() => {
    const handleResize = () => {
      setIsMobile(window.innerWidth <= 850);
      setIsCompactMobile(window.innerWidth < 430);
    };
    window.addEventListener('resize', handleResize);
    return () => window.removeEventListener('resize', handleResize);
  }, []);

  const isHasiUser = currentUser && (
    (currentUser.username && currentUser.username.toLowerCase() === 'hasi') ||
    (currentUser.name && currentUser.name.toLowerCase().includes('hasi'))
  );

  const [isEliteOnlineOpen, setIsEliteOnlineOpen] = useState(true);
  const [isSidebarCollapsed, setIsSidebarCollapsed] = useState(() => {
    const saved = localStorage.getItem('sidebar_collapsed');
    if (saved !== null) return saved === 'true';
    return typeof window !== 'undefined' ? window.innerWidth < 1024 : false;
  });
  const [mobileHeaderMoreOpen, setMobileHeaderMoreOpen] = useState(false);

  const toggleSidebarCollapse = () => {
    setIsSidebarCollapsed(prev => {
      const next = !prev;
      localStorage.setItem('sidebar_collapsed', String(next));
      return next;
    });
  };

  // Keyboard engine toggle listener for Ctrl+B
  useEffect(() => {
    const handleToggle = () => toggleSidebarCollapse();
    window.addEventListener('elite:toggle-sidebar', handleToggle);
    return () => window.removeEventListener('elite:toggle-sidebar', handleToggle);
  }, []);

  // Keyboard navigation for Left Navigation Sidebar (ArrowUp / ArrowDown / Enter / Space / Esc / ArrowRight)
  const handleSidebarKeyDown = (e) => {
    const navContainer = document.getElementById('erp-sidebar-nav');
    if (!navContainer) return;

    const buttons = Array.from(
      navContainer.querySelectorAll('button[data-sidebar-nav="true"]:not([disabled])')
    );
    if (!buttons.length) return;

    const activeIndex = buttons.indexOf(document.activeElement);

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      const nextIndex = activeIndex < buttons.length - 1 ? activeIndex + 1 : 0;
      buttons[nextIndex]?.focus();
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      const prevIndex = activeIndex > 0 ? activeIndex - 1 : buttons.length - 1;
      buttons[prevIndex]?.focus();
    } else if (e.key === 'Home') {
      e.preventDefault();
      buttons[0]?.focus();
    } else if (e.key === 'End') {
      e.preventDefault();
      buttons[buttons.length - 1]?.focus();
    } else if (e.key === 'Enter' || e.key === ' ') {
      e.preventDefault();
      if (document.activeElement && typeof document.activeElement.click === 'function') {
        document.activeElement.click();
      }
    } else if (e.key === 'ArrowRight') {
      e.preventDefault();
      const content = document.getElementById('main-content-area');
      if (content) {
        const firstInteractive = content.querySelector('input:not([type="hidden"]):not([disabled]), button:not([disabled]), [tabindex="0"]');
        if (firstInteractive) {
          firstInteractive.focus();
        } else {
          content.focus();
        }
      }
    } else if (e.key === 'Escape') {
      e.preventDefault();
      const content = document.getElementById('main-content-area');
      if (content) content.focus();
    }
  };

  // Department permission helpers
  const ELITE_ONLINE_PERMISSIONS = ['dashboard', 'elite_online', 'inventory', 'catalog', 'returns', 'sales', 'eo_scan_pack', 'reports', 'unicommerce', 'myntra', 'eo_complaints', 'eo_expenses', 'eo_settings', 'eo_raw_materials'];
  const ELITE_EDITION_PERMISSIONS = ['ee_dashboard', 'ee_rfd', 'ee_stitching', 'ee_invoices', 'ee_complaints', 'ee_settings', 'ee_expenses', 'ee_raw_materials'];
  const ELITE_FABTEX_PERMISSIONS = ['ef_dashboard', 'ef_rfd', 'ef_invoices', 'ef_complaints', 'ef_settings', 'ef_expenses', 'ef_raw_materials'];
  const SOBISE_PERMISSIONS = ['so_dashboard', 'so_rfd', 'so_invoices', 'so_complaints', 'so_settings', 'so_expenses', 'so_raw_materials'];
  const ETHNO_WEAR_PERMISSIONS = ['ew_invoices', 'ew_dashboard', 'ew_design', 'ew_rfd', 'ew_complaints', 'ew_settings', 'ew_expenses', 'ew_raw_materials'];
  const YAMUNAJI_PERMISSIONS = ['yj_rfd', 'yj_invoices', 'yj_dashboard', 'yj_complaints', 'yj_settings', 'yj_expenses', 'yj_raw_materials'];
  const EDP_PERMISSIONS = ['jobcards', 'jobcards_status_dashboard', 'jobcards_status', 'jobcards_printing_log', 'jobcards_fabric', 'jobcards_billing', 'jobcards_costing', 'jobcards_engine', 'jobcards_list', 'jobcards_tracking', 'jobcards_catalogue', 'jobcards_sample', 'jobcards_master', 'designer_screen', 'designer_module', 'jobcards_settings', 'jobcards_raw_materials', 'jobcards_complain', 'jobcards_complaints', 'complaint_dashboard', 'complaint_create', 'jobcards_expense', 'jobcards_expenses', 'expense_dashboard', 'expense_create', 'jobcards_crm', 'crm_department', 'crm', 'crm_profiles', 'crm_leads', 'jobcards_master_ai', 'master_ai_agent', 'jobcards_business_connection', 'business_connection'];
  const STITCHING_PERMISSIONS = [
    'es_dashboard', 'stitching_jobcards', 'stitching_design', 'stitching_fabric', 'stitching_settings',
    'jobcards_stitching_challan', 'jobcards_stitching_settings', 'stitching', 'es_complaints', 'es_expenses', 'es_raw_materials'
  ];

  const MASTER_ADMIN_EMAIL = 'harshitsidapara2468@gmail.com';
  const isMasterOrMainAdmin = Boolean(
    currentUser?.role === 'super_admin' ||
    currentUser?.role === 'main_admin' ||
    currentUser?.isMainAdmin === true ||
    (currentUser?.email || '').toLowerCase() === MASTER_ADMIN_EMAIL ||
    (currentUser?.username || '').toLowerCase() === 'admin'
  );

  const isSuperOrAdmin = Boolean(
    isMasterOrMainAdmin ||
    currentUser?.role === 'admin' ||
    currentUser?.isAdmin === true
  );

  const isCompanyAllowed = (companyNameOrId) => {
    if (!currentUser) return false;
    if (isMasterOrMainAdmin) return true;
    if (Array.isArray(currentUser.allowedCompanies)) {
      if (currentUser.allowedCompanies.length === 0) return false;
      const target = String(companyNameOrId || '').toLowerCase().trim();
      // Match EON / Elite Online
      if (target === 'eon' || target === 'elite online' || target === 'elite_online') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'eon' || l === 'elite online' || l === 'elite_online';
        });
      }
      // Match EDP / Elite Digital Print / Elite Digital Prints
      if (target === 'edp' || target === 'elite digital print' || target === 'elite digital prints' || target === 'digital_print' || target === 'digital_prints') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'edp' || l === 'elite digital print' || l === 'elite digital prints' || l === 'digital_print' || l === 'digital_prints';
        });
      }
      // Match ES / Elite Stitching
      if (target === 'es' || target === 'elite stitching' || target === 'stitching') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'es' || l === 'elite stitching' || l === 'stitching';
        });
      }
      // Match EE / Elite Edition
      if (target === 'ee' || target === 'elite edition' || target === 'elite_edition') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'ee' || l === 'elite edition' || l === 'elite_edition';
        });
      }
      // Match EF / Elite Fabtex
      if (target === 'ef' || target === 'elite fabtex' || target === 'elite_fabtex') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'ef' || l === 'elite fabtex' || l === 'elite_fabtex';
        });
      }
      // Match Sobise
      if (target === 'so' || target === 'sobise') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'so' || l === 'sobise';
        });
      }
      // Match EW / Ethno wear
      if (target === 'ew' || target === 'ethno wear' || target === 'ethno_wear') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'ew' || l === 'ethno wear' || l === 'ethno_wear';
        });
      }
      // Match YJ / Yamunaji
      if (target === 'yj' || target === 'yamunaji' || target === 'yamuna ji' || target === 'yamuna') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'yj' || l === 'yamunaji' || l === 'yamuna ji' || l === 'yamuna';
        });
      }
      // Match EXEDP / Old EDP
      if (target === 'exedp' || target === 'ex-edp' || target === 'ex_edp' || target === 'old edp') {
        return currentUser.allowedCompanies.some(c => {
          const l = String(c).toLowerCase().trim();
          return l === 'exedp' || l === 'ex-edp' || l === 'ex_edp' || l === 'old edp' || l === 'edp' || l === 'elite digital print' || l === 'elite digital prints';
        });
      }
      return currentUser.allowedCompanies.some(c => String(c).toLowerCase().trim() === target);
    }
    return false;
  };

  useEffect(() => {
    const handleHashChange = () => {
      lastKnownHashRef.current = window.location.hash;
      const route = resolveActiveRoute(window.location.hash);
      window.__ELITE_ROUTER_QUERY = route.query;
      window.dispatchEvent(new CustomEvent('elite-route-change', { detail: route }));
      if (route.isNotFound) {
        setNotFoundHash(window.location.hash || `#${route.path || ''}`);
        setActiveTab('not-found');
        return;
      }
      if (route.tab) {
        const targetDept = route.dept || getDepartmentForTab(route.tab);
        const deptForbidden = Boolean(targetDept && !isMasterOrMainAdmin && !isCompanyAllowed(targetDept));
        if (deptForbidden) {
          setActiveTab('no-access');
          return;
        }
        if (route.tab === 'admin' && !isSuperOrAdmin) {
          setActiveTab('no-access');
          return;
        }
        if (route.tab !== activeTab) {
          setActiveTab(route.tab);
          if (targetDept && targetDept !== activeDepartment) {
            setActiveDepartment(targetDept);
          }
        }
        if (route.query?.id || route.query?.ref) {
          const dlTarget = resolveModuleRouteTarget({
            module: route.tab,
            companyEntity: route.query.company || route.dept || targetDept || '',
            docType: route.query.type || '',
            recordRef: route.query.ref || '',
          });
          dispatchErpDeepLink({
            ...dlTarget,
            docType: route.query.type || dlTarget.subTab || '',
            docId: route.query.id || '',
            recordId: route.query.id || '',
            recordRef: route.query.ref || '',
            docNumber: route.query.ref || '',
            subTab: route.query.subtab || dlTarget.subTab || '',
          });
        }
      }
    };
    window.addEventListener('hashchange', handleHashChange);
    return () => window.removeEventListener('hashchange', handleHashChange);
  }, [activeTab, activeDepartment, isMasterOrMainAdmin, isSuperOrAdmin, currentUser]);

  const hasEliteOnlineAccess = isMasterOrMainAdmin || isCompanyAllowed('elite_online');
  const hasDigitalPrintAccess = isMasterOrMainAdmin || isCompanyAllowed('digital_print');
  const hasStitchingAccess = false;
  const hasEliteEditionAccess = isMasterOrMainAdmin || isCompanyAllowed('elite_edition');
  const hasEliteFabtexAccess = isMasterOrMainAdmin || isCompanyAllowed('elite_fabtex');
  const hasSobiseAccess = isMasterOrMainAdmin || isCompanyAllowed('sobise');
  const hasEthnoWearAccess = isMasterOrMainAdmin || isCompanyAllowed('ethno_wear');
  const hasYamunajiAccess = isMasterOrMainAdmin || isCompanyAllowed('yamunaji');
  const hasExedpAccess = isMasterOrMainAdmin || isCompanyAllowed('exedp');

  const hasCommunicationAccess = !currentUser || isSuperOrAdmin ||
    Boolean(currentUser?.canBroadcastChat) ||
    Boolean(currentUser?.permissions?.some(p => ['workspace', 'communication', 'interdept-communication', 'chat'].includes(p)));

  const hasTaskAccess = !currentUser || isSuperOrAdmin ||
    Boolean(currentUser?.canManageTasks) ||
    Boolean(currentUser?.permissions?.some(p => ['task_management', 'task-manager', 'tasks', 'task'].includes(p)));

  const hasWorkspaceAccess = hasCommunicationAccess || hasTaskAccess;

  const getFirstJobCardsTab = () => {
    if (!currentUser || isSuperOrAdmin) return 'jobcards';
    const subTabs = ['jobcards', 'jobcards_sample', 'jobcards_printing_log', 'jobcards_fusing_log', 'jobcards_fabric', 'jobcards_billing', 'jobcards_costing', 'jobcards_engine', 'jobcards_list', 'jobcards_tracking', 'jobcards_catalogue', 'jobcards_master', 'designer_screen', 'jobcards_settings', 'jobcards_raw_materials', 'jobcards_complain', 'jobcards_qa'];
    const allowed = subTabs.filter(t => currentUser.permissions?.includes(t));
    return allowed[0] || 'no-access';
  };

  const getFirstOnlineTab = () => {
    if (!currentUser || isSuperOrAdmin) return 'dashboard';
    const allowed = ELITE_ONLINE_PERMISSIONS.filter(t => currentUser.permissions?.includes(t));
    return allowed[0] || 'no-access';
  };

  const getFirstEETab = () => {
    if (!currentUser || isSuperOrAdmin) return 'ee_dashboard';
    const allowed = ELITE_EDITION_PERMISSIONS.filter(t => currentUser.permissions?.includes(t));
    return allowed[0] || 'no-access';
  };

  const getFirstEFTab = () => {
    if (!currentUser || isSuperOrAdmin) return 'ef_dashboard';
    const allowed = ELITE_FABTEX_PERMISSIONS.filter(t => currentUser.permissions?.includes(t));
    return allowed[0] || 'no-access';
  };

  const getFirstSOTab = () => {
    if (!currentUser || isSuperOrAdmin) return 'so_dashboard';
    const allowed = SOBISE_PERMISSIONS.filter(t => currentUser.permissions?.includes(t));
    return allowed[0] || 'no-access';
  };

  const getFirstEWTab = () => {
    if (!currentUser || isSuperOrAdmin) return 'ew_invoices';
    const allowed = ETHNO_WEAR_PERMISSIONS.filter(t => currentUser.permissions?.includes(t));
    return allowed.includes('ew_invoices') ? 'ew_invoices' : (allowed[0] || 'no-access');
  };

  const getFirstYJTab = () => {
    if (!currentUser || isSuperOrAdmin) return 'yj_dashboard';
    const allowed = YAMUNAJI_PERMISSIONS.filter(t => currentUser.permissions?.includes(t));
    if (allowed.includes('yj_dashboard')) return 'yj_dashboard';
    if (allowed.includes('yj_invoices')) return 'yj_invoices';
    return allowed[0] || 'no-access';
  };

  const getFirstStitchingTab = () => {
    if (!currentUser || isSuperOrAdmin) return 'es_dashboard';
    const perms = currentUser.permissions || [];
    if (perms.includes('es_dashboard')) return 'es_dashboard';
    if (perms.includes('stitching_jobcards') || perms.includes('jobcards_list')) return 'jobcards_list';
    if (perms.includes('stitching_design') || perms.includes('jobcards_catalogue')) return 'jobcards_catalogue';
    if (perms.includes('es_invoices') || perms.includes('stitching_invoices')) return 'es_invoices';
    if (perms.includes('es_raw_materials')) return 'es_raw_materials';
    if (perms.includes('stitching_fabric') || perms.includes('jobcards_stitching_challan') || perms.includes('jobcards_fabric')) return 'jobcards_stitching_challan';
    if (perms.includes('es_complaints')) return 'es_complaints';
    if (perms.includes('stitching_settings') || perms.includes('jobcards_stitching_settings') || perms.includes('es_settings')) return 'es_settings';
    return 'no-access';
  };

  const goToDepartmentDashboard = () => {
    let target = 'dashboard';
    if (activeDepartment === 'digital_print' && hasDigitalPrintAccess) target = getFirstJobCardsTab();
    else if (activeDepartment === 'stitching' && hasStitchingAccess) target = getFirstStitchingTab();
    else if (activeDepartment === 'elite_edition' && hasEliteEditionAccess) target = getFirstEETab();
    else if (activeDepartment === 'elite_fabtex' && hasEliteFabtexAccess) target = getFirstEFTab();
    else if (activeDepartment === 'sobise' && hasSobiseAccess) target = getFirstSOTab();
    else if (activeDepartment === 'ethno_wear' && hasEthnoWearAccess) target = getFirstEWTab();
    else if (activeDepartment === 'yamunaji' && hasYamunajiAccess) target = getFirstYJTab();
    else if (activeDepartment === 'exedp' && hasExedpAccess) target = 'exedp_invoices';
    else if (activeDepartment === 'elite_online' && hasEliteOnlineAccess) target = getFirstOnlineTab();
    else if (hasCommunicationAccess) target = 'communication';
    else if (hasTaskAccess) target = 'task_management';
    else target = 'no-access';

    setActiveTab(target);
    if (typeof window !== 'undefined' && target !== 'no-access') {
      syncHashWithoutPopstate(getCanonicalHashForTab(target));
    }
  };

  // Sync activeDepartment when activeTab changes
  useEffect(() => {
    if (activeTab === 'jobcards_stitching_challan' || activeTab === 'jobcards_stitching_settings' || activeTab.startsWith('es_')) {
      setActiveDepartment('stitching');
      return;
    }
    if (activeDepartment === 'stitching' && (activeTab === 'jobcards_list' || activeTab === 'jobcards_catalogue' || activeTab === 'jobcards_fabric')) return;
    if (activeTab.startsWith('jobcards') || activeTab === 'business_connection' || activeTab === 'crm' || activeTab === 'master_ai_agent') {
      setActiveDepartment('digital_print');
    } else if (activeTab.startsWith('ee_')) {
      setActiveDepartment('elite_edition');
    } else if (activeTab.startsWith('ef_')) {
      setActiveDepartment('elite_fabtex');
    } else if (activeTab.startsWith('so_')) {
      setActiveDepartment('sobise');
    } else if (activeTab.startsWith('ew_')) {
      setActiveDepartment('ethno_wear');
    } else if (activeTab.startsWith('yj_')) {
      setActiveDepartment('yamunaji');
    } else if (activeTab.startsWith('exedp_')) {
      setActiveDepartment('exedp');
    } else if (activeTab.startsWith('eo_') || ELITE_ONLINE_PERMISSIONS.includes(activeTab)) {
      setActiveDepartment('elite_online');
    }
  }, [activeTab, activeDepartment]);

  useEffect(() => {
    const handleNavTab = (e) => {
      if (e && e.detail) {
        if (typeof e.detail === 'string') {
          setActiveTab(e.detail);
        } else if (typeof e.detail === 'object' && e.detail.screen) {
          if (e.detail.department) {
            setActiveDepartment(e.detail.department);
          }
          setActiveTab(e.detail.screen);
          if (e.detail.searchQuery) {
            window.dispatchEvent(new CustomEvent('erp:set-search-query', { detail: e.detail.searchQuery }));
          }
        }
      }
    };
    window.addEventListener('elite-navigate-tab', handleNavTab);
    window.addEventListener('erp:navigate', handleNavTab);
    return () => {
      window.removeEventListener('elite-navigate-tab', handleNavTab);
      window.removeEventListener('erp:navigate', handleNavTab);
    };
  }, []);

  // Auto-switch department if user lacks permission for current activeDepartment
  useEffect(() => {
    if (!currentUser || isMasterOrMainAdmin) return;
    const allowedDepts = [];
    if (isCompanyAllowed('elite_online') && hasEliteOnlineAccess) allowedDepts.push('elite_online');
    if (isCompanyAllowed('digital_print') && hasDigitalPrintAccess) allowedDepts.push('digital_print');
    if (isCompanyAllowed('stitching') && hasStitchingAccess) allowedDepts.push('stitching');
    if (isCompanyAllowed('elite_edition') && hasEliteEditionAccess) allowedDepts.push('elite_edition');
    if (isCompanyAllowed('elite_fabtex') && hasEliteFabtexAccess) allowedDepts.push('elite_fabtex');
    if (isCompanyAllowed('sobise') && hasSobiseAccess) allowedDepts.push('sobise');
    if (isCompanyAllowed('ethno_wear') && hasEthnoWearAccess) allowedDepts.push('ethno_wear');
    if (isCompanyAllowed('yamunaji') && hasYamunajiAccess) allowedDepts.push('yamunaji');
    if (isCompanyAllowed('exedp') && hasExedpAccess) allowedDepts.push('exedp');

    if (allowedDepts.length > 0) {
      if (!allowedDepts.includes(activeDepartment)) {
        const targetDept = allowedDepts[0];
        setActiveDepartment(targetDept);
        if (!['communication', 'workspace', 'task_management'].includes(activeTab)) {
          if (targetDept === 'stitching') setActiveTab(getFirstStitchingTab());
          else if (targetDept === 'digital_print') setActiveTab(getFirstJobCardsTab());
          else if (targetDept === 'elite_edition') setActiveTab(getFirstEETab());
          else if (targetDept === 'elite_fabtex') setActiveTab(getFirstEFTab());
          else if (targetDept === 'sobise') setActiveTab(getFirstSOTab());
          else if (targetDept === 'ethno_wear') setActiveTab(getFirstEWTab());
          else if (targetDept === 'yamunaji') setActiveTab(getFirstYJTab());
          else if (targetDept === 'elite_online') setActiveTab(getFirstOnlineTab());
          else if (targetDept === 'exedp') setActiveTab('exedp_invoices');
        }
      }
    } else {
      if (!['communication', 'workspace', 'task_management'].includes(activeTab)) {
        if (hasCommunicationAccess) {
          setActiveTab('communication');
        } else if (hasTaskAccess) {
          setActiveTab('task_management');
        } else {
          setActiveTab('no-access');
        }
      }
    }
  }, [currentUser?.role, JSON.stringify(currentUser?.permissions || []), JSON.stringify(currentUser?.allowedCompanies || []), activeDepartment, hasEliteOnlineAccess, hasDigitalPrintAccess, hasStitchingAccess, hasEliteEditionAccess, hasEliteFabtexAccess, hasSobiseAccess, hasEthnoWearAccess, hasYamunajiAccess, hasExedpAccess, hasCommunicationAccess, hasTaskAccess, isMasterOrMainAdmin, isSuperOrAdmin]);

  const handleNavClick = (tab, explicitDept = null) => {
    const navDept = explicitDept || getDepartmentForTab(tab);
    if (navDept) {
      if (navDept !== activeDepartment) setActiveDepartment(navDept);
      try {
        localStorage.setItem('elite_active_dept', navDept);
        localStorage.setItem('elite_active_department', navDept);
      } catch (e) { }
    }
    setActiveTab(tab);
    setMobileMenuOpen(false);
    setMobileHeaderMoreOpen(false);
    setShowQuickActions(false);
    resetAllViewScrolls();
    if (typeof window !== 'undefined') {
      const canonical = getCanonicalHashForTab(tab);
      if (canonical) {
        syncHashWithoutPopstate(canonical);
      }
    }
  };

  useEffect(() => {
    if (typeof document === 'undefined') return;
    const active = mobileMenuOpen || showCompanyQuickSheet;
    document.body.classList.toggle('erp-sheet-depth-active', active);
    if (active) {
      soundEffects.playGlassWhoosh();
    }
    return () => {
      document.body.classList.remove('erp-sheet-depth-active');
    };
  }, [mobileMenuOpen, showCompanyQuickSheet]);

  const handleSwitchDepartment = (dept) => {
    soundEffects.playGlassWhoosh();
    curtainTimersRef.current.forEach((id) => clearTimeout(id));
    curtainTimersRef.current = [];
    setCompanyCurtain(null);

    const comp = getCompanyById(dept);

    setActiveDepartment(dept);
    try {
      localStorage.setItem('elite_active_dept', dept);
      localStorage.setItem('elite_active_department', dept);
    } catch (e) { }
    socketManager.setCompany(dept, comp?.code);
    // Keep catalogItems & parties cached across company switches to avoid re-fetching 10,000+ records
    setSales([]);
    triggerGlobalDataRefresh('company-switch');
    let nextTab = 'dashboard';
    if (dept === 'digital_print') {
      nextTab = getFirstJobCardsTab();
    } else if (dept === 'stitching') {
      nextTab = 'es_dashboard';
    } else if (dept === 'elite_edition') {
      nextTab = 'ee_dashboard';
    } else if (dept === 'elite_fabtex') {
      nextTab = 'ef_dashboard';
    } else if (dept === 'sobise') {
      nextTab = 'so_dashboard';
    } else if (dept === 'ethno_wear') {
      nextTab = 'ew_invoices';
    } else if (dept === 'yamunaji') {
      nextTab = getFirstYJTab();
    } else if (dept === 'elite_online') {
      nextTab = getFirstOnlineTab();
    } else if (dept === 'exedp') {
      nextTab = 'exedp_invoices';
    }
    mobileTabHistoryRef.current = [];
    prevTabForHistoryRef.current = nextTab;
    setActiveTab(nextTab);
    if (typeof window !== 'undefined' && nextTab && nextTab !== 'no-access') {
      syncHashWithoutPopstate(getCanonicalHashForTab(nextTab));
    }
  };

  // Handle Service Worker notification click routing (Android/iOS background push -> exact chat room/message)
  useEffect(() => {
    if (typeof window === 'undefined') return;

    const routeFromPushPayload = (urlStr, data = {}) => {
      try {
        const parsed = new URL(urlStr || '/communication', window.location.origin);
        const roomId = data?.roomId || parsed.searchParams.get('room') || '';
        const messageId = data?.messageId || parsed.searchParams.get('msg') || null;
        if (roomId || parsed.pathname.includes('/communication') || data?.type === 'chat_message' || data?.type === 'mention') {
          if (roomId) {
            const jumpDetail = { roomId: String(roomId), messageId: messageId ? String(messageId) : null };
            window.__elitePendingChatJump = jumpDetail;
            setActiveTab('communication');
            setMobileMenuOpen(false);
            setShowNotificationDrawer(false);
            setTimeout(() => {
              window.dispatchEvent(new CustomEvent('elite-open-chat-room', { detail: jumpDetail }));
            }, 60);
          } else {
            setActiveTab('communication');
            setMobileMenuOpen(false);
            setShowNotificationDrawer(false);
          }
        }
      } catch (_) { }
    };

    // Cold-start URL check (when tapping an OS push notification while app was closed)
    const params = new URLSearchParams(window.location.search || '');
    const urlRoom = params.get('room');
    const urlMsg = params.get('msg');
    if (urlRoom || window.location.pathname === '/communication') {
      routeFromPushPayload(window.location.href, { roomId: urlRoom, messageId: urlMsg });
    }

    const handleSwMessage = (event) => {
      if (event?.data?.type === 'NAVIGATE_TO_ROUTE') {
        routeFromPushPayload(event.data.url, event.data.data || {});
      }
    };

    if ('serviceWorker' in navigator) {
      navigator.serviceWorker.addEventListener('message', handleSwMessage);
    }
    return () => {
      if ('serviceWorker' in navigator) {
        navigator.serviceWorker.removeEventListener('message', handleSwMessage);
      }
    };
  }, []);

  // Auto-request Push Notification permission on site open & register browser Web Push (once per user session)
  const subscribedPushUserRef = useRef(null);
  useEffect(() => {
    const userId = currentUser?._id || currentUser?.id;
    if (isAuthenticated && userId && subscribedPushUserRef.current !== String(userId)) {
      subscribedPushUserRef.current = String(userId);
      const subscribePush = async () => {
        try {
          if ('Notification' in window) {
            if (Notification.permission === 'default') {
              const perm = await Notification.requestPermission();
              if (perm === 'granted') {
                await webPushClient.subscribeToPush(userId);
                triggerPushNotification('Push Notifications Active 🔔', 'You will receive real-time popups for Chat, Tasks, and Operations.', 'success');
              }
            } else if (Notification.permission === 'granted') {
              await webPushClient.subscribeToPush(userId);
            }
          }
        } catch (e) {
          console.warn('[App] Push notification subscription error:', e);
        }
      };
      subscribePush();
    } else if (!isAuthenticated) {
      subscribedPushUserRef.current = null;
    }
  }, [isAuthenticated, currentUser?._id, currentUser?.id]);

  // Tab permission validation — STRICT enforcement of company + screen permissions (fixes C-001, C-006, C-010)
  useEffect(() => {
    if (!isAuthenticated || !currentUser) return;
    if (api.isClientUser() || currentUser.isClient || currentUser.role === 'Client') return;
    if (activeTab === 'not-found' || activeTab === 'no-access') return;

    const ALL_SYSTEM_TABS = [
      'dashboard', 'workspace', 'communication', 'task_management', 'tasks', 'task', 'task-manager', 'elite_online', 'inventory', 'catalog', 'returns', 'sales', 'reports', 'unicommerce', 'myntra', 'admin',
      'ee_dashboard', 'ee_rfd', 'ee_stitching', 'ee_invoices', 'ee_settings', 'ee_complaints', 'ee_expenses', 'ee_raw_materials',
      'ef_dashboard', 'ef_rfd', 'ef_invoices', 'ef_settings', 'ef_complaints', 'ef_expenses', 'ef_raw_materials',
      'so_dashboard', 'so_rfd', 'so_invoices', 'so_settings', 'so_complaints', 'so_expenses', 'so_raw_materials',
      'ew_dashboard', 'ew_design', 'ew_rfd', 'ew_invoices', 'ew_settings', 'ew_complaints', 'ew_expenses', 'ew_raw_materials',
      'yj_dashboard', 'yj_rfd', 'yj_invoices', 'yj_settings', 'yj_complaints', 'yj_expenses', 'yj_raw_materials',
      'es_dashboard', 'es_invoices', 'es_finance', 'stitching_invoices', 'stitching_finance', 'es_settings', 'es_complaints', 'es_expenses', 'es_raw_materials', 'eo_scan_pack', 'eo_complaints', 'eo_expenses', 'eo_settings', 'eo_raw_materials', 'raw_materials',
      'exedp_dashboard', 'exedp_invoices', 'exedp_expenses',
      'jobcards', 'jobcards_list', 'jobcards_catalogue', 'jobcards_tracking', 'jobcards_master', 'jobcards_fabric', 'jobcards_raw_materials', 'jobcards_settings',
      'jobcards_stitching_challan', 'jobcards_stitching_settings', 'job_challan',
      'jobcards_printing_log', 'jobcards_fusing_log', 'jobcards_print_entry', 'jobcards_billing', 'jobcards_costing', 'jobcards_engine', 'jobcards_split_view', 'jobcards_challan', 'jobcards_complain', 'jobcards_expense',
      'jobcards_expenses', 'expense_dashboard', 'expense_create', 'expenses', 'jobcards_qa', 'qa', 'qa_dashboard', 'jobcards_crm', 'crm_department', 'crm', 'crm_profiles', 'crm_leads', 'jobcards_master_ai', 'master_ai_agent',
      'jobcards_business_connection', 'business_connection', 'complaint_dashboard', 'complaint_create', 'eo_invoices',
      'designer_screen', 'designer_module', 'designer', 'reconciliation', 'ledger-reconciliation', 'voucher', 'voucher_entry', 'jobcards_complaints'
    ];

    if (!isSuperOrAdmin && activeTab === 'admin') {
      setActiveTab('no-access');
      return;
    }

    // Master / Main Admin: full access across all companies & tabs
    if (isMasterOrMainAdmin) {
      if (!ALL_SYSTEM_TABS.includes(activeTab) && !activeTab.startsWith('yj_') && !activeTab.startsWith('ew_') && !activeTab.startsWith('so_') && !activeTab.startsWith('ef_') && !activeTab.startsWith('ee_') && !activeTab.startsWith('es_') && !activeTab.startsWith('eo_') && !activeTab.startsWith('jobcards')) {
        setActiveTab('not-found');
      }
      return;
    }

    // Company Admin (non-Main-Admin): full access strictly within their assigned allowedCompanies
    const routeDept = getDepartmentForTab(activeTab);
    if (isSuperOrAdmin) {
      if (['communication', 'workspace', 'task_management', 'tasks', 'task', 'task-manager', 'admin'].includes(activeTab)) return;
      if (['job_challan', 'raw_materials', 'reconciliation', 'ledger-reconciliation', 'voucher', 'voucher_entry'].includes(activeTab)) {
        if (activeDepartment && isCompanyAllowed(activeDepartment)) return;
        setActiveTab('no-access');
        return;
      }
      if (routeDept && isCompanyAllowed(routeDept)) return;
      if (activeTab === 'dashboard' && !isCompanyAllowed('elite_online')) {
        goToDepartmentDashboard();
        return;
      }
      setActiveTab('no-access');
      return;
    }

    // Standard Users: strict check of BOTH allowedCompanies AND explicit screen permissions
    if (['communication', 'workspace'].includes(activeTab)) {
      if (!hasCommunicationAccess) setActiveTab('no-access');
      return;
    }
    if (activeTab === 'task_management') {
      if (!hasTaskAccess) setActiveTab('no-access');
      return;
    }

    const effectiveDept = routeDept || activeDepartment;
    if (activeTab === 'dashboard' && !isCompanyAllowed('elite_online')) {
      goToDepartmentDashboard();
      return;
    }
    if (effectiveDept && !isCompanyAllowed(effectiveDept)) {
      setActiveTab('no-access');
      return;
    }

    const userPerms = Array.isArray(currentUser.permissions) ? currentUser.permissions : [];
    const isAllowed = userPerms.some(p => {
      if (p === activeTab) return true;
      if (activeTab === 'catalog' && p === 'inventory') return true;
      if (activeTab === 'jobcards' && (p === 'jobcards' || p === 'jobcards_list' || p === 'jobcards_sample')) return true;
      if ((activeTab === 'jobcards_status_dashboard' || activeTab === 'jobcards_status') && (p === 'jobcards_status_dashboard' || p === 'jobcards_status' || p === 'jobcards_list' || p === 'jobcards_tracking')) return true;
      if (activeTab === 'jobcards_list' && (p === 'stitching_jobcards' || p === 'jobcards_list' || p === 'jobcards')) return true;
      if (activeTab === 'jobcards_catalogue' && (p === 'stitching_design' || p === 'jobcards_catalogue' || p === 'jobcards')) return true;
      if ((activeTab === 'jobcards_stitching_challan' || activeTab === 'jobcards_fabric') && (p === 'stitching_fabric' || p === 'jobcards_stitching_challan' || p === 'jobcards_fabric')) return true;
      if ((activeTab === 'jobcards_stitching_settings' || activeTab === 'es_settings') && (p === 'stitching_settings' || p === 'jobcards_stitching_settings' || p === 'es_settings')) return true;
      if ((activeTab === 'es_invoices' || activeTab === 'stitching_invoices' || activeTab === 'es_finance') && (p === 'es_invoices' || p === 'stitching_invoices' || p === 'es_finance')) return true;
      if ((activeTab === 'jobcards_business_connection' || activeTab === 'business_connection') && (p === 'jobcards_business_connection' || p === 'business_connection' || p === 'jobcards_master_ai')) return true;
      if ((activeTab === 'jobcards_crm' || activeTab === 'crm_leads' || activeTab === 'crm_profiles') && (p === 'jobcards_crm' || p === 'crm_department' || p === 'crm' || p === 'crm_leads' || p === 'crm_profiles')) return true;
      if ((activeTab === 'job_challan' || activeTab === 'jobcards_challan') && (p === 'job_challan' || p === 'jobcards_challan' || p === 'jobcards_billing' || p === 'es_invoices' || p === 'ee_invoices' || p === 'ef_invoices' || p === 'so_invoices' || p === 'ew_invoices' || p === 'yj_invoices')) return true;
      if ((activeTab === 'jobcards_expense' || activeTab === 'jobcards_expenses') && (p === 'jobcards_expense' || p === 'jobcards_expenses' || p === 'expense_dashboard' || p === 'expense_create')) return true;
      if (activeTab === 'raw_materials' && (p === 'raw_materials' || p.endsWith('_raw_materials'))) return true;
      if (activeTab === 'jobcards_complain' && (p === 'jobcards_complain' || p === 'jobcards_complaints' || p === 'complaint_dashboard' || p === 'complaint_create')) return true;
      if (activeTab === 'designer_screen' && (p === 'designer_screen' || p === 'designer_module' || p === 'jobcards_sample')) return true;
      return false;
    });

    if (!isAllowed) {
      setActiveTab('no-access');
    }
  }, [activeTab, currentUser?.role, JSON.stringify(currentUser?.permissions || []), JSON.stringify(currentUser?.allowedCompanies || []), isAuthenticated, activeDepartment, hasCommunicationAccess, hasTaskAccess, hasEliteOnlineAccess, hasEliteEditionAccess, hasEliteFabtexAccess, hasSobiseAccess, hasEthnoWearAccess, hasYamunajiAccess, hasExedpAccess, hasDigitalPrintAccess, hasStitchingAccess, isSuperOrAdmin, isMasterOrMainAdmin]);



  // Modal states
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editingItem, setEditingItem] = useState(null);
  const [formMode, setFormMode] = useState('inventory'); // 'inventory' or 'catalog'
  const [isStockOutOpen, setIsStockOutOpen] = useState(false);
  const [stockOutItem, setStockOutItem] = useState(null);
  const [isManagerOpen, setIsManagerOpen] = useState(false);
  const [managerTab, setManagerTab] = useState('vendors');
  const [isBulkInwardOpen, setIsBulkInwardOpen] = useState(false);

  // Server Toggle State in Header
  const [serverEndpoint, setServerEndpoint] = useState(getBaseUrl());
  const [showServerSettings, setShowServerSettings] = useState(false);
  const [tempUrl, setTempUrl] = useState(getBaseUrl().replace('/v1', ''));

  const [showNotificationDrawer, setShowNotificationDrawer] = useState(false);
  const [unreadNotifCount, setUnreadNotifCount] = useState(() => {
    return getNotificationHistory().filter(h => !h.read).length;
  });

  const [notificationPerm, setNotificationPerm] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));

  const computeCombinedNotifCount = (chatCount = 0) => {
    const list = getNotificationHistory();
    const totalUnread = list.filter(h => !h.read).length;
    const nonChatUnread = list.filter(h => !h.read && !h?.meta?.roomId).length;
    return Math.max(totalUnread, nonChatUnread + (Number(chatCount) || 0));
  };

  useEffect(() => {
    const handleNotifUpdate = () => {
      setUnreadNotifCount(computeCombinedNotifCount(chatUnreadCount));
    };
    handleNotifUpdate();
    window.addEventListener('elite-notification-history-update', handleNotifUpdate);
    return () => window.removeEventListener('elite-notification-history-update', handleNotifUpdate);
  }, [chatUnreadCount]);

  // Only sync permission state passively on auth; request permission explicitly on user action (no unsolicited popups on load)
  useEffect(() => {
    if (!isAuthenticated || typeof window === 'undefined' || !('Notification' in window)) return;
    setNotificationPerm(Notification.permission);
    const onPermChange = (e) => {
      if (e?.detail) setNotificationPerm(e.detail);
      else if ('Notification' in window) setNotificationPerm(Notification.permission);
    };
    window.addEventListener('elite-permission-change', onPermChange);
    return () => window.removeEventListener('elite-permission-change', onPermChange);
  }, [isAuthenticated]);

  const [showPermissionsModal, setShowPermissionsModal] = useState(false);

  useEffect(() => {
    if (isAuthenticated) {
      fetchData();
      // NO MORE 60s background polling! 100% Real-time Socket.io events across all screens!

      const RELEVANT_ROOT_SOURCES = new Set(['all', 'inventory', 'catalog', 'dashboard', 'item', 'sale', 'sales', 'stock', 'stock_inward', 'stock_out', 'returns', 'party', 'product']);
      const handleDataRefresh = (e) => {
        if (activeTabRef.current === 'communication') return;
        const d = e?.detail;
        const src = typeof d === 'string' ? d : (d?.entity || d?.source);
        if (src && !RELEVANT_ROOT_SOURCES.has(String(src).toLowerCase())) {
          return;
        }
        fetchData({ silent: true });
      };
      window.addEventListener('elite-data-refresh', handleDataRefresh);

      const handlePermsUpdate = (e) => {
        if (e && e.detail) {
          setCurrentUser(e.detail);
        }
      };
      window.addEventListener('elite-user-permissions-updated', handlePermsUpdate);

      return () => {
        window.removeEventListener('elite-data-refresh', handleDataRefresh);
        window.removeEventListener('elite-user-permissions-updated', handlePermsUpdate);
      };
    }
  }, [isAuthenticated]);

  // Load initial global data only when navigating to inventory/catalog/dashboard screens
  useEffect(() => {
    const isHeavyDataTab = ['inventory', 'catalog', 'dashboard', 'elite_online'].includes(activeTab);
    if (isAuthenticated && isHeavyDataTab && !api.isClientUser()) {
      if (items.length === 0) {
        fetchData();
      } else if ((activeTab === 'inventory' || activeTab === 'catalog') && catalogItems.length === 0) {
        api.getProductsCatalog({ limit: 10000 }).then((cat) => {
          if (Array.isArray(cat) && cat.length > 0) {
            setCatalogItems(cat);
          }
        }).catch((err) => console.warn('[App] Auto-fetch catalog error:', err));
      }
    }
  }, [activeTab, isAuthenticated, items.length, catalogItems.length]);

  // Global Socket.io Real-Time Push Notification & Multi-Department Listener
  useEffect(() => {
    if (!socket || !isAuthenticated || typeof socket.emit !== 'function' || typeof socket.on !== 'function') return;

    if (currentUser) {
      const uId = currentUser.id || currentUser._id;
      if (uId) {
        socket.emit('register-user', uId);
      }
    }

    const handleReceiveMessage = async (msg) => {
      if (!msg) return;
      const myId = String(currentUser?._id || currentUser?.id || '');
      const senderObj = msg.senderId;
      const senderIdStr = String(typeof senderObj === 'object' ? (senderObj?._id || senderObj?.id || senderObj) : senderObj);

      // Do not trigger notification for messages sent by current user
      if (myId && senderIdStr === myId) return;

      const rawRoomId = typeof msg.roomId === 'object' ? (msg.roomId?._id || msg.roomId?.id) : msg.roomId;
      const msgIdStr = msg._id || msg.id || null;

      let readableText = msg.content || '';
      if (msg.isEncrypted && msg.encryptedPayload && rawRoomId) {
        try {
          const { decryptRoomMessage } = await import('./components/ChatWhatsAppExtra');
          const decrypted = await decryptRoomMessage(msg.encryptedPayload, String(rawRoomId));
          if (decrypted) readableText = decrypted;
        } catch (_) {
          // Fallback to msg.content
        }
      }
      if (typeof readableText === 'string' && readableText.includes('&')) {
        readableText = readableText
          .replace(/&lt;/g, '<')
          .replace(/&gt;/g, '>')
          .replace(/&quot;/g, '"')
          .replace(/&#39;/g, "'")
          .replace(/&amp;/g, '&');
      }

      const senderName = typeof senderObj === 'object' ? (senderObj?.name || senderObj?.username || 'Colleague') : 'Colleague';
      const msgContent = msg.type === 'record-card'
        ? `🃏 Shared Record Card: ${readableText}`
        : (msg.attachment ? `📎 [${msg.attachment.fileType || 'Attachment'}] ${readableText}` : readableText);

      if (activeTab !== 'communication' && activeTab !== 'workspace') {
        setChatUnreadCount((prev) => prev + 1);
      }

      triggerPushNotification(
        `💬 Chat from ${senderName}`,
        msgContent,
        'info',
        'communication',
        rawRoomId ? { roomId: String(rawRoomId), messageId: msgIdStr ? String(msgIdStr) : null } : null
      );
    };

    const handleActivity = (data) => {
      console.log('⚡ Real-time Socket Activity:', data);
      if (data && data.description) {
        triggerPushNotification(
          data.title || `⚡ Activity Log (${data.module || 'System'})`,
          data.description,
          'info',
          data.actionTab || 'communication'
        );
      }
      const mod = data?.entity || data?.module;
      triggerGlobalDataRefresh(mod ? { source: String(mod).toLowerCase(), entity: String(mod).toLowerCase() } : 'activity');
    };

    const handleOverdue = (data) => {
      if (data && data.message) {
        triggerPushNotification('🚨 OVERDUE TASK ALERT', data.message, 'warning', 'communication');
      }
      triggerGlobalDataRefresh({ source: 'task', entity: 'task' });
    };

    const handleMention = (data) => {
      if (data && data.content) {
        const rawRoomId = typeof data.roomId === 'object' ? (data.roomId?._id || data.roomId?.id) : data.roomId;
        const msgIdStr = data.messageId || data._id || null;
        triggerPushNotification(
          `💬 Mentioned by ${data.senderName || 'Colleague'}`,
          data.content,
          'info',
          'communication',
          rawRoomId ? { roomId: String(rawRoomId), messageId: msgIdStr ? String(msgIdStr) : null } : null
        );
      }
    };

    const handleJobStageUpdate = (data) => {
      if (!window._eliteRecentToasts) window._eliteRecentToasts = new Map();
      const rawStage = data?.newStage || data?.stage || data?.status;
      const stageName = rawStage && String(rawStage).trim() !== 'undefined' && String(rawStage).trim() !== 'null' ? String(rawStage).trim() : null;
      if (data && data.jobNo && stageName) {
        // Collapse all identical stage events for this jobNo within 5 seconds (only 1 toast)
        const toastKey = `job_stage_${data.jobNo}`;
        const now = Date.now();
        const lastToastTime = window._eliteRecentToasts.get(toastKey) || 0;
        if (now - lastToastTime > 5000) {
          window._eliteRecentToasts.set(toastKey, now);
          triggerPushNotification('⚙️ Job Stage Updated', `Job #${data.jobNo} moved to '${stageName}'`, 'success', 'jobcards_list');
        }
      }
      triggerGlobalDataRefresh({ source: 'jobcards', entity: 'job' });
    };

    const handleDataUpdate = (event) => {
      // If user is currently editing the record that was updated by someone else, show conflict notice
      if (event && event.id && editingItem && (editingItem._id === event.id || editingItem.id === event.id)) {
        setConflictRecord(event);
        return; // Non-destructive: do NOT overwrite user's unsaved form input!
      }

      // Direct patch local state if payload is provided
      if (event && event.entity) {
        const id = event.id;
        if (event.action === 'deleted') {
          setItems(prev => prev.filter(i => i._id !== id && i.id !== id));
          setSales(prev => prev.filter(s => s._id !== id && s.id !== id));
          setCatalogItems(prev => prev.filter(c => c._id !== id && c.id !== id));
        } else if (event.action === 'updated' && event.payload) {
          setItems(prev => prev.map(i => (i._id === id || i.id === id) ? { ...i, ...event.payload } : i));
          setSales(prev => prev.map(s => (s._id === id || s.id === id) ? { ...s, ...event.payload } : s));
          setCatalogItems(prev => prev.map(c => (c._id === id || c.id === id) ? { ...c, ...event.payload } : c));
        } else if (event.action === 'created' && event.payload) {
          if (event.entity === 'item' || event.entity === 'inventory') {
            setItems(prev => [event.payload, ...prev.filter(i => i._id !== id && i.id !== id)]);
          } else if (event.entity === 'sale' || event.entity === 'sales') {
            setSales(prev => [event.payload, ...prev.filter(s => s._id !== id && s.id !== id)]);
          }
        }
      }

      triggerGlobalDataRefresh(event || 'socket');
    };

    const handleIncomingCallGlobal = (data) => {
      try {
        if ('Notification' in window && Notification.permission === 'granted') {
          const n = new Notification(`📞 Incoming ${data.callType === 'video' ? 'Video' : 'Voice'} Call`, {
            body: `${data.callerName || 'Team Member'} is calling you on Elite Edition... Click to answer!`,
            icon: '/Logo.png',
            tag: `call-${data.roomId}`,
            requireInteraction: true,
            vibrate: [300, 150, 300, 150, 400]
          });
          n.onclick = () => {
            window.focus();
            n.close();
            setActiveTab('communication');
          };
        }
      } catch (e) { }

      triggerPushNotification(
        `📞 Incoming ${data.callType === 'video' ? 'Video' : 'Voice'} Call`,
        `${data.callerName || 'Team Member'} is calling you. Click to Answer!`,
        'warning',
        'communication'
      );

      if (activeTab !== 'communication') {
        setGlobalIncomingCall(data);
      }
    };

    const handleCallDismissGlobal = () => {
      setGlobalIncomingCall(null);
    };

    const handleAdminBroadcast = (payload) => {
      if (payload?.message) setAdminBroadcastBanner(payload);
    };
    const handleForceLogout = (payload) => {
      const uid = currentUser?._id || currentUser?.id;
      if (uid && payload?.userId && String(payload.userId) === String(uid)) {
        alert(payload.reason || 'Your session was ended by Master Admin.');
        api.logout?.();
        window.location.reload();
      }
    };

    socket.on('incoming-call', handleIncomingCallGlobal);
    socket.on('admin_broadcast', handleAdminBroadcast);
    socket.on('force_logout', handleForceLogout);
    socket.on('call-ended', handleCallDismissGlobal);
    socket.on('call-declined', handleCallDismissGlobal);
    socket.on('call-accepted', handleCallDismissGlobal);
    socket.on('receive-message', handleReceiveMessage);
    socket.on('activity-notification', handleActivity);
    socket.on('overdue-task-alert', handleOverdue);
    socket.on('mention-notification', handleMention);
    socket.on('job-stage-updated', handleJobStageUpdate);
    socket.on('job-updated', handleDataUpdate);
    socket.on('job-created', handleDataUpdate);
    socket.on('job-deleted', handleDataUpdate);
    socket.on('design-updated', handleDataUpdate);
    socket.on('design-created', handleDataUpdate);
    socket.on('design-deleted', handleDataUpdate);
    socket.on('invoice-updated', handleDataUpdate);
    socket.on('invoice-created', handleDataUpdate);
    socket.on('invoice-deleted', handleDataUpdate);
    socket.on('complaint-updated', handleDataUpdate);
    socket.on('complaint-created', handleDataUpdate);
    socket.on('complaint-deleted', handleDataUpdate);
    socket.on('expense-updated', handleDataUpdate);
    socket.on('expense-created', handleDataUpdate);
    socket.on('expense-deleted', handleDataUpdate);
    socket.on('inventory-updated', handleDataUpdate);
    socket.on('inventory-created', handleDataUpdate);
    socket.on('inventory-deleted', handleDataUpdate);
    socket.on('sales-updated', handleDataUpdate);
    socket.on('sales-created', handleDataUpdate);
    socket.on('sales-deleted', handleDataUpdate);
    socket.on('task-updated', handleDataUpdate);
    socket.on('task-deleted', handleDataUpdate);
    socket.on('task-created', handleDataUpdate);
    socket.on('proof-status-updated', handleDataUpdate);
    socket.on('global-room-updated', handleDataUpdate);
    socket.on('fabric-updated', handleDataUpdate);
    socket.on('catalog-updated', handleDataUpdate);
    socket.on('stock-out-created', handleDataUpdate);
    socket.on('returns-updated', handleDataUpdate);
    socket.on('data-changed', handleDataUpdate);

    return () => {
      if (!socket || typeof socket.off !== 'function') return;
      socket.off('incoming-call', handleIncomingCallGlobal);
      socket.off('admin_broadcast', handleAdminBroadcast);
      socket.off('force_logout', handleForceLogout);
      socket.off('call-ended', handleCallDismissGlobal);
      socket.off('call-declined', handleCallDismissGlobal);
      socket.off('call-accepted', handleCallDismissGlobal);
      socket.off('receive-message', handleReceiveMessage);
      socket.off('activity-notification', handleActivity);
      socket.off('overdue-task-alert', handleOverdue);
      socket.off('mention-notification', handleMention);
      socket.off('job-stage-updated', handleJobStageUpdate);
      socket.off('job-updated', handleDataUpdate);
      socket.off('job-created', handleDataUpdate);
      socket.off('job-deleted', handleDataUpdate);
      socket.off('design-updated', handleDataUpdate);
      socket.off('design-created', handleDataUpdate);
      socket.off('design-deleted', handleDataUpdate);
      socket.off('invoice-updated', handleDataUpdate);
      socket.off('invoice-created', handleDataUpdate);
      socket.off('invoice-deleted', handleDataUpdate);
      socket.off('complaint-updated', handleDataUpdate);
      socket.off('complaint-created', handleDataUpdate);
      socket.off('complaint-deleted', handleDataUpdate);
      socket.off('expense-updated', handleDataUpdate);
      socket.off('expense-created', handleDataUpdate);
      socket.off('expense-deleted', handleDataUpdate);
      socket.off('inventory-updated', handleDataUpdate);
      socket.off('inventory-created', handleDataUpdate);
      socket.off('inventory-deleted', handleDataUpdate);
      socket.off('sales-updated', handleDataUpdate);
      socket.off('sales-created', handleDataUpdate);
      socket.off('sales-deleted', handleDataUpdate);
      socket.off('task-updated', handleDataUpdate);
      socket.off('task-deleted', handleDataUpdate);
      socket.off('task-created', handleDataUpdate);
      socket.off('proof-status-updated', handleDataUpdate);
      socket.off('global-room-updated', handleDataUpdate);
      socket.off('fabric-updated', handleDataUpdate);
      socket.off('catalog-updated', handleDataUpdate);
      socket.off('stock-out-created', handleDataUpdate);
      socket.off('returns-updated', handleDataUpdate);
      socket.off('data-changed', handleDataUpdate);
    };
  }, [socket, isAuthenticated, currentUser?._id]);

  const fetchDataInFlightRef = useRef(null);
  const fetchDataLastAtRef = useRef(0);

  const fetchData = async (opts = {}) => {
    if (api.isClientUser()) {
      const clientData = api.getClientData();
      if (clientData) {
        setCurrentUser(clientData);
      }
      setLoading(false);
      return;
    }

    // Performance Optimization: Never load dashboard/inventory data when on Communication screen!
    if (activeTabRef.current === 'communication') {
      setLoading(false);
      return;
    }

    const isHeavyDataTab = ['inventory', 'catalog', 'dashboard', 'elite_online'].includes(activeTabRef.current);
    if (!isHeavyDataTab) {
      if (!currentUser) {
        try {
          const user = await api.refreshCurrentUser();
          if (user) setCurrentUser(user);
        } catch (e) { }
      }
      setLoading(false);
      return;
    }

    if (fetchDataInFlightRef.current) {
      return fetchDataInFlightRef.current;
    }
    const now = Date.now();
    if (opts?.silent && (now - fetchDataLastAtRef.current < 2000)) {
      return;
    }
    fetchDataLastAtRef.current = now;
    setError('');

    const cacheKey = `app_core:${getActiveCacheUserId() || 'anon'}`;
    const isColdMemory = items.length === 0 && catalogItems.length === 0;

    const runFetch = (async () => {
      try {
        let hadWarmCache = false;
        let cachedSnapshot = null;
        if (isColdMemory) {
          cachedSnapshot = await loadModuleCache(cacheKey);
          if (cachedSnapshot && (cachedSnapshot.items?.length || cachedSnapshot.catalogItems?.length)) {
            if (cachedSnapshot.items?.length) setItems(cachedSnapshot.items);
            if (cachedSnapshot.catalogItems?.length) setCatalogItems(cachedSnapshot.catalogItems);
            if (cachedSnapshot.sales?.length) setSales(cachedSnapshot.sales);
            if (cachedSnapshot.salesSummary) setSalesSummary(cachedSnapshot.salesSummary);
            if (cachedSnapshot.parties?.length) setParties(cachedSnapshot.parties);
            hadWarmCache = true;
          }
        }
        if (isColdMemory && !hadWarmCache) {
          setLoading(true);
        }

        // Load product catalog if navigating to inventory/catalog screens or if catalog is not yet loaded
        const isCatalogNeeded =
          activeTabRef.current === 'inventory' ||
          activeTabRef.current === 'catalog' ||
          (catalogItems.length === 0 && !(cachedSnapshot?.catalogItems?.length));
        const shouldRefreshUser = !currentUser;

        // Run requests in parallel with pagination limits to prevent 504 timeouts
        const [inventoryResult, catalogResult, salesResult, partiesResult, userResult] = await Promise.allSettled([
          api.getInventory(),
          isCatalogNeeded ? api.getProductsCatalog({ limit: 10000 }) : Promise.resolve([]),
          api.getSales({ limit: 50 }),
          api.getParties({ limit: 50 }),
          shouldRefreshUser ? api.refreshCurrentUser() : Promise.resolve(null),
        ]);

        if (userResult.status === 'fulfilled' && userResult.value) {
          setCurrentUser(userResult.value);
        }

        const nextItems = inventoryResult.status === 'fulfilled' ? (inventoryResult.value || []) : (cachedSnapshot?.items || items);
        if (inventoryResult.status === 'fulfilled') {
          setItems(nextItems);
        }
        const nextCatalog = (catalogResult.status === 'fulfilled' && isCatalogNeeded)
          ? (catalogResult.value || [])
          : (catalogItems.length > 0 ? catalogItems : (cachedSnapshot?.catalogItems || []));
        if (catalogResult.status === 'fulfilled' && isCatalogNeeded) {
          setCatalogItems(nextCatalog);
        } else if (!isCatalogNeeded) {
          // Keep existing catalog items if already loaded
        } else {
          console.warn('Failed to fetch product catalog:', catalogResult.reason);
        }
        const nextSales = (salesResult.status === 'fulfilled' && salesResult.value?.data)
          ? salesResult.value.data
          : (cachedSnapshot?.sales || sales);
        const nextSalesSummary = (salesResult.status === 'fulfilled' && salesResult.value?.data)
          ? (salesResult.value.summary || salesResult.value.meta?.summary || null)
          : (cachedSnapshot?.salesSummary || salesSummary);
        if (salesResult.status === 'fulfilled' && salesResult.value?.data) {
          setSales(nextSales);
          setSalesSummary(nextSalesSummary);
        }
        const nextParties = (partiesResult.status === 'fulfilled' && partiesResult.value)
          ? partiesResult.value
          : (cachedSnapshot?.parties || parties);
        if (partiesResult.status === 'fulfilled' && partiesResult.value) {
          setParties(nextParties);
        }

        if (inventoryResult.status === 'fulfilled' || salesResult.status === 'fulfilled' || (catalogResult.status === 'fulfilled' && isCatalogNeeded)) {
          saveModuleCache(cacheKey, {
            items: nextItems,
            catalogItems: nextCatalog,
            sales: nextSales,
            salesSummary: nextSalesSummary,
            parties: nextParties
          });
        }

        // Surface critical errors (inventory or sales failed)
        const criticalFail = [inventoryResult, salesResult].find(r => r.status === 'rejected');
        if (criticalFail) {
          setError(criticalFail.reason?.message || 'Some data failed to load.');
        }
      } catch (err) {
        setError(err.message || 'Failed to fetch dashboard analytics.');
      } finally {
        fetchDataInFlightRef.current = null;
        setLoading(false);
      }
    })();

    fetchDataInFlightRef.current = runFetch;
    return runFetch;
  };

  const handleLoginSuccess = () => {
    setIsAuthenticated(true);
    setCurrentUser(api.getCurrentUser());
    setServerEndpoint(getBaseUrl());
  };

  const handleLogout = async (requireConfirm = false) => {
    if (requireConfirm === true) {
      const ok = await triggerEliteConfirm(
        'Sign Out',
        'Are you sure you want to sign out of Elite Edition?'
      );
      if (!ok) return;
    }
    socketManager.disconnect();
    api.logout();
    setIsAuthenticated(false);
    setCurrentUser(null);
    setItems([]);
    setSales([]);
    setActiveTab('dashboard');
    try {
      if (typeof window !== 'undefined' && window.location.hash) {
        window.history.replaceState(null, '', window.location.pathname + window.location.search);
      }
      if ('caches' in window) {
        caches.keys().then((keys) => {
          keys.forEach((key) => {
            if (key.includes('runtime') || key.includes('user') || key.includes('api')) {
              caches.delete(key);
            }
          });
        });
      }
      sessionStorage.clear();
    } catch (e) { }
  };

  // Catalog Sync Handler
  const handleSyncCatalog = async () => {
    setLoading(true);
    try {
      const res = await api.syncMissingProducts();
      triggerEliteAlert('Catalog Sync', res.message || 'Product catalog sync triggered successfully!', 'success');
      await fetchData();
    } catch (err) {
      triggerEliteAlert('Catalog Sync Error', err.message || 'Failed to sync catalog.', 'error');
    } finally {
      setLoading(false);
    }
  };

  // Ensure missing SKU is saved to Master Product Catalog
  const ensureSkuSavedToCatalog = async (itemOrData) => {
    try {
      const skuCode = (itemOrData.skuCode || '').trim();
      if (!skuCode) return;

      const existsInCatalog = catalogItems.some(c =>
        (c.skuCode && c.skuCode.trim().toLowerCase() === skuCode.toLowerCase()) ||
        matchSkuOrBrandCode(c, skuCode)
      );

      if (!existsInCatalog) {
        const catPayload = {
          skuCode: skuCode,
          description: itemOrData.itemName || itemOrData.description || skuCode,
          brand: itemOrData.party || itemOrData.brand || 'ELITE EDITION',
          size: itemOrData.size || '',
          basePrice: Number(itemOrData.purchasePrice ?? itemOrData.basePrice) || 0.0,
          price: Number(itemOrData.salePrice ?? itemOrData.price) || 0.0,
          imageUrl: itemOrData.imageUrl || '',
          categoryName: itemOrData.categoryName || 'KURTA SET',
          hsnCode: itemOrData.hsnCode || '',
          brandCodes: itemOrData.brandCodes || [],
        };
        const newCat = await api.createProductCatalog(catPayload).catch(err => null);
        if (newCat) {
          setCatalogItems(prev => [newCat, ...prev]);
        }
      }
    } catch (e) {
      console.warn('ensureSkuSavedToCatalog error:', e);
    }
  };

  // CRUD Handler Functions
  const handleAddSubmit = async (formData) => {
    setLoading(true);
    try {
      const payload = {
        skuCode: formData.skuCode,
        description: formData.itemName || formData.description || formData.skuCode,
        brand: formData.party || formData.brand || 'ELITE EDITION',
        size: formData.size,
        basePrice: Number(formData.purchasePrice ?? formData.basePrice) || 0.0,
        price: Number(formData.salePrice ?? formData.price) || 0.0,
        imageUrl: formData.imageUrl || '',
        categoryName: formData.categoryName || 'KURTA SET',
        hsnCode: formData.hsnCode || '',
        brandCodes: formData.brandCodes || [],
      };
      const newProduct = await api.createProductCatalog(payload);
      if (newProduct) {
        setCatalogItems(prev => [newProduct, ...prev.filter(c => c._id !== newProduct._id && c.skuCode !== newProduct.skuCode)]);
      }
      setIsFormOpen(false);
      triggerGlobalDataRefresh();
      await fetchData();
    } catch (err) {
      triggerEliteAlert('Creation Error', err.message || 'Failed to create product in catalog.', 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  const handleEditSubmit = async (formData) => {
    if (!editingItem || !editingItem._id) return;
    setLoading(true);
    try {
      const isCatalog = activeTab === 'catalog' || catalogItems.some(c => c._id === editingItem._id) || 'basePrice' in editingItem;
      if (isCatalog) {
        const payload = {
          skuCode: formData.skuCode,
          description: formData.itemName || formData.description,
          brand: formData.party || formData.brand,
          size: formData.size,
          basePrice: formData.purchasePrice ?? formData.basePrice,
          price: formData.salePrice ?? formData.price,
          imageUrl: formData.imageUrl,
          categoryName: formData.categoryName || '',
          hsnCode: formData.hsnCode || '',
          brandCodes: formData.brandCodes || [],
        };
        const res = await api.updateProductCatalog(editingItem._id, payload);
        if (res?.requiresApproval) {
          setIsFormOpen(false);
          setEditingItem(null);
          triggerEliteAlert('Sent for Approval', 'Catalog update sent for Admin approval.', 'info');
          return;
        }
      } else {
        const res = await api.updateInventory(editingItem._id, formData);
        if (res?.requiresApproval) {
          setIsFormOpen(false);
          setEditingItem(null);
          triggerEliteAlert('Sent for Approval', 'Inventory update sent for Admin approval.', 'info');
          return;
        }
        const updatedDoc = res?.data || res;
        if (updatedDoc && updatedDoc._id) {
          setItems(prev => prev.map(item => item._id === editingItem._id ? { ...item, ...updatedDoc } : item));
        }
      }
      setIsFormOpen(false);
      setEditingItem(null);
      triggerGlobalDataRefresh();
      await fetchData();
    } catch (err) {
      triggerEliteAlert('Update Error', err.message || 'Failed to update item.', 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  const handleDeleteItem = async (id) => {
    const isCatalog = activeTab === 'catalog' || catalogItems.some(c => c._id === id);
    if (isCatalog) {
      const confirmed = await triggerEliteConfirm({
        title: 'Delete Catalog Product',
        message: 'Are you sure you want to delete this product from the catalog?',
        confirmText: 'Delete Product',
        cancelText: 'Cancel',
        type: 'danger'
      });
      if (!confirmed) return;

      setLoading(true);
      try {
        const res = await api.deleteProductCatalog(id);
        if (res?.requiresApproval) {
          triggerEliteAlert('Sent for Approval', 'Catalog delete request sent for Admin approval.', 'info');
          return;
        }
        setCatalogItems(prev => prev.filter(item => item._id !== id && item.id !== id));
        triggerGlobalDataRefresh();
        await fetchData();
      } catch (err) {
        triggerEliteAlert('Delete Error', err.message || 'Failed to delete product from catalog.', 'error');
      } finally {
        setLoading(false);
        restoreSavedScrollPos();
      }
    } else {
      const confirmed = await triggerEliteConfirm({
        title: 'Delete Inventory Item',
        message: 'Are you sure you want to delete this inventory item?',
        confirmText: 'Delete Item',
        cancelText: 'Cancel',
        type: 'danger'
      });
      if (!confirmed) return;

      setLoading(true);
      try {
        const res = await api.deleteInventory(id);
        if (res?.requiresApproval) {
          triggerEliteAlert('Sent for Approval', 'Inventory delete request sent for Admin approval.', 'info');
          return;
        }
        setItems(prev => prev.filter(item => item._id !== id));
        triggerGlobalDataRefresh();
        await fetchData();
      } catch (err) {
        triggerEliteAlert('Delete Error', err.message || 'Failed to delete inventory item.', 'error');
      } finally {
        setLoading(false);
        restoreSavedScrollPos();
      }
    }
  };

  const handleQuickStockUpdate = async (id, newStock) => {
    try {
      const res = await api.updateInventory(id, { currentlyAvailableStock: newStock });
      if (res?.requiresApproval) {
        triggerEliteAlert('Sent for Approval', 'Stock adjustment sent for Admin approval.', 'info');
        return;
      }
      setItems(prev => prev.map(item => item._id === id ? { ...item, currentlyAvailableStock: newStock } : item));
      triggerGlobalDataRefresh();
    } catch (err) {
      console.error('Failed to update stock:', err);
      triggerEliteAlert('Stock Update Failed', err.message || 'Failed to update stock level.', 'error');
    }
  };

  const handleBulkInwardSubmit = async (parsedItems) => {
    setLoading(true);
    try {
      if (Array.isArray(parsedItems)) {
        for (const item of parsedItems) {
          await ensureSkuSavedToCatalog(item);
        }
      }
      const res = await api.bulkInward(parsedItems);
      if (res?.requiresApproval) {
        setIsBulkInwardOpen(false);
        triggerEliteAlert('Sent for Approval', 'Bulk inward submitted for Admin approval.', 'info');
        return;
      }
      setIsBulkInwardOpen(false);
      triggerGlobalDataRefresh();
      await fetchData();
      triggerEliteAlert('Bulk Inward Complete', res.message || 'Bulk inward completed successfully!', 'success');
    } catch (err) {
      triggerEliteAlert('Bulk Inward Error', err.message || 'Failed to process bulk inward.', 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  const handleStockOutSubmit = async (payload) => {
    setLoading(true);
    try {
      const res = await api.createStockOut(payload);
      if (res?.requiresApproval) {
        setIsStockOutOpen(false);
        setStockOutItem(null);
        triggerEliteAlert('Sent for Approval', 'Outward dispatch sent for Admin approval.', 'info');
        return;
      }
      setIsStockOutOpen(false);
      setStockOutItem(null);
      triggerGlobalDataRefresh();
      await fetchData();
      triggerEliteAlert('Outward Complete', 'Outward dispatch completed successfully!', 'success');
    } catch (err) {
      triggerEliteAlert('Outward Error', err.message || 'Failed to submit outward transaction.', 'error');
    } finally {
      setLoading(false);
      restoreSavedScrollPos();
    }
  };

  const savedModalScrollRef = useRef(0);

  // Disable browser automatic scroll restoration & track scroll Y continuously
  useEffect(() => {
    if (typeof window !== 'undefined' && 'scrollRestoration' in window.history) {
      window.history.scrollRestoration = 'manual';
    }
    const handleScroll = () => {
      if (!isFormOpen && !isStockOutOpen && !isManagerOpen && !isBulkInwardOpen) {
        const y = window.scrollY || document.documentElement.scrollTop || 0;
        if (y > 0) {
          savedModalScrollRef.current = y;
        }
      }
    };
    window.addEventListener('scroll', handleScroll, { passive: true });
    return () => window.removeEventListener('scroll', handleScroll);
  }, [isFormOpen, isStockOutOpen, isManagerOpen, isBulkInwardOpen]);

  const triggerStockOutModal = (item = null) => {
    savedModalScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    setStockOutItem(item);
    setIsStockOutOpen(true);
  };

  const triggerAddModal = (targetMode) => {
    savedModalScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    setEditingItem(null);
    const resolvedMode = (targetMode === 'catalog' || targetMode === 'inventory')
      ? targetMode
      : (activeTab === 'catalog' ? 'catalog' : 'inventory');
    setFormMode(resolvedMode);
    setIsFormOpen(true);
  };

  const triggerEditModal = (item) => {
    savedModalScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    const titleOrDescription = item.description || item.itemName || item.name || item.title || item.productName || item.skuCode || '';
    const isCatalog = activeTab === 'catalog';
    setFormMode(isCatalog ? 'catalog' : 'inventory');
    if (isCatalog) {
      const adapted = {
        _id: item._id,
        itemName: titleOrDescription,
        description: titleOrDescription,
        party: item.brand || item.party || 'ANOUK',
        brand: item.brand || item.party || 'ANOUK',
        size: Array.isArray(item.size) ? item.size.join(', ') : item.size || '',
        purchasePrice: item.basePrice ?? item.purchasePrice ?? 0.0,
        salePrice: item.price ?? item.salePrice ?? 0.0,
        skuCode: item.skuCode || item.sku || '',
        imageUrl: item.imageUrl || '',
        currentlyAvailableStock: item.inventorySnapshots?.inventory ?? item.currentlyAvailableStock ?? item.qty ?? 0,
        qty: item.inventorySnapshots?.inventory ?? item.currentlyAvailableStock ?? item.qty ?? 0,
        brandCodes: item.brandCodes || [],
      };
      setEditingItem(adapted);
    } else {
      setEditingItem({
        ...item,
        itemName: titleOrDescription,
        description: titleOrDescription,
      });
    }
    setIsFormOpen(true);
  };

  const triggerManagerModal = (tabName = 'vendors') => {
    savedModalScrollRef.current = window.scrollY || document.documentElement.scrollTop || 0;
    setManagerTab(tabName);
    setIsManagerOpen(true);
  };

  const restoreSavedScrollPos = (explicitPos = null) => {
    const targetY = explicitPos !== null ? explicitPos : (savedModalScrollRef.current || 0);
    if (typeof window === 'undefined') return;

    if (document.activeElement && typeof document.activeElement.blur === 'function') {
      document.activeElement.blur();
    }

    const doScroll = () => {
      window.scrollTo({ top: targetY, behavior: 'instant' });
    };

    doScroll();
    requestAnimationFrame(doScroll);
    setTimeout(doScroll, 30);
    setTimeout(doScroll, 100);
    setTimeout(doScroll, 300);
  };

  // Update server endpoint dynamically
  const applyServerEndpoint = () => {
    setBaseUrl(tempUrl);
    setServerEndpoint(getBaseUrl());
    setShowServerSettings(false);
    fetchData();
  };

  // If system is locked and current user is NOT an admin, display ONLY the loading maintenance screen!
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
        <Suspense fallback={
          <div style={{ minHeight: '100vh', background: '#f0f4f8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
            <RefreshCw size={32} className="spin-loader" />
          </div>
        }>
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

  // If authenticated as a Client Partner
  if (api.isClientUser() || currentUser?.isClient || currentUser?.role === 'Client') {
    const activeClient = (currentUser && (currentUser._id || currentUser.companyName || currentUser.companyCode))
      ? currentUser
      : api.getClientData();
    return (
      <Suspense fallback={
        <div style={{ minHeight: '100vh', background: '#f0f4f8', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb' }}>
          <RefreshCw size={32} className="spin-loader" />
        </div>
      }>
        <ClientPortal
          client={activeClient}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  // If authenticated as a Staff Member via Mobile + PIN without full ERP User account
  if (currentUser?.isEmployee || currentUser?.role === 'employee') {
    return (
      <Suspense fallback={
        <div style={{ minHeight: '100vh', background: '#090f1d', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#38bdf8' }}>
          <RefreshCw size={32} className="spin-loader" />
        </div>
      }>
        <EmployeePortal
          currentUser={currentUser}
          onLogout={handleLogout}
        />
      </Suspense>
    );
  }

  return (
    <div style={{ ...styles.appContainer, paddingBottom: isMobile ? 'var(--app-padding, 12px)' : '44px' }} className="app-container">
      <a href="#erp-main-content" className="erp-skip-link">
        Skip to main content
      </a>
      {/* Zero-Mouse Enterprise Keyboard Navigation Quickstart Banner (Desktop Only) */}
      {!isMobile && <KeyboardNavOnboardingBanner />}

      {/* Staff Self-Onboarding Prompt Banner for Existing ERP Users */}
      {isAuthenticated &&
        !isMasterOrMainAdmin &&
        (myOnboardingStatus === 'pending_submission' || myOnboardingStatus === 'rejected') &&
        !onboardingBannerDismissed &&
        !showStaffOnboardingModal && (
          <div style={{
            display: 'flex',
            flexWrap: 'wrap',
            alignItems: 'center',
            justifyContent: 'space-between',
            gap: '0.6rem',
            padding: '0.62rem 1rem',
            margin: '0.45rem 0.75rem 0 0.75rem',
            borderRadius: '10px',
            background: myOnboardingStatus === 'rejected'
              ? 'var(--danger-bg, rgba(239, 68, 68, 0.16))'
              : 'var(--info-bg, rgba(56, 189, 248, 0.14))',
            border: `1px solid ${myOnboardingStatus === 'rejected' ? 'var(--danger-border, rgba(239, 68, 68, 0.42))' : 'var(--info-border, rgba(56, 189, 248, 0.38))'}`,
            color: 'var(--text-primary, #e2e8f0)',
            fontSize: '0.82rem',
            zIndex: 50,
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700 }}>
              <ShieldAlert size={16} color={myOnboardingStatus === 'rejected' ? '#ef4444' : '#3b82f6'} />
              <span>
                {myOnboardingStatus === 'rejected'
                  ? 'HR requested changes on your Employee Onboarding profile.'
                  : 'Complete your Employee HR Profile, Bank Details & KYC Documents.'}
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setShowStaffOnboardingModal(true)}
                className="btn-primary"
                style={{ padding: '0.36rem 0.8rem', borderRadius: '7px', fontSize: '0.78rem' }}
              >
                Fill My Onboarding Form →
              </button>
              <button
                type="button"
                onClick={() => setOnboardingBannerDismissed(true)}
                style={{
                  padding: '0.32rem 0.55rem',
                  borderRadius: '7px',
                  border: '1px solid var(--border-color, rgba(148, 163, 184, 0.25))',
                  background: 'transparent',
                  color: 'var(--text-muted, #94a3b8)',
                  fontSize: '0.75rem',
                  cursor: 'pointer',
                }}
              >
                Later
              </button>
            </div>
          </div>
        )}

      {/* Self-Onboarding Embedded Modal for Existing ERP Users */}
      {showStaffOnboardingModal && (
        <div style={{
          position: 'fixed',
          inset: 0,
          backgroundColor: 'rgba(15, 23, 42, 0.72)',
          backdropFilter: 'blur(8px)',
          zIndex: 99998,
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          padding: isMobile ? '0.4rem' : '1rem',
        }}>
          <div style={{
            width: '100%',
            maxWidth: '960px',
            maxHeight: isMobile ? '96dvh' : '92vh',
            overflowY: 'auto',
            WebkitOverflowScrolling: 'touch',
            borderRadius: '16px',
            background: 'var(--bg-modal, var(--bg-card, #090f1d))',
            color: 'var(--text-primary, #f8fafc)',
            border: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))',
            padding: isMobile ? '0.7rem' : '1rem',
          }}>
            <Suspense fallback={<DashboardSkeleton />}>
              <EmployeePortal
                currentUser={currentUser}
                embedded={true}
                onClose={() => setShowStaffOnboardingModal(false)}
                onStatusUpdated={(emp) => {
                  if (emp?.onboardingStatus) setMyOnboardingStatus(emp.onboardingStatus);
                }}
              />
            </Suspense>
          </div>
        </div>
      )}

      {/* Admin Notice Banner when System is Locked for Non-Admin Staff */}
      {isSystemLocked && isSuperOrAdmin && (
        <div style={styles.adminSystemLockBanner}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <Lock size={18} color="#ffffff" />
            <span>
              <strong>SYSTEM LOCKED (404 ERROR ACTIVE):</strong> Non-admin screens are displaying a 404 Page Not Found error page.
            </span>
          </div>
          <button
            type="button"
            onClick={handleQuickAdminUnlock}
            style={styles.adminQuickUnlockBtn}
            title="Click to instantly unlock system for all users"
          >
            <Unlock size={14} />
            <span>Unlock System for All Users</span>
          </button>
        </div>
      )}

      {/* Non-Intrusive Floating Offline Connection Banner */}
      <OfflineBanner />

      {updateWaitingWorker && (
        <div className="pwa-update-bar">
          <span>Update available</span>
          <button type="button" onClick={handleApplyUpdate}>Reload</button>
        </div>
      )}

      {/* Apple iOS PWA Installation Prompt (iOS 16.4+ Web Push Support) */}
      <IosInstallPrompt />

      {/* Notifications permission banner - anchored at bottom-right so it never overlaps sidebar or header */}
      {isAuthenticated && notificationPerm === 'denied' && !permSnoozedSession && (
        <div
          role="region"
          aria-label="Notification permission notice"
          style={{
            position: 'fixed',
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 16px)',
            right: '16px',
            left: 'auto',
            maxWidth: 'min(400px, calc(100vw - 32px))',
            background: 'var(--danger-bg, #fef2f2)',
            border: '1px solid var(--danger-border, #fecaca)',
            borderRadius: '10px',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.2)',
            color: 'var(--danger-text, #991b1b)',
            padding: '8px 12px',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            fontSize: 'var(--font-size-meta, 0.75rem)',
            gap: '10px',
            flexWrap: 'wrap',
            zIndex: 8400
          }}
        >
          <span>Notifications are blocked. Enable in browser settings for alerts.</span>
          <div style={{ display: 'flex', gap: '8px', alignItems: 'center' }}>
            <button
              type="button"
              onClick={() => setShowPermHelpModal(true)}
              className="btn-secondary"
              style={{ minHeight: '30px', padding: '3px 10px', fontSize: 'var(--font-size-meta, 0.75rem)' }}
            >
              Settings
            </button>
            <button
              type="button"
              onClick={() => {
                try {
                  sessionStorage.setItem('elite_perm_snoozed_session', 'true');
                  localStorage.setItem('elite_perm_snoozed', 'true');
                } catch (e) { }
                setPermSnoozedSession(true);
              }}
              style={{ background: 'none', border: 'none', color: 'var(--text-muted, #64748b)', cursor: 'pointer', fontSize: 'var(--font-size-meta, 0.75rem)', fontWeight: 700 }}
            >
              Dismiss
            </button>
          </div>
        </div>
      )}


      {/* Top Navbar */}
      <header className="glass-panel app-header" style={styles.header}>
        <div style={styles.headerLeft} className="header-left-wrap">
          <button
            onClick={handleMenuButtonClick}
            className="mobile-menu-toggle"
            aria-label="Toggle Navigation Menu"
            title="Menu"
          >
            {mobileMenuOpen ? <X size={20} /> : <Menu size={20} />}
          </button>

          {/* Company Switcher Pill in Top Bar */}
          {(() => {
            const activeComp = getCompanyById(activeDepartment);
            const isCommActive = ['workspace', 'communication', 'task_management'].includes(activeTab);
            const hasAnyAllowedDept = hasEliteOnlineAccess ||
              hasDigitalPrintAccess ||
              hasStitchingAccess ||
              hasEliteEditionAccess ||
              hasEliteFabtexAccess ||
              hasSobiseAccess;

            if (!hasAnyAllowedDept && isCommActive) return null;

            return (
              <button
                onClick={() => setShowCompanyQuickSheet(true)}
                className="btn-secondary mobile-company-pill"
                style={{
                  height: '44px',
                  minHeight: '44px',
                  maxHeight: '44px',
                  maxWidth: isMobile ? '78px' : '125px',
                  padding: isMobile ? '0 8px' : '4px 10px',
                  fontSize: '13px',
                  fontWeight: 700,
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  borderRadius: '10px',
                  flexShrink: 1,
                  whiteSpace: 'nowrap',
                  overflow: 'hidden'
                }}
                title={activeComp?.name ? `Switch company (${activeComp.name})` : 'Switch company'}
                type="button"
              >
                <span style={{
                  overflow: 'hidden',
                  textOverflow: 'ellipsis',
                  whiteSpace: 'nowrap',
                  maxWidth: isMobile ? '54px' : '95px'
                }}>
                  {activeComp?.code || activeComp?.shortName || (activeComp?.name ? activeComp.name.replace('Elite ', '') : 'Company')}
                </span>
                <span style={{ fontSize: '11px', color: 'var(--text-muted)', flexShrink: 0 }}>▾</span>
              </button>
            );
          })()}

          {/* Master Consolidated Business Unit Selector for Desktop */}
          <div
            className="dept-switcher-header"
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              background: 'var(--bg-subtle, rgba(15, 23, 42, 0.72))',
              borderRadius: '10px',
              padding: '3px 6px',
              border: '1px solid var(--border-color, rgba(148, 163, 184, 0.24))',
              gap: '3px',
              flexShrink: 0
            }}
          >
            {(() => {
              const visibleCompanies = COMPANIES.filter(company => {
                if (!isCompanyAllowed(company.id) && !isCompanyAllowed(company.name)) return false;
                if (company.id === 'elite_online' && !hasEliteOnlineAccess) return false;
                if (company.id === 'digital_print' && !hasDigitalPrintAccess) return false;
                if (company.id === 'stitching' && !hasStitchingAccess) return false;
                if (company.id === 'elite_edition' && !hasEliteEditionAccess) return false;
                if (company.id === 'elite_fabtex' && !hasEliteFabtexAccess) return false;
                if (company.id === 'sobise' && !hasSobiseAccess) return false;
                if (company.id === 'ethno_wear' && !hasEthnoWearAccess) return false;
                if (company.id === 'yamunaji' && !hasYamunajiAccess) return false;
                if (company.id === 'exedp' && !hasExedpAccess) return false;
                return true;
              });

              const isCommActive = ['communication', 'workspace', 'task_management'].includes(activeTab);

              return (
                <div
                  className="company-segmented-control"
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '3px',
                    flexShrink: 0
                  }}
                  title="Switch Business Unit"
                >
                  {visibleCompanies.map(company => {
                    const isActive = activeDepartment === company.id && !isCommActive;
                    const COMPANY_TOOLTIPS = {
                      EDP: 'EDP (Elite Digital Prints)',
                      ES: 'ES (Elite Saree)',
                      EE: 'EE (Elite Edition)',
                      EF: 'EF (Elite Fabtex)',
                      EON: 'EON (Elite Online)',
                      SO: 'SO (Saree Outlet)',
                      EW: 'EW (Ethno wear)',
                      YJ: 'YJ (Yamunaji)',
                      EXEDP: 'EXEDP (Elite Digital Prints - Old Data)'
                    };
                    const tooltipText = COMPANY_TOOLTIPS[company.code] || `${company.name} (${company.code})`;
                    return (
                      <button
                        key={company.id}
                        onClick={() => handleSwitchDepartment(company.id)}
                        className={`company-segment-pill ${isActive ? 'active' : ''}`}
                        title={tooltipText}
                        type="button"
                        style={{
                          display: 'inline-flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          padding: '4px 9px',
                          height: '28px',
                          borderRadius: '6px',
                          border: 'none',
                          background: isActive ? '#ffffff' : 'transparent',
                          color: isActive ? '#1d4ed8' : '#64748b',
                          fontWeight: isActive ? 800 : 600,
                          fontSize: '0.74rem',
                          cursor: 'pointer',
                          boxShadow: isActive ? '0 1px 3px rgba(0,0,0,0.08), 0 1px 2px rgba(0,0,0,0.04)' : 'none',
                          transition: 'all 0.15s ease',
                          flexShrink: 0,
                          whiteSpace: 'nowrap'
                        }}
                      >
                        <span>{company.code || company.name}</span>
                      </button>
                    );
                  })}
                </div>
              );
            })()}

            {/* Vertical Divider */}
            {(hasCommunicationAccess || hasTaskAccess) && (
              <div style={{ width: '1px', height: '18px', background: '#cbd5e1', margin: '0 3px', flexShrink: 0 }} />
            )}

            {(hasCommunicationAccess || hasTaskAccess) && (
              <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', flexShrink: 0 }}>
                {hasCommunicationAccess && (
                  <button
                    onClick={() => {
                      runViewTransition(() => {
                        setActiveTab('communication');
                        setMobileMenuOpen(false);
                      });
                      if (typeof window !== 'undefined' && window.innerWidth < 768) {
                        window.dispatchEvent(new CustomEvent('elite-open-chat-list'));
                      }
                    }}
                    className={`company-segment-pill ${activeTab === 'communication' || activeTab === 'workspace' ? 'active' : ''}`}
                    title="Inter-Department Communication & Workforce Chat"
                    type="button"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 9px',
                      height: '28px',
                      borderRadius: '6px',
                      border: 'none',
                      background: (activeTab === 'communication' || activeTab === 'workspace') ? '#ffffff' : 'transparent',
                      color: (activeTab === 'communication' || activeTab === 'workspace') ? '#1d4ed8' : '#64748b',
                      fontWeight: (activeTab === 'communication' || activeTab === 'workspace') ? 800 : 600,
                      fontSize: '0.74rem',
                      cursor: 'pointer',
                      boxShadow: (activeTab === 'communication' || activeTab === 'workspace') ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      transition: 'all 0.15s ease',
                      flexShrink: 0,
                      position: 'relative'
                    }}
                  >
                    <MessageSquare size={13} style={{ flexShrink: 0 }} />
                    <span className="hidden sm:inline">Chat</span>
                    {chatUnreadCount > 0 && (
                      <span className="dept-switcher-badge">
                        {chatUnreadCount}
                      </span>
                    )}
                  </button>
                )}

                {hasTaskAccess && (
                  <button
                    onClick={() => {
                      runViewTransition(() => {
                        setActiveTab('task_management');
                        setMobileMenuOpen(false);
                      });
                    }}
                    className={`company-segment-pill ${activeTab === 'task_management' ? 'active' : ''}`}
                    title="Task Management & Staff Workloads"
                    type="button"
                    style={{
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '4px 9px',
                      height: '28px',
                      borderRadius: '6px',
                      border: 'none',
                      background: activeTab === 'task_management' ? '#ffffff' : 'transparent',
                      color: activeTab === 'task_management' ? '#1d4ed8' : '#64748b',
                      fontWeight: activeTab === 'task_management' ? 800 : 600,
                      fontSize: '0.74rem',
                      cursor: 'pointer',
                      boxShadow: activeTab === 'task_management' ? '0 1px 3px rgba(0,0,0,0.08)' : 'none',
                      transition: 'all 0.15s ease',
                      flexShrink: 0
                    }}
                  >
                    <CheckSquare size={13} style={{ flexShrink: 0 }} />
                    <span className="hidden sm:inline">Tasks</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>

        <div style={styles.headerRight} className="header-right-wrap">
          {isMobile ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '3px', position: 'relative', flexShrink: 0, flexWrap: 'nowrap', justifyContent: 'flex-end', maxWidth: '100%' }}>
              <OfflineSyncBadge />
              {hasCommunicationAccess && (
                <button
                  type="button"
                  onClick={() => runViewTransition(() => { setActiveTab('communication'); setMobileMenuOpen(false); })}
                  className="btn-icon"
                  title="Team Chat"
                  aria-label="Team Chat"
                  style={{
                    minWidth: '44px',
                    minHeight: '44px',
                    width: '44px',
                    height: '44px',
                    padding: '6px',
                    borderRadius: '10px',
                    border: (activeTab === 'communication' || activeTab === 'workspace') ? '1px solid #2563eb' : '1px solid #e2e8f0',
                    background: (activeTab === 'communication' || activeTab === 'workspace') ? '#eff6ff' : 'var(--bg-card, #ffffff)',
                    color: (activeTab === 'communication' || activeTab === 'workspace') ? '#2563eb' : 'var(--text-secondary, #475569)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    position: 'relative',
                    cursor: 'pointer',
                    flexShrink: 0
                  }}
                >
                  <MessageSquare size={17} />
                  {chatUnreadCount > 0 && (
                    <span style={{
                      position: 'absolute',
                      top: '3px',
                      right: '3px',
                      minWidth: '15px',
                      height: '15px',
                      padding: '0 3px',
                      borderRadius: '99px',
                      background: '#ef4444',
                      color: '#ffffff',
                      fontSize: '10px',
                      fontWeight: 800,
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center'
                    }}>
                      {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                    </span>
                  )}
                </button>
              )}
              {hasTaskAccess && !isCompactMobile && (
                <button
                  type="button"
                  onClick={() => runViewTransition(() => { setActiveTab('task_management'); setMobileMenuOpen(false); })}
                  className="btn-icon"
                  title="Task Manager"
                  aria-label="Task Manager"
                  style={{
                    minWidth: '44px',
                    minHeight: '44px',
                    width: '44px',
                    height: '44px',
                    padding: '6px',
                    borderRadius: '10px',
                    border: activeTab === 'task_management' ? '1px solid #2563eb' : '1px solid #e2e8f0',
                    background: activeTab === 'task_management' ? '#eff6ff' : 'var(--bg-card, #ffffff)',
                    color: activeTab === 'task_management' ? '#2563eb' : 'var(--text-secondary, #475569)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0
                  }}
                >
                  <CheckSquare size={17} />
                </button>
              )}
              {!isCompactMobile && (
                <button
                  type="button"
                  onClick={() => setShowQuickActions((prev) => !prev)}
                  className="btn-icon"
                  title="Quick Actions"
                  aria-label="Quick Actions"
                  style={{
                    minWidth: '44px',
                    minHeight: '44px',
                    width: '44px',
                    height: '44px',
                    padding: '6px',
                    borderRadius: '10px',
                    border: '1px solid var(--primary-border, rgba(59, 130, 246, 0.4))',
                    background: 'var(--primary-subtle, rgba(59, 130, 246, 0.16))',
                    color: 'var(--primary, #3b82f6)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    cursor: 'pointer',
                    flexShrink: 0
                  }}
                >
                  <Plus size={17} strokeWidth={2.5} aria-hidden="true" />
                </button>
              )}
              <button
                type="button"
                onClick={() => setShowGlobalSearch(true)}
                className="btn-icon"
                title="Global Search"
                aria-label="Global Search"
                style={{
                  minWidth: '44px',
                  minHeight: '44px',
                  width: '44px',
                  height: '44px',
                  padding: '6px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color, rgba(148, 163, 184, 0.26))',
                  background: 'var(--bg-card, rgba(15, 23, 42, 0.78))',
                  color: 'var(--text-secondary, #cbd5e1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <Search size={17} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => {
                  setSmartQrInitialCode('');
                  setShowSmartQrModal(true);
                }}
                className="btn-icon"
                title="Scan Job Card QR"
                aria-label="Scan Job Card QR"
                style={{
                  minWidth: '44px',
                  minHeight: '44px',
                  width: '44px',
                  height: '44px',
                  padding: '6px',
                  borderRadius: '10px',
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(14, 165, 233, 0.14)',
                  color: '#38bdf8',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <QrCode size={17} aria-hidden="true" />
              </button>

              <button
                type="button"
                onClick={() => setShowNotificationDrawer(true)}
                className="btn-icon"
                title="Notifications & Alerts"
                aria-label="Notifications and Alerts"
                style={{
                  minWidth: '44px',
                  minHeight: '44px',
                  width: '44px',
                  height: '44px',
                  padding: '6px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color, rgba(148, 163, 184, 0.26))',
                  background: 'var(--bg-card, rgba(15, 23, 42, 0.78))',
                  color: 'var(--text-secondary, #cbd5e1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  position: 'relative',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <Bell size={17} aria-hidden="true" />
                {unreadNotifCount > 0 && (
                  <span style={{
                    position: 'absolute',
                    top: '6px',
                    right: '6px',
                    width: '8px',
                    height: '8px',
                    borderRadius: '50%',
                    background: '#ef4444'
                  }} />
                )}
              </button>

              <button
                type="button"
                onClick={() => setMobileHeaderMoreOpen(prev => !prev)}
                className="btn-icon"
                title="More Actions"
                aria-label="More Actions"
                aria-expanded={mobileHeaderMoreOpen}
                style={{
                  minWidth: '44px',
                  minHeight: '44px',
                  width: '44px',
                  height: '44px',
                  padding: '6px',
                  borderRadius: '10px',
                  border: '1px solid var(--border-color, rgba(148, 163, 184, 0.26))',
                  background: mobileHeaderMoreOpen ? 'var(--bg-active, rgba(37, 99, 235, 0.22))' : 'var(--bg-card, rgba(15, 23, 42, 0.78))',
                  color: 'var(--text-secondary, #cbd5e1)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  flexShrink: 0
                }}
              >
                <MoreHorizontal size={17} aria-hidden="true" />
              </button>

              {mobileHeaderMoreOpen && (
                <>
                  <div
                    style={{ position: 'fixed', inset: 0, zIndex: 999 }}
                    onClick={() => setMobileHeaderMoreOpen(false)}
                  />
                  <div
                    className="mobile-more-actions-popover"
                    style={{
                      position: 'absolute',
                      top: 'calc(100% + 6px)',
                      right: 0,
                      width: 'min(260px, calc(100vw - 20px))',
                      maxHeight: 'calc(100dvh - 84px)',
                      overflowY: 'auto',
                      background: themeMode === 'light' ? '#ffffff' : '#0f172a',
                      color: themeMode === 'light' ? '#0f172a' : '#f8fafc',
                      borderRadius: '12px',
                      border: themeMode === 'light' ? '1px solid #cbd5e1' : '1px solid rgba(148, 163, 184, 0.28)',
                      boxShadow: '0 20px 44px -8px rgba(2, 6, 23, 0.55)',
                      zIndex: 1000,
                      padding: '8px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '4px',
                      animation: 'fadeInMenu 0.12s ease-out'
                    }}
                  >
                    {isCompactMobile && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', paddingBottom: '4px', borderBottom: '1px solid var(--border-color, rgba(148, 163, 184, 0.2))' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileHeaderMoreOpen(false);
                            setShowQuickActions(true);
                          }}
                          style={{
                            minHeight: '44px',
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 10px',
                            background: 'var(--primary-subtle, rgba(59, 130, 246, 0.14))',
                            border: '1px solid rgba(59, 130, 246, 0.35)',
                            borderRadius: '8px',
                            fontSize: '14px',
                            fontWeight: 700,
                            color: '#3b82f6',
                            cursor: 'pointer',
                            textAlign: 'left'
                          }}
                        >
                          <Plus size={16} aria-hidden="true" />
                          <span>Quick Actions</span>
                        </button>
                        {hasTaskAccess && (
                          <button
                            type="button"
                            onClick={() => {
                              setMobileHeaderMoreOpen(false);
                              runViewTransition(() => { setActiveTab('task_management'); setMobileMenuOpen(false); });
                            }}
                            style={{
                              minHeight: '44px',
                              display: 'flex',
                              alignItems: 'center',
                              gap: '8px',
                              padding: '8px 10px',
                              background: activeTab === 'task_management' ? 'rgba(37, 99, 235, 0.16)' : 'transparent',
                              border: 'none',
                              borderRadius: '8px',
                              fontSize: '14px',
                              fontWeight: 600,
                              color: themeMode === 'light' ? '#0f172a' : '#f1f5f9',
                              cursor: 'pointer',
                              textAlign: 'left'
                            }}
                          >
                            <CheckSquare size={16} aria-hidden="true" />
                            <span>Task Manager</span>
                          </button>
                        )}
                      </div>
                    )}
                    <div
                      onClick={() => {
                        toggleThemeMode();
                      }}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '8px',
                        padding: '8px 10px',
                        borderRadius: '6px',
                        fontSize: '0.82rem',
                        fontWeight: 600,
                        color: 'var(--text-primary, #1e293b)',
                        cursor: 'pointer'
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '8px' }}>
                        {themeMode === 'dark' ? <Moon size={15} color="#818cf8" /> : <Sun size={15} color="#fbbf24" />}
                        <span>Dark Mode</span>
                      </span>
                      <ToggleSwitch
                        checked={themeMode === 'dark'}
                        onChange={() => toggleThemeMode()}
                        size="sm"
                        accent="blue"
                        showLabel={false}
                        ariaLabel="Toggle Dark Mode"
                      />
                    </div>

                    <div style={{ padding: '6px 8px', borderRadius: '8px', background: 'rgba(148, 163, 184, 0.08)', display: 'flex', flexDirection: 'column', gap: '6px' }}>
                      <div
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '2px',
                          fontSize: '0.80rem',
                          fontWeight: 600,
                          color: 'var(--text-primary, #1e293b)'
                        }}
                      >
                        <span style={{ display: 'inline-flex', alignItems: 'center', gap: '7px' }}>
                          <BellRing size={14} color={soundEffects.enabled ? '#38bdf8' : '#94a3b8'} />
                          <span>System Sounds</span>
                        </span>
                        <ToggleSwitch
                          checked={Boolean(soundEffects.enabled)}
                          onChange={(next) => {
                            soundEffects.setEnabled(next);
                            if (next) soundEffects.playMilestone();
                            setMobileHeaderMoreOpen((v) => v);
                            if (typeof window !== 'undefined' && window.showToast) {
                              window.showToast(next ? 'System Sounds Enabled' : 'System Sounds Muted', 'info');
                            }
                          }}
                          size="sm"
                          accent="emerald"
                          showLabel={false}
                          playSound={false}
                          ariaLabel="Toggle System Sounds"
                        />
                      </div>
                      {soundEffects.enabled && (
                        <>
                          <div style={{ display: 'flex', gap: '4px' }}>
                            {[
                              { id: 'apple', label: 'Apple' },
                              { id: 'mechanical', label: 'Mech' },
                              { id: 'synth', label: 'Synth' }
                            ].map((p) => {
                              const active = soundEffects.personality === p.id;
                              return (
                                <button
                                  key={p.id}
                                  type="button"
                                  onClick={() => {
                                    soundEffects.setPersonality(p.id);
                                    soundEffects.playClick();
                                    setMobileHeaderMoreOpen(false);
                                    setTimeout(() => setMobileHeaderMoreOpen(true), 0);
                                  }}
                                  style={{
                                    flex: 1,
                                    padding: '3px 4px',
                                    borderRadius: '6px',
                                    fontSize: '0.68rem',
                                    fontWeight: active ? 700 : 500,
                                    border: active ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.25)',
                                    background: active ? 'rgba(56, 189, 248, 0.22)' : 'transparent',
                                    color: active ? '#38bdf8' : 'var(--text-muted, #64748b)',
                                    cursor: 'pointer'
                                  }}
                                >
                                  {p.label}
                                </button>
                              );
                            })}
                          </div>
                          <input
                            type="range"
                            min="0.1"
                            max="1"
                            step="0.1"
                            defaultValue={soundEffects.volume}
                            onChange={(e) => {
                              soundEffects.setVolume(parseFloat(e.target.value));
                              soundEffects.playScrollTick();
                            }}
                            aria-label="Sound Volume"
                            style={{ width: '100%', accentColor: '#38bdf8', height: '4px', cursor: 'pointer' }}
                          />
                        </>
                      )}
                    </div>

                    <EyeComfortControl menuMode />
                    <button
                      type="button"
                      onClick={() => {
                        soundEffects.playRefresh();
                        setMobileHeaderMoreOpen(false);
                        fetchData();
                        triggerGlobalDataRefresh();
                        if (typeof window !== 'undefined' && window.showToast) {
                          window.showToast('Data refreshed', 'info');
                        }
                      }}
                      style={{
                        minHeight: '44px',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        padding: '8px 10px',
                        background: 'transparent',
                        border: 'none',
                        borderRadius: '8px',
                        fontSize: '14px',
                        fontWeight: 500,
                        color: themeMode === 'light' ? '#0f172a' : '#f1f5f9',
                        cursor: 'pointer',
                        textAlign: 'left'
                      }}
                    >
                      <RefreshCw size={15} aria-hidden="true" />
                      <span>{loading ? 'Refreshing...' : 'Refresh Data'}</span>
                    </button>

                    {deferredInstallPrompt && !isStandalone && (
                      <button
                        type="button"
                        onClick={() => {
                          setMobileHeaderMoreOpen(false);
                          handleInstallClick();
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '8px',
                          padding: '8px 10px',
                          background: 'var(--primary-subtle, rgba(59, 130, 246, 0.16))',
                          border: 'none',
                          borderRadius: '6px',
                          fontSize: '0.82rem',
                          fontWeight: 600,
                          color: 'var(--primary, #3b82f6)',
                          cursor: 'pointer',
                          textAlign: 'left'
                        }}
                      >
                        <ShoppingBag size={15} aria-hidden="true" />
                        <span>Install App</span>
                      </button>
                    )}

                    {currentUser && (
                      <div style={{ borderTop: '1px solid var(--border-color, rgba(148, 163, 184, 0.24))', paddingTop: '4px', marginTop: '2px' }}>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileHeaderMoreOpen(false);
                            setShowStaffOnboardingModal(true);
                          }}
                          style={{
                            width: '100%',
                            textAlign: 'left',
                            padding: '7px 10px',
                            background: 'var(--primary-subtle, rgba(37, 99, 235, 0.12))',
                            border: 'none',
                            borderRadius: '6px',
                            cursor: 'pointer',
                            fontSize: '0.76rem',
                            color: 'var(--text-primary, #e2e8f0)',
                            display: 'flex',
                            flexDirection: 'column',
                            gap: '2px',
                            marginBottom: '2px',
                          }}
                        >
                          <span>Signed in as <strong style={{ color: 'var(--text-primary, #ffffff)' }}>{currentUser.name}</strong></span>
                          <span style={{ fontSize: '0.7rem', fontWeight: 700, color: 'var(--primary, #3b82f6)' }}>
                            View &amp; Update My Profile / KYC →
                          </span>
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setMobileHeaderMoreOpen(false);
                            handleLogout(true);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '8px 10px',
                            background: 'transparent',
                            border: 'none',
                            borderRadius: '6px',
                            fontSize: '0.82rem',
                            fontWeight: 500,
                            color: '#ef4444',
                            cursor: 'pointer',
                            textAlign: 'left',
                            width: '100%'
                          }}
                        >
                          <LogOut size={15} />
                          <span>Sign Out</span>
                        </button>
                      </div>
                    )}
                  </div>
                </>
              )}
            </div>
          ) : (
            <>
              <OfflineSyncBadge />

              <button
                type="button"
                onClick={() => setShowGlobalSearch(true)}
                className="btn-secondary"
                title="Global Search (Ctrl/Cmd+K)"
                aria-label="Global Search"
                style={{
                  minHeight: '38px',
                  height: '38px',
                  minWidth: '38px',
                  width: '38px',
                  padding: '0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  borderRadius: '8px'
                }}
              >
                <Search size={16} style={{ flexShrink: 0 }} />
              </button>

              {deferredInstallPrompt && !isStandalone && (
                <button
                  onClick={handleInstallClick}
                  className="btn-primary"
                  title="Install Elite ERP App"
                  style={{ minHeight: '38px', height: '38px', padding: '6px 14px', fontSize: '0.82rem', fontWeight: 700, borderRadius: '8px' }}
                >
                  Install App
                </button>
              )}

              {/* Dark / Light Mode Toggle */}
              <button
                type="button"
                onClick={toggleThemeMode}
                className="btn-secondary"
                title={themeMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                aria-label={themeMode === 'dark' ? 'Switch to Light Mode' : 'Switch to Dark Mode'}
                style={{
                  minHeight: '38px',
                  height: '38px',
                  padding: '0 10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  borderRadius: '8px',
                  cursor: 'pointer',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  border: themeMode === 'dark' ? '1px solid rgba(251, 191, 36, 0.35)' : '1px solid #cbd5e1',
                  color: themeMode === 'dark' ? '#fcd34d' : '#0f172a'
                }}
              >
                {themeMode === 'dark' ? <Sun size={15} style={{ flexShrink: 0 }} /> : <Moon size={15} style={{ flexShrink: 0 }} />}
                <span>{themeMode === 'dark' ? 'Light' : 'Dark'}</span>
              </button>

              <EyeComfortControl />

              <TopProgressBar activeTab={activeTab} />

              {/* What's New Feature Changelog Drawer */}
              <ChangelogDrawer />

              <button
                type="button"
                onClick={() => {
                  setSmartQrInitialCode('');
                  setShowSmartQrModal(true);
                }}
                className="btn-secondary"
                title="Scan Job Card QR (Auto-detect stage)"
                aria-label="Scan Job Card QR"
                style={{
                  minHeight: '38px',
                  height: '38px',
                  padding: '0 10px',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '6px',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  border: '1px solid rgba(56, 189, 248, 0.45)',
                  background: 'rgba(14, 165, 233, 0.12)',
                  color: '#0284c7',
                  cursor: 'pointer'
                }}
              >
                <QrCode size={15} style={{ flexShrink: 0 }} />
                <span>Scan QR</span>
              </button>

              <button
                type="button"
                onClick={() => setShowNotificationDrawer(true)}
                className="btn-secondary"
                title="Notifications & Alerts"
                aria-label="Notifications & Alerts"
                style={{
                  minHeight: '38px',
                  height: '38px',
                  minWidth: '38px',
                  padding: unreadNotifCount > 0 ? '0 8px' : '0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '4px',
                  borderRadius: '8px',
                  cursor: 'pointer'
                }}
              >
                <Bell size={16} style={{ flexShrink: 0 }} />
                {unreadNotifCount > 0 && (
                  <span style={{
                    background: '#ef4444',
                    color: '#ffffff',
                    padding: '2px 5px',
                    borderRadius: '8px',
                    fontSize: '0.68rem',
                    fontWeight: 800,
                    lineHeight: 1
                  }}>
                    {unreadNotifCount}
                  </span>
                )}
              </button>

              {/* Permanently Docked Rotating Smart Tips Pill */}
              <QuickTipPill activeTab={activeTab} />

              <button
                type="button"
                onClick={() => {
                  fetchData();
                  triggerGlobalDataRefresh();
                  if (typeof window !== 'undefined' && window.showToast) {
                    window.showToast('Data refreshed', 'info');
                  }
                }}
                className="btn-secondary"
                title="Refresh data"
                aria-label="Refresh data"
                style={{
                  minHeight: '38px',
                  height: '38px',
                  minWidth: '38px',
                  width: '38px',
                  padding: '0',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  borderRadius: '8px'
                }}
              >
                <RefreshCw size={16} className={loading ? 'spin-loader' : ''} style={{ flexShrink: 0 }} />
              </button>

              {currentUser && (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  gap: '8px',
                  paddingLeft: '6px',
                  borderLeft: '1px solid var(--border-color, rgba(148, 163, 184, 0.28))'
                }}>
                  <button
                    type="button"
                    onClick={() => setShowStaffOnboardingModal(true)}
                    title="Click to view, fill, or update your Employee Profile, Bank & KYC details"
                    aria-label="Open My Employee Profile and Onboarding"
                    style={{
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'flex-start',
                      background: 'transparent',
                      border: '1px solid transparent',
                      borderRadius: '8px',
                      padding: '4px 8px',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'background 0.15s ease, border-color 0.15s ease',
                    }}
                    onMouseEnter={(e) => {
                      e.currentTarget.style.background = 'rgba(59, 130, 246, 0.12)';
                      e.currentTarget.style.borderColor = 'rgba(59, 130, 246, 0.3)';
                    }}
                    onMouseLeave={(e) => {
                      e.currentTarget.style.background = 'transparent';
                      e.currentTarget.style.borderColor = 'transparent';
                    }}
                  >
                    <span style={{
                      fontSize: '0.78rem',
                      fontWeight: 700,
                      color: 'var(--text-primary)',
                      lineHeight: 1.15,
                      display: 'flex',
                      alignItems: 'center',
                      gap: '5px'
                    }}>
                      {isMasterOrMainAdmin ? (
                        <Crown size={13} color="#fbbf24" aria-hidden="true" style={{ flexShrink: 0 }} />
                      ) : (currentUser.role === 'admin' || currentUser.isAdmin) ? (
                        <ShieldCheck size={13} color="#38bdf8" aria-hidden="true" style={{ flexShrink: 0 }} />
                      ) : null}
                      <span>{currentUser.name}</span>
                      {(myOnboardingStatus === 'pending_submission' || myOnboardingStatus === 'rejected') && (
                        <span
                          title="Profile / KYC Pending"
                          style={{
                            width: 7,
                            height: 7,
                            borderRadius: '50%',
                            background: myOnboardingStatus === 'rejected' ? '#ef4444' : '#f59e0b',
                            display: 'inline-block',
                          }}
                        />
                      )}
                    </span>
                    <span style={{ fontSize: '0.66rem', color: 'var(--text-muted)', textTransform: 'capitalize' }}>
                      {isMasterOrMainAdmin ? 'Main Admin' : (currentUser.role === 'admin' || currentUser.isAdmin) ? 'Company Admin' : (currentUser.role || 'user')} • My Profile
                    </span>
                  </button>
                  <button
                    type="button"
                    onClick={() => handleLogout(true)}
                    className="btn-secondary"
                    title="Sign Out"
                    aria-label="Sign Out"
                    style={{
                      minHeight: '38px',
                      height: '38px',
                      minWidth: '38px',
                      width: '38px',
                      padding: '0',
                      display: 'inline-flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      borderRadius: '8px'
                    }}
                  >
                    <LogOut size={16} style={{ flexShrink: 0 }} />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      </header>

      {/* Mobile Navigation Drawer Overlay (Minimal, Text links only, Safe Area) */}
      {mobileMenuOpen && (
        <div className="mobile-drawer-overlay" onClick={() => setMobileMenuOpen(false)}>
          <div className="mobile-drawer-content" onClick={(e) => e.stopPropagation()}>
            {/* Header: Active Company Card with Logo Badge + Close Button */}
            {(() => {
              const activeComp = getCompanyById(activeDepartment) || { name: 'Elite Digital Prints', code: 'EDP', type: 'Digital Textile Printing', badgeColor: '#1d4ed8' };
              return (
                <div style={{
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'space-between',
                  borderBottom: '1px solid var(--border-light, rgba(255, 255, 255, 0.12))',
                  paddingBottom: '12px'
                }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                    <div style={{
                      width: '36px',
                      height: '36px',
                      borderRadius: '10px',
                      background: activeComp.badgeColor || '#2563eb',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontWeight: 800,
                      fontSize: '0.82rem',
                      boxShadow: '0 2px 8px rgba(0,0,0,0.2)'
                    }}>
                      {activeComp.code || 'EE'}
                    </div>
                    <div>
                      <span style={{ fontWeight: 700, fontSize: '0.96rem', color: 'var(--text-primary)', display: 'block', lineHeight: 1.2 }}>
                        {activeComp.name}
                      </span>
                      <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>
                        {activeComp.type || 'Workspace'}
                      </span>
                    </div>
                  </div>
                  <button
                    onClick={() => setMobileMenuOpen(false)}
                    className="btn-icon"
                    aria-label="Close menu"
                    style={{ minHeight: '38px', minWidth: '38px', width: '38px', height: '38px' }}
                  >
                    <X size={18} />
                  </button>
                </div>
              );
            })()}

            {/* Section 1: Company Switcher (Liquid Glass with Code Badges & Icons) */}
            <div style={{ marginTop: '10px' }}>
              <div className="nav-section-header" style={{ fontSize: '0.70rem', textTransform: 'uppercase', letterSpacing: '0.07em', color: 'var(--text-muted)', marginBottom: '6px' }}>
                Switch Company
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {COMPANIES.map(company => {
                  if (!isCompanyAllowed(company.id) && !isCompanyAllowed(company.name)) return null;
                  if (company.id === 'elite_online' && !hasEliteOnlineAccess) return null;
                  if (company.id === 'digital_print' && !hasDigitalPrintAccess) return null;
                  if (company.id === 'stitching' && !hasStitchingAccess) return null;
                  if (company.id === 'elite_edition' && !hasEliteEditionAccess) return null;
                  if (company.id === 'elite_fabtex' && !hasEliteFabtexAccess) return null;
                  if (company.id === 'sobise' && !hasSobiseAccess) return null;
                  if (company.id === 'ethno_wear' && !hasEthnoWearAccess) return null;
                  if (company.id === 'yamunaji' && !hasYamunajiAccess) return null;
                  if (company.id === 'exedp' && !hasExedpAccess) return null;

                  const isCurrent = activeDepartment === company.id;
                  return (
                    <button
                      key={company.id}
                      onClick={() => { handleSwitchDepartment(company.id); setMobileMenuOpen(false); }}
                      className={`mobile-drawer-item ${isCurrent ? 'active' : ''}`}
                      style={{
                        padding: '8px 10px',
                        borderRadius: '10px',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: isCurrent ? (company.gradient || 'linear-gradient(135deg, #2563eb, #1d4ed8)') : 'transparent',
                        color: isCurrent ? '#ffffff' : 'var(--text-primary)',
                        border: 'none',
                        cursor: 'pointer',
                        fontSize: '0.86rem',
                        fontWeight: isCurrent ? 700 : 500
                      }}
                    >
                      <span style={{ display: 'inline-flex', alignItems: 'center', gap: '9px' }}>
                        <span style={{
                          minWidth: '34px',
                          textAlign: 'center',
                          fontSize: '0.66rem',
                          fontWeight: 800,
                          padding: '2px 5px',
                          borderRadius: '6px',
                          background: isCurrent ? 'rgba(255,255,255,0.22)' : `${company.badgeColor || '#3b82f6'}22`,
                          color: isCurrent ? '#ffffff' : (company.badgeColor || '#60a5fa'),
                          border: isCurrent ? '1px solid rgba(255,255,255,0.28)' : `1px solid ${company.badgeColor || '#3b82f6'}38`
                        }}>
                          {company.code || company.name.substring(0, 2).toUpperCase()}
                        </span>
                        <span>{company.name}</span>
                      </span>
                      {isCurrent && <Check size={15} style={{ flexShrink: 0 }} />}
                    </button>
                  );
                })}

                <div style={{ height: '1px', background: 'var(--border-light, rgba(255,255,255,0.1))', margin: '4px 2px' }} />

                {hasCommunicationAccess && (
                  <button
                    onClick={() => {
                      setActiveTab('communication');
                      setMobileMenuOpen(false);
                      if (typeof window !== 'undefined') {
                        window.dispatchEvent(new CustomEvent('elite-open-chat-list'));
                      }
                    }}
                    className={`mobile-drawer-item ${activeTab === 'communication' || activeTab === 'workspace' ? 'active' : ''}`}
                    style={{ padding: '7px 10px', borderRadius: '11px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                      <span className={`liquid-icon-3d ${(activeTab === 'communication' || activeTab === 'workspace') ? 'active' : ''}`}>
                        <MessageSquare size={15} style={{ color: (activeTab === 'communication' || activeTab === 'workspace') ? '#ffffff' : '#38bdf8' }} />
                      </span>
                      <span>Communication</span>
                    </span>
                    {chatUnreadCount > 0 && (
                      <span style={{ fontSize: '0.70rem', background: '#ef4444', color: '#fff', padding: '1px 6px', borderRadius: '999px', fontWeight: 700 }}>
                        {chatUnreadCount}
                      </span>
                    )}
                  </button>
                )}

                {hasTaskAccess && (
                  <button
                    onClick={() => {
                      runViewTransition(() => {
                        setActiveTab('task_management');
                        setMobileMenuOpen(false);
                      });
                    }}
                    className={`mobile-drawer-item ${activeTab === 'task_management' ? 'active' : ''}`}
                    style={{ padding: '7px 10px', borderRadius: '11px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: '10px' }}>
                      <span className={`liquid-icon-3d ${activeTab === 'task_management' ? 'active' : ''}`}>
                        <CheckSquare size={15} style={{ color: activeTab === 'task_management' ? '#ffffff' : '#34d399' }} />
                      </span>
                      <span>Tasks</span>
                    </span>
                  </button>
                )}
              </div>
            </div>

            {/* Section 2: Active Company Modules */}
            <div style={{ marginTop: '12px', flex: 1 }}>
              <div className="nav-section-header" style={{ fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.06em', color: 'var(--text-muted)', marginBottom: '6px' }}>
                {getCompanyById(activeDepartment)?.name || 'Company'} Modules
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                {(() => {
                  let modules = [];
                  if (activeDepartment === 'stitching') {
                    modules = [
                      { id: 'es_dashboard', label: 'Production Dashboard', icon: LayoutDashboard },
                      { id: 'jobcards_list', label: 'Garment Job Cards', icon: FileText, perm: 'stitching_jobcards' },
                      { id: 'jobcards_catalogue', label: 'Design Room', icon: BookOpen, perm: 'stitching_design' },
                      { id: 'es_raw_materials', label: 'Raw Materials', icon: Layers, perm: 'es_raw_materials' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'jobcards_stitching_challan', label: 'Stitching Challans', icon: Database, perm: 'jobcards_stitching_challan' },
                      { id: 'es_complaints', label: 'Complaints', icon: AlertTriangle },
                      { id: 'es_invoices', label: 'Finance & Invoices', icon: Receipt, perm: 'es_invoices' },
                      { id: 'es_settings', label: 'Settings', icon: Settings, perm: 'stitching_settings' }
                    ];
                  } else if (activeDepartment === 'digital_print') {
                    modules = [
                      { id: 'jobcards', label: 'Prints Dashboard & Reports', icon: BarChart3, perm: 'jobcards' },
                      { id: 'jobcards_printing_log', label: 'Printing Department', icon: Printer, perm: 'jobcards_printing_log' },
                      { id: 'jobcards_fusing_log', label: 'Fusing Department', icon: Flame, perm: 'jobcards_fusing_log' },
                      { id: 'jobcards_fabric', label: 'Fabric Management', icon: Database, perm: 'jobcards_fabric' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'jobcards_billing', label: 'Finance', icon: Receipt, perm: 'jobcards_billing' },
                      { id: 'jobcards_costing', label: 'Costing', icon: TrendingUp, perm: 'jobcards_costing' },
                      { id: 'jobcards_crm', label: 'CRM Department', icon: Users, perm: 'jobcards_crm' },
                      { id: 'jobcards_business_connection', label: 'Business Connection', icon: Users, perm: 'jobcards_business_connection' },
                      { id: 'jobcards_list', label: 'Job Card', icon: FileText, perm: 'jobcards_list' },
                      { id: 'jobcards_catalogue', label: 'Design Catalog', icon: BookOpen, perm: 'jobcards_catalogue' },
                      { id: 'designer_screen', label: 'Designer Screen', icon: Palette, perm: 'designer_screen' },
                      { id: 'jobcards_settings', label: 'Print Settings', icon: Settings, perm: 'jobcards_settings' },
                      { id: 'jobcards_raw_materials', label: 'Raw Materials', icon: ShoppingBag, perm: 'jobcards_raw_materials' },
                      { id: 'jobcards_complain', label: 'Complain Module', icon: AlertTriangle, perm: 'jobcards_complain' },
                      { id: 'jobcards_qa', label: 'QA & Quality Checking', icon: ShieldCheck, perm: 'jobcards_qa' }
                    ];
                  } else if (activeDepartment === 'yamunaji') {
                    modules = [
                      { id: 'yj_dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'yj_dashboard' },
                      { id: 'yj_rfd', label: 'Fabric Process', icon: Layers, perm: 'yj_rfd' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'yj_raw_materials', label: 'Raw Materials', icon: PackageCheck, perm: 'yj_raw_materials' },
                      { id: 'yj_invoices', label: 'Finance & Invoices', icon: Receipt, perm: 'yj_invoices' },
                      { id: 'yj_complaints', label: 'Complaints', icon: AlertTriangle, perm: 'yj_complaints' },
                      { id: 'yj_settings', label: 'Settings', icon: Settings, perm: 'yj_settings' }
                    ];
                  } else if (activeDepartment === 'ethno_wear') {
                    modules = [
                      { id: 'ew_dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'ew_dashboard' },
                      { id: 'ew_design', label: 'Design Room', icon: BookOpen, perm: 'ew_design' },
                      { id: 'ew_rfd', label: 'Fabric Process', icon: Layers, perm: 'ew_rfd' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'ew_raw_materials', label: 'Raw Materials', icon: Layers, perm: 'ew_raw_materials' },
                      { id: 'ew_invoices', label: 'Finance & Invoices', icon: Receipt, perm: 'ew_invoices' },
                      { id: 'ew_complaints', label: 'Complaints', icon: AlertTriangle, perm: 'ew_complaints' },
                      { id: 'ew_settings', label: 'Settings', icon: Settings, perm: 'ew_settings' }
                    ];
                  } else if (activeDepartment === 'elite_edition') {
                    modules = [
                      { id: 'ee_dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'ee_dashboard' },
                      { id: 'ee_rfd', label: 'Fabric Process', icon: Layers, perm: 'ee_rfd' },
                      { id: 'ee_stitching', label: 'Stitching', icon: Scissors, perm: 'ee_stitching' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'ee_raw_materials', label: 'Raw Materials', icon: Layers, perm: 'ee_raw_materials' },
                      { id: 'ee_invoices', label: 'Finance & Invoices', icon: Receipt, perm: 'ee_invoices' },
                      { id: 'ee_complaints', label: 'Complaints', icon: AlertTriangle, perm: 'ee_complaints' },
                      { id: 'ee_settings', label: 'Settings', icon: Settings, perm: 'ee_settings' }
                    ];
                  } else if (activeDepartment === 'elite_fabtex') {
                    modules = [
                      { id: 'ef_dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'ef_dashboard' },
                      { id: 'ef_rfd', label: 'Fabric Process', icon: Layers, perm: 'ef_rfd' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'ef_raw_materials', label: 'Raw Materials', icon: PackageCheck, perm: 'ef_raw_materials' },
                      { id: 'ef_invoices', label: 'Finance & Invoices', icon: Receipt, perm: 'ef_invoices' },
                      { id: 'ef_complaints', label: 'Complaints', icon: AlertTriangle, perm: 'ef_complaints' },
                      { id: 'ef_settings', label: 'Settings', icon: Settings, perm: 'ef_settings' }
                    ];
                  } else if (activeDepartment === 'sobise') {
                    modules = [
                      { id: 'so_dashboard', label: 'Dashboard', icon: LayoutDashboard, perm: 'so_dashboard' },
                      { id: 'so_rfd', label: 'Fabric Process', icon: Layers, perm: 'so_rfd' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'so_raw_materials', label: 'Raw Materials', icon: Layers, perm: 'so_raw_materials' },
                      { id: 'so_invoices', label: 'Finance & Invoices', icon: Receipt, perm: 'so_invoices' },
                      { id: 'so_complaints', label: 'Complaints', icon: AlertTriangle, perm: 'so_complaints' },
                      { id: 'so_settings', label: 'Settings', icon: Settings, perm: 'so_settings' }
                    ];
                  } else if (activeDepartment === 'elite_online') {
                    modules = [
                      { id: 'dashboard', label: 'Dashboard Overview', icon: LayoutDashboard },
                      { id: 'inventory', label: 'Store Inventory', icon: Database, perm: 'inventory' },
                      { id: 'returns', label: 'Returns Department', icon: PackageMinus, perm: 'returns' },
                      { id: 'sales', label: 'Sales Orders', icon: ShoppingBag, perm: 'sales' },
                      { id: 'eo_scan_pack', label: 'Scan & Pack', icon: PackageCheck, perm: 'eo_scan_pack' },
                      { id: 'job_challan', label: 'Job Challan', icon: FileText },
                      { id: 'eo_complaints', label: 'Complaints', icon: AlertTriangle },
                      { id: 'reports', label: 'Reports Center', icon: BarChart3, perm: 'reports' },
                      { id: 'unicommerce', label: 'Uniware Integrations', icon: RefreshCw, perm: 'unicommerce' },
                      { id: 'myntra', label: 'Myntra Integrations', icon: ShoppingBag, perm: 'myntra', badge: 'PPMP' },
                      { id: 'eo_raw_materials', label: 'Raw Materials', icon: Layers, perm: 'eo_raw_materials' },
                      { id: 'eo_invoices', label: 'Finance', icon: Receipt, perm: 'eo_invoices' },
                      { id: 'eo_settings', label: 'Settings', icon: Settings, perm: 'eo_settings' }
                    ];
                  } else if (activeDepartment === 'exedp') {
                    modules = [
                      { id: 'exedp_invoices', label: 'Finance & Invoices', icon: Receipt, perm: 'exedp_invoices' }
                    ];
                  }

                  return modules.map((mod) => {
                    if (mod.perm && currentUser && currentUser.role !== 'admin' && !isSuperOrAdmin && !currentUser.permissions?.includes(mod.perm)) {
                      return null;
                    }

                    const isActive = activeTab === mod.id || (mod.id === 'jobcards_stitching_challan' && activeTab === 'jobcards_fabric');
                    const ModIcon = mod.icon || LayoutDashboard;

                    return (
                      <button
                        key={mod.id}
                        onClick={() => {
                          handleNavClick(mod.id);
                          setMobileMenuOpen(false);
                        }}
                        className={`mobile-drawer-item ${isActive ? 'active' : ''}`}
                        style={{
                          padding: '9px 12px',
                          borderRadius: '10px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          background: isActive ? 'linear-gradient(135deg, var(--entity-accent, #2563eb), #1d4ed8)' : 'transparent',
                          color: isActive ? '#ffffff' : 'var(--text-primary)',
                          border: 'none',
                          cursor: 'pointer',
                          fontSize: '0.86rem',
                          fontWeight: isActive ? 700 : 500,
                          textAlign: 'left'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                          <span className={`liquid-icon-3d ${isActive ? 'active' : ''}`}>
                            <ModIcon
                              size={15}
                              style={{
                                color: isActive ? '#ffffff' : (
                                  mod.id === 'myntra' ? '#fb7185' :
                                    mod.id.includes('fusing') ? '#fb923c' :
                                      mod.id.includes('complain') ? '#f59e0b' :
                                        mod.id.includes('billing') || mod.id.includes('invoice') ? '#34d399' :
                                          mod.id.includes('costing') || mod.id.includes('qa') ? '#c084fc' :
                                            mod.id.includes('designer') || mod.id.includes('catalogue') || mod.id.includes('design') ? '#f472b6' :
                                              mod.id.includes('settings') ? '#94a3b8' :
                                                '#38bdf8'
                                ),
                                flexShrink: 0
                              }}
                            />
                          </span>
                          <span>{mod.label}</span>
                        </div>
                        {mod.badge && !isActive ? (
                          <span style={{ fontSize: '0.66rem', background: 'rgba(225, 29, 72, 0.16)', color: '#fb7185', padding: '2px 7px', borderRadius: '999px', fontWeight: 700 }}>{mod.badge}</span>
                        ) : isActive ? (
                          <Check size={15} style={{ flexShrink: 0 }} />
                        ) : null}
                      </button>
                    );
                  });
                })()}

                {currentUser && (isSuperOrAdmin || currentUser.role === 'admin') && (
                  <button
                    onClick={() => { setActiveTab('admin'); setMobileMenuOpen(false); }}
                    className={`mobile-drawer-item ${activeTab === 'admin' ? 'active' : ''}`}
                    style={{
                      padding: '9px 12px',
                      borderRadius: '8px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: activeTab === 'admin' ? 'var(--primary, #2563eb)' : 'transparent',
                      color: activeTab === 'admin' ? '#ffffff' : 'var(--text-primary)',
                      border: 'none',
                      cursor: 'pointer',
                      fontSize: '0.86rem',
                      fontWeight: activeTab === 'admin' ? 700 : 500
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span className={`liquid-icon-3d ${activeTab === 'admin' ? 'active' : ''}`}>
                        <Settings size={15} style={{ flexShrink: 0, color: activeTab === 'admin' ? '#ffffff' : '#60a5fa' }} />
                      </span>
                      <span>Admin Panel</span>
                    </div>
                    {activeTab === 'admin' && <Check size={15} style={{ flexShrink: 0 }} />}
                  </button>
                )}
              </div>
            </div>

            {/* Section 3: User Info, Alerts, Refresh, and Sign Out */}
            <div style={{ marginTop: 'auto', paddingTop: '12px', borderTop: '1px solid var(--border-color)', display: 'flex', flexDirection: 'column', gap: '8px' }}>
              <button
                type="button"
                onClick={() => {
                  setMobileMenuOpen(false);
                  setShowStaffOnboardingModal(true);
                }}
                style={{
                  display: 'flex',
                  justifyContent: 'space-between',
                  alignItems: 'center',
                  width: '100%',
                  padding: '8px 10px',
                  borderRadius: '8px',
                  border: '1px solid rgba(59, 130, 246, 0.25)',
                  background: 'rgba(59, 130, 246, 0.08)',
                  cursor: 'pointer',
                  textAlign: 'left',
                }}
              >
                <span style={{ fontSize: 'var(--font-size-meta, 0.75rem)', color: 'var(--text-primary)', fontWeight: 600 }}>
                  {currentUser?.name} ({currentUser?.role || 'user'})
                </span>
                <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#3b82f6' }}>
                  My Profile →
                </span>
              </button>
              {deferredInstallPrompt && !isStandalone && (
                <button
                  onClick={() => {
                    handleInstallClick();
                    setMobileMenuOpen(false);
                  }}
                  className="btn-primary btn-mobile-full"
                  style={{ minHeight: '44px', fontWeight: 600 }}
                >
                  Install App
                </button>
              )}
              <button
                onClick={() => {
                  fetchData();
                  triggerGlobalDataRefresh();
                  setMobileMenuOpen(false);
                  if (typeof window !== 'undefined' && window.showToast) {
                    window.showToast('Data refreshed', 'info');
                  }
                }}
                className="btn-secondary btn-mobile-full"
                style={{ minHeight: '44px' }}
              >
                Refresh Data
              </button>
              <button
                onClick={() => { setShowNotificationDrawer(true); setMobileMenuOpen(false); }}
                className="btn-secondary btn-mobile-full"
                style={{ minHeight: '44px' }}
              >
                Alerts {unreadNotifCount > 0 ? `(${unreadNotifCount})` : ''}
              </button>
              <button
                onClick={handleLogout}
                className="btn-danger btn-mobile-full"
                style={{ minHeight: '44px' }}
              >
                Sign Out
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Main Layout */}
      <main id="erp-main-content" tabIndex={-1} style={styles.mainLayout} className={`main-layout-container ${['communication', 'workspace', 'task_management'].includes(activeTab) ? 'is-comm-active' : ''}`}>

        {/* Left Navigation Sidebar - Hidden on Chat and Task Management */}
        {!['communication', 'workspace', 'task_management'].includes(activeTab) && (
          <aside
            id="erp-sidebar-nav"
            role="navigation"
            aria-label="ERP Sidebar Navigation"
            tabIndex={-1}
            onKeyDown={handleSidebarKeyDown}
            style={{
              width: isSidebarCollapsed ? '68px' : '260px',
              flexShrink: 0,
              display: 'flex',
              flexDirection: 'column',
              gap: '8px',
              transition: 'width 150ms ease'
            }}
            className="sidebar-wrap"
          >
            <div style={{ padding: '6px', display: 'flex', flexDirection: 'column', gap: '4px' }}>
              {/* Collapse / Expand Toggle Button Header */}
              <div style={{
                display: 'flex',
                alignItems: 'center',
                justifyContent: isSidebarCollapsed ? 'center' : 'space-between',
                padding: '6px 8px',
                borderBottom: '1px solid var(--border-color)',
                marginBottom: '4px'
              }}>
                {!isSidebarCollapsed && (
                  <span style={{ fontSize: 'var(--font-size-meta, 0.75rem)', fontWeight: 700, textTransform: 'uppercase', letterSpacing: '0.04em', color: 'var(--text-muted)' }}>
                    Menu
                  </span>
                )}
                <button
                  type="button"
                  onClick={toggleSidebarCollapse}
                  title={isSidebarCollapsed ? "Expand Sidebar (Ctrl + B)" : "Collapse Sidebar (Ctrl + B)"}
                  style={{
                    background: 'transparent',
                    border: 'none',
                    borderRadius: '4px',
                    padding: '4px',
                    color: 'var(--text-muted)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    minHeight: 'auto'
                  }}
                >
                  {isSidebarCollapsed ? <PanelLeftOpen size={16} /> : <PanelLeftClose size={16} />}
                </button>
              </div>

              {(() => {
                let navItemIndex = 0;
                const renderNavItem = (tabKey, label, IconComponent, customColor, shortLabel) => {
                  navItemIndex++;
                  const itemShortcutNum = navItemIndex <= 9 ? navItemIndex : null;
                  const isActive = activeTab === tabKey || (tabKey === 'jobcards_stitching_challan' && activeTab === 'jobcards_fabric');
                  const displayShort = shortLabel || label;
                  const NavIcon = IconComponent || FileText;

                  if (isSidebarCollapsed) {
                    return (
                      <button
                        key={tabKey}
                        type="button"
                        data-sidebar-nav="true"
                        data-nav-tab={tabKey}
                        tabIndex={isActive ? 0 : -1}
                        aria-current={isActive ? 'page' : undefined}
                        onClick={() => handleNavClick(tabKey)}
                        title={`${label} ${itemShortcutNum ? `(Alt + ${itemShortcutNum})` : ''}`}
                        className={`sidebar-nav-collapsed-btn sidebar-liquid-tile ${isActive ? 'active' : ''}`}
                        style={{ outline: 'none' }}
                      >
                        <NavIcon
                          size={20}
                          color={customColor || 'currentColor'}
                          style={{ flexShrink: 0 }}
                        />
                        <span
                          style={{
                            fontSize: '0.64rem',
                            fontWeight: isActive ? 700 : 500,
                            lineHeight: 1.1,
                            wordBreak: 'break-word',
                            maxWidth: '44px',
                            textAlign: 'center',
                            marginTop: '2px',
                            opacity: isActive ? 1 : 0.85
                          }}
                        >
                          {displayShort}
                        </span>
                      </button>
                    );
                  }

                  return (
                    <button
                      key={tabKey}
                      type="button"
                      data-sidebar-nav="true"
                      data-nav-tab={tabKey}
                      tabIndex={isActive ? 0 : -1}
                      aria-current={isActive ? 'page' : undefined}
                      onClick={() => handleNavClick(tabKey)}
                      title={`${label} ${itemShortcutNum ? `(Alt + ${itemShortcutNum})` : ''}`}
                      className={`sidebar-nav-item sidebar-liquid-item ${isActive ? 'active' : ''}`}
                      style={{
                        outline: 'none',
                        fontSize: '0.86rem',
                        whiteSpace: 'nowrap',
                        overflow: 'hidden'
                      }}
                    >
                      <NavIcon size={18} color={customColor || 'currentColor'} style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', flex: 1 }}>{label}</span>
                    </button>
                  );
                };

                const renderSectionHeader = (label, IconComponent) => {
                  const HeaderIcon = IconComponent || MessageSquare;
                  return (
                    <div
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: isSidebarCollapsed ? 'center' : 'flex-start',
                        gap: '0.45rem',
                        fontSize: '0.72rem',
                        fontWeight: '700',
                        textTransform: 'uppercase',
                        letterSpacing: '0.05em',
                        color: 'var(--text-muted)',
                        padding: isSidebarCollapsed ? '0.35rem 0' : '0.4rem 0.75rem',
                        borderBottom: '1px solid var(--border-light)',
                        marginBottom: '0.35rem'
                      }}
                      title={label}
                    >
                      <HeaderIcon size={15} color="var(--primary)" style={{ flexShrink: 0 }} />
                      {!isSidebarCollapsed && <span>{label}</span>}
                    </div>
                  );
                };

                const allowedCompanyDepts = [];
                if (hasEliteOnlineAccess) allowedCompanyDepts.push('elite_online');
                if (hasDigitalPrintAccess) allowedCompanyDepts.push('digital_print');
                if (hasStitchingAccess) allowedCompanyDepts.push('stitching');
                if (hasEliteEditionAccess) allowedCompanyDepts.push('elite_edition');
                if (hasEliteFabtexAccess) allowedCompanyDepts.push('elite_fabtex');
                if (hasSobiseAccess) allowedCompanyDepts.push('sobise');
                if (hasEthnoWearAccess) allowedCompanyDepts.push('ethno_wear');
                if (hasYamunajiAccess) allowedCompanyDepts.push('yamunaji');
                if (hasExedpAccess) allowedCompanyDepts.push('exedp');

                if (['workspace', 'communication', 'task_management'].includes(activeTab) || allowedCompanyDepts.length === 0) {
                  return (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '4px' }}>
                      {renderSectionHeader('Workforce', MessageSquare)}
                      {hasCommunicationAccess && renderNavItem('communication', 'Communication', MessageSquare, null, 'Chat')}
                      {hasTaskAccess && renderNavItem('task_management', 'Tasks', CheckSquare, null, 'Tasks')}
                    </div>
                  );
                }

                if (activeDepartment === 'exedp' && hasExedpAccess) {
                  return (
                    <>
                      {renderNavItem('exedp_invoices', 'Finance', Receipt, null, 'Finance')}
                    </>
                  );
                }

                if (activeDepartment === 'yamunaji' && hasYamunajiAccess) {
                  return (
                    <>
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('yj_dashboard')) &&
                        renderNavItem('yj_dashboard', 'Dashboard', LayoutDashboard, null, 'Dashboard')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('yj_rfd')) &&
                        renderNavItem('yj_rfd', 'Fabric Process', Layers, null, 'Fabric Process')
                      }
                      {renderNavItem('job_challan', 'Job Challan', FileText, null, 'Job Challan')}
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('yj_raw_materials')) &&
                        renderNavItem('yj_raw_materials', 'Raw Materials', PackageCheck, null, 'Raw Materials')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('yj_invoices')) &&
                        renderNavItem('yj_invoices', 'Finance', Receipt, null, 'Finance')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('yj_complaints')) &&
                        renderNavItem('yj_complaints', 'Complaints', AlertTriangle, null, 'Complaints')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('yj_settings')) &&
                        renderNavItem('yj_settings', 'Settings', Settings, null, 'Settings')
                      }
                    </>
                  );
                }

                if (activeDepartment === 'ethno_wear' && hasEthnoWearAccess) {
                  return (
                    <>
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ew_dashboard')) &&
                        renderNavItem('ew_dashboard', 'Dashboard', LayoutDashboard, null, 'Dashboard')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ew_design') || currentUser.permissions?.includes('jobcards_catalogue')) &&
                        renderNavItem('ew_design', 'Design room', BookOpen, null, 'Design')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ew_rfd')) &&
                        renderNavItem('ew_rfd', 'Fabric Process', Layers, null, 'Fabric Process')
                      }
                      {renderNavItem('job_challan', 'Job Challan', FileText, null, 'Job Challan')}
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ew_raw_materials')) &&
                        renderNavItem('ew_raw_materials', 'Raw Materials', Layers, null, 'Raw Materials')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ew_invoices')) &&
                        renderNavItem('ew_invoices', 'Finance', Receipt, null, 'Finance')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ew_complaints')) &&
                        renderNavItem('ew_complaints', 'Complaints', AlertTriangle, null, 'Complaints')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ew_settings')) &&
                        renderNavItem('ew_settings', 'Settings', Settings, null, 'Settings')
                      }
                    </>
                  );
                }

                if (activeDepartment === 'elite_edition' && hasEliteEditionAccess) {
                  return (
                    <>
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ee_dashboard')) &&
                        renderNavItem('ee_dashboard', 'Dashboard', LayoutDashboard, null, 'Dashboard')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ee_rfd')) &&
                        renderNavItem('ee_rfd', 'Fabric Process', Layers, null, 'Fabric Process')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ee_stitching')) &&
                        renderNavItem('ee_stitching', 'Stitching', Scissors, null, 'Stitching')
                      }
                      {renderNavItem('job_challan', 'Job Challan', FileText, null, 'Job Challan')}
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ee_raw_materials')) &&
                        renderNavItem('ee_raw_materials', 'Raw Materials', Layers, null, 'Raw Materials')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ee_invoices')) &&
                        renderNavItem('ee_invoices', 'Finance', Receipt, null, 'Finance')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ee_complaints')) &&
                        renderNavItem('ee_complaints', 'Complaints', AlertTriangle, null, 'Complaints')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('ee_settings')) &&
                        renderNavItem('ee_settings', 'Settings', Settings, null, 'Settings')
                      }
                    </>
                  );
                }

                if (activeDepartment === 'elite_fabtex' && hasEliteFabtexAccess) {
                  return (
                    <>
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ef_dashboard')) &&
                        renderNavItem('ef_dashboard', 'Dashboard', LayoutDashboard, null, 'Dashboard')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ef_rfd')) &&
                        renderNavItem('ef_rfd', 'Fabric Process', Layers, null, 'Fabric Process')
                      }
                      {renderNavItem('job_challan', 'Job Challan', FileText, null, 'Job Challan')}
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ef_raw_materials')) &&
                        renderNavItem('ef_raw_materials', 'Raw Materials', PackageCheck, null, 'Raw Materials')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ef_invoices')) &&
                        renderNavItem('ef_invoices', 'Finance', Receipt, null, 'Finance')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ef_complaints')) &&
                        renderNavItem('ef_complaints', 'Complaints', AlertTriangle, null, 'Complaints')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('ef_settings')) &&
                        renderNavItem('ef_settings', 'Settings', Settings, null, 'Settings')
                      }
                    </>
                  );
                }

                if (activeDepartment === 'sobise' && hasSobiseAccess) {
                  return (
                    <>
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('so_dashboard')) &&
                        renderNavItem('so_dashboard', 'Dashboard', LayoutDashboard, null, 'Dashboard')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('so_rfd')) &&
                        renderNavItem('so_rfd', 'Fabric Process', Layers, null, 'Fabric Process')
                      }
                      {renderNavItem('job_challan', 'Job Challan', FileText, null, 'Job Challan')}
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('so_raw_materials')) &&
                        renderNavItem('so_raw_materials', 'Raw Materials', Layers, null, 'Raw Materials')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('so_invoices')) &&
                        renderNavItem('so_invoices', 'Finance', Receipt, null, 'Finance')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('so_complaints')) &&
                        renderNavItem('so_complaints', 'Complaints', AlertTriangle, null, 'Complaints')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('so_settings')) &&
                        renderNavItem('so_settings', 'Settings', Settings, null, 'Settings')
                      }
                    </>
                  );
                }

                if (activeDepartment === 'stitching') {
                  return (
                    <>
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('es_dashboard')) &&
                        renderNavItem('es_dashboard', 'Dashboard', LayoutDashboard, null, 'Dashboard')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('jobcards_list') || currentUser.permissions?.includes('stitching_jobcards')) &&
                        renderNavItem('jobcards_list', 'Jobcard', FileText, null, 'Jobcard')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('jobcards_catalogue') || currentUser.permissions?.includes('stitching_design')) &&
                        renderNavItem('jobcards_catalogue', 'Design room', BookOpen, null, 'Design')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('es_raw_materials') || currentUser.permissions?.includes('jobcards_fabric') || currentUser.permissions?.includes('stitching_fabric')) &&
                        renderNavItem('es_raw_materials', 'Raw Materials', Layers, null, 'Raw Materials')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('job_challan') || currentUser.permissions?.includes('es_invoices') || currentUser.permissions?.includes('stitching_invoices')) &&
                        renderNavItem('job_challan', 'Job Challan', FileText, null, 'Job Challan')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('jobcards_fabric') || currentUser.permissions?.includes('jobcards_stitching_challan') || currentUser.permissions?.includes('stitching_fabric')) &&
                        renderNavItem('jobcards_stitching_challan', 'Challan', Database, null, 'Challan')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('es_complaints')) &&
                        renderNavItem('es_complaints', 'Complaints', AlertTriangle, null, 'Complaints')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('es_invoices') || currentUser.permissions?.includes('stitching_invoices')) &&
                        renderNavItem('es_invoices', 'Finance', Receipt, null, 'Finance')
                      }
                      {(!currentUser || isSuperOrAdmin || currentUser.permissions?.includes('jobcards_stitching_settings') || currentUser.permissions?.includes('stitching_settings') || currentUser.permissions?.includes('es_settings')) &&
                        renderNavItem('es_settings', 'Settings', Settings, null, 'Settings')
                      }
                    </>
                  );
                }

                if (activeDepartment === 'digital_print') {
                  return (
                    <>
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards')) &&
                        renderNavItem('jobcards', 'Prints Dashboard & Reports', BarChart3, null, 'Dashboard')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_printing_log')) &&
                        renderNavItem('jobcards_printing_log', 'Printing Department', Printer, null, 'Printing')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_fusing_log') || currentUser.permissions?.includes('jobcards')) &&
                        renderNavItem('jobcards_fusing_log', 'Fusing Department', Flame, null, 'Fusing')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_fabric')) &&
                        renderNavItem('jobcards_fabric', 'Fabric Management', Database, null, 'Fabric')
                      }
                      {renderNavItem('job_challan', 'Job Challan', FileText, null, 'Job Challan')}
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_billing')) &&
                        renderNavItem('jobcards_billing', 'Finance', Receipt, null, 'Finance')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_costing') || currentUser.permissions?.includes('jobcards_billing')) &&
                        renderNavItem('jobcards_costing', 'Costing', TrendingUp, null, 'Costing')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_crm') || currentUser.permissions?.includes('crm_department') || currentUser.permissions?.includes('crm')) &&
                        renderNavItem('jobcards_crm', 'CRM Department', Users, null, 'CRM')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_business_connection') || currentUser.permissions?.includes('jobcards_master_ai') || currentUser.permissions?.includes('jobcards')) &&
                        renderNavItem('jobcards_business_connection', 'Business Connection', Users, null, 'Connections')
                      }

                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_list')) &&
                        renderNavItem('jobcards_list', 'Job Card', FileText, null, 'Job Card')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_catalogue') || currentUser.permissions?.includes('jobcards_master') || currentUser.permissions?.includes('jobcards_sample')) &&
                        renderNavItem('jobcards_catalogue', 'Design Catalog', BookOpen, null, 'Catalog')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('designer_screen') || currentUser.permissions?.includes('designer_module') || currentUser.permissions?.includes('jobcards_sample')) &&
                        renderNavItem('designer_screen', 'Designer Screen', Palette, null, 'Designer')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_settings')) &&
                        renderNavItem('jobcards_settings', 'Print Settings', Settings, null, 'Settings')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_raw_materials')) &&
                        renderNavItem('jobcards_raw_materials', 'Raw Materials', ShoppingBag, null, 'Materials')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_complain') || currentUser.permissions?.includes('jobcards_complaints') || currentUser.permissions?.includes('complaint_dashboard') || currentUser.permissions?.includes('complaint_create')) &&
                        renderNavItem('jobcards_complain', 'Complain Module', AlertTriangle, null, 'Complain')
                      }
                      {(!currentUser || currentUser.role === 'admin' || currentUser.permissions?.includes('jobcards_qa') || currentUser.permissions?.includes('qa') || currentUser.permissions?.includes('jobcards')) &&
                        renderNavItem('jobcards_qa', 'QA & Quality Checking', ShieldCheck, null, 'QA Check')
                      }
                    </>
                  );
                }

                return (
                  <>
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('dashboard') || currentUser.permissions?.includes('elite_online')) &&
                      renderNavItem('dashboard', 'Dashboard Overview', LayoutDashboard, null, 'Dashboard')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('inventory')) &&
                      renderNavItem('inventory', 'Store Inventory', Database, null, 'Inventory')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('returns')) &&
                      renderNavItem('returns', 'Returns Department', PackageMinus, null, 'Returns')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('sales')) &&
                      renderNavItem('sales', 'Sales Orders', ShoppingBag, null, 'Sales')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('eo_scan_pack')) &&
                      renderNavItem('eo_scan_pack', 'Scan & Pack', PackageCheck, null, 'Scan & Pack')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('eo_complaints') || currentUser.permissions?.includes('complaint_dashboard')) &&
                      renderNavItem('eo_complaints', 'Complaints', AlertTriangle, null, 'Complaints')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('reports')) &&
                      renderNavItem('reports', 'Reports Center', BarChart3, null, 'Reports')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('unicommerce')) &&
                      renderNavItem('unicommerce', 'Uniware Integrations', RefreshCw, null, 'Uniware')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('myntra')) &&
                      renderNavItem('myntra', 'Myntra Integrations', ShoppingBag, null, 'Myntra')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('eo_raw_materials')) &&
                      renderNavItem('eo_raw_materials', 'Raw Materials', Layers, null, 'Raw Materials')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('eo_invoices')) &&
                      renderNavItem('eo_invoices', 'Finance', Receipt, null, 'Finance')
                    }
                    {(!currentUser || isSuperOrAdmin || currentUser.role === 'admin' || currentUser.permissions?.includes('eo_settings')) &&
                      renderNavItem('eo_settings', 'Settings', Settings, null, 'Settings')
                    }
                  </>
                );
              })()}

              {currentUser && (isSuperOrAdmin || currentUser.role === 'admin') && (
                isSidebarCollapsed ? (
                  <button
                    type="button"
                    data-sidebar-nav="true"
                    data-nav-tab="admin"
                    tabIndex={activeTab === 'admin' ? 0 : -1}
                    aria-current={activeTab === 'admin' ? 'page' : undefined}
                    onClick={() => handleNavClick('admin')}
                    title="Admin Panel"
                    style={{
                      background: activeTab === 'admin' ? 'rgba(99,102,241,0.15)' : 'transparent',
                      border: 'none',
                      width: '100%',
                      padding: '0.55rem 0.2rem',
                      display: 'flex',
                      flexDirection: 'column',
                      alignItems: 'center',
                      justifyContent: 'center',
                      gap: '3px',
                      borderRadius: '10px',
                      color: activeTab === 'admin' ? 'var(--text-primary, #ffffff)' : 'var(--text-muted, #94a3b8)',
                      cursor: 'pointer',
                      textAlign: 'center',
                      transition: 'all 0.15s ease',
                      borderLeft: activeTab === 'admin' ? '3.5px solid var(--primary, #6366f1)' : '3.5px solid transparent',
                      borderTop: '1px solid var(--border-light)',
                      marginTop: '0.5rem',
                      paddingTop: '0.65rem'
                    }}
                  >
                    <ShieldAlert size={22} color="var(--primary)" style={{ flexShrink: 0 }} />
                    <span style={{ fontSize: '0.67rem', fontWeight: activeTab === 'admin' ? 800 : 600, color: activeTab === 'admin' ? 'var(--primary)' : 'var(--text-muted)' }}>
                      Admin
                    </span>
                  </button>
                ) : (
                  <button
                    type="button"
                    data-sidebar-nav="true"
                    data-nav-tab="admin"
                    tabIndex={activeTab === 'admin' ? 0 : -1}
                    aria-current={activeTab === 'admin' ? 'page' : undefined}
                    onClick={() => handleNavClick('admin')}
                    title="Admin Panel"
                    style={{
                      background: activeTab === 'admin' ? '#eff6ff' : 'transparent',
                      border: 'none',
                      width: '100%',
                      padding: '8px 12px',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'flex-start',
                      gap: '10px',
                      borderRadius: '6px',
                      color: activeTab === 'admin' ? '#1d4ed8' : '#334155',
                      fontSize: '0.86rem',
                      fontWeight: activeTab === 'admin' ? '700' : '500',
                      cursor: 'pointer',
                      textAlign: 'left',
                      transition: 'all 0.15s ease',
                      borderLeft: activeTab === 'admin' ? '3px solid #2563eb' : '3px solid transparent',
                      borderTop: '1px solid var(--border-color)',
                      marginTop: '0.5rem',
                      paddingTop: '0.75rem',
                      whiteSpace: 'nowrap',
                      overflow: 'hidden'
                    }}
                  >
                    <ShieldAlert size={17} color={activeTab === 'admin' ? '#2563eb' : '#64748b'} style={{ flexShrink: 0 }} />
                    <span>Admin Panel</span>
                  </button>
                )
              )}

            </div>
          </aside>
        )}

        {/* Right Content Panel */}
        <section
          id="main-content-area"
          tabIndex={-1}
          style={{
            ...styles.contentArea,
            ...(['communication', 'workspace', 'task_management'].includes(activeTab) ? {
              display: 'flex',
              flexDirection: 'column',
              height: '100%',
              minHeight: 0,
              maxHeight: '100%',
              overflow: 'hidden',
              padding: 0
            } : {})
          }}
          className={['communication', 'workspace', 'task_management'].includes(activeTab) ? 'content-area-comm' : 'content-area-wrap pb-28'}
        >
          {error && <div style={styles.globalError}>{error}</div>}

          {!['communication', 'workspace', 'task_management'].includes(activeTab) && (
            <ErrorBoundary>
              <PullToRefresh onRefresh={async () => { await fetchData(); triggerGlobalDataRefresh(); }}>
                <Suspense fallback={<DashboardSkeleton />}>

                  {activeTab === 'dashboard' || activeTab === 'elite_online' ? (
                    <DashboardStats items={items} sales={sales} salesSummary={salesSummary} />
                  ) : activeTab === 'eo_settings' ? (
                    <CompanySettingsPanel companyEntity="Elite Online" currentUser={currentUser} />
                  ) : activeTab === 'inventory' ? (
                    <InventoryGrid
                      entityId="Elite Online"
                      items={items}
                      catalogItems={catalogItems}
                      onAdd={triggerAddModal}
                      onEdit={triggerEditModal}
                      onDelete={handleDeleteItem}
                      onStockOut={triggerStockOutModal}
                      onOpenManager={(tab) => triggerManagerModal(tab || 'brands')}
                      onBulkInward={() => setIsBulkInwardOpen(true)}
                      onQuickStockUpdate={handleQuickStockUpdate}
                      onSyncCatalog={handleSyncCatalog}
                      initialSubTab="overview"
                    />
                  ) : activeTab === 'catalog' ? (
                    <InventoryGrid
                      entityId="Elite Online"
                      items={items}
                      catalogItems={catalogItems}
                      onAdd={triggerAddModal}
                      onEdit={triggerEditModal}
                      onDelete={handleDeleteItem}
                      onStockOut={triggerStockOutModal}
                      onOpenManager={(tab) => triggerManagerModal(tab || 'brands')}
                      onBulkInward={() => setIsBulkInwardOpen(true)}
                      onQuickStockUpdate={handleQuickStockUpdate}
                      onSyncCatalog={handleSyncCatalog}
                      initialSubTab="catalog"
                    />
                  ) : activeTab === 'returns' ? (
                    <ReturnsManager />
                  ) : activeTab === 'sales' ? (
                    <SalesGrid />
                  ) : activeTab === 'eo_scan_pack' ? (
                    <ScanAndPackScreen currentUser={currentUser} />
                  ) : activeTab === 'reports' ? (
                    <ReportsCenter department={activeDepartment === 'elite_online' ? 'elite-online' : 'elite-print'} />
                  ) : activeTab === 'document_design_studio' ? (
                    <DocumentDesignStudio companyEntity={activeDepartment || 'Elite Edition'} />
                  ) : activeTab === 'jobcards_crm' || activeTab === 'crm_department' || activeTab === 'crm' || activeTab === 'crm_profiles' || activeTab === 'crm_leads' ? (
                    <CrmPanel currentUser={currentUser} initialSubTab={activeTab === 'crm_profiles' ? 'profiles' : 'leads'} />
                  ) : activeTab === 'jobcards_business_connection' || activeTab === 'jobcards_master_ai' || activeTab === 'master_ai_agent' || activeTab === 'business_connection' ? (
                    <BusinessConnectionPanel currentUser={currentUser} />
                  ) : activeTab === 'voucher_entry' || activeTab === 'sales_voucher_entry' ? (
                    <VoucherEntryExample />
                  ) : activeTab.startsWith('jobcards') ? (
                    <JobCardPanel currentUser={currentUser} activeSubTab={activeTab === 'jobcards' ? 'jobcards' : activeTab.replace('jobcards_', '')} department={activeDepartment} />
                  ) : activeTab === 'ee_dashboard' ? (
                    <CompanyDedicatedDashboard key="dash_Elite Edition" companyEntity="Elite Edition" onNavigate={handleNavClick} />
                  ) : activeTab === 'ee_rfd' ? (
                    <YamunajiRfdPanel key="Elite Edition" companyEntity="Elite Edition" onNavigate={handleNavClick} />
                  ) : activeTab === 'ee_stitching' ? (
                    <StitchingHubPanel onNavigateToBilling={() => setActiveTab('ee_invoices')} />
                  ) : activeTab === 'ee_settings' ? (
                    <CompanySettingsPanel key="settings_Elite Edition" companyEntity="Elite Edition" currentUser={currentUser} />
                  ) : activeTab === 'ee_complaints' ? (
                    <DigitalPrintComplainModule key="Elite Edition" companyEntity="Elite Edition" />
                  ) : activeTab === 'ee_expenses' ? (
                    <DigitalPrintExpenseModule key="exp_Elite Edition" companyEntity="Elite Edition" />
                  ) : activeTab === 'ee_raw_materials' ? (
                    <RawMaterialsPanel key="Elite Edition" companyEntity="Elite Edition" />
                  ) : activeTab === 'ee_invoices' ? (
                    <EliteBillingDepartment key="bill_Elite Edition" companyEntity="Elite Edition" />
                  ) : activeTab === 'ef_dashboard' ? (
                    <CompanyDedicatedDashboard key="dash_Elite Fabtex" companyEntity="Elite Fabtex" onNavigate={handleNavClick} />
                  ) : activeTab === 'ef_rfd' ? (
                    <YamunajiRfdPanel key="Elite Fabtex" companyEntity="Elite Fabtex" onNavigate={handleNavClick} />
                  ) : activeTab === 'ef_settings' ? (
                    <CompanySettingsPanel key="settings_Elite Fabtex" companyEntity="Elite Fabtex" currentUser={currentUser} />
                  ) : activeTab === 'ef_complaints' ? (
                    <DigitalPrintComplainModule key="Elite Fabtex" companyEntity="Elite Fabtex" />
                  ) : activeTab === 'ef_expenses' ? (
                    <DigitalPrintExpenseModule key="exp_Elite Fabtex" companyEntity="Elite Fabtex" />
                  ) : activeTab === 'ef_raw_materials' ? (
                    <RawMaterialsPanel key="Elite Fabtex" companyEntity="Elite Fabtex" />
                  ) : activeTab === 'ef_invoices' ? (
                    <EliteBillingDepartment key="bill_Elite Fabtex" companyEntity="Elite Fabtex" department="elite_fabtex" />
                  ) : activeTab === 'so_dashboard' ? (
                    <CompanyDedicatedDashboard key="dash_Sobise" companyEntity="Sobise" onNavigate={handleNavClick} />
                  ) : activeTab === 'so_rfd' ? (
                    <YamunajiRfdPanel key="Sobise" companyEntity="Sobise" onNavigate={handleNavClick} />
                  ) : activeTab === 'so_settings' ? (
                    <CompanySettingsPanel key="settings_Sobise" companyEntity="Sobise" currentUser={currentUser} />
                  ) : activeTab === 'so_complaints' ? (
                    <DigitalPrintComplainModule key="Sobise" companyEntity="Sobise" />
                  ) : activeTab === 'so_expenses' ? (
                    <DigitalPrintExpenseModule key="exp_Sobise" companyEntity="Sobise" />
                  ) : activeTab === 'so_raw_materials' ? (
                    <RawMaterialsPanel key="Sobise" companyEntity="Sobise" />
                  ) : activeTab === 'so_invoices' ? (
                    <EliteBillingDepartment key="bill_Sobise" companyEntity="Sobise" />
                  ) : activeTab === 'ew_dashboard' ? (
                    <CompanyDedicatedDashboard key="dash_Ethno wear" companyEntity="Ethno wear" onNavigate={handleNavClick} />
                  ) : activeTab === 'ew_design' ? (
                    <DesignCatalogue
                      department="ethno_wear"
                      currentUser={currentUser}
                      initialSubTab="catalogue"
                    />
                  ) : activeTab === 'ew_rfd' ? (
                    <YamunajiRfdPanel key="Ethno wear" companyEntity="Ethno wear" onNavigate={handleNavClick} />
                  ) : activeTab === 'ew_settings' ? (
                    <CompanySettingsPanel key="settings_Ethno wear" companyEntity="Ethno wear" currentUser={currentUser} />
                  ) : activeTab === 'ew_complaints' ? (
                    <DigitalPrintComplainModule key="Ethno wear" companyEntity="Ethno wear" />
                  ) : activeTab === 'ew_expenses' ? (
                    <DigitalPrintExpenseModule key="exp_Ethno wear" companyEntity="Ethno wear" />
                  ) : activeTab === 'ew_raw_materials' ? (
                    <RawMaterialsPanel key="Ethno wear" companyEntity="Ethno wear" />
                  ) : activeTab === 'ew_invoices' ? (
                    <EliteBillingDepartment key="bill_Ethno wear" companyEntity="Ethno wear" department="ethno_wear" />
                  ) : activeTab === 'yj_dashboard' ? (
                    <CompanyDedicatedDashboard key="dash_Yamunaji" companyEntity="Yamunaji" onNavigate={handleNavClick} />
                  ) : activeTab === 'yj_rfd' ? (
                    <YamunajiRfdPanel key="Yamunaji" companyEntity="Yamunaji" onNavigate={handleNavClick} />
                  ) : activeTab === 'yj_settings' ? (
                    <CompanySettingsPanel key="settings_Yamunaji" companyEntity="Yamunaji" currentUser={currentUser} />
                  ) : activeTab === 'yj_complaints' ? (
                    <DigitalPrintComplainModule key="Yamunaji" companyEntity="Yamunaji" />
                  ) : activeTab === 'yj_expenses' ? (
                    <DigitalPrintExpenseModule key="exp_Yamunaji" companyEntity="Yamunaji" />
                  ) : activeTab === 'yj_raw_materials' ? (
                    <RawMaterialsPanel key="Yamunaji" companyEntity="Yamunaji" />
                  ) : activeTab === 'yj_invoices' ? (
                    <EliteBillingDepartment key="bill_Yamunaji" companyEntity="Yamunaji" department="yamunaji" />
                  ) : activeTab === 'job_challan' ? (
                    <JobChallanPanel key={`job_challan_${activeDepartment}`} companyId={activeDepartment} currentUser={currentUser} />
                  ) : activeTab === 'es_dashboard' ? (
                    <GarmentJobCardDashboard />
                  ) : activeTab === 'es_settings' || activeTab === 'jobcards_stitching_settings' ? (
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '1.5rem' }}>
                      <CompanySettingsPanel key="settings_Elite Stitching" companyEntity="Elite Stitching" currentUser={currentUser} />
                      <StitchingSettings />
                    </div>
                  ) : activeTab === 'es_complaints' ? (
                    <DigitalPrintComplainModule key="Elite Stitching" companyEntity="Elite Stitching" />
                  ) : activeTab === 'es_expenses' ? (
                    <DigitalPrintExpenseModule key="exp_Elite Stitching" companyEntity="Elite Stitching" />
                  ) : activeTab === 'es_raw_materials' ? (
                    <RawMaterialsPanel key="Elite Stitching" companyEntity="Elite Stitching" />
                  ) : (activeTab === 'es_invoices' || activeTab === 'stitching_invoices' || activeTab === 'es_finance') ? (
                    <EliteBillingDepartment key="bill_Elite Stitching" companyEntity="Elite Stitching" department="stitching" />
                  ) : activeTab === 'eo_complaints' ? (
                    <DigitalPrintComplainModule key="Elite Online" companyEntity="Elite Online" />
                  ) : activeTab === 'eo_expenses' ? (
                    <DigitalPrintExpenseModule key="exp_Elite Online" companyEntity="Elite Online" />
                  ) : activeTab === 'eo_raw_materials' ? (
                    <RawMaterialsPanel key="Elite Online" companyEntity="Elite Online" />
                  ) : activeTab === 'eo_invoices' ? (
                    <EliteBillingDepartment key="bill_Elite Online" companyEntity="Elite Online" department="elite_online" />
                  ) : activeTab === 'raw_materials' ? (
                    <RawMaterialsPanel
                      key={`raw_${activeDepartment}`}
                      companyEntity={
                        activeDepartment === 'elite_online' ? 'Elite Online' :
                          activeDepartment === 'elite_edition' ? 'Elite Edition' :
                            activeDepartment === 'elite_fabtex' ? 'Elite Fabtex' :
                              activeDepartment === 'sobise' ? 'Sobise' :
                                activeDepartment === 'ethno_wear' ? 'Ethno wear' :
                                  activeDepartment === 'yamunaji' ? 'Yamunaji' :
                                    activeDepartment === 'stitching' ? 'Elite Stitching' :
                                      'Elite Digital Print'
                      } />
                  ) : activeTab === 'exedp_dashboard' ? (
                    <CompanyDedicatedDashboard key="dash_EXEDP" companyEntity="EXEDP" onNavigate={(tab) => setActiveTab(tab)} />
                  ) : activeTab === 'exedp_invoices' || (activeDepartment === 'exedp' && activeTab !== 'workspace' && activeTab !== 'communication' && activeTab !== 'task_management' && activeTab !== 'exedp_expenses') ? (
                    <EliteBillingDepartment key="bill_EXEDP" companyEntity="EXEDP" department="exedp" />
                  ) : activeTab === 'exedp_expenses' ? (
                    <EliteBillingDepartment key="billexp_EXEDP" companyEntity="EXEDP" department="exedp" initialTab="expense" />
                  ) : activeTab === 'expense_dashboard' || activeTab === 'expense_create' || activeTab === 'expenses' ? (
                    <DigitalPrintExpenseModule companyEntity="Elite Digital Print" autoOpenCreate={activeTab === 'expense_create'} />
                  ) : activeTab === 'unicommerce' ? (
                    <UnicommerceHub />
                  ) : activeTab === 'myntra' ? (
                    <MyntraHub />
                  ) : activeTab === 'designer_screen' || activeTab === 'designer_module' || activeTab === 'designer' ? (
                    <DesignerScreen currentUser={currentUser} isAdmin={currentUser?.role === 'admin'} onNavigate={(t) => setActiveTab(t)} />
                  ) : activeTab === 'admin' && isSuperOrAdmin ? (
                    <AdminPanel
                      companyEntity={
                        activeDepartment === 'elite_online' ? 'Elite Online' :
                          activeDepartment === 'elite_edition' ? 'Elite Edition' :
                            activeDepartment === 'elite_fabtex' ? 'Elite Fabtex' :
                              activeDepartment === 'sobise' ? 'Sobise' :
                                activeDepartment === 'ethno_wear' ? 'Ethno wear' :
                                  activeDepartment === 'yamunaji' ? 'Yamunaji' :
                                    activeDepartment === 'stitching' ? 'Elite Stitching' :
                                      activeDepartment === 'exedp' ? 'EXEDP' :
                                        'Elite Digital Print'
                      }
                      currentUser={currentUser}
                      activeDepartment={activeDepartment}
                      onNavigate={(t) => setActiveTab(t)}
                    />
                  ) : activeTab === 'admin' ? (
                    <div style={styles.noAccessContainer}>
                      <ShieldAlert size={48} color="var(--primary)" />
                      <h3 style={{ marginTop: '1rem', color: 'var(--text-primary)' }}>Access Restricted</h3>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.5rem', textAlign: 'center' }}>
                        Administrator privileges are required to view the Admin Panel.
                      </p>
                      <button
                        type="button"
                        onClick={goToDepartmentDashboard}
                        style={{ marginTop: '1.25rem', padding: '8px 20px', background: 'var(--primary)', color: '#ffffff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                      >
                        Go to Dashboard
                      </button>
                    </div>
                  ) : activeTab === 'not-found' ? (
                    <div style={styles.noAccessContainer}>
                      <HelpCircle size={48} color="var(--primary)" />
                      <h3 style={{ marginTop: '1rem', color: 'var(--text-primary)' }}>404 - Page Not Found</h3>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.5rem', textAlign: 'center' }}>
                        The requested URL route <code>{notFoundHash || (typeof window !== 'undefined' ? window.location.hash : '')}</code> does not exist in this ERP.
                      </p>
                      <button
                        type="button"
                        onClick={goToDepartmentDashboard}
                        style={{ marginTop: '1.25rem', padding: '8px 20px', background: 'var(--primary)', color: '#ffffff', border: 'none', borderRadius: '8px', cursor: 'pointer', fontWeight: 700 }}
                      >
                        Go to Dashboard
                      </button>
                    </div>
                  ) : activeTab === 'no-access' ? (
                    <div style={styles.noAccessContainer}>
                      <ShieldAlert size={48} color="var(--primary)" />
                      <h3 style={{ marginTop: '1rem', color: 'var(--text-primary)' }}>Access Restricted</h3>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.5rem', textAlign: 'center' }}>
                        You do not have permission to view this screen. Please contact your system administrator.
                      </p>
                    </div>
                  ) : activeDepartment === 'ethno_wear' && hasEthnoWearAccess ? (
                    <CompanyDedicatedDashboard companyEntity="Ethno wear" onNavigate={(tab) => setActiveTab(tab)} />
                  ) : activeDepartment === 'yamunaji' && hasYamunajiAccess ? (
                    <CompanyDedicatedDashboard companyEntity="Yamunaji" onNavigate={(tab) => setActiveTab(tab)} />
                  ) : activeDepartment === 'elite_edition' && hasEliteEditionAccess ? (
                    <CompanyDedicatedDashboard companyEntity="Elite Edition" onNavigate={(tab) => setActiveTab(tab)} />
                  ) : activeDepartment === 'elite_fabtex' && hasEliteFabtexAccess ? (
                    <CompanyDedicatedDashboard companyEntity="Elite Fabtex" onNavigate={(tab) => setActiveTab(tab)} />
                  ) : activeDepartment === 'sobise' && hasSobiseAccess ? (
                    <CompanyDedicatedDashboard companyEntity="Sobise" onNavigate={(tab) => setActiveTab(tab)} />
                  ) : activeDepartment === 'stitching' && hasStitchingAccess ? (
                    <GarmentJobCardDashboard />
                  ) : activeDepartment === 'digital_print' && hasDigitalPrintAccess ? (
                    <JobCardPanel currentUser={currentUser} activeSubTab={getFirstJobCardsTab().replace('jobcards_', '')} department={activeDepartment} />
                  ) : activeDepartment === 'elite_online' && hasEliteOnlineAccess ? (
                    <DashboardStats items={items} sales={sales} salesSummary={salesSummary} />
                  ) : (
                    <div style={styles.noAccessContainer}>
                      <ShieldAlert size={48} color="var(--primary)" />
                      <h3 style={{ marginTop: '1rem', color: 'var(--text-primary)' }}>Access Restricted</h3>
                      <p style={{ color: 'var(--text-muted)', fontSize: '0.9rem', marginTop: '0.5rem', textAlign: 'center' }}>
                        You do not have permission to view any screen. Please contact your system administrator.
                      </p>
                    </div>
                  )}
                </Suspense>
              </PullToRefresh>
            </ErrorBoundary>
          )}

          {/* Dedicated Workforce Tasks Kanban Board */}
          <div style={{ display: activeTab === 'task_management' ? 'flex' : 'none', flex: 1, minHeight: 0, height: '100%', flexDirection: 'column' }}>
            {activeTab === 'task_management' && (
              <Suspense fallback={<DashboardSkeleton />}>
                <TaskManagerPanel currentUser={currentUser} />
              </Suspense>
            )}
          </div>

          {/* Persistent CommunicationPanel (Lazy-mounted on first visit & wrapped in Suspense) */}
          <div style={{ display: (activeTab === 'communication' || activeTab === 'workspace') ? 'flex' : 'none', flex: 1, minHeight: 0, height: '100%', flexDirection: 'column' }}>
            {hasVisitedCommunication && (
              <Suspense fallback={<DashboardSkeleton />}>
                <CommunicationPanel
                  currentUser={currentUser}
                  initialMainTab="chat"
                  activeTab={activeTab}
                  onNavigateTab={(tab, explicitDept = null) => handleNavClick(tab, explicitDept)}
                  onUnreadChange={(count) => setChatUnreadCount(count)}
                />
              </Suspense>
            )}
          </div>
        </section>
      </main>

      {/* Global Incoming Call Banner (Displayed on ANY page across ERP) */}
      {globalIncomingCall && (
        <div style={{
          position: 'fixed',
          top: '20px',
          left: '50%',
          transform: 'translateX(-50%)',
          zIndex: 999999,
          background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.96), rgba(30, 41, 59, 0.98))',
          backdropFilter: 'blur(20px)',
          border: '1px solid rgba(56, 189, 248, 0.5)',
          boxShadow: '0 20px 45px -10px rgba(0,0,0,0.8), 0 0 35px rgba(56, 189, 248, 0.35)',
          borderRadius: '24px',
          padding: '16px 24px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          gap: '20px',
          minWidth: '380px',
          maxWidth: '92vw',
          animation: 'bannerSlideDown 0.35s cubic-bezier(0.16, 1, 0.3, 1)'
        }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
            <div style={{
              width: '48px',
              height: '48px',
              borderRadius: '50%',
              background: 'linear-gradient(135deg, #0284c7, #2563eb)',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              color: '#ffffff',
              boxShadow: '0 0 20px rgba(37, 99, 235, 0.6)'
            }}>
              <Phone size={22} />
            </div>
            <div>
              <div style={{ fontSize: '1rem', fontWeight: 800, color: '#ffffff', display: 'flex', alignItems: 'center', gap: '8px' }}>
                <span>{globalIncomingCall.callerName || 'Team Member'}</span>
                <span style={{ fontSize: '0.72rem', background: 'rgba(56, 189, 248, 0.2)', color: '#38bdf8', padding: '2px 8px', borderRadius: '12px' }}>
                  {globalIncomingCall.callType === 'video' ? 'Video Call' : 'Voice Call'}
                </span>
              </div>
              <div style={{ fontSize: '0.8rem', color: '#94a3b8', marginTop: '2px' }}>
                Incoming call on ERP Communication...
              </div>
            </div>
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
            <button
              type="button"
              onClick={() => {
                const callData = globalIncomingCall;
                setGlobalIncomingCall(null);
                if (socket && callData.roomId) {
                  socket.emit('decline-call', {
                    roomId: callData.roomId,
                    caller: callData.caller,
                    decliner: currentUser?._id || currentUser?.id
                  });
                }
              }}
              style={{
                background: '#ef4444',
                color: '#ffffff',
                border: 'none',
                borderRadius: '12px',
                padding: '10px 18px',
                fontWeight: 700,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <PhoneOff size={16} />
              <span>Decline</span>
            </button>
            <button
              type="button"
              onClick={() => {
                const callData = globalIncomingCall;
                setGlobalIncomingCall(null);
                setActiveTab('communication');
                setTimeout(() => {
                  window.dispatchEvent(new CustomEvent('elite-answer-call', { detail: callData }));
                }, 200);
              }}
              style={{
                background: '#22c55e',
                color: '#ffffff',
                border: 'none',
                borderRadius: '12px',
                padding: '10px 20px',
                fontWeight: 800,
                fontSize: '0.84rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px',
                boxShadow: '0 4px 14px rgba(34, 197, 94, 0.4)'
              }}
            >
              <Phone size={16} />
              <span>Answer</span>
            </button>
          </div>
        </div>
      )}


      {/* Minimal Record Conflict Notice (No overwrite of unsaved form inputs) */}
      {conflictRecord && (
        <div
          data-testid="conflict-notice-banner"
          style={{
            position: 'fixed',
            top: 14,
            right: 14,
            backgroundColor: '#0f172a',
            color: '#e2e8f0',
            border: '1px solid #475569',
            padding: '8px 12px',
            borderRadius: '4px',
            fontSize: '12px',
            fontWeight: 500,
            zIndex: 100000,
            display: 'flex',
            alignItems: 'center',
            gap: '10px',
            boxShadow: '0 4px 12px rgba(0,0,0,0.3)'
          }}
        >
          <span>Updated by another user</span>
          <button
            onClick={() => {
              setConflictRecord(null);
              setEditingItem(null);
              triggerGlobalDataRefresh('conflict-reload');
            }}
            style={{
              backgroundColor: '#334155',
              color: '#f8fafc',
              border: 'none',
              borderRadius: '3px',
              padding: '3px 8px',
              fontSize: '11px',
              cursor: 'pointer'
            }}
          >
            Reload
          </button>
        </div>
      )}

      {/* Global Push / Toast Notifications Container */}
      <NotificationToastContainer toasts={toasts} setToasts={setToasts} />

      {/* Notification History Drawer */}
      <NotificationHistoryDrawer
        isOpen={showNotificationDrawer}
        onClose={() => setShowNotificationDrawer(false)}
        chatUnreadCount={chatUnreadCount}
        onSelectTab={(tab) => {
          handleNavClick(tab);
          setMobileMenuOpen(false);
        }}
      />

      {/* Modal Dialogs with Deferred Suspense Loading */}
      <Suspense fallback={null}>
        {isFormOpen && (
          <InventoryForm
            item={editingItem}
            isCatalog={formMode === 'catalog'}
            onSubmit={editingItem ? handleEditSubmit : handleAddSubmit}
            onClose={() => {
              setIsFormOpen(false);
              setEditingItem(null);
              restoreSavedScrollPos();
            }}
          />
        )}

        {isStockOutOpen && (
          <StockOutForm
            items={items}
            parties={parties}
            prefilledItem={stockOutItem}
            onSubmit={handleStockOutSubmit}
            onClose={() => {
              setIsStockOutOpen(false);
              setStockOutItem(null);
              restoreSavedScrollPos();
            }}
          />
        )}

        {isManagerOpen && (
          <CatalogManagerModal
            initialTab={managerTab}
            onClose={() => {
              setIsManagerOpen(false);
              fetchData().finally(() => {
                restoreSavedScrollPos();
              });
              restoreSavedScrollPos();
            }}
          />
        )}

        {isBulkInwardOpen && (
          <BulkInwardModal
            onSubmit={handleBulkInwardSubmit}
            onClose={() => {
              setIsBulkInwardOpen(false);
              restoreSavedScrollPos();
            }}
          />
        )}
      </Suspense>

      {/* Content-Shaped Skeleton Screen for Initial Database Load (only on dashboard screens) */}
      {loading && items.length === 0 && sales.length === 0 && (activeTab === 'dashboard' || activeTab === 'elite_online') && (
        <div style={{ ...styles.loadingOverlay, backgroundColor: 'var(--bg-main, #f8fafc)', padding: '16px', overflowY: 'auto' }}>
          <DashboardSkeleton />
        </div>
      )}
      {/* ── MOBILE QUICK COMPANY SWITCHER SHEET (Option 1 & 3 Combined) ── */}
      {showCompanyQuickSheet && (
        <div
          onClick={() => setShowCompanyQuickSheet(false)}
          style={{
            position: 'fixed',
            top: 0, left: 0, right: 0, bottom: 0,
            background: 'rgba(15, 23, 42, 0.75)',
            backdropFilter: 'blur(6px)',
            zIndex: 9999,
            display: 'flex',
            flexDirection: 'column',
            justifyContent: 'flex-end'
          }}
        >
          <div
            className="company-quick-sheet-panel"
            onClick={(e) => e.stopPropagation()}
            style={{
              borderTopLeftRadius: '26px',
              borderTopRightRadius: '26px',
              padding: '1rem 1.15rem calc(1.75rem + env(safe-area-inset-bottom, 0px)) 1.15rem',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              maxHeight: '86vh',
              overflowY: 'auto'
            }}
          >
            {/* Drag Handle Indicator */}
            <div style={{ width: '44px', height: '4px', background: 'rgba(148, 163, 184, 0.45)', borderRadius: '999px', alignSelf: 'center', marginBottom: '0.1rem' }} />

            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                <span className="liquid-icon-3d active" style={{ width: '36px', height: '36px', borderRadius: '11px' }}>
                  <Building size={18} color="#38bdf8" />
                </span>
                <div>
                  <h3 style={{ fontSize: '1.08rem', fontWeight: 800, color: 'var(--text-primary)', margin: 0, letterSpacing: '-0.01em' }}>
                    Switch Active Company
                  </h3>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>
                    Tap any company to switch workspace instantly
                  </span>
                </div>
              </div>
              <button
                onClick={() => setShowCompanyQuickSheet(false)}
                className="liquid-icon-3d"
                aria-label="Close"
                style={{ width: '34px', height: '34px', borderRadius: '999px', cursor: 'pointer', color: 'var(--text-primary)' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* List of Companies */}
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem', marginTop: '0.15rem' }}>
              {COMPANIES.map(company => {
                if (!isCompanyAllowed(company.id) && !isCompanyAllowed(company.name)) return null;
                if (company.id === 'elite_online' && !hasEliteOnlineAccess) return null;
                if (company.id === 'digital_print' && !hasDigitalPrintAccess) return null;
                if (company.id === 'stitching' && !hasStitchingAccess) return null;
                if (company.id === 'elite_edition' && !hasEliteEditionAccess) return null;
                if (company.id === 'elite_fabtex' && !hasEliteFabtexAccess) return null;
                if (company.id === 'sobise' && !hasSobiseAccess) return null;
                if (company.id === 'ethno_wear' && !hasEthnoWearAccess) return null;
                if (company.id === 'yamunaji' && !hasYamunajiAccess) return null;
                if (company.id === 'exedp' && !hasExedpAccess) return null;

                const isActive = activeDepartment === company.id && !['workspace', 'communication', 'task_management'].includes(activeTab);
                const CompIcon = company.iconName === 'Store' ? Store : company.iconName === 'Printer' ? Printer : company.iconName === 'Scissors' ? Scissors : company.iconName === 'Layers' ? Layers : Building;
                const brandColor = company.iconColor || '#6366f1';

                return (
                  <div
                    key={company.id}
                    className={`company-quick-card ${isActive ? 'active' : ''}`}
                    onClick={() => {
                      handleSwitchDepartment(company.id);
                      setShowCompanyQuickSheet(false);
                      setMobileMenuOpen(false);
                    }}
                    style={{
                      '--card-brand': brandColor,
                      borderColor: isActive ? brandColor : undefined,
                      boxShadow: isActive ? `0 8px 26px -4px ${brandColor}55, inset 0 1.5px 0 rgba(255,255,255,0.42)` : undefined
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
                      <div
                        className="company-quick-icon-3d"
                        style={{
                          background: company.gradient || `linear-gradient(145deg, ${brandColor}, ${brandColor}bb)`,
                          boxShadow: `0 6px 16px -2px ${brandColor}66, inset 0 1.5px 1px rgba(255, 255, 255, 0.55), inset 0 -2px 4px rgba(0, 0, 0, 0.28)`
                        }}
                      >
                        <CompIcon size={20} color="#ffffff" strokeWidth={2.1} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                          <span style={{ fontSize: '0.94rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                            {company.name}
                          </span>
                          <span style={{
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            padding: '2px 7px',
                            borderRadius: '6px',
                            background: `${brandColor}24`,
                            color: brandColor,
                            border: `1px solid ${brandColor}45`,
                            flexShrink: 0
                          }}>
                            {company.code}
                          </span>
                        </div>
                        <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {company.type}
                        </div>
                      </div>
                    </div>

                    {isActive ? (
                      <span style={{
                        padding: '0.3rem 0.75rem',
                        borderRadius: '999px',
                        background: company.gradient || brandColor,
                        color: '#ffffff',
                        fontSize: '0.73rem',
                        fontWeight: 800,
                        boxShadow: `0 4px 14px ${brandColor}66, inset 0 1px 1px rgba(255,255,255,0.5)`,
                        flexShrink: 0
                      }}>
                        Active ✓
                      </span>
                    ) : (
                      <ChevronRight size={18} color="var(--text-muted)" style={{ flexShrink: 0, opacity: 0.7 }} />
                    )}
                  </div>
                );
              })}

              {hasCommunicationAccess && (
                <div
                  className={`company-quick-card ${(activeTab === 'communication' || activeTab === 'workspace') ? 'active' : ''}`}
                  onClick={() => {
                    setActiveTab('communication');
                    setShowCompanyQuickSheet(false);
                    setMobileMenuOpen(false);
                    if (typeof window !== 'undefined') {
                      window.dispatchEvent(new CustomEvent('elite-open-chat-list'));
                    }
                  }}
                  style={{
                    borderColor: (activeTab === 'communication' || activeTab === 'workspace') ? '#0ea5e9' : undefined,
                    boxShadow: (activeTab === 'communication' || activeTab === 'workspace') ? '0 8px 26px -4px rgba(14, 165, 233, 0.55), inset 0 1.5px 0 rgba(255,255,255,0.42)' : undefined
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
                    <div
                      className="company-quick-icon-3d"
                      style={{
                        background: 'linear-gradient(145deg, #38bdf8 0%, #2563eb 100%)',
                        boxShadow: '0 6px 16px -2px rgba(37, 99, 235, 0.65), inset 0 1.5px 1px rgba(255, 255, 255, 0.55), inset 0 -2px 4px rgba(0, 0, 0, 0.28)'
                      }}
                    >
                      <MessageSquare size={20} color="#ffffff" strokeWidth={2.1} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span style={{ fontSize: '0.94rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          Communication
                        </span>
                        <span style={{ fontSize: '0.66rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'rgba(14, 165, 233, 0.22)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.42)', flexShrink: 0 }}>
                          CHAT
                        </span>
                        {chatUnreadCount > 0 && (
                          <span style={{
                            background: '#ef4444',
                            color: '#ffffff',
                            borderRadius: '999px',
                            minWidth: '18px',
                            height: '18px',
                            fontSize: '0.62rem',
                            fontWeight: 900,
                            display: 'inline-flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '0 5px',
                            flexShrink: 0
                          }}>
                            {chatUnreadCount > 99 ? '99+' : chatUnreadCount}
                          </span>
                        )}
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        Real-time Team Chat &amp; Department Channels
                      </div>
                    </div>
                  </div>
                  {(activeTab === 'communication' || activeTab === 'workspace') ? (
                    <span style={{
                      padding: '0.3rem 0.75rem',
                      borderRadius: '999px',
                      background: 'linear-gradient(135deg, #38bdf8, #2563eb)',
                      color: '#ffffff',
                      fontSize: '0.73rem',
                      fontWeight: 800,
                      boxShadow: '0 4px 14px rgba(37, 99, 235, 0.6), inset 0 1px 1px rgba(255,255,255,0.5)',
                      flexShrink: 0
                    }}>
                      Active ✓
                    </span>
                  ) : (
                    <ChevronRight size={18} color="var(--text-muted)" style={{ flexShrink: 0, opacity: 0.7 }} />
                  )}
                </div>
              )}

              {hasTaskAccess && (
                <div
                  className={`company-quick-card ${activeTab === 'task_management' ? 'active' : ''}`}
                  onClick={() => {
                    runViewTransition(() => {
                      setActiveTab('task_management');
                      setShowCompanyQuickSheet(false);
                      setMobileMenuOpen(false);
                    });
                  }}
                  style={{
                    borderColor: activeTab === 'task_management' ? '#10b981' : undefined,
                    boxShadow: activeTab === 'task_management' ? '0 8px 26px -4px rgba(16, 185, 129, 0.55), inset 0 1.5px 0 rgba(255,255,255,0.42)' : undefined
                  }}
                >
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.85rem', minWidth: 0 }}>
                    <div
                      className="company-quick-icon-3d"
                      style={{
                        background: 'linear-gradient(145deg, #34d399 0%, #059669 100%)',
                        boxShadow: '0 6px 16px -2px rgba(16, 185, 129, 0.65), inset 0 1.5px 1px rgba(255, 255, 255, 0.55), inset 0 -2px 4px rgba(0, 0, 0, 0.28)'
                      }}
                    >
                      <CheckSquare size={20} color="#ffffff" strokeWidth={2.1} />
                    </div>
                    <div style={{ minWidth: 0 }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span style={{ fontSize: '0.94rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          Tasks
                        </span>
                        <span style={{ fontSize: '0.66rem', fontWeight: 800, padding: '2px 7px', borderRadius: '6px', background: 'rgba(16, 185, 129, 0.22)', color: '#34d399', border: '1px solid rgba(52, 211, 153, 0.42)', flexShrink: 0 }}>
                          TASKS
                        </span>
                      </div>
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', fontWeight: 500, marginTop: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                        Task Management &amp; Staff Workloads
                      </div>
                    </div>
                  </div>
                  {activeTab === 'task_management' ? (
                    <span style={{
                      padding: '0.3rem 0.75rem',
                      borderRadius: '999px',
                      background: 'linear-gradient(135deg, #34d399, #059669)',
                      color: '#ffffff',
                      fontSize: '0.73rem',
                      fontWeight: 800,
                      boxShadow: '0 4px 14px rgba(16, 185, 129, 0.6), inset 0 1px 1px rgba(255,255,255,0.5)',
                      flexShrink: 0
                    }}>
                      Active ✓
                    </span>
                  ) : (
                    <ChevronRight size={18} color="var(--text-muted)" style={{ flexShrink: 0, opacity: 0.7 }} />
                  )}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Global Elite Glassmorphic Modal Dialog */}
      <EliteModalDialog />

      {/* Global In-App PDF Preview & Share Modal */}
      <PdfPreviewModal />

      {/* Global Print Setup & Media Options Modal */}
      <PrintOptionsModal />


      {/* Non-Mandatory, User-Controlled Update Notification & Liquid Glass Interaction Engine */}
      <AutoUpdateNotification />
      <LiquidGlassInteractionEngine />
      <MobileGestureEngine
        onRefresh={() => {
          window.dispatchEvent(new CustomEvent('elite-pull-refresh'));
          window.dispatchEvent(new CustomEvent('erp-force-refresh'));
        }}
        onCloseDrawer={() => setMobileMenuOpen(false)}
        onCloseSheets={() => {
          setShowCompanyQuickSheet(false);
          setMobileMenuOpen(false);
        }}
        onOpenCompanySheet={() => setShowCompanyQuickSheet(true)}
        onOpenSpotlight={() => setShowGlobalSearch(true)}
      />

      {/* Hardware & Web Device Permissions Hub Modal */}
      <WebDevicePermissionsModal
        isOpen={showPermissionsModal}
        onClose={() => setShowPermissionsModal(false)}
        currentUser={currentUser}
      />

      {/* Browser Permissions Unblock Guide Modal */}
      <PermissionHelpModal
        isOpen={showPermHelpModal}
        onClose={() => setShowPermHelpModal(false)}
        onOpenDeviceHub={() => setShowPermissionsModal(true)}
      />

      {/* Global AI Textile Measurement & Yield Agent Modal */}
      {globalAiMeasurement.isOpen && (
        <AIMeasurementAgentModal
          isOpen={globalAiMeasurement.isOpen}
          onClose={() => setGlobalAiMeasurement({ isOpen: false, initialData: {}, onApply: null })}
          initialData={globalAiMeasurement.initialData}
          onApply={globalAiMeasurement.onApply}
        />
      )}

      {/* Mobile Back-Gesture Exit Confirmation Pill */}
      {showExitSwipeHint && (
        <div
          role="status"
          aria-live="polite"
          style={{
            position: 'fixed',
            left: '50%',
            bottom: 'calc(env(safe-area-inset-bottom, 0px) + 78px)',
            transform: 'translateX(-50%)',
            zIndex: 99999,
            padding: '10px 18px',
            borderRadius: '999px',
            background: 'rgba(15, 23, 42, 0.92)',
            border: '1px solid rgba(255, 255, 255, 0.2)',
            backdropFilter: 'blur(14px)',
            WebkitBackdropFilter: 'blur(14px)',
            color: '#f8fafc',
            fontSize: '0.8rem',
            fontWeight: 700,
            boxShadow: '0 10px 28px rgba(0, 0, 0, 0.45)',
            whiteSpace: 'nowrap',
            pointerEvents: 'none'
          }}
        >
          Swipe or press Back again to exit
        </div>
      )}

      {/* Mobile Bottom Navigation (Company-Specific Quick Screens, text only, safe-area inset) */}
      {isMobile && isAuthenticated && !['communication', 'workspace', 'task_management'].includes(activeTab) && (
        <MobileBottomNav
          activeDepartment={activeDepartment}
          activeTab={activeTab}
          onSelectTab={(tab) => {
            handleNavClick(tab);
            setMobileMenuOpen(false);
          }}
          onOpenMenu={() => setMobileMenuOpen(true)}
        />
      )}

      {/* Global Search Modal (Ctrl/Cmd+K) */}
      <GlobalSearchModal
        isOpen={showGlobalSearch}
        onClose={() => setShowGlobalSearch(false)}
        onSelectResult={handleSelectSearchResult}
        activeCompanyId={activeDepartment}
      />

      {/* Frosted Glass Spotlight Command Palette */}
      <SpotlightCommandPalette
        onNavigate={(tab) => {
          if (tab) handleNavClick(tab);
        }}
        activeTab={activeTab}
        currentCompany={getCompanyById(activeDepartment)?.name || 'Elite Edition'}
      />

      {/* Dynamic Multi-Entity Luminous Accent Perimeter */}
      <div className="entity-accent-perimeter" />

      {/* Global Ambient Hardware Barcode Sniffer HUD */}
      <BarcodeSnifferHUD onGlobalSearch={(q) => setShowGlobalSearch(true)} />

      {/* Zen / Focus Mode Controller & Floating Exit Pill (Alt + Z) */}
      <ZenFocusModeController />

      {/* Global Data Table Context Menu */}
      <TableContextMenu />

      {/* Keyboard Shortcuts Reference Dialog (? Drawer) */}
      <KeyboardShortcutModal />

      {/* Scroll-Triggered Sticky Drop-Shadows Tracker */}
      <StickyScrollShadowTracker />

      {/* Full-Screen Morphing Brand Curtain on Company Switch */}
      <CompanySwitchCurtain curtainState={companyCurtain} />

      {/* Global Spotlight Search (Cmd/Ctrl + K) */}
      <SpotlightSearchModal
        isOpen={showSpotlightSearch}
        onClose={() => setShowSpotlightSearch(false)}
        onSelectCompany={(deptId) => handleSwitchDepartment(deptId)}
        onNavigateTab={(tabId) => handleNavClick(tabId)}
        items={items}
        parties={parties}
      />

      {showSmartQrModal && (
        <Suspense fallback={null}>
          <SmartJobQrScannerModal
            isOpen={showSmartQrModal}
            initialCode={smartQrInitialCode}
            onClose={() => {
              setShowSmartQrModal(false);
              setSmartQrInitialCode('');
            }}
            onNavigateTab={(tab, dept) => handleNavClick(tab, dept)}
          />
        </Suspense>
      )}

      {/* Live Centered Admin System Notice Modal */}
      {adminBroadcastBanner && (
        <div
          className="system-notice-backdrop"
          onClick={() => setAdminBroadcastBanner(null)}
          style={{
            position: 'fixed',
            inset: 0,
            zIndex: 99999,
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            padding: '1.25rem',
            background: 'rgba(2, 6, 23, 0.45)',
            backdropFilter: 'blur(8px)',
            WebkitBackdropFilter: 'blur(8px)',
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label={adminBroadcastBanner.title || 'System Notice'}
            className="system-notice-card"
            onClick={(e) => e.stopPropagation()}
            style={{
              position: 'relative',
              width: 'min(540px, 94vw)',
              background: 'linear-gradient(135deg, rgba(30, 41, 59, 0.96), rgba(15, 23, 42, 0.98))',
              border: '1px solid rgba(56, 189, 248, 0.50)',
              borderRadius: '22px',
              boxShadow: '0 24px 64px rgba(0, 0, 0, 0.65)',
              padding: '1.85rem 1.75rem 1.5rem',
              color: '#f8fafc',
              textAlign: 'center',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              gap: '0.85rem',
            }}
          >
            <button
              type="button"
              onClick={() => setAdminBroadcastBanner(null)}
              aria-label="Close System Notice"
              style={{
                position: 'absolute',
                top: '14px',
                right: '14px',
                width: '32px',
                height: '32px',
                borderRadius: '999px',
                background: 'rgba(148, 163, 184, 0.16)',
                border: 'none',
                color: '#94a3b8',
                cursor: 'pointer',
                fontWeight: 700,
                fontSize: '0.95rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
            >
              ✕
            </button>

            <div
              className="system-notice-icon-ring"
              style={{
                width: '54px',
                height: '54px',
                borderRadius: '999px',
                background: 'rgba(56, 189, 248, 0.16)',
                border: '1px solid rgba(56, 189, 248, 0.42)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                fontSize: '1.5rem',
              }}
            >
              📢
            </div>

            <div className="system-notice-title" style={{ fontWeight: 800, fontSize: '1.35rem', letterSpacing: '-0.01em', color: '#38bdf8' }}>
              {adminBroadcastBanner.title || 'System Notice'}
            </div>

            <div className="system-notice-message" style={{ fontSize: '1.08rem', lineHeight: 1.55, fontWeight: 500, color: '#e2e8f0', wordBreak: 'break-word', maxWidth: '460px' }}>
              {adminBroadcastBanner.message}
            </div>

            <button
              type="button"
              className="btn-primary"
              onClick={() => setAdminBroadcastBanner(null)}
              style={{
                marginTop: '0.4rem',
                padding: '0.62rem 1.75rem',
                borderRadius: '10px',
                fontSize: '0.95rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
            >
              Got it
            </button>
          </div>
        </div>
      )}

      {/* Guided Feature Tour Controller */}
      <GuidedTourController />

      {/* Global Quick Actions Speed-Dial Menu & Shortcuts */}
      <GlobalQuickActions
        isOpen={showQuickActions}
        onClose={() => setShowQuickActions(false)}
        onNavigateTab={(tab) => {
          handleNavClick(tab);
          setMobileMenuOpen(false);
        }}
        onOpenBulkInward={() => setIsBulkInwardOpen(true)}
        onOpenGlobalSearch={() => setShowGlobalSearch(true)}
        onOpenNotifications={() => setShowNotificationDrawer(true)}
        activeDepartment={activeDepartment}
      />

      {/* Undo Toast Container */}
      <UndoToastContainer />

      {/* Global Shortcut Cheat Sheet Modal (?) */}
      <ShortcutCheatSheetModal />

      {/* Persistent Dynamic Hotkey HUD Dock (Desktop Only) */}
      {!isMobile && <HotkeyHUD />}
    </div>
  );
}

const styles = {
  noAccessContainer: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    justifyContent: 'center',
    padding: '4rem 2rem',
    background: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid var(--border-light)',
    borderRadius: 'var(--radius-lg)',
    minHeight: '400px'
  },
  appContainer: {
    maxWidth: '1280px',
    margin: '0 auto',
    padding: 'var(--app-padding, 12px)',
    paddingBottom: '44px',
    display: 'flex',
    flexDirection: 'column',
    gap: '12px',
    minHeight: '100dvh',
    width: '100%',
    overflowX: 'hidden',
    boxSizing: 'border-box',
  },
  header: {
    position: 'sticky',
    top: 0,
    zIndex: 1000,
    display: 'flex',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: '4px 12px',
    borderBottom: '1px solid var(--border-color)',
    backgroundColor: 'var(--bg-card, #ffffff)',
    minHeight: '44px',
    boxShadow: 'none',
    width: '100%',
    boxSizing: 'border-box',
  },
  headerLeft: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.6rem',
  },
  logoBadge: {
    width: '32px',
    height: '32px',
    borderRadius: '8px',
    background: 'linear-gradient(135deg, var(--primary), #0891b2)',
    color: '#fff',
    fontWeight: '700',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
    fontSize: '0.95rem',
  },
  brandTitle: {
    fontSize: '1.05rem',
    fontWeight: '700',
    lineHeight: '1.2',
  },
  brandSubtitle: {
    fontSize: '0.75rem',
    color: 'var(--text-muted)',
    marginTop: '2px',
  },
  headerRight: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.8rem',
  },
  divider: {
    width: '1px',
    height: '24px',
    background: 'var(--border-light)',
  },
  logoutBtn: {
    padding: '0.5rem 1rem',
    fontSize: '0.8rem',
  },
  mainLayout: {
    display: 'flex',
    width: '100%',
    /* gap is overridden by CSS class gap: 12px !important */
  },
  sidebar: {
    width: '260px',
    flexShrink: 0,
    display: 'flex',
    flexDirection: 'column',
    gap: '1.5rem',
  },
  navPanel: {
    padding: '0.5rem',
    display: 'flex',
    flexDirection: 'column',
    gap: '0.25rem',
  },
  navItem: {
    background: 'none',
    border: 'none',
    width: '100%',
    padding: '0.75rem 1rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: '0.75rem',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-muted)',
    fontSize: '0.9rem',
    fontWeight: '500',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all var(--transition-fast)',
  },
  navItemActive: {
    background: 'var(--nav-active-bg)',
    color: 'var(--text-primary)',
    fontWeight: '600',
    borderLeft: '3px solid var(--nav-active-border)',
    borderRadius: '0 var(--radius-sm) var(--radius-sm) 0',
    paddingLeft: 'calc(1rem - 3px)',
  },
  navSubItem: {
    background: 'none',
    border: 'none',
    width: '100%',
    padding: '0.55rem 1rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'flex-start',
    gap: '0.5rem',
    borderRadius: 'var(--radius-sm)',
    color: 'var(--text-muted)',
    fontSize: '0.85rem',
    fontWeight: '500',
    cursor: 'pointer',
    textAlign: 'left',
    transition: 'all var(--transition-fast)',
  },
  navSubItemActive: {
    background: 'rgba(255,255,255,0.05)',
    color: 'var(--text-primary)',
    fontWeight: '600',
  },
  sidebarSectionHeader: {
    display: 'flex',
    alignItems: 'center',
    gap: '0.45rem',
    fontSize: '0.72rem',
    fontWeight: '700',
    textTransform: 'uppercase',
    letterSpacing: '0.05em',
    color: 'var(--text-muted)',
    padding: '0.4rem 0.75rem',
    borderBottom: '1px solid var(--border-light)',
    marginBottom: '0.35rem',
  },
  contentArea: {
    flex: 1,
    minWidth: 0, // prevents grid blowout
    minHeight: 0,
  },
  globalError: {
    background: 'rgba(239, 68, 68, 0.1)',
    border: '1px solid rgba(239, 68, 68, 0.2)',
    borderRadius: 'var(--radius-sm)',
    padding: '0.75rem 1rem',
    color: '#fca5a5',
    fontSize: '0.85rem',
    marginBottom: '1.2rem',
  },
  loadingOverlay: {
    position: 'fixed',
    top: 0,
    left: 0,
    right: 0,
    bottom: 0,
    background: 'rgba(3, 7, 18, 0.85)',
    zIndex: 9999,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  },
  loaderBox: {
    display: 'flex',
    flexDirection: 'column',
    alignItems: 'center',
    color: '#fff',
  },
  serverConfigContainer: {
    position: 'relative',
  },
  serverBtn: {
    background: 'rgba(255, 255, 255, 0.02)',
    border: '1px solid var(--border-light)',
    padding: '0.5rem 0.75rem',
    fontSize: '0.8rem',
    color: '#d1d5db',
    borderRadius: 'var(--radius-sm)',
    cursor: 'pointer',
    display: 'flex',
    alignItems: 'center',
    gap: '0.4rem',
    transition: 'all var(--transition-fast)',
  },
  serverText: {
    fontSize: '0.8rem',
    fontWeight: '500',
  },
  serverDropdown: {
    position: 'absolute',
    top: '110%',
    right: 0,
    width: '280px',
    padding: '1rem',
    zIndex: 100,
    display: 'flex',
    flexDirection: 'column',
    gap: '0.75rem',
    animation: 'slideUp 0.15s ease-out',
  },
  dropdownTitle: {
    fontSize: '0.8rem',
    fontWeight: '600',
    textTransform: 'uppercase',
    color: 'var(--text-primary)',
    letterSpacing: '0.02em',
  },
  dropdownInput: {
    width: '100%',
    fontSize: '0.8rem',
    padding: '0.5rem',
  },
  dropdownActions: {
    display: 'flex',
    justifyContent: 'flex-end',
    gap: '0.5rem',
  },
  dropActionBtn: {
    padding: '0.35rem 0.75rem',
    fontSize: '0.75rem',
  },
  adminSystemLockBanner: {
    backgroundColor: '#dc2626',
    background: 'linear-gradient(90deg, #b91c1c 0%, #dc2626 50%, #b91c1c 100%)',
    color: '#ffffff',
    padding: '0.65rem 1.25rem',
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'space-between',
    gap: '1rem',
    fontSize: '0.875rem',
    fontWeight: '500',
    zIndex: 9999,
    boxShadow: '0 4px 12px rgba(220, 38, 38, 0.35)',
    borderBottom: '1px solid rgba(255, 255, 255, 0.2)',
    flexWrap: 'wrap',
  },
  adminQuickUnlockBtn: {
    backgroundColor: '#ffffff',
    color: '#b91c1c',
    border: 'none',
    borderRadius: '6px',
    padding: '0.4rem 0.85rem',
    fontSize: '0.8rem',
    fontWeight: '700',
    display: 'inline-flex',
    alignItems: 'center',
    gap: '0.4rem',
    cursor: 'pointer',
    boxShadow: '0 2px 4px rgba(0, 0, 0, 0.2)',
    transition: 'all 0.15s ease',
  },
};
