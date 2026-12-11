import React, { useState, useEffect, useMemo, useRef, forwardRef, useImperativeHandle } from 'react';
import { api } from '../services/api';
import socketManager from '../services/socketManager';
import {
  ERP_DEEPLINK_EVENT,
  peekErpDeepLink,
  clearErpDeepLink,
} from '../utils/erpDeepLink';
import imageCompression from 'browser-image-compression';
import DateRangePicker, { getDatePresetRange } from './DateRangePicker';
import {
  Palette,
  Upload,
  Image as ImageIcon,
  CheckCircle2,
  Clock,
  Filter,
  Search,
  RefreshCw,
  ExternalLink,
  Eye,
  AlertTriangle,
  History,
  X,
  Plus,
  Layers,
  ChevronRight,
  Sparkles,
  FileCheck,
  Check,
  Ban,
  RotateCcw,
  User,
  Scissors,
  Download,
  Calendar,
  ArrowRight,
  Edit2,
  Trash2,
  Link as LinkIcon,
  Video as VideoIcon,
  LayoutGrid,
  List,
  ShieldAlert,
  Play,
  Pause,
  ChevronDown,
  MessageSquare,
  Clipboard,
  Send,
  Building2,
  UploadCloud,
  FolderPlus,
  Cpu
} from 'lucide-react';
import { triggerPushNotification, triggerGlobalDataRefresh } from './NotificationToast';
import QuickActionMenu from './common/QuickActionMenu';
import { EntityBrandBadge } from './common/EntityBrandBadge';
import { triggerEliteConfirm } from './EliteModalDialog';
import UnifiedFilterPopover from './common/UnifiedFilterPopover';
import DesignImage from './DesignImage';
import TextilePreFlightModal from './TextilePreFlightModal';
import { getDisplayImageUrl, isTiffFile, ACCEPTED_IMAGE_FORMATS, validateImageFile } from '../utils/imageUrlHelper';
import { COLOR_NAMES, getColorHex } from '../utils/colors';

// ─── Status Definitions ────────────────────────────────────────────────────────
// Stage 1: Drow Design Status (2 options: Start Design, Final Sample)
export const DROW_STATUS_OPTIONS = [
  { id: 'Start Design', label: 'Start Design', color: '#0284c7', bg: '#eff6ff', border: '#bfdbfe', icon: Clock },
  { id: 'Final Sample', label: 'Final Sample', color: '#4f46e5', bg: '#eef2ff', border: '#c7d2fe', icon: FileCheck },
];

// Stage 2: Colour Matching Status (2 options: Start Design, Final Sample)
export const COLOUR_MATCHING_OPTIONS = [
  { id: 'Start Design', label: 'Start Design', color: '#db2777', bg: '#fdf2f8', border: '#fbcfe8', icon: Palette },
  { id: 'Final Sample', label: 'Final Sample', color: '#4f46e5', bg: '#eef2ff', border: '#c7d2fe', icon: FileCheck },
];

// Stage 3: Stage 3 Status (2 options: Hold, Continue)
export const STAGE_3_OPTIONS = [
  { id: 'Hold', label: 'Hold', color: '#ea580c', bg: '#fff7ed', border: '#ffedd5', icon: AlertTriangle },
  { id: 'Continue', label: 'Continue', color: '#0284c7', bg: '#eff6ff', border: '#bfdbfe', icon: CheckCircle2 },
];

// Stage 4: Final Approval Status (2 options: Reject, Approved)
export const FINAL_DESIGN_OPTIONS = [
  { id: 'Reject', label: 'Reject', color: '#dc2626', bg: '#fef2f2', border: '#fecaca', icon: Ban },
  { id: 'Approved', label: 'Approved', color: '#16a34a', bg: '#f0fdf4', border: '#bbf7d0', icon: CheckCircle2 },
];

export const PRIORITY_STYLES = {
  Urgent: { bg: 'rgba(239, 68, 68, 0.20)', color: '#fca5a5', border: 'rgba(248, 113, 113, 0.45)', badge: '🔴' },
  High: { bg: 'rgba(249, 115, 22, 0.20)', color: '#fdba74', border: 'rgba(251, 146, 60, 0.45)', badge: '🟠' },
  Medium: { bg: 'rgba(245, 158, 11, 0.20)', color: '#fde047', border: 'rgba(250, 204, 21, 0.45)', badge: '🟡' },
  Low: { bg: 'rgba(16, 185, 129, 0.20)', color: '#6ee7b7', border: 'rgba(52, 211, 153, 0.45)', badge: '🟢' },
};

/**
 * Generate sequential SM-01, SM-02... sample design number
 */
export const getNextSampleDesignNumber = (taskList = []) => {
  let maxNum = 0;
  (taskList || []).forEach((t) => {
    const nameMatch = (t.designName || '').match(/^SM-(\d+)$/i);
    if (nameMatch) {
      const num = parseInt(nameMatch[1], 10);
      if (!isNaN(num) && num > maxNum) maxNum = num;
    }
  });
  if (maxNum === 0 && (taskList || []).length > 0) {
    maxNum = taskList.length;
  }
  const nextNum = maxNum + 1;
  return `SM-${String(nextNum).padStart(2, '0')}`;
};


/**
 * Modern multi-select tag picker with dropdown & custom input support
 */
function MultiSelectBox({
  label,
  icon: Icon,
  options = [],
  selected = [],
  onChange,
  tagTheme = { bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' }
}) {
  const [customVal, setCustomVal] = useState('');
  const [showCustomInput, setShowCustomInput] = useState(false);

  const availableOptions = useMemo(() => {
    const set = new Set(selected.map(s => String(s).trim().toLowerCase()));
    return options.filter(opt => opt && !set.has(String(opt).trim().toLowerCase()));
  }, [options, selected]);

  const handleSelect = (e) => {
    const val = e.target.value;
    if (val === '__custom__') {
      setShowCustomInput(true);
    } else if (val) {
      if (!selected.includes(val)) {
        onChange([...selected, val]);
      }
    }
    e.target.value = '';
  };

  const handleAddCustom = () => {
    const trimmed = customVal.trim();
    if (trimmed && !selected.includes(trimmed)) {
      onChange([...selected, trimmed]);
    }
    setCustomVal('');
    setShowCustomInput(false);
  };

  const handleRemove = (itemToRemove) => {
    onChange(selected.filter(item => item !== itemToRemove));
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', width: '100%' }}>
      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
        <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
          {Icon && <Icon size={13} color="#2563eb" />}
          <span>{label}</span>
          {selected.length > 0 && (
            <span style={{ fontSize: '0.68rem', fontWeight: 800, color: '#2563eb', background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '10px', padding: '0 6px' }}>
              {selected.length}
            </span>
          )}
        </label>
        {selected.length > 0 && (
          <button
            type="button"
            onClick={() => onChange([])}
            style={{ background: 'none', border: 'none', color: '#94a3b8', fontSize: '0.68rem', cursor: 'pointer', padding: 0 }}
          >
            Clear all
          </button>
        )}
      </div>

      {selected.length > 0 && (
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.35rem', padding: '0.45rem', background: '#f8faff', border: '1px solid #dbeafe', borderRadius: '8px' }}>
          {selected.map((item, idx) => (
            <span
              key={idx}
              style={{
                display: 'inline-flex',
                alignItems: 'center',
                gap: '0.35rem',
                padding: '0.2rem 0.55rem',
                background: tagTheme.bg,
                color: tagTheme.color,
                border: `1px solid ${tagTheme.border}`,
                borderRadius: '6px',
                fontSize: '0.78rem',
                fontWeight: 700,
                boxShadow: '0 1px 3px rgba(37,99,235,0.06)'
              }}
            >
              <span>{item}</span>
              <button
                type="button"
                onClick={() => handleRemove(item)}
                style={{
                  background: 'none',
                  border: 'none',
                  cursor: 'pointer',
                  padding: 0,
                  display: 'flex',
                  alignItems: 'center',
                  color: '#ef4444'
                }}
                title={`Remove ${item}`}
              >
                <X size={12} />
              </button>
            </span>
          ))}
        </div>
      )}

      <select
        value=""
        onChange={handleSelect}
        style={{
          width: '100%',
          fontSize: '0.85rem',
          padding: '0.52rem 0.75rem',
          background: '#ffffff',
          color: '#0f172a',
          border: '1px solid #cbd5e1',
          borderRadius: '8px',
          outline: 'none'
        }}
      >
        <option value="">+ Add {label}...</option>
        {availableOptions.map((opt, i) => (
          <option key={i} value={opt}>{opt}</option>
        ))}
        <option value="__custom__">+ Enter Custom {label}...</option>
      </select>

      {showCustomInput && (
        <div style={{ display: 'flex', gap: '0.35rem', marginTop: '0.15rem' }}>
          <input
            type="text"
            value={customVal}
            onChange={e => setCustomVal(e.target.value)}
            placeholder={`Enter custom ${label.toLowerCase()}...`}
            onKeyDown={e => {
              if (e.key === 'Enter') {
                e.preventDefault();
                handleAddCustom();
              } else if (e.key === 'Escape') {
                setShowCustomInput(false);
              }
            }}
            autoFocus
            style={{
              flex: 1,
              fontSize: '0.82rem',
              padding: '0.4rem 0.6rem',
              border: '1.5px solid #2563eb',
              borderRadius: '6px',
              outline: 'none',
              background: '#ffffff',
              color: '#0f172a'
            }}
          />
          <button
            type="button"
            onClick={handleAddCustom}
            style={{
              padding: '0.4rem 0.75rem',
              fontSize: '0.78rem',
              fontWeight: 800,
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              cursor: 'pointer'
            }}
          >
            Add
          </button>
          <button
            type="button"
            onClick={() => { setShowCustomInput(false); setCustomVal(''); }}
            style={{
              padding: '0.4rem 0.6rem',
              fontSize: '0.78rem',
              background: '#f1f5f9',
              color: '#64748b',
              border: '1px solid #cbd5e1',
              borderRadius: '6px',
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>
        </div>
      )}
    </div>
  );
}

const DesignerScreen = forwardRef(function DesignerScreen(
  { currentUser, isAdmin = false, onNavigate, embedded = false },
  ref
) {
  const [tasks, setTasks] = useState([]);
  const [stats, setStats] = useState(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState('');

  // ── User Role & Strict Designer / Colour Matcher Access ─────────────────────
  const effectiveUser = currentUser || api.getCurrentUser() || {};
  const isMasterAdmin = Boolean(
    effectiveUser?.isMainAdmin ||
    (effectiveUser?.role || '').toLowerCase() === 'admin' ||
    (effectiveUser?.role || '').toLowerCase() === 'master_admin' ||
    (effectiveUser?.role || '').toLowerCase() === 'master' ||
    (effectiveUser?.username || '').toLowerCase() === 'admin' ||
    (effectiveUser?.username || '').toLowerCase() === 'master' ||
    effectiveUser?.isAdmin === true
  );
  const isUserAdmin = isAdmin || isMasterAdmin;
  const userAssignedName = (currentUser?.designerName || currentUser?.name || currentUser?.username || '').trim();
  const userPerms = currentUser?.permissions || [];
  // Restrict designer view so each logged-in designer only sees designs assigned to them
  const canViewAll = Boolean(currentUser?.canViewAllDesigns || currentUser?.isSuperUser);
  const isUserRestricted = !isUserAdmin && !canViewAll;
  const isDesignerRestricted = isUserRestricted;
  const canInputNewDesign = isUserAdmin ||
    embedded ||
    !currentUser ||
    Boolean(currentUser?.canInputNewDesign) ||
    Boolean(currentUser?.canCreateDesigns) ||
    userPerms.includes('input_new_design') ||
    userPerms.includes('jobcards_sample') ||
    userPerms.includes('designer_screen') ||
    userPerms.includes('designer_module') ||
    userPerms.includes('jobcards_catalogue') ||
    userPerms.includes('jobcards');

  // Dropdown options from settings
  const [printConfig, setPrintConfig] = useState({ designers: [], fabrics: [], categories: [], parties: [] });

  // Operational Stage Tabs & Status Dropdowns (Table View is the primary high-density view)
  const [viewMode, setViewMode] = useState('table'); // 'table' view
  const [stageTab, setStageTab] = useState('DROW'); // 'DROW' | 'CM' | 'STAGE_3' | 'APPROVED' | 'REVISION' | 'ALL'
  const [selectedWorkloadUser, setSelectedWorkloadUser] = useState(''); // '' = all users
  const [openStatusDropdownId, setOpenStatusDropdownId] = useState(null);
  const [updatingStatusId, setUpdatingStatusId] = useState(null);

  // Comment & Image Upload states
  const [uploadingRowId, setUploadingRowId] = useState(null);
  const [uploadRowProgress, setUploadRowProgress] = useState(0);
  const [editingCommentTaskId, setEditingCommentTaskId] = useState(null);
  const [commentDraft, setCommentDraft] = useState('');
  const [commentDraftImages, setCommentDraftImages] = useState([]);
  const [modalCommentImages, setModalCommentImages] = useState([]);
  const [savingCommentId, setSavingCommentId] = useState(null);

  // Dedicated Drag & Drop and Clipboard Paste Multiple Upload Modal
  const [multipleUploadModalTask, setMultipleUploadModalTask] = useState(null);
  const [multiUploadFiles, setMultiUploadFiles] = useState([]);
  const [multiUploadPreviews, setMultiUploadPreviews] = useState([]);
  const [multiUploadLoading, setMultiUploadLoading] = useState(false);
  const [multiUploadProgress, setMultiUploadProgress] = useState(0);
  const [isDraggingOverModal, setIsDraggingOverModal] = useState(false);
  const [dragOverTaskId, setDragOverTaskId] = useState(null);
  const [hoveredTaskId, setHoveredTaskId] = useState(null);

  // Filters
  const [searchQuery, setSearchQuery] = useState('');
  const [datePreset, setDatePreset] = useState('all');
  const [customDateStart, setCustomDateStart] = useState('');
  const [customDateEnd, setCustomDateEnd] = useState('');
  const [selectedDesigner, setSelectedDesigner] = useState('All');
  const [selectedColourMatcher, setSelectedColourMatcher] = useState('All');
  const [selectedFabric, setSelectedFabric] = useState('All');
  const [selectedPriority, setSelectedPriority] = useState('All');
  const [selectedMachine, setSelectedMachine] = useState('All');
  const [selectedCreatedBy, setSelectedCreatedBy] = useState('All');
  const [drowFilter, setDrowFilter] = useState('All');
  const [cmFilter, setCmFilter] = useState('All');
  const [stage3Filter, setStage3Filter] = useState('All');
  const [finalFilter, setFinalFilter] = useState('All');
  const [sortBy, setSortBy] = useState('designName');
  const [sortOrder, setSortOrder] = useState('desc');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [colorFilter, setColorFilter] = useState('All');
  const [partyFilter, setPartyFilter] = useState('All');
  const [categories, setCategories] = useState([]);
  const [isPreflightModalOpen, setIsPreflightModalOpen] = useState(false);
  const [preflightSelectedUrl, setPreflightSelectedUrl] = useState('');

  // Dynamically compute filter options strictly from tasks present in this screen
  const availableCategories = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const cat = t.category || (Array.isArray(t.fabrics) && t.fabrics[0]) || (t.fabricName ? t.fabricName.split(',')[0].trim() : '');
      if (cat && String(cat).trim()) set.add(String(cat).trim());
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const availableColors = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const list = [
        ...(Array.isArray(t.colourMatches) ? t.colourMatches : (t.colourMatching ? t.colourMatching.split(',') : [])),
        ...(Array.isArray(t.colors) ? t.colors : (t.colors ? String(t.colors).split(',') : []))
      ];
      list.forEach(c => {
        const clean = String(c || '').trim();
        if (clean) set.add(clean);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const availableParties = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const pList = Array.isArray(t.parties) ? t.parties : (t.partyName || t.party ? [t.partyName || t.party] : []);
      pList.forEach(p => {
        const clean = String(p || '').trim();
        if (clean) set.add(clean);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const availableDesigners = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const dList = Array.isArray(t.designers) ? t.designers : (t.designerName ? t.designerName.split(',') : []);
      dList.forEach(d => {
        const clean = String(d || '').trim();
        if (clean && clean !== '--') set.add(clean);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const availableColourMatchers = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const list = Array.isArray(t.colourMatches) ? t.colourMatches : (t.colourMatching ? t.colourMatching.split(',') : []);
      list.forEach(c => {
        const clean = String(c || '').trim();
        if (clean && clean !== '--') set.add(clean);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const availableFabrics = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const fList = Array.isArray(t.fabrics) ? t.fabrics : (t.fabricName ? t.fabricName.split(',') : []);
      fList.forEach(f => {
        const clean = String(f || '').trim();
        if (clean && clean !== '--') set.add(clean);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const availableMachines = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const m = t.machineName || t.machine;
      if (m && String(m).trim() && String(m).trim() !== '--') {
        set.add(String(m).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  const availableCreatedBy = useMemo(() => {
    const set = new Set();
    (tasks || []).forEach(t => {
      const c = t.createdByName || t.createdBy;
      if (c && String(c).trim() && String(c).trim() !== '--') {
        set.add(String(c).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [tasks]);

  // Create / Edit Design Task Modal State
  const initialTaskForm = {
    date: new Date().toISOString().split('T')[0],
    designName: '',
    category: '',
    colors: '',
    fabrics: [],
    fabricName: '',
    designers: [],
    designerName: '',
    colourMatches: [],
    colourMatching: '',
    parties: [],
    party: '',
    priority: 'Medium',
    sampleImage: '',
    sampleLink: '',
    notes: '',
  };
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [editingId, setEditingId] = useState(null);
  const [taskFormData, setTaskFormData] = useState(initialTaskForm);
  const [savingTask, setSavingTask] = useState(false);
  const [uploadingSampleImage, setUploadingSampleImage] = useState(false);

  // Upload to Design Catalog Modal State
  const [catalogUploadModalTask, setCatalogUploadModalTask] = useState(null);
  const [catalogUploadForm, setCatalogUploadForm] = useState({
    designName: '',
    recommendedDesignName: '',
    sampleDesignName: '',
    category: '',
    fabricName: '',
    colourMatching: '',
    colors: '',
    parties: [],
    imageUrl: '',
    imageUrl2: '',
    notes: '',
  });
  const [uploadingToCatalog, setUploadingToCatalog] = useState(false);

  // Comprehensive party options combining PrintConfig, existing tasks, and any selected values
  const allAvailableParties = useMemo(() => {
    const set = new Set();
    (printConfig.parties || []).forEach(p => {
      const val = typeof p === 'string' ? p : p?.name;
      if (val && val.trim()) set.add(val.trim());
    });
    (tasks || []).forEach(t => {
      (t.parties || []).forEach(p => p && set.add(String(p).trim()));
      if (t.party && typeof t.party === 'string') {
        t.party.split(',').forEach(p => p && set.add(String(p).trim()));
      }
      if (t.designerName) set.add(String(t.designerName).trim());
      if (t.colourMatching) set.add(String(t.colourMatching).trim());
    });
    (catalogUploadForm?.parties || []).forEach(p => p && set.add(String(p).trim()));
    (taskFormData?.parties || []).forEach(p => p && set.add(String(p).trim()));
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [printConfig.parties, tasks, catalogUploadForm?.parties, taskFormData?.parties]);

  // Real-time unique design name check for tasks
  const isDuplicateTaskName = useMemo(() => {
    const trimmed = String(taskFormData.designName || '').trim().toLowerCase();
    if (!trimmed) return false;
    return tasks.some(t => 
      String(t.designName || '').trim().toLowerCase() === trimmed &&
      (!editingId || String(t._id || t.id) !== String(editingId))
    );
  }, [taskFormData.designName, tasks, editingId]);

  const activeDateRange = useMemo(
    () => getDatePresetRange(datePreset, customDateStart, customDateEnd),
    [datePreset, customDateStart, customDateEnd]
  );

  // Status Update & Multi-Image Upload Modal
  const [activeModalData, setActiveModalData] = useState(null);
  const designNameEditedRef = useRef(false);
  const socketReloadTimerRef = useRef(null);

  // Consume deep-links ("Open ->" from Sample Tracking chat / URL / search)
  useEffect(() => {
    let cancelled = false;
    const applyDeepLink = async (dl) => {
      if (!dl || dl.moduleKey !== 'designer_screen' || cancelled) return;
      setDatePreset('all');
      if (dl.recordRef) setSearchQuery(String(dl.recordRef));
      const lookupKey = dl.recordId || dl.docId || dl.recordRef;
      if (lookupKey) {
        try {
          const res = await api.getDesignerTask(lookupKey);
          const found = res?.data || res;
          if (!cancelled && found && (found._id || found.taskNo)) {
            setHistoryTask(found);
          }
        } catch (_) {}
      }
      clearErpDeepLink(dl.recordId || dl.recordRef);
    };
    const pending = peekErpDeepLink('designer_screen');
    if (pending) applyDeepLink(pending);
    const onDeepLink = (e) => applyDeepLink(e?.detail || peekErpDeepLink('designer_screen'));
    window.addEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    return () => {
      cancelled = true;
      window.removeEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    };
  }, []);
  // shape: { task, category: 'drow_design' | 'colour_matching' | 'final_design', statusType, currentStatus, newStatus }

  const [selectedFiles, setSelectedFiles] = useState([]);
  const [filePreviews, setFilePreviews] = useState([]);
  const [uploadNote, setUploadNote] = useState('');
  const [uploadLink, setUploadLink] = useState('');
  const [uploading, setUploading] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);

  // History, Comments & Image Lightbox Modals
  const [historyTask, setHistoryTask] = useState(null);
  const [commentModalTask, setCommentModalTask] = useState(null);
  const [modalCommentDraft, setModalCommentDraft] = useState('');
  const [isPostingModalComment, setIsPostingModalComment] = useState(false);
  const [lightboxImages, setLightboxImages] = useState(null); // { images: [], activeIndex: 0, title: '' }

  // Resolve effective designer identifier from currentUser profile & registered designers
  const effectiveDesignerTokens = useMemo(() => {
    const dName = (currentUser?.designerName || '').trim();
    const uName = (currentUser?.name || currentUser?.username || '').trim();
    const tokens = new Set();
    if (dName) tokens.add(dName.toLowerCase());
    if (uName) {
      tokens.add(uName.toLowerCase());
      uName.split(/[\s._-]+/).forEach(p => {
        if (p.length >= 2) tokens.add(p.toLowerCase());
      });
    }
    if (currentUser?.username && currentUser?.username !== uName) {
      tokens.add(currentUser.username.toLowerCase().trim());
    }

    // Also check if any registered designer in settings matches any of user's tokens
    (printConfig.designers || []).forEach(des => {
      const dLower = String(des).toLowerCase();
      if (tokens.has(dLower) || Array.from(tokens).some(t => dLower === t || dLower.includes(t) || t.includes(dLower))) {
        tokens.add(dLower);
      }
    });

    return Array.from(tokens);
  }, [currentUser?.designerName, currentUser?.name, currentUser?.username, printConfig.designers]);

  const primaryDesignerIdentifier = useMemo(() => {
    if (currentUser?.designerName) return currentUser.designerName;
    const matched = (printConfig.designers || []).find(des => {
      const dLow = String(des).toLowerCase();
      return effectiveDesignerTokens.includes(dLow);
    });
    return matched || userAssignedName || '';
  }, [currentUser?.designerName, printConfig.designers, effectiveDesignerTokens, userAssignedName]);

  // Load Data
  const loadData = async (silent = false) => {
    if (!silent) setLoading(true);
    setError('');
    try {
      const activeAssignedUserParam = isUserRestricted
        ? (primaryDesignerIdentifier || userAssignedName || '__NO_NAME_ASSIGNED__')
        : (selectedDesigner !== 'All' ? selectedDesigner : '');

      const [cfg, resTasks, resStats] = await Promise.all([
        api.getPrintConfig().catch(() => ({})),
        api.getDesignerTasks({
          startDate: activeDateRange.dateStart || '',
          endDate: activeDateRange.dateEnd || '',
          assignedUser: isUserRestricted ? activeAssignedUserParam : undefined,
          designerName: !isUserRestricted && selectedDesigner !== 'All' ? selectedDesigner : undefined,
          fabricName: selectedFabric,
          drowDesignStatus: drowFilter,
          colourMatchingStatus: cmFilter,
          stage3Status: stage3Filter !== 'All' ? stage3Filter : undefined,
          finalDesignStatus: finalFilter,
          search: searchQuery,
        }),
        api.getDesignerStats(isUserRestricted ? { assignedUser: activeAssignedUserParam } : {}).catch(() => null),
      ]);

      if (cfg) {
        const catList = Array.isArray(cfg.categories) && cfg.categories.length > 0
          ? cfg.categories
          : Array.isArray(cfg.fabrics) ? cfg.fabrics : [];
        setPrintConfig({
          designers: Array.isArray(cfg.designers) ? cfg.designers : [],
          fabrics: Array.isArray(cfg.fabrics) ? cfg.fabrics : [],
          categories: catList,
          parties: Array.isArray(cfg.parties) ? cfg.parties : [],
        });
        setCategories(catList);
      }

      if (resTasks && resTasks.data) {
        setTasks(resTasks.data);
      }
      if (resStats && resStats.data) {
        setStats(resStats.data);
      }
    } catch (err) {
      console.error('Failed to load designer screen data:', err);
      setError(err.message || 'Error loading design tasks');
    } finally {
      if (!silent) setLoading(false);
    }
  };

  useEffect(() => {
    loadData();
  }, [
    activeDateRange.dateStart,
    activeDateRange.dateEnd,
    selectedDesigner,
    selectedFabric,
    drowFilter,
    cmFilter,
    stage3Filter,
    finalFilter,
    userAssignedName,
    primaryDesignerIdentifier,
  ]);

  // Real-time listener (custom window refresh + Socket.IO task events)
  useEffect(() => {
    const scheduleSilentReload = () => {
      if (socketReloadTimerRef.current) clearTimeout(socketReloadTimerRef.current);
      socketReloadTimerRef.current = setTimeout(() => {
        loadData(true);
      }, 150);
    };
    const handleRefresh = () => loadData(true);
    window.addEventListener('elite-data-refresh', handleRefresh);

    const bindSocketEvents = () => {
      const sock = socketManager?.socket;
      if (!sock) return null;
      sock.off('designer-task-created', scheduleSilentReload);
      sock.off('designer-task-updated', scheduleSilentReload);
      sock.off('designer-task-deleted', scheduleSilentReload);
      sock.on('designer-task-created', scheduleSilentReload);
      sock.on('designer-task-updated', scheduleSilentReload);
      sock.on('designer-task-deleted', scheduleSilentReload);
      return sock;
    };

    let boundSock = bindSocketEvents();
    const unsubStatus = socketManager?.onStatusChange
      ? socketManager.onStatusChange((status) => {
          if (status === 'connected') boundSock = bindSocketEvents();
        })
      : null;

    return () => {
      window.removeEventListener('elite-data-refresh', handleRefresh);
      if (socketReloadTimerRef.current) clearTimeout(socketReloadTimerRef.current);
      if (boundSock) {
        boundSock.off('designer-task-created', scheduleSilentReload);
        boundSock.off('designer-task-updated', scheduleSilentReload);
        boundSock.off('designer-task-deleted', scheduleSilentReload);
      }
      if (typeof unsubStatus === 'function') unsubStatus();
    };
  }, [
    activeDateRange.dateStart,
    activeDateRange.dateEnd,
    selectedDesigner,
    selectedFabric,
    drowFilter,
    cmFilter,
    stage3Filter,
    finalFilter,
    userAssignedName,
    primaryDesignerIdentifier,
  ]);

  // Per-User Workload & Task Tracker Summary (for Admin / View-All overview)
  const userWorkloadSummary = useMemo(() => {
    const map = {};
    const nowMs = Date.now();
    const parsePeople = (t) => {
      const seen = new Set();
      const list = [];
      const addAll = (arrOrStr) => {
        const items = Array.isArray(arrOrStr)
          ? arrOrStr
          : (typeof arrOrStr === 'string' ? arrOrStr.split(',') : []);
        items.forEach((raw) => {
          const clean = String(raw || '').trim();
          if (!clean) return;
          const k = clean.toUpperCase();
          if (!seen.has(k)) {
            seen.add(k);
            list.push({ key: k, label: clean });
          }
        });
      };
      addAll(t.designers);
      addAll(t.designerName);
      addAll(t.colourMatches);
      addAll(t.colourMatching);
      return list;
    };

    tasks.forEach((t) => {
      const people = parsePeople(t);
      if (people.length === 0) return;

      const isApproved = t.finalDesignStatus === 'Approved' || t.finalDesignStatus === 'APPROVED SAMPLE' || t.status === 'Approved';
      const isRevision = String(t.finalDesignStatus || '').toLowerCase().startsWith('reject');
      const bucket = isApproved ? 'approved' : isRevision ? 'revision' : t.stage3Status ? 'stage3' : t.colourMatchingStatus ? 'cm' : 'drow';
      const isPending = !isApproved && !isRevision;
      const ageRef = new Date(t.updatedAt || t.createdAt || Date.now()).getTime();
      const isStale = isPending && Number.isFinite(ageRef) && (nowMs - ageRef) > 24 * 60 * 60 * 1000;

      people.forEach(({ key, label }) => {
        if (!map[key]) {
          map[key] = { key, name: label, total: 0, pending: 0, drow: 0, cm: 0, stage3: 0, approved: 0, revision: 0, overdue: 0 };
        }
        const entry = map[key];
        entry.total++;
        entry[bucket]++;
        if (isPending) entry.pending++;
        if (isStale) entry.overdue++;
      });
    });

    return Object.values(map).sort((a, b) => (b.pending - a.pending) || (b.approved - a.approved) || a.name.localeCompare(b.name));
  }, [tasks]);

  // Stage tab statistics based on current active list (and selected workload user if active)
  const stageCounts = useMemo(() => {
    let drow = 0, cm = 0, stage3 = 0, approved = 0, revision = 0;
    let base = tasks;
    if (isUserRestricted) {
      if (effectiveDesignerTokens.length === 0) return { all: 0, drow: 0, cm: 0, stage3: 0, approved: 0, revision: 0 };
      base = base.filter(t => {
        const checkMatch = (val) => {
          if (!val) return false;
          const str = String(val).toLowerCase().trim();
          return effectiveDesignerTokens.some(tok => str === tok || str.includes(tok) || tok.includes(str));
        };
        const isCreator = checkMatch(t.createdByName) || checkMatch(t.createdBy);
        return checkMatch(t.designerName) || (Array.isArray(t.designers) && t.designers.some(checkMatch)) ||
               checkMatch(t.colourMatching) || (Array.isArray(t.colourMatches) && t.colourMatches.some(checkMatch)) ||
               isCreator;
      });
    } else if (selectedWorkloadUser) {
      const targetLow = selectedWorkloadUser.toLowerCase();
      base = base.filter(t => {
        const matchField = (arrVal, strVal) => {
          const items = Array.isArray(arrVal) ? arrVal : String(strVal || '').split(',');
          return items.some(x => String(x || '').trim().toLowerCase() === targetLow);
        };
        return matchField(t.designers, t.designerName) || matchField(t.colourMatches, t.colourMatching);
      });
    }

    base.forEach(t => {
      const isApproved = t.finalDesignStatus === 'Approved' || t.finalDesignStatus === 'APPROVED SAMPLE' || t.status === 'Approved';
      const isRevision = String(t.finalDesignStatus || '').toLowerCase().startsWith('reject');
      if (isApproved) {
        approved++;
      } else if (isRevision) {
        revision++;
      } else if (t.stage3Status) {
        stage3++;
      } else if (t.colourMatchingStatus) {
        cm++;
      } else {
        drow++;
      }
    });
    return { all: base.length, drow, cm, stage3, approved, revision };
  }, [tasks, isUserRestricted, effectiveDesignerTokens, selectedWorkloadUser]);

  // Unified Filter Popover Categories Definition
  const sampleDesignFilters = useMemo(() => [
    {
      id: 'status',
      label: 'Stage / Status',
      icon: Clock,
      multi: false,
      options: [
        { value: 'DROW', label: `1. Drawing (${stageCounts.drow})` },
        { value: 'CM', label: `2. Colour Match (${stageCounts.cm})` },
        { value: 'STAGE_3', label: `3. Hold / Continue (${stageCounts.stage3})` },
        { value: 'APPROVED', label: `4. Approved (${stageCounts.approved})` },
        { value: 'REVISION', label: `5. Reject / Revisions (${stageCounts.revision})` },
        { value: 'ALL', label: `All Stages (${stageCounts.all})` }
      ]
    },
    ...(!isUserRestricted ? [{
      id: 'designer',
      label: 'Assign Design',
      icon: User,
      options: availableDesigners
    }] : []),
    {
      id: 'colourMatcher',
      label: 'Colour Matching',
      icon: Palette,
      options: availableColourMatchers
    },
    {
      id: 'fabric',
      label: 'Fabric',
      icon: Scissors,
      options: availableFabrics
    },
    {
      id: 'priority',
      label: 'Priority',
      icon: Sparkles,
      options: [
        { value: 'Urgent', label: 'Urgent', badge: '🔴' },
        { value: 'High', label: 'High', badge: '🟠' },
        { value: 'Medium', label: 'Medium', badge: '🟡' },
        { value: 'Low', label: 'Low', badge: '🟢' }
      ]
    },
    ...(availableMachines.length > 0 ? [{
      id: 'machine',
      label: 'Machine',
      icon: Building2,
      options: availableMachines
    }] : []),
    ...(availableCreatedBy.length > 0 ? [{
      id: 'createdBy',
      label: 'Created By',
      icon: User,
      options: availableCreatedBy
    }] : []),
    ...(availableParties.length > 0 ? [{
      id: 'party',
      label: 'Party',
      icon: Layers,
      options: availableParties
    }] : [])
  ], [isUserRestricted, availableDesigners, availableColourMatchers, availableFabrics, availableMachines, availableCreatedBy, availableParties, stageCounts]);

  // Normalized values for UnifiedFilterPopover
  const filterValues = useMemo(() => ({
    status: stageTab && stageTab !== 'ALL' ? [stageTab] : [],
    designer: Array.isArray(selectedDesigner) ? selectedDesigner : (selectedDesigner && selectedDesigner !== 'All' ? [selectedDesigner] : []),
    colourMatcher: Array.isArray(selectedColourMatcher) ? selectedColourMatcher : (selectedColourMatcher && selectedColourMatcher !== 'All' ? [selectedColourMatcher] : []),
    fabric: Array.isArray(selectedFabric) ? selectedFabric : (selectedFabric && selectedFabric !== 'All' ? [selectedFabric] : []),
    priority: Array.isArray(selectedPriority) ? selectedPriority : (selectedPriority && selectedPriority !== 'All' ? [selectedPriority] : []),
    machine: Array.isArray(selectedMachine) ? selectedMachine : (selectedMachine && selectedMachine !== 'All' ? [selectedMachine] : []),
    createdBy: Array.isArray(selectedCreatedBy) ? selectedCreatedBy : (selectedCreatedBy && selectedCreatedBy !== 'All' ? [selectedCreatedBy] : []),
    party: Array.isArray(partyFilter) ? partyFilter : (partyFilter && partyFilter !== 'All' ? [partyFilter] : [])
  }), [stageTab, selectedDesigner, selectedColourMatcher, selectedFabric, selectedPriority, selectedMachine, selectedCreatedBy, partyFilter]);

  const handleFilterChange = (newVals) => {
    if (newVals.status !== undefined) {
      const sVal = Array.isArray(newVals.status) && newVals.status.length > 0 ? newVals.status[0] : (newVals.status || 'ALL');
      setStageTab(sVal);
    }
    setSelectedDesigner(newVals.designer || []);
    setSelectedColourMatcher(newVals.colourMatcher || []);
    setSelectedFabric(newVals.fabric || []);
    setSelectedPriority(newVals.priority || []);
    setSelectedMachine(newVals.machine || []);
    setSelectedCreatedBy(newVals.createdBy || []);
    setPartyFilter(newVals.party || []);
  };

  const handleClearAllFilters = () => {
    setStageTab('DROW');
    setSelectedWorkloadUser('');
    setSelectedDesigner([]);
    setSelectedColourMatcher([]);
    setSelectedFabric([]);
    setSelectedPriority([]);
    setSelectedMachine([]);
    setSelectedCreatedBy([]);
    setPartyFilter([]);
  };

  // Client-side quick filter: STRICT isolation for non-admin users
  const filteredTasks = useMemo(() => {
    let result = tasks;

    // Strict non-admin user isolation: user MUST be in designers OR colourMatches
    if (isUserRestricted) {
      if (effectiveDesignerTokens.length === 0) {
        return []; // Non-admin without assigned profile cannot see any designs
      }

      result = result.filter(t => {
        const checkMatch = (val) => {
          if (!val) return false;
          const str = String(val).toLowerCase().trim();
          return effectiveDesignerTokens.some(tok => str === tok || str.includes(tok) || tok.includes(str));
        };

        const isDesigner = checkMatch(t.designerName) || (Array.isArray(t.designers) && t.designers.some(checkMatch));
        const isColourMatcher = checkMatch(t.colourMatching) || (Array.isArray(t.colourMatches) && t.colourMatches.some(checkMatch));
        const isCreator = checkMatch(t.createdByName) || checkMatch(t.createdBy);

        // Design is ONLY visible if user is named in Designer OR Colour Matching OR is Creator
        return isDesigner || isColourMatcher || isCreator;
      });
    }

    // Filter by selected Per-User Workload card (matches designer OR colour matcher)
    if (selectedWorkloadUser) {
      const targetLow = selectedWorkloadUser.toLowerCase();
      result = result.filter(t => {
        const matchField = (arrVal, strVal) => {
          const items = Array.isArray(arrVal) ? arrVal : String(strVal || '').split(',');
          return items.some(x => String(x || '').trim().toLowerCase() === targetLow);
        };
        return matchField(t.designers, t.designerName) || matchField(t.colourMatches, t.colourMatching);
      });
    }

    // Filter by Operational Stage Tab (Drawing, Colour Match, Hold, Approved, Revisions)
    if (stageTab !== 'ALL') {
      result = result.filter(t => {
        const isApproved = t.finalDesignStatus === 'Approved' || t.finalDesignStatus === 'APPROVED SAMPLE' || t.status === 'Approved';
        const isRevision = String(t.finalDesignStatus || '').toLowerCase().startsWith('reject');
        if (stageTab === 'APPROVED') return isApproved;
        if (stageTab === 'REVISION') return isRevision;
        if (stageTab === 'STAGE_3') {
          return !isApproved && !isRevision && Boolean(t.stage3Status);
        }
        if (stageTab === 'CM') {
          return !isApproved && !isRevision && !t.stage3Status && Boolean(t.colourMatchingStatus);
        }
        if (stageTab === 'DROW') {
          return !isApproved && !isRevision && !t.stage3Status && !t.colourMatchingStatus;
        }
        return true;
      });
    }

    // Filter by fabric (supports multi-selection)
    if (selectedFabric && selectedFabric !== 'All') {
      const activeFabrics = Array.isArray(selectedFabric) ? selectedFabric : [selectedFabric];
      if (activeFabrics.length > 0) {
        result = result.filter(t => {
          const fabrics = Array.isArray(t.fabrics) ? t.fabrics : (t.fabricName || '').split(',').map(s => s.trim());
          return fabrics.some(f => f && activeFabrics.some(af => af.toLowerCase() === f.toLowerCase()));
        });
      }
    }

    // Filter by designer (supports multi-selection)
    if (selectedDesigner && selectedDesigner !== 'All') {
      const activeDesigners = Array.isArray(selectedDesigner) ? selectedDesigner : [selectedDesigner];
      if (activeDesigners.length > 0) {
        result = result.filter(t => {
          const designers = Array.isArray(t.designers) ? t.designers : (t.designerName || '').split(',').map(s => s.trim());
          return designers.some(d => d && activeDesigners.some(ad => ad.toLowerCase() === d.toLowerCase()));
        });
      }
    }

    // Filter by colour matching (supports multi-selection)
    if (selectedColourMatcher && selectedColourMatcher !== 'All') {
      const activeCMs = Array.isArray(selectedColourMatcher) ? selectedColourMatcher : [selectedColourMatcher];
      if (activeCMs.length > 0) {
        result = result.filter(t => {
          const matchers = Array.isArray(t.colourMatches) ? t.colourMatches : (t.colourMatching || '').split(',').map(s => s.trim());
          return matchers.some(m => m && activeCMs.some(acm => acm.toLowerCase() === m.toLowerCase()));
        });
      }
    }

    // Filter by priority (supports multi-selection)
    if (selectedPriority && selectedPriority !== 'All') {
      const activePriorities = Array.isArray(selectedPriority) ? selectedPriority : [selectedPriority];
      if (activePriorities.length > 0) {
        result = result.filter(t => activePriorities.some(ap => ap.toLowerCase() === String(t.priority || 'Medium').toLowerCase()));
      }
    }

    // Filter by machine (supports multi-selection)
    if (selectedMachine && selectedMachine !== 'All') {
      const activeMachines = Array.isArray(selectedMachine) ? selectedMachine : [selectedMachine];
      if (activeMachines.length > 0) {
        result = result.filter(t => {
          const m = t.machineName || t.machine || '';
          return activeMachines.some(am => am.toLowerCase() === String(m).toLowerCase());
        });
      }
    }

    // Filter by createdBy (supports multi-selection)
    if (selectedCreatedBy && selectedCreatedBy !== 'All') {
      const activeCreated = Array.isArray(selectedCreatedBy) ? selectedCreatedBy : [selectedCreatedBy];
      if (activeCreated.length > 0) {
        result = result.filter(t => {
          const c = t.createdByName || t.createdBy || '';
          return activeCreated.some(ac => String(c).toLowerCase().includes(ac.toLowerCase()));
        });
      }
    }

    // Filter by Party (supports multi-selection)
    if (partyFilter && partyFilter !== 'All') {
      const activeParties = Array.isArray(partyFilter) ? partyFilter : [partyFilter];
      if (activeParties.length > 0) {
        result = result.filter(t => {
          const pList = Array.isArray(t.parties) ? t.parties : (t.partyName || t.party ? [t.partyName || t.party] : []);
          return pList.some(p => p && activeParties.some(ap => String(p).toLowerCase().includes(ap.toLowerCase())));
        });
      }
    }

    // Search query
    if (searchQuery && searchQuery.trim()) {
      const q = searchQuery.toLowerCase().trim();
      result = result.filter((t) => {
        const taskNo = String(t.taskNo || '').toLowerCase();
        const designName = String(t.designName || '').toLowerCase();
        const designer = String(t.designerName || (Array.isArray(t.designers) ? t.designers.join(' ') : '')).toLowerCase();
        const cm = String(t.colourMatching || (Array.isArray(t.colourMatches) ? t.colourMatches.join(' ') : '')).toLowerCase();
        const fabric = String(t.fabricName || (Array.isArray(t.fabrics) ? t.fabrics.join(' ') : '')).toLowerCase();
        const machine = String(t.machineName || t.machine || '').toLowerCase();
        const createdBy = String(t.createdByName || t.createdBy || '').toLowerCase();
        const priority = String(t.priority || '').toLowerCase();
        const party = String(t.partyName || t.party || (Array.isArray(t.parties) ? t.parties.join(' ') : '')).toLowerCase();
        const notes = String(t.notes || '').toLowerCase();
        return (
          taskNo.includes(q) ||
          designName.includes(q) ||
          designer.includes(q) ||
          cm.includes(q) ||
          fabric.includes(q) ||
          machine.includes(q) ||
          createdBy.includes(q) ||
          priority.includes(q) ||
          party.includes(q) ||
          notes.includes(q)
        );
      });
    }

    return [...result].sort((a, b) => {
      let cmp = 0;
      if (sortBy === 'date' || sortBy === 'createdAt') {
        cmp = new Date(a.date || a.createdAt || 0) - new Date(b.date || b.createdAt || 0);
      } else if (sortBy === 'priority') {
        const order = { urgent: 4, high: 3, medium: 2, low: 1 };
        const pA = order[String(a.priority || '').toLowerCase()] || 0;
        const pB = order[String(b.priority || '').toLowerCase()] || 0;
        cmp = pA - pB;
      } else {
        cmp = (a.designName || '').localeCompare(b.designName || '', undefined, { numeric: true, sensitivity: 'base' });
      }
      return sortOrder === 'asc' ? cmp : -cmp;
    });
  }, [
    tasks,
    searchQuery,
    stageTab,
    isUserRestricted,
    effectiveDesignerTokens,
    selectedFabric,
    selectedDesigner,
    selectedColourMatcher,
    selectedPriority,
    selectedMachine,
    selectedCreatedBy,
    sortBy,
    sortOrder,
    partyFilter,
    selectedWorkloadUser
  ]);

  // Create & Edit Task Handlers
  const handleOpenCreate = () => {
    if (!canInputNewDesign) {
      alert('You do not have permission to input new designs. Please contact an Administrator.');
      return;
    }
    setEditingId(null);
    designNameEditedRef.current = false;
    setTaskFormData({
      ...initialTaskForm,
      date: new Date().toISOString().split('T')[0],
      designName: getNextSampleDesignNumber(tasks),
      category: '',
      colors: '',
      parties: [],
      party: '',
      fabrics: [],
      fabricName: '',
      designers: isUserRestricted && userAssignedName ? [userAssignedName] : [],
      designerName: isUserRestricted && userAssignedName ? userAssignedName : '',
      colourMatches: [],
      colourMatching: '',
      priority: 'Medium',
      sampleImage: '',
      sampleLink: '',
      notes: '',
    });
    setShowCreateModal(true);

    // Fetch true global next SM-XX from backend across all users & Design Catalogue
    api.getNextDesignerNumbers()
      .then((res) => {
        const nextCode = res?.data?.designName;
        if (nextCode && !designNameEditedRef.current) {
          setTaskFormData((prev) => ({ ...prev, designName: nextCode }));
        }
      })
      .catch(() => {});
  };

  useImperativeHandle(ref, () => ({
    openCreateModal: handleOpenCreate,
    refreshData: () => loadData(false)
  }));

  const handleOpenEdit = (task) => {
    setEditingId(task._id || task.id);
    const taskFabrics = Array.isArray(task.fabrics) && task.fabrics.length > 0
      ? task.fabrics
      : (task.fabricName ? task.fabricName.split(',').map(s => s.trim()).filter(Boolean) : []);

    const taskDesigners = Array.isArray(task.designers) && task.designers.length > 0
      ? task.designers
      : (task.designerName ? task.designerName.split(',').map(s => s.trim()).filter(Boolean) : []);

    const taskColourMatches = Array.isArray(task.colourMatches) && task.colourMatches.length > 0
      ? task.colourMatches
      : (task.colourMatching ? task.colourMatching.split(',').map(s => s.trim()).filter(Boolean) : []);

    const taskParties = Array.isArray(task.parties) && task.parties.length > 0
      ? task.parties
      : (task.party ? [task.party] : []);

    setTaskFormData({
      date: task.date || new Date().toISOString().split('T')[0],
      designName: task.designName || '',
      category: task.category || '',
      colors: task.colors || '',
      parties: taskParties,
      party: taskParties.join(', '),
      fabrics: taskFabrics,
      fabricName: taskFabrics.join(', '),
      designers: taskDesigners,
      designerName: taskDesigners.join(', '),
      colourMatches: taskColourMatches,
      colourMatching: taskColourMatches.join(', '),
      priority: task.priority || 'Medium',
      sampleImage: task.sampleImage || '',
      sampleLink: task.sampleLink || '',
      notes: task.notes || '',
    });
    setShowCreateModal(true);
  };

  const handleOpenUploadToCatalog = async (task) => {
    // Determine best artwork preview from sample
    const bestImage = task.outputImage ||
      (Array.isArray(task.outputImages) && task.outputImages[0]) ||
      (Array.isArray(task.finalDesignImages) && task.finalDesignImages[0]) ||
      (Array.isArray(task.stage3Images) && task.stage3Images[0]) ||
      (Array.isArray(task.colourMatchingImages) && task.colourMatchingImages[0]) ||
      (Array.isArray(task.drowDesignImages) && task.drowDesignImages[0]) ||
      task.sampleImage ||
      task.sampleLink ||
      '';

    const secondImage = (Array.isArray(task.outputImages) && task.outputImages.length > 1)
      ? task.outputImages[1]
      : (task.sampleImage && task.sampleImage !== bestImage ? task.sampleImage : '');

    // Recommendation for sequential ED-xxx catalogue number
    let recommendedName = '';
    try {
      const nextNumRes = await api.getNextDesignNumber({ department: 'digital_print' });
      if (nextNumRes && (nextNumRes.nextDesignNo || nextNumRes.nextNumber || nextNumRes.nextDesignNumber)) {
        recommendedName = nextNumRes.nextDesignNo || nextNumRes.nextNumber || nextNumRes.nextDesignNumber;
      }
    } catch (e) {
      console.warn('Could not fetch next design number:', e);
    }

    const taskFabrics = Array.isArray(task.fabrics) && task.fabrics.length > 0
      ? task.fabrics.join(', ')
      : (task.fabricName || '');

    const taskColourMatches = Array.isArray(task.colourMatches) && task.colourMatches.length > 0
      ? task.colourMatches.join(', ')
      : (task.colourMatching || '');

    // Extract parties from task: check parties array, party string, or fallback to assigned team/parties
    let taskParties = [];
    if (Array.isArray(task.parties) && task.parties.length > 0) {
      taskParties = task.parties.map(p => String(p).trim()).filter(Boolean);
    } else if (task.party) {
      taskParties = typeof task.party === 'string'
        ? task.party.split(',').map(p => p.trim()).filter(Boolean)
        : [String(task.party).trim()];
    }
    
    // If still empty, check if task had designers/colourMatches that were displayed as party badges on the card
    if (taskParties.length === 0) {
      const candidates = [
        ...(Array.isArray(task.designers) ? task.designers : []),
        ...(Array.isArray(task.colourMatches) ? task.colourMatches : []),
        task.designerName,
        task.colourMatching
      ].filter(Boolean).map(c => String(c).trim());
      taskParties = Array.from(new Set(candidates));
    }

    setCatalogUploadForm({
      designName: recommendedName || task.designName || '',
      recommendedDesignName: recommendedName || '',
      sampleDesignName: task.designName || '',
      category: task.category || (task.fabrics && task.fabrics[0] ? task.fabrics[0] : 'ALLOWER'),
      fabricName: taskFabrics,
      colourMatching: taskColourMatches,
      colors: task.colors || task.priority || 'Medium',
      parties: taskParties,
      party: taskParties[0] || '',
      imageUrl: bestImage,
      imageUrl2: secondImage,
      notes: task.notes ? `From sample ${task.designName}: ${task.notes}` : `Created from sample ${task.designName}`,
    });
    setCatalogUploadModalTask(task);
  };

  const handleConfirmCatalogUpload = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (!catalogUploadModalTask) return;
    if (!catalogUploadForm.designName || !catalogUploadForm.designName.trim()) {
      alert('Design Name is required for Design Catalog.');
      return;
    }

    setUploadingToCatalog(true);
    try {
      const partiesList = Array.isArray(catalogUploadForm.parties)
        ? catalogUploadForm.parties.map(p => String(p).trim()).filter(Boolean)
        : (catalogUploadForm.parties ? [String(catalogUploadForm.parties).trim()] : []);

      const payload = {
        designName: catalogUploadForm.designName.trim(),
        category: catalogUploadForm.category || 'ALLOWER',
        fabricName: catalogUploadForm.fabricName || '',
        colourMatching: catalogUploadForm.colourMatching || '',
        colors: catalogUploadForm.colors || '',
        parties: partiesList,
        party: partiesList[0] || '',
        imageUrl: catalogUploadForm.imageUrl || '',
        imageUrl2: catalogUploadForm.imageUrl2 || '',
        notes: catalogUploadForm.notes || '',
        status: 'Active',
        department: 'digital_print',
        sampleTaskId: catalogUploadModalTask._id,
      };

      const createdDesign = await api.createDesign(payload);

      // Update the sample task: mark approved and record catalog link
      await api.updateDesignerTask(catalogUploadModalTask._id, {
        isCatalogUploaded: true,
        catalogDesignId: createdDesign?._id || '',
        status: 'Approved',
        finalDesignStatus: 'Approved',
      });

      triggerPushNotification('Published to Design Catalog', `Design "${payload.designName}" is now active in Design Catalog!`, 'success');
      triggerGlobalDataRefresh('catalog');
      window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'catalog', designName: payload.designName } }));
      setCatalogUploadModalTask(null);
      loadData(true);
    } catch (err) {
      console.error('Failed to upload design to catalog:', err);
      alert('Failed to upload to Design Catalog: ' + (err.message || 'Unknown error'));
    } finally {
      setUploadingToCatalog(false);
    }
  };

  const handleDeleteTask = async (task) => {
    const confirmed = await triggerEliteConfirm({
      title: 'Delete Design Task',
      message: `Are you sure you want to delete design task "${task.taskNo} - ${task.designName}"? This action cannot be undone.`,
      confirmText: 'Delete Task',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!confirmed) {
      return;
    }
    try {
      await api.deleteDesignerTask(task._id);
      triggerPushNotification('Task Deleted', `Design task ${task.taskNo} removed.`, 'warning');
      loadData(true);
    } catch (err) {
      alert('Failed to delete task: ' + err.message);
    }
  };

  const processSampleFile = async (file) => {
    if (!file) return;
    if (isTiffFile(file)) {
      alert('TIFF files (.tif, .tiff) are not allowed. Please upload JPG, PNG, WEBP, or standard image formats.');
      return;
    }
    setUploadingSampleImage(true);
    try {
      const options = {
        maxSizeMB: 1.5,
        maxWidthOrHeight: 2048,
        useWebWorker: true,
      };
      const compressedFile = await imageCompression(file, options);
      const res = await api.uploadDesignerImage(compressedFile, 'sample_reference');
      if (res && res.url) {
        setTaskFormData(prev => ({ ...prev, sampleImage: res.url }));
        triggerPushNotification('Sample Reference Uploaded', 'Stored securely on Cloudflare R2', 'success');
      }
    } catch (err) {
      console.error('Sample image upload failed:', err);
      alert('Failed to upload image to R2: ' + err.message);
    } finally {
      setUploadingSampleImage(false);
    }
  };

  const handleSampleImageUpload = async (e) => {
    const file = e.target.files?.[0];
    if (file) await processSampleFile(file);
  };

  const handleSubmitTask = async (e) => {
    e.preventDefault();
    const finalDesignName = (taskFormData.designName && taskFormData.designName.trim())
      ? taskFormData.designName.trim()
      : (editingId ? '' : getNextSampleDesignNumber(tasks));

    if (!finalDesignName) {
      alert('Design Name is required.');
      return;
    }

    const isDuplicate = tasks.some(t => 
      String(t.designName || '').trim().toLowerCase() === finalDesignName.toLowerCase() &&
      (!editingId || String(t._id || t.id) !== String(editingId))
    );
    if (isDuplicate) {
      alert(`A design task with name "${finalDesignName}" already exists! Design name must be unique.`);
      return;
    }

    const fabricsList = taskFormData.fabrics || [];
    const designersList = taskFormData.designers || [];
    const colourMatchesList = taskFormData.colourMatches || [];
    const partiesList = taskFormData.parties || [];

    const submissionPayload = {
      ...taskFormData,
      designName: finalDesignName,
      category: taskFormData.category || '',
      colors: taskFormData.colors || '',
      fabrics: fabricsList,
      fabricName: fabricsList.join(', '),
      designers: designersList,
      designerName: designersList.join(', '),
      colourMatches: colourMatchesList,
      colourMatching: colourMatchesList.join(', '),
      parties: partiesList,
      party: partiesList[0] || taskFormData.party || ''
    };

    setSavingTask(true);
    try {
      if (editingId) {
        await api.updateDesignerTask(editingId, submissionPayload);
        triggerPushNotification('Design Task Updated', `Design "${finalDesignName}" updated.`, 'success');
      } else {
        const createRes = await api.createDesignerTask({
          ...submissionPayload,
          autoBumpSm: true,
        });
        const savedCode = createRes?.data?.designName || finalDesignName;
        const msg = createRes?.bumpedFrom
          ? `Assigned next unique code "${savedCode}" (${createRes.bumpedFrom} was already taken).`
          : `New design task "${savedCode}" registered.`;
        triggerPushNotification('Design Task Created', msg, 'success');
      }
      setShowCreateModal(false);
      loadData(true);
    } catch (err) {
      console.error('Failed to save task:', err);
      alert('Error saving task: ' + err.message);
    } finally {
      setSavingTask(false);
    }
  };

  // Open the Status & Image Modal
  const handleOpenStatusModal = (task, category, statusType, statusValue = '') => {
    setActiveModalData({
      task,
      category,
      statusType,
      currentStatus:
        category === 'drow_design'
          ? task.drowDesignStatus
          : category === 'colour_matching'
          ? task.colourMatchingStatus
          : (category === 'stage_3' || category === 'stage3')
          ? task.stage3Status
          : task.finalDesignStatus,
      newStatus: statusValue,
    });
    setSelectedFiles([]);
    setFilePreviews([]);
    setUploadNote('');
    setUploadLink('');
    setUploadProgress(0);
  };

  // Handle multi-file selection
  const handleFileChange = (e) => {
    const rawFiles = Array.from(e.target.files || []);
    if (!rawFiles.length) return;
    const files = rawFiles.filter(f => !isTiffFile(f));
    const skipped = rawFiles.length - files.length;
    if (skipped > 0) {
      alert(`TIFF files (.tif/.tiff) are not allowed. ${skipped} file(s) skipped. Please upload JPG, PNG, WEBP, or standard image formats.`);
    }
    if (!files.length) return;

    setSelectedFiles((prev) => [...prev, ...files]);

    // Generate local previews
    files.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setFilePreviews((prev) => [...prev, { name: file.name, size: file.size, previewUrl: reader.result }]);
      };
      reader.readAsDataURL(file);
    });
  };

  const handleRemoveSelectedFile = (index) => {
    setSelectedFiles((prev) => prev.filter((_, i) => i !== index));
    setFilePreviews((prev) => prev.filter((_, i) => i !== index));
  };

  // Close status dropdown when clicking outside
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (!e.target.closest('.status-dropdown-container')) {
        setOpenStatusDropdownId(null);
      }
    };
    if (openStatusDropdownId) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [openStatusDropdownId]);

  // Directly update task status without opening form modal
  const handleDirectStatusChange = async (task, opt) => {
    setOpenStatusDropdownId(null);
    if (!task?._id || !opt) return;
    setUpdatingStatusId(task._id);
    try {
      const payload = {
        category: opt.category,
        statusType: opt.statusType,
        statusValue: opt.value,
        stage: opt.value,
        images: [],
        note: `Status updated to ${opt.value}`,
        outputLink: '',
      };
      const res = await api.updateDesignerTaskStage(task._id, payload);
      if (res?.requiresApproval) {
        triggerPushNotification(
          '⏳ Pending Admin Approval',
          res.message || `${task.designName}: Status update submitted for admin approval.`,
          'info'
        );
        loadData(true);
        return;
      }
      const isApprovedAction = opt.category === 'final_design' && String(opt.value || '').toUpperCase().startsWith('APPROVED');
      const updatedTask = res?.data && res.data._id ? res.data : null;
      if (isApprovedAction && (res?.catalogSynced || updatedTask?.isCatalogUploaded)) {
        triggerPushNotification(
          'Approved & Added to Design Catalog',
          `${task.designName} is approved and synced to Design Catalogue!`,
          'success'
        );
        triggerGlobalDataRefresh('catalog');
        window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'catalog', designName: task.designName } }));
      } else {
        triggerPushNotification(
          '🎨 Status Updated',
          `${task.designName}: Status updated to "${opt.value}"`,
          'success'
        );
      }
      // Optimistically update local task state to reflect immediately
      setTasks(prev => prev.map(t => {
        if (t._id !== task._id) return t;
        if (updatedTask) return updatedTask;
        const updated = { ...t };
        if (opt.category === 'drow_design') {
          updated.drowDesignStatus = opt.value;
          if (opt.value === 'Start Design' || opt.value === 'START WORKING') {
            updated.colourMatchingStatus = '';
          }
          if (updated.stage3Status === 'Hold') updated.stage3Status = '';
          if (String(updated.finalDesignStatus || '').toLowerCase().startsWith('reject') || String(updated.finalDesignStatus || '').toLowerCase().startsWith('approved')) {
            updated.finalDesignStatus = '';
          }
          updated.status = 'In Progress';
        } else if (opt.category === 'colour_matching') {
          updated.colourMatchingStatus = opt.value;
          if (updated.stage3Status === 'Hold') updated.stage3Status = '';
          if (String(updated.finalDesignStatus || '').toLowerCase().startsWith('reject') || String(updated.finalDesignStatus || '').toLowerCase().startsWith('approved')) {
            updated.finalDesignStatus = '';
          }
          updated.status = 'Colour Matching';
        } else if (opt.category === 'stage_3') {
          if (String(opt.value || '').toLowerCase() === 'continue') {
            updated.stage3Status = '';
            updated.status = updated.colourMatchingStatus ? 'Colour Matching' : updated.drowDesignStatus ? 'In Progress' : 'New';
          } else {
            updated.stage3Status = opt.value;
          }
        } else if (opt.category === 'final_design') {
          updated.finalDesignStatus = opt.value;
          if (isApprovedAction) {
            if (updated.stage3Status === 'Hold') updated.stage3Status = '';
            updated.status = 'Approved';
          } else if (String(opt.value || '').toLowerCase().startsWith('reject')) {
            updated.status = 'Revision Requested';
          }
        }
        return updated;
      }));
      loadData(true);
    } catch (err) {
      alert('Failed to update status: ' + err.message);
    } finally {
      setUpdatingStatusId(null);
    }
  };

  // Upload multiple images directly from table row
  const handleTableMultipleImageUpload = async (task, fileList) => {
    if (!fileList || fileList.length === 0) return;
    const allFiles = Array.from(fileList);
    const files = allFiles.filter(f => !isTiffFile(f));
    const tiffCount = allFiles.length - files.length;
    if (tiffCount > 0) {
      alert(`TIFF files (.tif/.tiff) are not allowed. ${tiffCount} file(s) skipped. Please upload JPG, PNG, WEBP, or standard image formats.`);
    }
    if (files.length === 0) return;
    setUploadingRowId(task._id);
    setUploadRowProgress(10);

    try {
      const uploadedUrls = [];
      for (let i = 0; i < files.length; i++) {
        const file = files[i];
        let fileToUpload = file;
        if (file.type.startsWith('image/')) {
          try {
            const options = { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true };
            fileToUpload = await imageCompression(file, options);
          } catch (compErr) {
            console.warn('Image compression skipped for', file.name, compErr);
          }
        }
        const res = await api.uploadImage(fileToUpload, 'designs/outputs');
        if (res && res.url) {
          uploadedUrls.push(res.url);
        }
        setUploadRowProgress(Math.round(((i + 1) / files.length) * 85));
      }

      if (uploadedUrls.length > 0) {
        const currentOutputImages = Array.isArray(task.outputImages) ? task.outputImages : [];
        const updatedImages = Array.from(new Set([...currentOutputImages, ...uploadedUrls]));

        await api.updateDesignerTask(task._id, {
          newOutputImages: uploadedUrls,
          outputImages: updatedImages,
          outputImage: updatedImages[0] || '',
        });

        // Also update local task state immediately for instant feedback
        setTasks((prev) =>
          prev.map((t) =>
            t._id === task._id
              ? {
                  ...t,
                  outputImages: updatedImages,
                  outputImage: updatedImages[0] || t.outputImage,
                }
              : t
          )
        );

        triggerPushNotification(
          '📷 Images Uploaded',
          `${task.designName}: ${uploadedUrls.length} image(s) uploaded successfully`,
          'success'
        );
        loadData(true);
      }
    } catch (err) {
      console.error('Failed to upload images:', err);
      alert('Failed to upload image(s): ' + (err.message || 'Network error'));
    } finally {
      setUploadingRowId(null);
      setUploadRowProgress(0);
    }
  };

  // Save comment/note for task directly with author, attached images, and multiple history support
  const handleSaveComment = async (taskId, textToSave = null, imageFilesOrUrls = null) => {
    if (!taskId) return;
    const text = (textToSave !== null ? textToSave : commentDraft).trim();
    const imgsToProcess = imageFilesOrUrls !== null ? imageFilesOrUrls : commentDraftImages;
    if (!text && (!imgsToProcess || imgsToProcess.length === 0)) {
      setEditingCommentTaskId(null);
      setCommentDraft('');
      setCommentDraftImages([]);
      return;
    }
    setSavingCommentId(taskId);
    try {
      const authorName = currentUser?.name || currentUser?.username || 'User';
      const authorRole = currentUser?.role || 'Designer';
      const authorId = currentUser?._id || currentUser?.id || '';

      // Upload any new image files to Cloudflare R2
      const uploadedUrls = [];
      if (Array.isArray(imgsToProcess) && imgsToProcess.length > 0) {
        for (const item of imgsToProcess) {
          const file = item?.file || (item instanceof File ? item : null);
          if (file) {
            if (isTiffFile(file)) {
              alert('TIFF files (.tif/.tiff) are not allowed. Please upload JPG, PNG, WEBP, or standard image formats.');
              continue;
            }
            let fileToUpload = file;
            if (file.type && file.type.startsWith('image/')) {
              try {
                fileToUpload = await imageCompression(file, { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true });
              } catch (e) {
                console.warn('Compression skipped', e);
              }
            }
            const res = await api.uploadImage(fileToUpload, 'designs/outputs');
            if (res && res.url) {
              uploadedUrls.push(res.url);
            }
          } else if (typeof item === 'string' && item.startsWith('http')) {
            if (!isTiffFile(item)) uploadedUrls.push(item);
          } else if (item?.previewUrl && typeof item.previewUrl === 'string' && item.previewUrl.startsWith('http')) {
            if (!isTiffFile(item.previewUrl)) uploadedUrls.push(item.previewUrl);
          }
        }
      }

      const res = await api.addDesignerTaskComment(taskId, {
        text: text || (uploadedUrls.length > 0 ? `${uploadedUrls.length} image(s) uploaded` : 'Comment'),
        authorName,
        authorRole,
        authorId,
        images: uploadedUrls,
      });

      const updatedTask = res?.data;
      if (updatedTask) {
        setTasks((prev) =>
          prev.map((t) => (t._id === taskId ? updatedTask : t))
        );
        if (commentModalTask && commentModalTask._id === taskId) {
          setCommentModalTask(updatedTask);
        }
        if (historyTask && historyTask._id === taskId) {
          setHistoryTask(updatedTask);
        }
      } else {
        // Optimistic local update
        const newC = {
          text: text || `${uploadedUrls.length} image(s) uploaded`,
          authorName,
          authorRole,
          authorId,
          images: uploadedUrls,
          createdAt: new Date(),
        };
        setTasks((prev) =>
          prev.map((t) =>
            t._id === taskId
              ? {
                  ...t,
                  notes: text || t.notes,
                  outputImages: Array.from(new Set([...(t.outputImages || []), ...uploadedUrls])),
                  outputImage: uploadedUrls[0] || t.outputImage,
                  comments: [...(t.comments || []), newC],
                  stageHistory: [
                    ...(t.stageHistory || []),
                    {
                      category: 'comment',
                      statusType: 'Comment',
                      stage: 'Comment Added',
                      updatedBy: authorId,
                      updatedByName: authorName,
                      updatedAt: new Date(),
                      note: text || `${uploadedUrls.length} image(s) uploaded`,
                      images: uploadedUrls,
                    },
                  ],
                }
              : t
          )
        );
      }
      setEditingCommentTaskId(null);
      setCommentDraft('');
      setCommentDraftImages([]);
      setModalCommentDraft('');
      setModalCommentImages([]);
      triggerPushNotification('💬 Comment Added', `Comment recorded by ${authorName}`, 'success');
      loadData(true);
    } catch (err) {
      console.error('Failed to save comment:', err);
      alert('Failed to save comment: ' + (err.message || 'Error'));
    } finally {
      setSavingCommentId(null);
    }
  };

  // Extract image files from clipboard event (supports screenshot pastes, copied image files, browser copy)
  const extractClipboardImages = (e) => {
    const clipboardData = e.clipboardData || window.clipboardData;
    if (!clipboardData) return [];

    const items = clipboardData.items || [];
    const imageFiles = [];

    for (let i = 0; i < items.length; i++) {
      const item = items[i];
      if (item.type && item.type.startsWith('image/')) {
        const blob = item.getAsFile();
        if (blob) {
          const ext = blob.type.split('/')[1] || 'png';
          const file = new File(
            [blob],
            `pasted_image_${Date.now()}_${i + 1}.${ext}`,
            { type: blob.type }
          );
          imageFiles.push(file);
        }
      }
    }

    if (imageFiles.length === 0 && clipboardData.files && clipboardData.files.length > 0) {
      for (let i = 0; i < clipboardData.files.length; i++) {
        const f = clipboardData.files[i];
        if (f.type && f.type.startsWith('image/')) {
          imageFiles.push(f);
        }
      }
    }

    return imageFiles;
  };

  // Add files to multi-upload modal queue with local previews
  const addMultiUploadFiles = (incomingFiles) => {
    const rawFiles = Array.from(incomingFiles || []);
    const valid = rawFiles.filter(
      (f) => f && f.type && f.type.startsWith('image/') && !isTiffFile(f)
    );
    const skippedTiff = rawFiles.filter(f => isTiffFile(f)).length;
    if (skippedTiff > 0) {
      alert(`TIFF files (.tif/.tiff) are not allowed. ${skippedTiff} file(s) skipped. Please upload JPG, PNG, WEBP, or standard image formats.`);
    }
    if (!valid.length) return;

    setMultiUploadFiles((prev) => [...prev, ...valid]);
    valid.forEach((file) => {
      const reader = new FileReader();
      reader.onloadend = () => {
        setMultiUploadPreviews((prev) => [
          ...prev,
          { name: file.name, size: file.size, previewUrl: reader.result },
        ]);
      };
      reader.readAsDataURL(file);
    });
  };

  // Remove individual queued file in multi-upload modal
  const handleRemoveQueuedMultiFile = (idx) => {
    setMultiUploadFiles((prev) => prev.filter((_, i) => i !== idx));
    setMultiUploadPreviews((prev) => prev.filter((_, i) => i !== idx));
  };

  // Execute upload of queued multiple images from modal
  const handleExecuteModalUpload = async () => {
    if (!multipleUploadModalTask || multiUploadFiles.length === 0) return;
    setMultiUploadLoading(true);
    setMultiUploadProgress(10);

    try {
      const uploadedUrls = [];
      for (let i = 0; i < multiUploadFiles.length; i++) {
        const file = multiUploadFiles[i];
        let fileToUpload = file;
        try {
          const options = { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true };
          fileToUpload = await imageCompression(file, options);
        } catch (compErr) {
          console.warn('Image compression skipped for', file.name, compErr);
        }
        const res = await api.uploadImage(fileToUpload, 'designs/outputs');
        if (res && res.url) {
          uploadedUrls.push(res.url);
        }
        setMultiUploadProgress(Math.round(((i + 1) / multiUploadFiles.length) * 85));
      }

      if (uploadedUrls.length > 0) {
        const currentOutputImages = Array.isArray(multipleUploadModalTask.outputImages)
          ? multipleUploadModalTask.outputImages
          : [];
        const updatedImages = Array.from(new Set([...currentOutputImages, ...uploadedUrls]));

        await api.updateDesignerTask(multipleUploadModalTask._id, {
          newOutputImages: uploadedUrls,
          outputImages: updatedImages,
          outputImage: updatedImages[0] || '',
        });

        setTasks((prev) =>
          prev.map((t) =>
            t._id === multipleUploadModalTask._id
              ? {
                  ...t,
                  outputImages: updatedImages,
                  outputImage: updatedImages[0] || t.outputImage,
                }
              : t
          )
        );

        triggerPushNotification(
          '📷 Images Uploaded',
          `${multipleUploadModalTask.designName}: ${uploadedUrls.length} image(s) uploaded successfully!`,
          'success'
        );
        loadData(true);
        setMultipleUploadModalTask(null);
        setMultiUploadFiles([]);
        setMultiUploadPreviews([]);
      }
    } catch (err) {
      console.error('Failed to upload modal images:', err);
      alert('Failed to upload image(s): ' + (err.message || 'Network error'));
    } finally {
      setMultiUploadLoading(false);
      setMultiUploadProgress(0);
    }
  };

  // Global window paste handler: captures clipboard images across modals & table rows
  useEffect(() => {
    const handleGlobalPaste = (e) => {
      const activeTag = document.activeElement?.tagName?.toLowerCase();
      if (activeTag === 'input' || activeTag === 'textarea') return;

      const pastedFiles = extractClipboardImages(e);
      if (!pastedFiles || pastedFiles.length === 0) return;

      // 1. Multiple Upload Modal is currently open
      if (multipleUploadModalTask) {
        e.preventDefault();
        addMultiUploadFiles(pastedFiles);
        triggerPushNotification('Image Pasted 📋', `Added ${pastedFiles.length} image(s) from clipboard`, 'info');
        return;
      }

      // 2. Stage status update modal (activeModalData) is open
      if (activeModalData) {
        e.preventDefault();
        setSelectedFiles((prev) => [...prev, ...pastedFiles]);
        pastedFiles.forEach((file) => {
          const reader = new FileReader();
          reader.onloadend = () => {
            setFilePreviews((prev) => [...prev, { name: file.name, size: file.size, previewUrl: reader.result }]);
          };
          reader.readAsDataURL(file);
        });
        triggerPushNotification('Image Pasted 📋', `Added ${pastedFiles.length} image(s) from clipboard`, 'info');
        return;
      }

      // 3. Create / Edit Task Modal is open
      if (showCreateModal && pastedFiles[0]) {
        e.preventDefault();
        processSampleFile(pastedFiles[0]);
        triggerPushNotification('Sample Pasted 📋', 'Set pasted image as sample reference', 'info');
        return;
      }

      // 4. Mouse is hovering over a table row
      if (hoveredTaskId) {
        const targetTask = tasks.find((t) => t._id === hoveredTaskId);
        if (targetTask) {
          e.preventDefault();
          setMultipleUploadModalTask(targetTask);
          setMultiUploadFiles(pastedFiles);
          pastedFiles.forEach((file) => {
            const reader = new FileReader();
            reader.onloadend = () => {
              setMultiUploadPreviews((prev) => [
                ...prev,
                { name: file.name, size: file.size, previewUrl: reader.result },
              ]);
            };
            reader.readAsDataURL(file);
          });
          triggerPushNotification('Image Pasted 📋', `Pasted ${pastedFiles.length} image(s) for ${targetTask.designName}`, 'info');
          return;
        }
      }
    };

    window.addEventListener('paste', handleGlobalPaste);
    return () => window.removeEventListener('paste', handleGlobalPaste);
  }, [multipleUploadModalTask, activeModalData, showCreateModal, hoveredTaskId, tasks]);

  const getTaskCurrentStatusBadge = (task) => {
    if (task.finalDesignStatus === 'Approved' || task.finalDesignStatus === 'APPROVED SAMPLE' || task.status === 'Approved') {
      return { label: 'Approved', icon: Check, color: '#16a34a', bg: '#f0fdf4', border: '#86efac' };
    }
    if (String(task.finalDesignStatus || '').toLowerCase().startsWith('reject')) {
      return { label: 'Rejected', icon: X, color: '#dc2626', bg: '#fef2f2', border: '#fca5a5' };
    }
    if (task.stage3Status === 'Hold') {
      return { label: 'On Hold', icon: Pause, color: '#ea580c', bg: '#fff7ed', border: '#fdba74' };
    }
    if (task.colourMatchingStatus) {
      return { label: `Colour Match: ${task.colourMatchingStatus}`, icon: Palette, color: '#db2777', bg: '#fdf2f8', border: '#f472b6' };
    }
    if (task.drowDesignStatus) {
      return { label: `Draw: ${task.drowDesignStatus}`, icon: Play, color: '#0284c7', bg: '#f0f9ff', border: '#38bdf8' };
    }
    if (task.stage3Status === 'Continue') {
      return { label: 'Continuing', icon: Play, color: '#0284c7', bg: '#eff6ff', border: '#bfdbfe' };
    }
    return { label: task.status || 'New / In Queue', icon: Clock, color: '#475569', bg: '#f8fafc', border: '#cbd5e1' };
  };

  const formatDurationText = (ms) => {
    if (!ms || ms <= 0) return '< 1m';
    const totalMinutes = Math.floor(ms / (1000 * 60));
    const days = Math.floor(totalMinutes / (60 * 24));
    const hours = Math.floor((totalMinutes % (60 * 24)) / 60);
    const mins = totalMinutes % 60;

    if (days > 0) {
      return hours > 0 ? `${days}d ${hours}h` : `${days}d`;
    }
    if (hours > 0) {
      return mins > 0 ? `${hours}h ${mins}m` : `${hours}h`;
    }
    return `${mins || 1}m`;
  };

  const getTaskStatusTimeInfo = (task) => {
    const now = new Date();
    const createdAt = task.createdAt ? new Date(task.createdAt) : null;
    const history = Array.isArray(task.stageHistory) ? task.stageHistory : [];

    // Filter stage updates (exclude pure comments and image-only logs without a stage change)
    const stageEntries = history
      .filter((h) => h.category !== 'comment' && h.statusType !== 'Comment' && h.stage !== 'Comment Added')
      .slice()
      .sort((a, b) => new Date(a.updatedAt || 0) - new Date(b.updatedAt || 0));

    // Build chronological segments: each entry starts a stage and runs until the next transition (or now)
    const segments = [];
    if (createdAt) {
      const firstEntry = stageEntries[0];
      const firstIsInitialNew =
        firstEntry &&
        String(firstEntry.stage || '').trim().toLowerCase() === 'new' &&
        Math.abs(new Date(firstEntry.updatedAt || createdAt) - createdAt) < 120000;

      if (!firstEntry || !firstIsInitialNew) {
        segments.push({
          stageName: 'New',
          fullLabel: 'New',
          startTime: createdAt,
          updatedByName: task.createdByName || '',
        });
      }
    }

    for (const entry of stageEntries) {
      const entryTime = entry.updatedAt ? new Date(entry.updatedAt) : (createdAt || now);
      segments.push({
        stageName: entry.stage || 'Stage',
        fullLabel: `${entry.statusType ? `${entry.statusType}: ` : ''}${entry.stage || 'Stage'}`,
        startTime: entryTime,
        updatedByName: entry.updatedByName || '',
      });
    }

    const currentBadge = getTaskCurrentStatusBadge(task);
    const lastSeg = segments[segments.length - 1];
    const currentStageStart = lastSeg ? lastSeg.startTime : createdAt;
    const currentDurationMs = currentStageStart ? Math.max(0, now - currentStageStart) : 0;
    const currentDurationStr = formatDurationText(currentDurationMs);

    const totalDurationMs = createdAt ? Math.max(0, now - createdAt) : 0;
    const totalDurationStr = formatDurationText(totalDurationMs);

    const stageBreakdown = segments.map((seg, i) => {
      const isCurrent = i === segments.length - 1;
      const endTime = isCurrent ? now : segments[i + 1].startTime;
      const durMs = Math.max(0, endTime - seg.startTime);
      const displayName = isCurrent ? currentBadge.label : seg.stageName;
      return {
        stageName: displayName,
        fullLabel: isCurrent ? currentBadge.label : seg.fullLabel,
        durationMs: durMs,
        durationStr: formatDurationText(durMs),
        isCurrent,
        updatedByName: seg.updatedByName,
      };
    });

    // Last stage updater for accountability badge
    const lastStageActor = stageEntries.length > 0
      ? (stageEntries[stageEntries.length - 1].updatedByName || '')
      : (task.createdByName || '');

    return {
      currentDurationStr,
      totalDurationStr,
      currentDurationMs,
      totalDurationMs,
      lastUpdatedBy: String(lastStageActor || '').trim(),
      stageBreakdown,
    };
  };

  // Next natural 1-click stage progression for active tasks
  const getTaskNextQuickAction = (task) => {
    const isApproved = task.finalDesignStatus === 'Approved' || task.finalDesignStatus === 'APPROVED SAMPLE' || task.status === 'Approved';
    const isRejected = String(task.finalDesignStatus || '').toLowerCase().startsWith('reject');
    if (isApproved || isRejected) return null;

    if (task.stage3Status === 'Hold') {
      return {
        category: 'stage_3',
        statusType: 'STAGE 3 STATUS',
        value: 'Continue',
        label: 'Resume',
        color: '#0284c7',
        bg: '#eff6ff',
        border: '#93c5fd',
      };
    }
    if (!task.drowDesignStatus && !task.colourMatchingStatus) {
      return {
        category: 'drow_design',
        statusType: 'DROW DESIGN STATUS',
        value: 'Start Design',
        label: 'Start Design',
        color: '#0369a1',
        bg: '#eff6ff',
        border: '#93c5fd',
      };
    }
    if (task.drowDesignStatus && !task.colourMatchingStatus) {
      return {
        category: 'colour_matching',
        statusType: 'COLOUR MATCHING STATUS',
        value: 'Start Design',
        label: 'Colour Match',
        color: '#be185d',
        bg: '#fdf2f8',
        border: '#f9a8d4',
      };
    }
    return {
      category: 'final_design',
      statusType: 'FINAL DESIGN STATUS',
      value: 'Approved',
      label: 'Approve -> Catalog',
      color: '#15803d',
      bg: '#f0fdf4',
      border: '#86efac',
    };
  };

  const getStatusDropdownOptions = (task) => [
    {
      id: 'drow_design',
      category: 'drow_design',
      statusType: 'DROW DESIGN STATUS',
      value: 'Start Design',
      label: '1. Start Design (Draw)',
      icon: Play,
      color: '#0284c7',
      bg: '#eff6ff',
      border: '#bfdbfe',
      isActive: (task.drowDesignStatus === 'Start Design' || task.drowDesignStatus === 'START WORKING') && !task.colourMatchingStatus && task.stage3Status !== 'Hold' && !task.finalDesignStatus
    },
    {
      id: 'drow_final',
      category: 'drow_design',
      statusType: 'DROW DESIGN STATUS',
      value: 'Final Sample',
      label: '1b. Draw Final Sample',
      icon: FileCheck,
      color: '#4f46e5',
      bg: '#eef2ff',
      border: '#c7d2fe',
      isActive: (task.drowDesignStatus === 'Final Sample' || task.drowDesignStatus === 'FINAL SAMPLE') && !task.colourMatchingStatus && task.stage3Status !== 'Hold' && !task.finalDesignStatus
    },
    {
      id: 'colour_matching',
      category: 'colour_matching',
      statusType: 'COLOUR MATCHING STATUS',
      value: 'Start Design',
      label: '2. Start Colour Match',
      icon: Palette,
      color: '#db2777',
      bg: '#fdf2f8',
      border: '#fbcfe8',
      isActive: (task.colourMatchingStatus === 'Start Design' || task.colourMatchingStatus === 'COLOUR PANTON') && task.stage3Status !== 'Hold' && !task.finalDesignStatus
    },
    {
      id: 'colour_matching_final',
      category: 'colour_matching',
      statusType: 'COLOUR MATCHING STATUS',
      value: 'Final Sample',
      label: '2b. Colour Match Final',
      icon: FileCheck,
      color: '#be185d',
      bg: '#fdf2f8',
      border: '#f9a8d4',
      isActive: (task.colourMatchingStatus === 'Final Sample' || task.colourMatchingStatus === 'FINAL SAMPLE') && task.stage3Status !== 'Hold' && !task.finalDesignStatus
    },
    {
      id: 'stage_3',
      category: 'stage_3',
      statusType: 'STAGE 3 STATUS',
      value: task.stage3Status === 'Hold' ? 'Continue' : 'Hold',
      label: task.stage3Status === 'Hold' ? '3. Continue (Resume)' : '3. Hold Task',
      icon: task.stage3Status === 'Hold' ? Play : Pause,
      color: '#ea580c',
      bg: '#fff7ed',
      border: '#ffedd5',
      isActive: task.stage3Status === 'Hold'
    },
    {
      id: 'final_approved',
      category: 'final_design',
      statusType: 'FINAL DESIGN STATUS',
      value: 'Approved',
      label: '4. Approved',
      icon: Check,
      color: '#16a34a',
      bg: '#f0fdf4',
      border: '#bbf7d0',
      isActive: task.finalDesignStatus === 'Approved' || task.finalDesignStatus === 'APPROVED SAMPLE' || task.status === 'Approved'
    },
    {
      id: 'final_reject',
      category: 'final_design',
      statusType: 'FINAL DESIGN STATUS',
      value: 'Reject',
      label: '5. Reject',
      icon: X,
      color: '#dc2626',
      bg: '#fef2f2',
      border: '#fecaca',
      isActive: String(task.finalDesignStatus || '').toLowerCase().startsWith('reject')
    }
  ];

  // Submit Status Change & Upload Images to Cloudflare R2
  const handleSubmitStatusUpdate = async (e) => {
    e.preventDefault();
    if (!activeModalData) return;

    const { task, category, statusType, newStatus } = activeModalData;
    const targetStatus = newStatus || (
      category === 'drow_design'
        ? task.drowDesignStatus
        : category === 'colour_matching'
        ? task.colourMatchingStatus
        : (category === 'stage_3' || category === 'stage3')
        ? task.stage3Status
        : task.finalDesignStatus
    );

    if (!targetStatus && selectedFiles.length === 0) {
      alert('Please select a status or at least one image to upload.');
      return;
    }

    setUploading(true);
    setUploadProgress(5);

    try {
      const uploadedUrls = [];

      // Sequentially compress and upload each file to Cloudflare R2
      for (let i = 0; i < selectedFiles.length; i++) {
        const file = selectedFiles[i];
        let fileToUpload = file;

        // Compress images
        if (file.type.startsWith('image/')) {
          try {
            const options = { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true };
            fileToUpload = await imageCompression(file, options);
          } catch (compErr) {
            console.warn('Image compression skipped for', file.name, compErr);
          }
        }

        const folder = `designs/${category}`;
        const res = await api.uploadImage(fileToUpload, folder);
        if (res && res.url) {
          uploadedUrls.push(res.url);
        }
        setUploadProgress(Math.round(((i + 1) / selectedFiles.length) * 85));
      }

      // Update task stage in MongoDB
      const payload = {
        category,
        statusType,
        statusValue: targetStatus,
        stage: targetStatus,
        images: uploadedUrls,
        note: uploadNote.trim(),
        outputLink: uploadLink.trim(),
      };

      const modalRes = await api.updateDesignerTaskStage(task._id, payload);
      setUploadProgress(100);

      if (modalRes?.requiresApproval) {
        triggerPushNotification(
          '⏳ Pending Admin Approval',
          modalRes.message || `${task.taskNo}: Stage update submitted for admin review.`,
          'info'
        );
      } else if (modalRes?.catalogSynced || modalRes?.data?.isCatalogUploaded) {
        triggerPushNotification(
          'Approved & Added to Design Catalog',
          `${task.taskNo} (${task.designName}) approved and synced to Design Catalogue!`,
          'success'
        );
        triggerGlobalDataRefresh('catalog');
        window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: { source: 'catalog', designName: task.designName } }));
      } else {
        triggerPushNotification(
          '🎨 Status Updated',
          `${task.taskNo}: ${statusType} set to "${targetStatus || 'Image Upload'}" with ${uploadedUrls.length} image(s) stored in R2.`,
          'success'
        );
      }

      setActiveModalData(null);
      loadData(true);
    } catch (err) {
      console.error('Failed to update designer status:', err);
      alert('Failed to update status: ' + err.message);
    } finally {
      setUploading(false);
      setUploadProgress(0);
    }
  };

  // Helper for Opening Lightbox Gallery
  const handleOpenLightbox = (images = [], startIndex = 0, title = 'Sample Images') => {
    if (!images || images.length === 0) return;
    setLightboxImages({
      images,
      activeIndex: startIndex,
      title,
    });
  };

  // Helper to compute workflow stage states for each task
  const getTaskStageProgress = (task) => {
    const isFinalApproved = task.finalDesignStatus === 'Approved' || task.finalDesignStatus === 'APPROVED SAMPLE' || task.status === 'Approved';
    const isFinalRejected = String(task.finalDesignStatus || '').toLowerCase().startsWith('reject');

    let s1 = 'pending';
    if (task.drowDesignStatus === 'Final Sample' || task.drowDesignStatus === 'FINAL SAMPLE') s1 = 'done';
    else if (task.drowDesignStatus) s1 = 'active';

    let s2 = 'pending';
    if (task.colourMatchingStatus === 'Final Sample' || task.colourMatchingStatus === 'FINAL SAMPLE') s2 = 'done';
    else if (task.colourMatchingStatus) s2 = 'active';

    let s3 = 'pending';
    if (task.stage3Status === 'Continue') s3 = 'done';
    else if (task.stage3Status === 'Hold') s3 = 'hold';
    else if (task.stage3Status) s3 = 'active';

    let s4 = 'pending';
    if (isFinalApproved) s4 = 'approved';
    else if (isFinalRejected) s4 = 'rejected';
    else if (task.finalDesignStatus) s4 = 'active';

    return { s1, s2, s3, s4, isFinalApproved, isFinalRejected };
  };

  return (
    <div style={{ padding: embedded ? '0' : '1rem', maxWidth: embedded ? 'none' : '1600px', margin: '0 auto', color: '#0f172a', boxSizing: 'border-box' }}>
      {/* ─── TIER 1: HEADER (Only visible in standalone mode) ─────────── */}
      {!embedded && (
        <div className="glass-screen-header" style={{ marginBottom: '0.65rem' }}>
          <div className="glass-title-capsule">
            <div className="glass-title-icon" style={{ background: 'linear-gradient(135deg, #0284c7, #2563eb)' }}>
              <Palette size={16} color="#ffffff" />
            </div>
            <span className="glass-screen-title">Designer Screen</span>
            <EntityBrandBadge entityId="EDP" />
          </div>
        </div>
      )}

      {/* ─── PER-USER WORKLOAD & TASK TRACKER STRIP (Admin / View-All) ── */}
      {!isUserRestricted && userWorkloadSummary.length > 0 && (
        <div
          style={{
            display: 'flex',
            gap: '0.5rem',
            overflowX: 'auto',
            padding: '0.2rem 0.1rem 0.65rem',
            marginBottom: '0.35rem',
            alignItems: 'stretch',
          }}
        >
          <button
            type="button"
            onClick={() => setSelectedWorkloadUser('')}
            style={{
              flex: '0 0 auto',
              padding: '0.45rem 0.8rem',
              borderRadius: '10px',
              border: !selectedWorkloadUser ? '1.5px solid #38bdf8' : '1px solid rgba(255,255,255,0.14)',
              background: !selectedWorkloadUser ? 'rgba(14, 165, 233, 0.22)' : 'rgba(15, 23, 42, 0.55)',
              color: '#f8fafc',
              cursor: 'pointer',
              display: 'flex',
              flexDirection: 'column',
              justifyContent: 'center',
              alignItems: 'flex-start',
              minWidth: '92px',
            }}
          >
            <span style={{ fontSize: '0.72rem', fontWeight: 800, color: !selectedWorkloadUser ? '#7dd3fc' : '#cbd5e1' }}>ALL USERS</span>
            <span style={{ fontSize: '0.88rem', fontWeight: 900 }}>{tasks.length} Tasks</span>
          </button>

          {userWorkloadSummary.map((u) => {
            const isSelected = selectedWorkloadUser.toLowerCase() === u.name.toLowerCase();
            return (
              <button
                key={u.key}
                type="button"
                onClick={() => setSelectedWorkloadUser(isSelected ? '' : u.name)}
                style={{
                  flex: '0 0 auto',
                  padding: '0.45rem 0.75rem',
                  borderRadius: '10px',
                  border: isSelected ? '1.5px solid #60a5fa' : u.overdue > 0 ? '1px solid rgba(245, 158, 11, 0.45)' : '1px solid rgba(255,255,255,0.14)',
                  background: isSelected ? 'rgba(37, 99, 235, 0.28)' : 'rgba(15, 23, 42, 0.55)',
                  color: '#f8fafc',
                  cursor: 'pointer',
                  display: 'flex',
                  flexDirection: 'column',
                  gap: '0.2rem',
                  alignItems: 'flex-start',
                  minWidth: '132px',
                  textAlign: 'left',
                }}
                title={`Click to filter tasks assigned to ${u.name}`}
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', width: '100%', gap: '0.4rem' }}>
                  <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#f8fafc' }}>{u.name}</span>
                  <span
                    style={{
                      fontSize: '0.66rem',
                      fontWeight: 800,
                      padding: '1px 6px',
                      borderRadius: '999px',
                      background: u.overdue > 0 ? 'rgba(239, 68, 68, 0.22)' : u.pending > 0 ? 'rgba(245, 158, 11, 0.22)' : 'rgba(16, 185, 129, 0.22)',
                      color: u.overdue > 0 ? '#fca5a5' : u.pending > 0 ? '#fcd34d' : '#6ee7b7',
                    }}
                  >
                    {u.pending > 0 ? `${u.pending} Pending` : 'All Done'}
                  </span>
                </div>
                <div style={{ fontSize: '0.67rem', color: '#cbd5e1', display: 'flex', gap: '0.4rem', whiteSpace: 'nowrap' }}>
                  <span>Drow: <strong style={{ color: '#7dd3fc' }}>{u.drow}</strong></span>
                  <span>CM: <strong style={{ color: '#f9a8d4' }}>{u.cm}</strong></span>
                  <span>App: <strong style={{ color: '#6ee7b7' }}>{u.approved}</strong></span>
                </div>
              </button>
            );
          })}
        </div>
      )}

      {/* ─── TIER 2: STAGE NAVIGATION SUBTABS BAR ── */}
      <div className="glass-subtabs-bar" style={{ marginBottom: '1rem' }}>
        {[
          { id: 'DROW', label: `1. Drawing (${stageCounts.drow})` },
          { id: 'CM', label: `2. Colour Match (${stageCounts.cm})` },
          { id: 'STAGE_3', label: `3. Hold / Continue (${stageCounts.stage3})` },
          { id: 'APPROVED', label: `Approved (${stageCounts.approved})` },
          { id: 'REVISION', label: `Reject / Revisions (${stageCounts.revision})` },
          { id: 'ALL', label: `All Designs (${stageCounts.all})` },
        ].map((tab) => {
          const isActive = stageTab === tab.id;
          return (
            <button
              key={tab.id}
              type="button"
              onClick={() => setStageTab(tab.id)}
              className={`glass-subtab-btn ${isActive ? 'active' : ''}`}
            >
              <span>{tab.label}</span>
            </button>
          );
        })}
      </div>

      {/* ─── Search & Filters Toolbar (Tailored for Sample Design Screen) ── */}
      <div
        className="glass-panel"
        style={{
          padding: '0.85rem 1.15rem',
          marginBottom: '1rem',
          background: 'rgba(15, 23, 42, 0.65)',
          borderRadius: '12px',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          boxShadow: '0 4px 16px rgba(0, 0, 0, 0.25)',
        }}
      >
        <div style={{ display: 'flex', gap: '0.65rem', alignItems: 'center', flexWrap: 'wrap' }}>
          {/* Search Input */}
          <div style={{ position: 'relative', flex: '1 1 230px', minWidth: '200px' }}>
            <Search size={14} color="#94a3b8" style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)' }} />
            <input
              type="text"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder="Search design, task #, designer, fabric..."
              style={{
                width: '100%',
                padding: '0.45rem 0.75rem 0.45rem 2.1rem',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                fontSize: '0.82rem',
                background: '#f8fafc',
                color: '#0f172a',
                outline: 'none',
                boxSizing: 'border-box',
              }}
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                style={{ position: 'absolute', right: 8, top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={14} />
              </button>
            )}
          </div>

          {/* Date Range Picker */}
          <div style={{ flex: '0 0 auto' }}>
            <DateRangePicker
              datePreset={datePreset}
              setDatePreset={setDatePreset}
              customDateStart={customDateStart}
              setCustomDateStart={setCustomDateStart}
              customDateEnd={customDateEnd}
              setCustomDateEnd={setCustomDateEnd}
              theme="light"
            />
          </div>

          {/* User Restricted Badge (if non-admin) */}
          {isUserRestricted && (
            <div
              style={{
                padding: '0.45rem 0.75rem',
                borderRadius: '8px',
                border: '1.5px solid #bfdbfe',
                fontSize: '0.8rem',
                background: '#eff6ff',
                color: '#1d4ed8',
                fontWeight: 800,
                display: 'flex',
                alignItems: 'center',
                gap: '0.35rem',
              }}
              title="Locked to your assigned designs"
            >
              <User size={13} color="#2563eb" />
              <span>👤 {userAssignedName || 'My Designs'}</span>
            </div>
          )}

          {/* Unified Multi-Select Filter Popover */}
          <UnifiedFilterPopover
            filters={sampleDesignFilters}
            values={filterValues}
            onChange={handleFilterChange}
            onClear={handleClearAllFilters}
            triggerLabel="Filters"
            showChips={true}
          />

          {/* Quick Stage / Status Dropdown */}
          <div style={{ minWidth: '150px' }}>
            <select
              value={stageTab}
              onChange={(e) => setStageTab(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.75rem',
                fontSize: '0.82rem',
                borderRadius: '8px',
                border: stageTab !== 'DROW' ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                background: stageTab !== 'DROW' ? '#eff6ff' : '#ffffff',
                color: stageTab !== 'DROW' ? '#1d4ed8' : '#0f172a',
                fontWeight: stageTab !== 'DROW' ? 800 : 600,
                cursor: 'pointer',
                outline: 'none',
              }}
              title="Filter by Stage / Status"
            >
              <option value="DROW">🎨 1. Drawing ({stageCounts.drow})</option>
              <option value="CM">🌈 2. Colour Match ({stageCounts.cm})</option>
              <option value="STAGE_3">⏸️ 3. Hold / Continue ({stageCounts.stage3})</option>
              <option value="APPROVED">✅ 4. Approved ({stageCounts.approved})</option>
              <option value="REVISION">❌ 5. Reject / Revisions ({stageCounts.revision})</option>
              <option value="ALL">📋 Status: All Stages ({stageCounts.all})</option>
            </select>
          </div>

          {/* Sorting */}
          <div style={{ minWidth: '130px' }}>
            <select
              value={sortBy}
              onChange={(e) => setSortBy(e.target.value)}
              style={{
                width: '100%',
                padding: '0.45rem 0.7rem',
                fontSize: '0.82rem',
                borderRadius: '8px',
                border: '1px solid #cbd5e1',
                background: '#ffffff',
                color: '#0f172a',
                cursor: 'pointer',
                outline: 'none',
              }}
            >
              <option value="designName">Sort: Name</option>
              <option value="date">Sort: Date</option>
              <option value="priority">Sort: Priority</option>
            </select>
          </div>

          {/* Sort Order Toggle */}
          <button
            type="button"
            onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
            style={{
              padding: '0.45rem 0.65rem',
              fontSize: '0.8rem',
              fontWeight: 700,
              border: '1px solid #cbd5e1',
              borderRadius: '8px',
              background: '#f8fafc',
              color: '#475569',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              gap: '4px',
            }}
            title={sortOrder === 'asc' ? 'Ascending Order' : 'Descending Order'}
          >
            {sortOrder === 'asc' ? '▲ Asc' : '▼ Desc'}
          </button>

          {/* Reset Filters Button */}
          {(datePreset !== 'all' ||
            (!isDesignerRestricted && selectedDesigner !== 'All') ||
            selectedColourMatcher !== 'All' ||
            selectedFabric !== 'All' ||
            selectedPriority !== 'All' ||
            selectedMachine !== 'All' ||
            selectedCreatedBy !== 'All' ||
            stageTab !== 'DROW' ||
            selectedWorkloadUser ||
            searchQuery) && (
            <button
              type="button"
              onClick={() => {
                setDatePreset('all');
                if (!isDesignerRestricted) setSelectedDesigner('All');
                setSelectedColourMatcher('All');
                setSelectedFabric('All');
                setSelectedPriority('All');
                setSelectedMachine('All');
                setSelectedCreatedBy('All');
                setSelectedWorkloadUser('');
                setStageTab('DROW');
                setSearchQuery('');
              }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '0.3rem',
                padding: '0.45rem 0.75rem',
                background: 'rgba(239, 68, 68, 0.08)',
                border: '1px solid rgba(239, 68, 68, 0.25)',
                borderRadius: '8px',
                fontSize: '0.78rem',
                fontWeight: 700,
                color: '#dc2626',
                cursor: 'pointer',
                marginLeft: 'auto',
              }}
              title="Reset all filters"
            >
              <X size={13} />
              <span>Reset Filters</span>
            </button>
          )}
        </div>
      </div>

      {/* ─── Task Content: Cards Grid vs Table View ───────────────────────── */}
      {loading ? (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '1.25rem', margin: '0.5rem 0' }}>
          {/* Executive Pulse Banner */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '1.25rem 1.5rem',
              background: '#ffffff',
              borderRadius: '16px',
              border: '1px solid #e2e8f0',
              boxShadow: '0 4px 16px rgba(0,0,0,0.03)',
              flexWrap: 'wrap',
              gap: '1rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem' }}>
              <div style={{ position: 'relative', width: '48px', height: '48px', flexShrink: 0 }}>
                <div
                  style={{
                    position: 'absolute',
                    inset: 0,
                    borderRadius: '50%',
                    border: '3px solid transparent',
                    borderTopColor: '#2563eb',
                    borderRightColor: '#7c3aed',
                    borderBottomColor: '#ec4899',
                    animation: 'spin 1.2s cubic-bezier(0.5, 0, 0.5, 1) infinite',
                  }}
                />
                <div
                  style={{
                    position: 'absolute',
                    inset: '4px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #1d4ed8 0%, #3b82f6 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    boxShadow: '0 4px 12px rgba(29, 78, 216, 0.35)',
                    animation: 'pulseGlow 2s ease-in-out infinite',
                  }}
                >
                  <Sparkles size={20} />
                </div>
              </div>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a', letterSpacing: '-0.01em' }}>
                  Loading Live Design Pipeline...
                </h3>
                <p style={{ margin: '0.2rem 0 0', fontSize: '0.8rem', color: '#64748b', fontWeight: 500 }}>
                  Synchronizing design tasks, reference proofs & 3-stage workflow progress
                </p>
              </div>
            </div>

            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <span
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.4rem',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  color: '#2563eb',
                  background: '#eff6ff',
                  border: '1px solid #bfdbfe',
                  borderRadius: '20px',
                  padding: '0.3rem 0.75rem',
                }}
              >
                <RefreshCw size={12} className="spin-loader" /> Cloudflare R2 & DB Connected
              </span>
            </div>
          </div>

          {/* Skeleton Cards Grid matching luxury cards */}
          <div
            style={{
              display: 'grid',
              gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 250px), 1fr))',
              gap: '1rem',
            }}
          >
            {[1, 2, 3].map((idx) => (
              <div
                key={idx}
                style={{
                  background: '#ffffff',
                  borderRadius: '18px',
                  border: '1px solid #e2e8f0',
                  overflow: 'hidden',
                  boxShadow: '0 4px 14px rgba(0,0,0,0.03)',
                  display: 'flex',
                  flexDirection: 'column',
                }}
              >
                {/* Hero skeleton */}
                <div
                  style={{
                    height: '210px',
                    background: 'linear-gradient(90deg, #f1f5f9 0%, #e2e8f0 50%, #f1f5f9 100%)',
                    backgroundSize: '200% 100%',
                    animation: 'shimmer 1.8s infinite linear',
                    position: 'relative',
                    padding: '0.75rem 0.85rem',
                  }}
                >
                  <div style={{ display: 'flex', justifyContent: 'space-between' }}>
                    <div style={{ width: '80px', height: '22px', borderRadius: '6px', background: 'rgba(255,255,255,0.7)' }} />
                    <div style={{ width: '90px', height: '22px', borderRadius: '20px', background: 'rgba(255,255,255,0.7)' }} />
                  </div>
                </div>

                {/* Body skeleton */}
                <div style={{ padding: '1.25rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                  <div style={{ width: '60%', height: '20px', borderRadius: '6px', background: 'linear-gradient(90deg, #f1f5f9 0%, #e2e8f0 50%, #f1f5f9 100%)', backgroundSize: '200% 100%', animation: 'shimmer 1.8s infinite linear' }} />
                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <div style={{ width: '70px', height: '22px', borderRadius: '20px', background: '#f1f5f9' }} />
                    <div style={{ width: '90px', height: '22px', borderRadius: '20px', background: '#f1f5f9' }} />
                  </div>
                  <div style={{ height: '70px', borderRadius: '12px', background: '#f8fafc', border: '1px solid #e2e8f0', padding: '0.5rem', display: 'flex', gap: '0.5rem' }}>
                    <div style={{ flex: 1, borderRadius: '8px', background: '#ffffff' }} />
                    <div style={{ flex: 1, borderRadius: '8px', background: '#ffffff' }} />
                    <div style={{ flex: 1, borderRadius: '8px', background: '#ffffff' }} />
                  </div>
                </div>
              </div>
            ))}
          </div>
        </div>
      ) : filteredTasks.length === 0 ? (
        <div style={{ textAlign: 'center', padding: '4rem 1rem', background: '#ffffff', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
          <Palette size={40} color="#94a3b8" style={{ margin: '0 auto 0.75rem' }} />
          <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.1rem', color: '#334155' }}>No Design Tasks Found</h3>
          <p style={{ margin: 0, fontSize: '0.85rem', color: '#64748b' }}>
            {isUserRestricted
              ? (userAssignedName
                  ? `No designs currently assigned to "${userAssignedName}". You only see designs where your name is assigned as Designer or Colour Matcher.`
                  : 'Your account is not linked to a Designer or Colour Matcher profile. Please ask an administrator to assign your profile in Admin Panel.')
              : (canInputNewDesign
                  ? 'Try changing the date filter, clearing search, or creating a new design task with "+ Input New Design".'
                  : 'No design tasks found matching the selected filters.')}
          </p>
        </div>
      ) : (
        /* ─── HIGH-DENSITY TABLE VIEW (ONLY VIEW) ───────────────────────── */
        <div>
          {/* Total Designs Count & Sort Toolbar (Only for standalone Designer Screen) */}
          {!embedded && (
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.75rem', flexWrap: 'wrap', gap: '0.75rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <span style={{ fontSize: '0.85rem', fontWeight: 600, color: 'var(--text-secondary)' }}>Total Designs:</span>
                <span style={{
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  color: '#ffffff',
                  background: '#2563eb',
                  padding: '2px 10px',
                  borderRadius: '20px',
                  minWidth: '28px',
                  textAlign: 'center',
                }}>
                  {filteredTasks.length}
                </span>
                <button
                  type="button"
                  onClick={() => {
                    setPreflightSelectedUrl('');
                    setIsPreflightModalOpen(true);
                  }}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    padding: '4px 11px',
                    minHeight: '30px',
                    borderRadius: '8px',
                    background: 'rgba(124, 58, 237, 0.22)',
                    border: '1px solid rgba(167, 139, 250, 0.45)',
                    color: '#ddd6fe',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    cursor: 'pointer',
                    marginLeft: '8px',
                  }}
                  title="Run Python Pre-Flight Inspection & Kyocera KJ4B Droplet Simulation"
                >
                  <Cpu size={13} />
                  <span>AI Pre-Flight & Droplets</span>
                </button>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                <span style={{ fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>Quick Sort:</span>
                <button
                  type="button"
                  onClick={() => setSortBy('designName')}
                  style={{
                    padding: '0.3rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    border: '1px solid',
                    borderColor: sortBy === 'designName' ? '#2563eb' : '#cbd5e1',
                    background: sortBy === 'designName' ? '#eff6ff' : '#f8fafc',
                    color: sortBy === 'designName' ? '#1d4ed8' : '#64748b',
                  }}
                >
                  Name
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('createdAt')}
                  style={{
                    padding: '0.3rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    border: '1px solid',
                    borderColor: sortBy === 'createdAt' ? '#2563eb' : '#cbd5e1',
                    background: sortBy === 'createdAt' ? '#eff6ff' : '#f8fafc',
                    color: sortBy === 'createdAt' ? '#1d4ed8' : '#64748b',
                  }}
                >
                  Date
                </button>
                <button
                  type="button"
                  onClick={() => setSortBy('priority')}
                  style={{
                    padding: '0.3rem 0.65rem',
                    fontSize: '0.75rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    border: '1px solid',
                    borderColor: sortBy === 'priority' ? '#2563eb' : '#cbd5e1',
                    background: sortBy === 'priority' ? '#eff6ff' : '#f8fafc',
                    color: sortBy === 'priority' ? '#1d4ed8' : '#64748b',
                  }}
                >
                  Priority
                </button>
                <button
                  type="button"
                  onClick={() => setSortOrder((prev) => (prev === 'asc' ? 'desc' : 'asc'))}
                  title={sortOrder === 'asc' ? 'Currently Ascending - click for Descending' : 'Currently Descending - click for Ascending'}
                  style={{
                    padding: '0.3rem 0.65rem',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    borderRadius: '6px',
                    cursor: 'pointer',
                    border: '1px solid #2563eb',
                    background: '#eff6ff',
                    color: '#1d4ed8',
                    display: 'flex',
                    alignItems: 'center',
                    gap: '0.2rem',
                  }}
                >
                  <span>{sortOrder === 'asc' ? '▲ Asc' : '▼ Desc'}</span>
                </button>
              </div>
            </div>
          )}

          {embedded ? (
            /* ─── SAMPLE DESIGN CARD GRID VIEW (MATCHING DESIGN CATALOG LAYOUT & SIZE) ─── */
            filteredTasks.length === 0 ? (
              <div className="glass-panel" style={{ padding: '3.5rem 1.5rem', textAlign: 'center', background: '#ffffff', borderRadius: '16px', border: '1px solid #e2e8f0' }}>
                <Palette size={48} color="#94a3b8" style={{ opacity: 0.4, margin: '0 auto 1rem auto' }} />
                <h4 style={{ margin: '0 0 0.35rem', color: '#0f172a', fontSize: '1.1rem', fontWeight: 800 }}>No Sample Designs Found</h4>
                <p style={{ fontSize: '0.85rem', color: '#64748b', margin: 0 }}>No design tasks match the selected stage and search filters.</p>
                {canInputNewDesign && (
                  <button className="btn-primary" onClick={handleOpenCreate} style={{ marginTop: '1.25rem', padding: '0.55rem 1.3rem', display: 'inline-flex', alignItems: 'center', gap: '0.4rem' }}>
                    <Plus size={14} /> Add First Sample Design
                  </button>
                )}
              </div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 250px), 1fr))', gap: '1rem', paddingBottom: '20px' }}>
                {filteredTasks.map((task) => {
                  const allFabrics = Array.isArray(task.fabrics) && task.fabrics.length > 0
                    ? task.fabrics
                    : task.fabricName ? task.fabricName.split(',').map((s) => s.trim()).filter(Boolean) : [];
                  const allDesigners = Array.isArray(task.designers) && task.designers.length > 0
                    ? task.designers
                    : task.designerName ? task.designerName.split(',').map((s) => s.trim()).filter(Boolean) : [];
                  const allColourMatches = Array.isArray(task.colourMatches) && task.colourMatches.length > 0
                    ? task.colourMatches
                    : task.colourMatching ? task.colourMatching.split(',').map((s) => s.trim()).filter(Boolean) : [];

                  const taskImages = Array.from(
                    new Set([
                      ...(Array.isArray(task.outputImages) ? task.outputImages : []),
                      ...(task.outputImage ? [task.outputImage] : []),
                      ...(Array.isArray(task.finalDesignImages) ? task.finalDesignImages : []),
                      ...(Array.isArray(task.drowDesignImages) ? task.drowDesignImages : []),
                      ...(Array.isArray(task.colourMatchingImages) ? task.colourMatchingImages : []),
                      ...(Array.isArray(task.stage3Images) ? task.stage3Images : []),
                    ])
                  ).filter(Boolean);

                  const currentBadge = getTaskCurrentStatusBadge(task);
                  const statusOpts = getStatusDropdownOptions(task);
                  const isStatusOpen = openStatusDropdownId === task._id;

                  return (
                    <div
                      key={task._id}
                      className="glass-panel"
                      style={{
                        padding: '1.1rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.75rem',
                        borderRadius: '16px',
                        background: 'var(--bg-card, #ffffff)',
                        border: '1px solid var(--border-color, #e2e8f0)',
                        boxShadow: '0 2px 8px rgba(15,23,42,0.04)',
                        transition: 'transform 0.15s ease, box-shadow 0.15s ease, border-color 0.15s ease'
                      }}
                      onMouseEnter={e => {
                        e.currentTarget.style.transform = 'translateY(-2px)';
                        e.currentTarget.style.boxShadow = '0 10px 25px -5px rgba(15,23,42,0.08)';
                        e.currentTarget.style.borderColor = '#bfdbfe';
                      }}
                      onMouseLeave={e => {
                        e.currentTarget.style.transform = '';
                        e.currentTarget.style.boxShadow = '0 2px 8px rgba(15,23,42,0.04)';
                        e.currentTarget.style.borderColor = 'var(--border-color, #e2e8f0)';
                      }}
                    >
                      {/* Top Header: Category & Status */}
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
                        <span style={{
                          background: 'rgba(139,92,246,0.12)', color: '#7c3aed',
                          fontSize: '0.67rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px',
                          border: '1px solid rgba(139,92,246,0.25)',
                          textTransform: 'uppercase', letterSpacing: '0.02em', whiteSpace: 'nowrap'
                        }}>
                          {task.category || (allFabrics[0] ? allFabrics[0] : 'ALLOWER')}
                        </span>

                        <div className="status-dropdown-container" style={{ position: 'relative' }}>
                          <span
                            onClick={(e) => {
                              e.stopPropagation();
                              if (updatingStatusId === task._id) return;
                              setOpenStatusDropdownId(isStatusOpen ? null : task._id);
                            }}
                            style={{
                              background: currentBadge.bg || '#ecfdf5',
                              color: currentBadge.color || '#059669',
                              fontSize: '0.67rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px',
                              border: currentBadge.border ? `1px solid ${currentBadge.border}` : '1px solid #a7f3d0',
                              whiteSpace: 'nowrap',
                              cursor: updatingStatusId === task._id ? 'wait' : 'pointer',
                              opacity: updatingStatusId === task._id ? 0.65 : 1,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}
                            title="Click to change status"
                          >
                            <span>{updatingStatusId === task._id ? 'Updating...' : currentBadge.label}</span>
                            <span style={{ fontSize: '0.6rem' }}>▾</span>
                          </span>

                          {/* Floating Dropdown Menu */}
                          {isStatusOpen && (
                            <div
                              style={{
                                position: 'absolute',
                                top: 'calc(100% + 4px)',
                                right: 0,
                                zIndex: 9999,
                                background: '#ffffff',
                                border: '1px solid #cbd5e1',
                                borderRadius: '8px',
                                boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                                minWidth: '190px',
                                padding: '0.35rem',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.2rem'
                              }}
                              onClick={(e) => e.stopPropagation()}
                            >
                              <div style={{ fontSize: '0.65rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', padding: '0.2rem 0.45rem', borderBottom: '1px solid #f1f5f9' }}>
                                Select Stage Status
                              </div>
                              {statusOpts.map((opt) => {
                                const OptIcon = opt.icon;
                                return (
                                  <button
                                    key={opt.id}
                                    type="button"
                                    onClick={() => {
                                      setOpenStatusDropdownId(null);
                                      handleDirectStatusChange(task, opt);
                                    }}
                                    style={{
                                      display: 'flex',
                                      alignItems: 'center',
                                      gap: '0.45rem',
                                      width: '100%',
                                      padding: '0.38rem 0.5rem',
                                      borderRadius: '5px',
                                      border: opt.isActive ? `1px solid ${opt.border}` : '1px solid transparent',
                                      background: opt.isActive ? opt.bg : 'transparent',
                                      color: opt.color,
                                      fontSize: '0.72rem',
                                      fontWeight: opt.isActive ? 800 : 600,
                                      cursor: 'pointer',
                                      textAlign: 'left'
                                    }}
                                  >
                                    {OptIcon && <OptIcon size={11} />}
                                    <span style={{ flex: 1 }}>{opt.label}</span>
                                    {opt.isActive && <span>✓</span>}
                                  </button>
                                );
                              })}
                            </div>
                          )}
                        </div>
                      </div>

                      {/* Main Image View */}
                      <div
                        style={{
                          height: '180px',
                          background: '#f8fafc',
                          borderRadius: '10px',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          position: 'relative',
                          border: '1px solid var(--border-light, #e2e8f0)',
                          cursor: (task.sampleImage || task.sampleLink) ? 'pointer' : 'default'
                        }}
                        onClick={() => {
                          const imgToZoom = task.sampleImage || task.sampleLink;
                          if (imgToZoom) {
                            handleOpenLightbox([imgToZoom], 0, `Sample: ${task.designName}`);
                          }
                        }}
                      >
                        {task.sampleImage || task.sampleLink ? (
                          <DesignImage
                            rawUrl={task.sampleImage || task.sampleLink}
                            designName={task.designName}
                            thumbnail={true}
                            width={360}
                            onZoom={(src) => handleOpenLightbox([src || task.sampleImage || task.sampleLink], 0, `Sample: ${task.designName}`)}
                            style={{ width: '100%', height: '100%' }}
                          />
                        ) : (
                          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.35rem', color: '#94a3b8' }}>
                            <ImageIcon size={38} color="#cbd5e1" />
                            <span style={{ fontSize: '0.75rem', fontWeight: 600 }}>No Sample Image</span>
                          </div>
                        )}

                        {/* Small Sub image thumbnail inside card if available */}
                        {taskImages.length > 0 && (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              handleOpenLightbox(taskImages, 0, `Proof Images: ${task.designName}`);
                            }}
                            style={{
                              position: 'absolute', bottom: 6, right: 6, width: '38px', height: '38px',
                              border: '1px solid #e2e8f0', borderRadius: '6px', overflow: 'hidden',
                              background: '#ffffff', cursor: 'pointer', zIndex: 3, boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                            }}
                            title="Click to view proof images"
                          >
                            <DesignImage
                              rawUrl={taskImages[0]}
                              designName={`${task.designName}-proof`}
                              showPlaceholderBadge={false}
                              thumbnail={true}
                              width={120}
                              style={{ width: '100%', height: '100%' }}
                            />
                          </div>
                        )}
                      </div>

                      {/* Design Info */}
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                          <span style={{ fontSize: '1.1rem', fontWeight: 800, color: 'var(--primary)' }}>
                            {task.designName}
                          </span>
                        </div>

                        {/* Assigned Parties / Team */}
                        {(() => {
                          const rawList = (Array.isArray(task.parties) && task.parties.length > 0)
                            ? task.parties
                            : (task.party
                                ? (typeof task.party === 'string' ? task.party.split(',').map(p => p.trim()).filter(Boolean) : [task.party])
                                : [...(allDesigners.length > 0 ? allDesigners : []), ...(allColourMatches.length > 0 ? allColourMatches : [])]);
                          const effectiveParties = Array.from(new Set(rawList.map(p => String(p).trim()))).filter(Boolean);
                          return (
                            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                              {effectiveParties.slice(0, 2).map((pName, pIdx) => (
                                <span
                                  key={pIdx}
                                  style={{
                                    fontSize: '0.68rem',
                                    color: '#1d4ed8',
                                    fontWeight: 700,
                                    background: '#eff6ff',
                                    padding: '2px 7px',
                                    borderRadius: '4px',
                                    border: '1px solid #bfdbfe',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}
                                  title={`Party: ${pName}`}
                                >
                                  <span style={{ fontSize: '0.72rem' }}>🏢</span> {pName}
                                </span>
                              ))}
                              {effectiveParties.length === 0 && (
                                <span
                                  style={{
                                    fontSize: '0.68rem',
                                    color: '#1d4ed8',
                                    fontWeight: 700,
                                    background: '#eff6ff',
                                    padding: '2px 7px',
                                    borderRadius: '4px',
                                    border: '1px solid #bfdbfe',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px'
                                  }}
                                >
                                  <span style={{ fontSize: '0.72rem' }}>🏢</span> ELITE EON
                                </span>
                              )}
                            </div>
                          );
                        })()}

                        {/* Parameters grid: only show clean design-specific details (EXACT same as Design Catalog) */}
                        <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.3rem 0.5rem', fontSize: '0.78rem', borderTop: '1px dashed var(--border-light)', paddingTop: '0.5rem' }}>
                          {[
                            ['Colour Match', allColourMatches.join(', ') || '—'],
                            ['Fabric', allFabrics.join(', ') || '—'],
                            ['Colors', task.colors || task.priority || 'Medium'],
                            ['Category', task.category || (allFabrics[0] ? allFabrics[0] : 'ALLOWER')]
                          ].map(([k, v]) => (
                            <div key={k} style={{ display: 'flex', flexDirection: 'column' }}>
                              <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', textTransform: 'uppercase' }}>{k}</span>
                              {k === 'Colors' && v ? (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                  {getColorHex(v) && (
                                    <span style={{
                                      display: 'inline-block',
                                      width: '10px',
                                      height: '10px',
                                      borderRadius: '2px',
                                      backgroundColor: getColorHex(v),
                                      border: '1px solid rgba(255,255,255,0.2)',
                                      flexShrink: 0
                                    }} />
                                  )}
                                  <span style={{ color: 'var(--text-primary)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                    {v}
                                  </span>
                                </div>
                              ) : (
                                <span style={{ color: 'var(--text-primary)', fontWeight: 600, whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                  {v || '—'}
                                </span>
                              )}
                            </div>
                          ))}
                        </div>

                        {task.notes && (
                          <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.02)', padding: '0.35rem 0.5rem', borderRadius: 4, fontStyle: 'italic', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            Notes: {task.notes}
                          </div>
                        )}
                      </div>

                      {/* Actions - EXACT same measurement & layout as Design Catalog with To Catalog Action */}
                      <div style={{ display: 'flex', gap: '0.4rem', borderTop: '1px solid var(--border-light)', paddingTop: '0.7rem', marginTop: 'auto', alignItems: 'center' }}>
                        <button onClick={() => handleOpenEdit(task)} className="btn-secondary" style={{ flex: 1, padding: '0.4rem 0.5rem', fontSize: '0.78rem', justifyContent: 'center', whiteSpace: 'nowrap' }}>
                          <Edit2 size={13} /> Edit Design
                        </button>
                        {task.isCatalogUploaded ? (
                          <span
                            style={{
                              padding: '0.4rem 0.55rem',
                              fontSize: '0.73rem',
                              borderRadius: 'var(--radius-sm)',
                              background: '#ecfdf5',
                              border: '1px solid #a7f3d0',
                              color: '#059669',
                              fontWeight: 800,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px',
                              whiteSpace: 'nowrap'
                            }}
                            title="Already uploaded to Design Catalog"
                          >
                            <CheckCircle2 size={12} /> In Catalog
                          </span>
                        ) : (
                          <button
                            onClick={() => handleOpenUploadToCatalog(task)}
                            style={{
                              padding: '0.4rem 0.6rem',
                              fontSize: '0.75rem',
                              borderRadius: 'var(--radius-sm)',
                              background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                              border: 'none',
                              color: '#ffffff',
                              fontWeight: 800,
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              boxShadow: '0 2px 6px rgba(37, 99, 235, 0.25)',
                              whiteSpace: 'nowrap',
                              transition: 'all 0.15s ease'
                            }}
                            title="Approve & Upload to Design Catalog"
                          >
                            <UploadCloud size={13} /> To Catalog
                          </button>
                        )}
                        <button
                          onClick={() => handleDeleteTask(task)}
                          style={{
                            padding: '0.4rem 0.6rem', fontSize: '0.78rem', borderRadius: 'var(--radius-sm)',
                            background: '#f8fafc', border: '1px solid #cbd5e1',
                            color: '#64748b', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem',
                            fontFamily: 'var(--font-sans)', transition: 'all 0.15s'
                          }}
                          title="Delete Design"
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )
          ) : (
            /* ─── STANDALONE DESIGNER SCREEN TABLE VIEW (SAME AS CURRENT) ─── */
            <div style={{ background: '#ffffff', borderRadius: '14px', border: '1px solid #e2e8f0', overflow: 'hidden', boxShadow: '0 2px 8px rgba(0,0,0,0.03)' }}>
          <div style={{ overflowX: 'auto', minHeight: '360px', paddingBottom: openStatusDropdownId ? '230px' : '20px' }}>
            <table style={{ width: '100%', borderCollapse: 'collapse', textAlign: 'left', fontSize: '0.8rem' }}>
              <thead>
                <tr style={{ background: '#f8fafc', borderBottom: '1px solid #e2e8f0', color: '#475569', fontSize: '0.72rem', textTransform: 'uppercase', letterSpacing: '0.03em' }}>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 800 }}>Design, Date &amp; Priority</th>
                  <th style={{ padding: '0.85rem 0.75rem', fontWeight: 800, minWidth: '85px' }}>Sample Ref</th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 800 }}>Assigned Team</th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 800 }}>Stage / Status</th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 800 }}>Comment &amp; Images</th>
                  <th style={{ padding: '0.85rem 1rem', fontWeight: 800, textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.map((task, idx) => {
                  const priorityConfig = PRIORITY_STYLES[task.priority] || PRIORITY_STYLES.Medium;
                  const allFabrics = Array.isArray(task.fabrics) && task.fabrics.length > 0
                    ? task.fabrics
                    : task.fabricName ? task.fabricName.split(',').map((s) => s.trim()).filter(Boolean) : [];
                  const allDesigners = Array.isArray(task.designers) && task.designers.length > 0
                    ? task.designers
                    : task.designerName ? task.designerName.split(',').map((s) => s.trim()).filter(Boolean) : [];
                  const allColourMatches = Array.isArray(task.colourMatches) && task.colourMatches.length > 0
                    ? task.colourMatches
                    : task.colourMatching ? task.colourMatching.split(',').map((s) => s.trim()).filter(Boolean) : [];

                  const drowImgs = task.drowDesignImages || [];
                  const cmImgs = task.colourMatchingImages || [];
                  const stage3Imgs = task.stage3Images || [];
                  const finalImgs = task.finalDesignImages || [];

                  const taskImages = Array.from(
                    new Set([
                      ...(Array.isArray(task.outputImages) ? task.outputImages : []),
                      ...(task.outputImage ? [task.outputImage] : []),
                      ...(Array.isArray(task.finalDesignImages) ? task.finalDesignImages : []),
                      ...(Array.isArray(task.drowDesignImages) ? task.drowDesignImages : []),
                      ...(Array.isArray(task.colourMatchingImages) ? task.colourMatchingImages : []),
                      ...(Array.isArray(task.stage3Images) ? task.stage3Images : []),
                    ])
                  ).filter(Boolean);

                  return (
                    <tr
                      key={task._id}
                      onMouseEnter={() => setHoveredTaskId(task._id)}
                      onMouseLeave={() => setHoveredTaskId(null)}
                      style={{
                        borderBottom: '1px solid #f1f5f9',
                        background: idx % 2 === 0 ? '#ffffff' : '#fcfdff',
                        transition: 'background 0.1s ease',
                      }}
                    >
                      {/* Design, Date & Priority (Combined in one cell) */}
                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', minWidth: '150px' }}>
                        <div style={{ fontWeight: 800, color: '#0f172a', fontSize: '0.92rem' }}>
                          {task.designName}
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem', marginTop: '0.3rem', flexWrap: 'wrap' }}>
                          <span style={{ fontSize: '0.72rem', fontWeight: 600, color: '#64748b', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                            <Calendar size={11} color="#64748b" /> {task.date || '--'}
                          </span>
                          <span
                            style={{
                              fontSize: '0.65rem',
                              fontWeight: 800,
                              padding: '0.14rem 0.45rem',
                              borderRadius: '5px',
                              background: priorityConfig.bg,
                              color: priorityConfig.color,
                              border: `1px solid ${priorityConfig.border}`,
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.2rem',
                            }}
                          >
                            <span>{priorityConfig.badge}</span>
                            <span>{task.priority || 'Medium'}</span>
                          </span>
                        </div>
                      </td>

                      {/* Sample Ref (Enlarged to 68px with Link Display) */}
                      <td style={{ padding: '0.85rem 0.75rem', verticalAlign: 'middle' }}>
                        {task.sampleImage ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-start' }}>
                            <div
                              onClick={() => handleOpenLightbox([task.sampleImage], 0, `Sample: ${task.designName}`)}
                              style={{
                                width: '68px',
                                height: '68px',
                                borderRadius: '8px',
                                overflow: 'hidden',
                                border: '1.5px solid #cbd5e1',
                                boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                                cursor: 'pointer',
                                position: 'relative',
                                background: '#f8fafc',
                                transition: 'transform 0.15s ease, box-shadow 0.15s ease',
                              }}
                              onMouseEnter={(e) => {
                                e.currentTarget.style.transform = 'scale(1.05)';
                                e.currentTarget.style.boxShadow = '0 4px 12px rgba(0,0,0,0.12)';
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.style.transform = 'scale(1)';
                                e.currentTarget.style.boxShadow = '0 2px 6px rgba(0,0,0,0.06)';
                              }}
                              title="Click to zoom sample image"
                            >
                              <img
                                src={task.sampleImage}
                                alt="Sample"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                loading="lazy"
                              />
                            </div>
                            {task.sampleLink && (
                              <a
                                href={task.sampleLink}
                                target="_blank"
                                rel="noopener noreferrer"
                                style={{
                                  color: '#2563eb',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  background: '#eff6ff',
                                  padding: '0.2rem 0.5rem',
                                  borderRadius: '4px',
                                  border: '1px solid #bfdbfe',
                                  textDecoration: 'none',
                                }}
                                title={task.sampleLink}
                              >
                                <ExternalLink size={11} /> Link
                              </a>
                            )}
                          </div>
                        ) : task.sampleLink ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', alignItems: 'flex-start' }}>
                            <div
                              onClick={() => handleOpenLightbox([task.sampleLink], 0, `Sample: ${task.designName}`)}
                              style={{
                                width: '68px',
                                height: '68px',
                                borderRadius: '8px',
                                overflow: 'hidden',
                                border: '1.5px solid #cbd5e1',
                                boxShadow: '0 2px 6px rgba(0,0,0,0.06)',
                                cursor: 'pointer',
                                position: 'relative',
                                background: '#f8fafc',
                              }}
                              title="Click to zoom sample preview"
                            >
                              <DesignImage
                                rawUrl={task.sampleLink}
                                designName={task.designName}
                                thumbnail={true}
                                width={120}
                                style={{ width: '100%', height: '100%' }}
                              />
                            </div>
                            <a
                              href={task.sampleLink}
                              target="_blank"
                              rel="noopener noreferrer"
                              style={{
                                color: '#2563eb',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '0.3rem',
                                fontSize: '0.72rem',
                                fontWeight: 700,
                                background: '#eff6ff',
                                padding: '0.25rem 0.55rem',
                                borderRadius: '5px',
                                border: '1px solid #bfdbfe',
                                textDecoration: 'none',
                              }}
                              title="Open reference link"
                            >
                              <ExternalLink size={12} /> Link
                            </a>
                          </div>
                        ) : (
                          <span style={{ fontSize: '0.75rem', color: '#cbd5e1' }}>--</span>
                        )}
                      </td>

                      {/* Assigned Team & Fabrics */}
                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle' }}>
                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem' }}>
                          {allDesigners.length > 0 && (
                            <div style={{ fontSize: '0.72rem', color: '#1e40af', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                              <User size={12} color="#2563eb" /> <span>{allDesigners.join(', ')}</span>
                            </div>
                          )}
                          {allColourMatches.length > 0 && (
                            <div style={{ fontSize: '0.72rem', color: '#9d174d', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                              <Palette size={12} color="#db2777" /> <span>{allColourMatches.join(', ')}</span>
                            </div>
                          )}
                          {allFabrics.length > 0 && (
                            <div style={{ fontSize: '0.7rem', color: '#0369a1', display: 'flex', alignItems: 'center', gap: '0.25rem' }}>
                              <Scissors size={11} color="#0284c7" /> <span>{allFabrics.join(', ')}</span>
                            </div>
                          )}
                        </div>
                      </td>

                      {/* Stage / Status Dropdown Menu (Direct Update) */}
                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', position: 'relative' }}>
                        {(() => {
                          const currentBadge = getTaskCurrentStatusBadge(task);
                          const statusOpts = getStatusDropdownOptions(task);
                          const isOpen = openStatusDropdownId === task._id;
                          const CurrentIcon = currentBadge.icon;
                          const timeInfo = getTaskStatusTimeInfo(task);
                          const nextQuickOpt = getTaskNextQuickAction(task);

                          return (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.32rem', alignItems: 'flex-start' }}>
                              {/* Status Dropdown Trigger + 1-Click Quick Advance + Proof Counters */}
                              <div className="status-dropdown-container" style={{ position: 'relative', display: 'inline-block' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flexWrap: 'wrap' }}>
                                  <button
                                    type="button"
                                    disabled={updatingStatusId === task._id}
                                    onClick={() => setOpenStatusDropdownId(isOpen ? null : task._id)}
                                    style={{
                                      padding: '0.35rem 0.65rem',
                                      borderRadius: '7px',
                                      fontSize: '0.74rem',
                                      fontWeight: 800,
                                      cursor: updatingStatusId === task._id ? 'wait' : 'pointer',
                                      opacity: updatingStatusId === task._id ? 0.65 : 1,
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '0.35rem',
                                      border: `1.5px solid ${currentBadge.border}`,
                                      background: currentBadge.bg,
                                      color: currentBadge.color,
                                      boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                                      transition: 'all 0.15s ease',
                                    }}
                                    title="Click to select status action"
                                  >
                                    {CurrentIcon && <CurrentIcon size={12} />}
                                    <span>{updatingStatusId === task._id ? 'Updating...' : currentBadge.label}</span>
                                    <ChevronDown size={12} style={{ transform: isOpen ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s' }} />
                                  </button>

                                  {nextQuickOpt && (
                                    <button
                                      type="button"
                                      disabled={updatingStatusId === task._id}
                                      onClick={() => handleDirectStatusChange(task, nextQuickOpt)}
                                      style={{
                                        padding: '0.3rem 0.55rem',
                                        borderRadius: '6px',
                                        fontSize: '0.68rem',
                                        fontWeight: 800,
                                        cursor: updatingStatusId === task._id ? 'wait' : 'pointer',
                                        opacity: updatingStatusId === task._id ? 0.65 : 1,
                                        border: `1px solid ${nextQuickOpt.border}`,
                                        background: nextQuickOpt.bg,
                                        color: nextQuickOpt.color,
                                        whiteSpace: 'nowrap',
                                      }}
                                      title={`1-click advance to ${nextQuickOpt.label}`}
                                    >
                                      {nextQuickOpt.label}
                                    </button>
                                  )}

                                  {task.isCatalogUploaded && (
                                    <span
                                      style={{
                                        padding: '2px 6px',
                                        borderRadius: '5px',
                                        fontSize: '0.66rem',
                                        fontWeight: 800,
                                        background: '#dcfce7',
                                        border: '1px solid #86efac',
                                        color: '#166534',
                                        whiteSpace: 'nowrap',
                                      }}
                                      title="Synced to Design Catalogue"
                                    >
                                      ✓ In Catalog
                                    </span>
                                  )}

                                {/* Proof thumbnails / count if available */}
                                {drowImgs.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenLightbox(drowImgs, 0, `Drow Proof: ${task.designName}`)}
                                    style={{ background: '#eff6ff', border: '1px solid #bfdbfe', borderRadius: '5px', padding: '2px 5px', cursor: 'pointer', color: '#0284c7', fontSize: '0.68rem', fontWeight: 700 }}
                                    title={`${drowImgs.length} Drow proof image(s)`}
                                  >
                                    🖼️ {drowImgs.length}
                                  </button>
                                )}
                                {cmImgs.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenLightbox(cmImgs, 0, `Colour Proof: ${task.designName}`)}
                                    style={{ background: '#fdf2f8', border: '1px solid #fbcfe8', borderRadius: '5px', padding: '2px 5px', cursor: 'pointer', color: '#db2777', fontSize: '0.68rem', fontWeight: 700 }}
                                    title={`${cmImgs.length} Colour proof image(s)`}
                                  >
                                    🎨 {cmImgs.length}
                                  </button>
                                )}
                                {stage3Imgs.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenLightbox(stage3Imgs, 0, `Stage 3 Proof: ${task.designName}`)}
                                    style={{ background: '#fff7ed', border: '1px solid #fed7aa', borderRadius: '5px', padding: '2px 5px', cursor: 'pointer', color: '#ea580c', fontSize: '0.68rem', fontWeight: 700 }}
                                    title={`${stage3Imgs.length} Stage 3 proof image(s)`}
                                  >
                                    ⏸️ {stage3Imgs.length}
                                  </button>
                                )}
                                {finalImgs.length > 0 && (
                                  <button
                                    type="button"
                                    onClick={() => handleOpenLightbox(finalImgs, 0, `Final Proof: ${task.designName}`)}
                                    style={{ background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '5px', padding: '2px 5px', cursor: 'pointer', color: '#16a34a', fontSize: '0.68rem', fontWeight: 700 }}
                                    title={`${finalImgs.length} Final proof image(s)`}
                                  >
                                    ✨ {finalImgs.length}
                                  </button>
                                )}
                              </div>

                              {/* Floating Dropdown Menu with 5 options */}
                              {isOpen && (
                                <div
                                  style={{
                                    position: 'absolute',
                                    top: 'calc(100% + 4px)',
                                    left: 0,
                                    zIndex: 9999,
                                    background: '#ffffff',
                                    border: '1px solid #cbd5e1',
                                    borderRadius: '8px',
                                    boxShadow: '0 8px 24px rgba(0,0,0,0.15)',
                                    minWidth: '220px',
                                    padding: '0.35rem',
                                    display: 'flex',
                                    flexDirection: 'column',
                                    gap: '0.2rem',
                                  }}
                                >
                                  <div style={{ fontSize: '0.65rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', padding: '0.2rem 0.45rem', borderBottom: '1px solid #f1f5f9' }}>
                                    Select Stage Status
                                  </div>
                                  {statusOpts.map((opt) => {
                                    const OptIcon = opt.icon;
                                    return (
                                      <button
                                        key={opt.id}
                                        type="button"
                                        onClick={() => handleDirectStatusChange(task, opt)}
                                        style={{
                                          display: 'flex',
                                          alignItems: 'center',
                                          gap: '0.45rem',
                                          width: '100%',
                                          padding: '0.42rem 0.55rem',
                                          borderRadius: '6px',
                                          border: opt.isActive ? `1px solid ${opt.border}` : '1px solid transparent',
                                          background: opt.isActive ? opt.bg : 'transparent',
                                          color: opt.color,
                                          fontSize: '0.74rem',
                                          fontWeight: opt.isActive ? 800 : 600,
                                          cursor: 'pointer',
                                          textAlign: 'left',
                                        }}
                                      >
                                        {OptIcon && <OptIcon size={12} />}
                                        <span style={{ flex: 1 }}>{opt.label}</span>
                                        {opt.isActive && <span>✓</span>}
                                      </button>
                                    );
                                  })}
                                </div>
                              )}
                            </div>

                              {/* Time Taken in Current Status & Total */}
                              <div
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.3rem',
                                  fontSize: '0.67rem',
                                  fontWeight: 700,
                                  background: '#f8fafc',
                                  border: '1px solid #e2e8f0',
                                  color: '#334155',
                                  padding: '0.18rem 0.45rem',
                                  borderRadius: '5px',
                                  whiteSpace: 'nowrap',
                                }}
                                title={`Time in current status: ${timeInfo.currentDurationStr}. Total design task time: ${timeInfo.totalDurationStr}.`}
                              >
                                <Clock size={11} color="#2563eb" />
                                <span style={{ color: '#1e40af', fontWeight: 800 }}>{timeInfo.currentDurationStr} taken</span>
                                {timeInfo.lastUpdatedBy && (
                                  <>
                                    <span style={{ color: '#cbd5e1' }}>•</span>
                                    <span style={{ color: '#0f172a', fontWeight: 700 }}>by {timeInfo.lastUpdatedBy}</span>
                                  </>
                                )}
                                <span style={{ color: '#cbd5e1' }}>•</span>
                                <span style={{ color: '#64748b' }}>Total: {timeInfo.totalDurationStr}</span>
                              </div>

                              {/* Stages duration breakdown chips if previous stages exist */}
                              {timeInfo.stageBreakdown.length > 1 && (
                                <div style={{ display: 'flex', gap: '0.22rem', flexWrap: 'wrap', maxWidth: '240px' }}>
                                  {timeInfo.stageBreakdown.map((s, idx) => (
                                    <span
                                      key={idx}
                                      style={{
                                        fontSize: '0.61rem',
                                        padding: '1px 5px',
                                        borderRadius: '4px',
                                        background: s.isCurrent ? '#eff6ff' : '#f1f5f9',
                                        border: s.isCurrent ? '1px solid #bfdbfe' : '1px solid #e2e8f0',
                                        color: s.isCurrent ? '#1d4ed8' : '#64748b',
                                        fontWeight: s.isCurrent ? 800 : 600,
                                        whiteSpace: 'nowrap',
                                      }}
                                      title={`${s.fullLabel}: ${s.durationStr}`}
                                    >
                                      {s.stageName.length > 12 ? s.stageName.slice(0, 10) + '…' : s.stageName}: <strong>{s.durationStr}</strong>
                                    </span>
                                  ))}
                                </div>
                              )}
                            </div>
                          );
                        })()}
                      </td>

                      {/* Comment & Images Column (Unified: Comments, Thumbnails, Quick Upload & Drag-Drop) */}
                      <td
                        onDragOver={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          if (dragOverTaskId !== task._id) setDragOverTaskId(task._id);
                        }}
                        onDragLeave={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOverTaskId(null);
                        }}
                        onDrop={(e) => {
                          e.preventDefault();
                          e.stopPropagation();
                          setDragOverTaskId(null);
                          if (e.dataTransfer.files && e.dataTransfer.files.length > 0) {
                            handleTableMultipleImageUpload(task, e.dataTransfer.files);
                          }
                        }}
                        style={{
                          padding: '0.75rem 0.85rem',
                          verticalAlign: 'middle',
                          minWidth: '220px',
                          maxWidth: '320px',
                          background: dragOverTaskId === task._id ? '#ecfdf5' : 'transparent',
                          outline: dragOverTaskId === task._id ? '2px dashed #10b981' : 'none',
                          borderRadius: dragOverTaskId === task._id ? '8px' : '0',
                          transition: 'all 0.15s ease',
                        }}
                      >
                        {dragOverTaskId === task._id ? (
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', color: '#059669', fontWeight: 800, fontSize: '0.75rem', padding: '0.75rem', background: '#ecfdf5', borderRadius: '8px' }}>
                            <Upload size={15} /> <span>Drop images here to attach to design!</span>
                          </div>
                        ) : editingCommentTaskId === task._id ? (
                          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.35rem', background: '#ffffff', padding: '0.5rem', borderRadius: '8px', border: '1.5px solid #2563eb', boxShadow: '0 2px 8px rgba(37,99,235,0.12)' }}>
                            <textarea
                              value={commentDraft}
                              onChange={(e) => setCommentDraft(e.target.value)}
                              placeholder="Write comment... (Ctrl+Enter or Enter to save, paste image with Ctrl+V)"
                              rows={2}
                              style={{
                                width: '100%',
                                fontSize: '0.75rem',
                                padding: '0.4rem 0.5rem',
                                borderRadius: '6px',
                                border: '1px solid #cbd5e1',
                                outline: 'none',
                                fontFamily: 'inherit',
                                resize: 'vertical',
                                background: '#ffffff',
                                color: '#1e293b',
                                boxSizing: 'border-box',
                              }}
                              autoFocus
                              onPaste={(e) => {
                                const items = e.clipboardData?.items;
                                if (items) {
                                  for (let i = 0; i < items.length; i++) {
                                    if (items[i].type.indexOf('image') !== -1) {
                                      const file = items[i].getAsFile();
                                      if (file) {
                                        const previewUrl = URL.createObjectURL(file);
                                        setCommentDraftImages((prev) => [...prev, { file, previewUrl }]);
                                      }
                                    }
                                  }
                                }
                              }}
                              onKeyDown={(e) => {
                                if (e.key === 'Enter' && !e.shiftKey) {
                                  e.preventDefault();
                                  handleSaveComment(task._id, commentDraft, commentDraftImages);
                                } else if (e.key === 'Escape') {
                                  setEditingCommentTaskId(null);
                                  setCommentDraft('');
                                  setCommentDraftImages([]);
                                }
                              }}
                            />

                            {/* Pending Attached Images Preview in Inline Editor */}
                            {commentDraftImages.length > 0 && (
                              <div style={{ display: 'flex', gap: '0.3rem', flexWrap: 'wrap', padding: '0.2rem 0' }}>
                                {commentDraftImages.map((img, iIdx) => (
                                  <div key={iIdx} style={{ position: 'relative', width: '38px', height: '38px', borderRadius: '6px', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                                    <img src={img.previewUrl} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                                    <button
                                      type="button"
                                      onClick={() => setCommentDraftImages((prev) => prev.filter((_, idx) => idx !== iIdx))}
                                      style={{
                                        position: 'absolute',
                                        top: 1,
                                        right: 1,
                                        background: 'rgba(0,0,0,0.65)',
                                        color: '#fff',
                                        border: 'none',
                                        borderRadius: '50%',
                                        width: '14px',
                                        height: '14px',
                                        display: 'flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        cursor: 'pointer',
                                        padding: 0,
                                      }}
                                    >
                                      <X size={9} />
                                    </button>
                                  </div>
                                ))}
                              </div>
                            )}

                            <div style={{ display: 'flex', gap: '0.3rem', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                              {/* File Input trigger to attach images */}
                              <label
                                style={{
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '0.25rem',
                                  padding: '0.25rem 0.5rem',
                                  borderRadius: '5px',
                                  background: '#f1f5f9',
                                  color: '#334155',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  cursor: 'pointer',
                                  border: '1px solid #cbd5e1',
                                }}
                                title="Attach one or more images from your computer"
                              >
                                <ImageIcon size={11} color="#2563eb" />
                                <span>+ Image</span>
                                <input
                                  type="file"
                                  multiple
                                  accept={ACCEPTED_IMAGE_FORMATS}
                                  style={{ display: 'none' }}
                                  onChange={(e) => {
                                    if (e.target.files && e.target.files.length > 0) {
                                      const rawFiles = Array.from(e.target.files);
                                      const validFiles = rawFiles.filter(f => !isTiffFile(f));
                                      if (rawFiles.length > validFiles.length) {
                                        alert('TIFF files (.tif/.tiff) are not allowed. Please upload JPG, PNG, WEBP, or standard image formats.');
                                      }
                                      if (validFiles.length > 0) {
                                        const newFiles = validFiles.map((f) => ({
                                          file: f,
                                          previewUrl: URL.createObjectURL(f),
                                        }));
                                        setCommentDraftImages((prev) => [...prev, ...newFiles]);
                                      }
                                    }
                                  }}
                                />
                              </label>

                              <div style={{ display: 'flex', gap: '0.25rem', alignItems: 'center' }}>
                                <button
                                  type="button"
                                  onClick={() => handleSaveComment(task._id, commentDraft, commentDraftImages)}
                                  disabled={savingCommentId === task._id}
                                  style={{
                                    padding: '0.25rem 0.55rem',
                                    borderRadius: '5px',
                                    background: '#2563eb',
                                    color: '#ffffff',
                                    border: 'none',
                                    fontSize: '0.7rem',
                                    fontWeight: 700,
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                  }}
                                >
                                  {savingCommentId === task._id ? (
                                    <RefreshCw size={11} style={{ animation: 'spin 1s linear infinite' }} />
                                  ) : (
                                    <Check size={11} />
                                  )}
                                  <span>Save</span>
                                </button>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentTaskId(null);
                                    setCommentDraft('');
                                    setCommentDraftImages([]);
                                  }}
                                  style={{
                                    padding: '0.25rem 0.45rem',
                                    borderRadius: '5px',
                                    background: '#f1f5f9',
                                    color: '#64748b',
                                    border: '1px solid #cbd5e1',
                                    fontSize: '0.7rem',
                                    fontWeight: 600,
                                    cursor: 'pointer',
                                  }}
                                >
                                  Cancel
                                </button>
                              </div>
                            </div>
                          </div>
                        ) : (() => {
                          const commentsList = Array.isArray(task.comments) ? task.comments : [];
                          const latestComment = commentsList.length > 0 ? commentsList[commentsList.length - 1] : null;
                          const displayText = latestComment ? latestComment.text : (task.notes || '');
                          const displayAuthor = latestComment ? (latestComment.authorName || 'User') : '';

                          return (
                            <div
                              style={{
                                padding: '0.5rem 0.65rem',
                                borderRadius: '10px',
                                background: displayText ? 'rgba(15, 23, 42, 0.72)' : 'rgba(15, 23, 42, 0.48)',
                                border: displayText ? '1px solid rgba(148, 163, 184, 0.24)' : '1px dashed rgba(148, 163, 184, 0.35)',
                                display: 'flex',
                                flexDirection: 'column',
                                gap: '0.35rem',
                                transition: 'all 0.15s ease',
                              }}
                            >
                              {/* Header: Author + Role + Thread Count + Edit & Upload Quick Actions */}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.3rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', overflow: 'hidden' }}>
                                  <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#38bdf8', whiteSpace: 'nowrap' }}>
                                    {displayAuthor || 'Note'}
                                  </span>
                                  {latestComment?.authorRole && (
                                    <span style={{ fontSize: '0.6rem', color: '#cbd5e1', background: 'rgba(255, 255, 255, 0.08)', padding: '1px 5px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
                                      {latestComment.authorRole}
                                    </span>
                                  )}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem', flexShrink: 0 }}>
                                  {commentsList.length > 1 && (
                                    <span
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        setCommentModalTask(task);
                                      }}
                                      style={{
                                        fontSize: '0.62rem',
                                        fontWeight: 800,
                                        background: 'rgba(37, 99, 235, 0.22)',
                                        color: '#38bdf8',
                                        border: '1px solid rgba(56, 189, 248, 0.35)',
                                        borderRadius: '10px',
                                        padding: '1px 6px',
                                        cursor: 'pointer',
                                      }}
                                      title="View complete comments thread"
                                    >
                                      💬 {commentsList.length}
                                    </span>
                                  )}

                                  {/* Direct Image Upload button inside comment */}
                                  <label
                                    onClick={(e) => e.stopPropagation()}
                                    style={{
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      padding: '2px 6px',
                                      borderRadius: '5px',
                                      background: uploadingRowId === task._id ? 'rgba(99, 102, 241, 0.25)' : 'rgba(16, 185, 129, 0.18)',
                                      border: uploadingRowId === task._id ? '1px solid rgba(129, 140, 248, 0.5)' : '1px solid rgba(52, 211, 153, 0.4)',
                                      color: uploadingRowId === task._id ? '#a5b4fc' : '#6ee7b7',
                                      fontSize: '0.64rem',
                                      fontWeight: 800,
                                      cursor: uploadingRowId === task._id ? 'wait' : 'pointer',
                                    }}
                                    title="Upload image(s) from comment"
                                  >
                                    {uploadingRowId === task._id ? (
                                      <RefreshCw size={10} style={{ animation: 'spin 1s linear infinite' }} />
                                    ) : (
                                      <Upload size={10} />
                                    )}
                                    <span>+Img</span>
                                    <input
                                      type="file"
                                      multiple
                                      accept={ACCEPTED_IMAGE_FORMATS}
                                      disabled={uploadingRowId === task._id}
                                      style={{ display: 'none' }}
                                      onChange={(e) => {
                                        if (e.target.files && e.target.files.length > 0) {
                                          handleTableMultipleImageUpload(task, e.target.files);
                                        }
                                      }}
                                    />
                                  </label>

                                  {/* Inline Edit Pencil */}
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setEditingCommentTaskId(task._id);
                                      setCommentDraft(displayText);
                                      setCommentDraftImages([]);
                                    }}
                                    style={{
                                      background: 'transparent',
                                      border: 'none',
                                      padding: '3px',
                                      minWidth: '24px',
                                      minHeight: '24px',
                                      cursor: 'pointer',
                                      display: 'flex',
                                      alignItems: 'center',
                                      justifyContent: 'center',
                                      color: '#38bdf8',
                                    }}
                                    title="Click to write/edit comment"
                                  >
                                    <Edit2 size={12} />
                                  </button>
                                </div>
                              </div>

                              {/* Comment Body Text */}
                              {displayText ? (
                                <div
                                  onClick={() => {
                                    setEditingCommentTaskId(task._id);
                                    setCommentDraft(displayText);
                                    setCommentDraftImages([]);
                                  }}
                                  style={{
                                    fontSize: '0.74rem',
                                    color: '#1e293b',
                                    wordBreak: 'break-word',
                                    whiteSpace: 'pre-wrap',
                                    maxHeight: '44px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    lineHeight: '1.3',
                                    cursor: 'pointer',
                                  }}
                                  title="Click to edit comment inline"
                                >
                                  {displayText}
                                </div>
                              ) : (
                                <div
                                  onClick={() => {
                                    setEditingCommentTaskId(task._id);
                                    setCommentDraft('');
                                    setCommentDraftImages([]);
                                  }}
                                  style={{
                                    fontSize: '0.72rem',
                                    fontWeight: 600,
                                    color: '#64748b',
                                    cursor: 'pointer',
                                    padding: '2px 0',
                                  }}
                                >
                                  + Click to add comment...
                                </div>
                              )}

                              {/* Uploaded Image Thumbnails (Integrated directly in comment) */}
                              {taskImages.length > 0 && (
                                <div style={{ display: 'flex', alignItems: 'center', gap: '0.35rem', flexWrap: 'wrap', marginTop: '2px' }}>
                                  {taskImages.slice(0, 3).map((imgUrl, imgIdx) => {
                                    const isTiff = isTiffFile(imgUrl);
                                    const displaySrc = getDisplayImageUrl(imgUrl);
                                    return (
                                      <div
                                        key={imgIdx}
                                        onClick={(e) => {
                                          e.stopPropagation();
                                          handleOpenLightbox(taskImages, imgIdx, `Images: ${task.designName}`);
                                        }}
                                        style={{
                                          position: 'relative',
                                          width: '34px',
                                          height: '34px',
                                          borderRadius: '5px',
                                          overflow: 'hidden',
                                          border: '1px solid #cbd5e1',
                                          cursor: 'pointer',
                                          background: '#f1f5f9',
                                          flexShrink: 0,
                                          boxShadow: '0 1px 2px rgba(0,0,0,0.05)',
                                        }}
                                        title={isTiff ? "TIFF Artwork (Click to view preview)" : "Click to view image"}
                                      >
                                        <img
                                          src={displaySrc}
                                          alt={`Image ${imgIdx + 1}`}
                                          style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                          onError={(e) => {
                                            e.currentTarget.style.display = 'none';
                                            const parent = e.currentTarget.parentElement;
                                            if (parent) {
                                              const fb = parent.querySelector('.img-fallback-badge');
                                              if (fb) fb.style.display = 'flex';
                                            }
                                          }}
                                        />
                                        <div
                                          className="img-fallback-badge"
                                          style={{
                                            display: 'none',
                                            width: '100%',
                                            height: '100%',
                                            alignItems: 'center',
                                            justifyContent: 'center',
                                            background: isTiff ? '#eff6ff' : '#f8fafc',
                                            color: isTiff ? '#2563eb' : '#64748b',
                                            fontSize: '0.62rem',
                                            fontWeight: 800,
                                          }}
                                        >
                                          {isTiff ? 'TIFF' : 'IMG'}
                                        </div>
                                        {isTiff && (
                                          <span
                                            style={{
                                              position: 'absolute',
                                              bottom: 0,
                                              right: 0,
                                              background: 'rgba(37, 99, 235, 0.9)',
                                              color: '#fff',
                                              fontSize: '7px',
                                              fontWeight: 800,
                                              padding: '1px 2px',
                                              borderRadius: '2px 0 0 0',
                                              lineHeight: 1,
                                              pointerEvents: 'none',
                                            }}
                                          >
                                            TIF
                                          </span>
                                        )}
                                      </div>
                                    );
                                  })}

                                  {taskImages.length > 3 && (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        handleOpenLightbox(taskImages, 3, `Images: ${task.designName}`);
                                      }}
                                      style={{
                                        width: '34px',
                                        height: '34px',
                                        borderRadius: '5px',
                                        background: '#f1f5f9',
                                        border: '1px solid #cbd5e1',
                                        color: '#475569',
                                        fontSize: '0.68rem',
                                        fontWeight: 800,
                                        cursor: 'pointer',
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        justifyContent: 'center',
                                        flexShrink: 0,
                                      }}
                                      title={`View all ${taskImages.length} images`}
                                    >
                                      +{taskImages.length - 3}
                                    </button>
                                  )}
                                </div>
                              )}

                              {/* Footer: Time & Open Thread Link */}
                              <div style={{ fontSize: '0.62rem', color: '#94a3b8', display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: '2px' }}>
                                <span>{latestComment?.createdAt ? new Date(latestComment.createdAt).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : ''}</span>
                                <span
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    setCommentModalTask(task);
                                  }}
                                  style={{ color: '#38bdf8', fontWeight: 700, fontSize: '0.64rem', cursor: 'pointer' }}
                                  title="Open full discussion & image upload thread"
                                >
                                  Thread &amp; Images →
                                </span>
                              </div>
                            </div>
                          );
                        })()}
                      </td>

                      {/* Actions */}
                      <td style={{ padding: '0.85rem 1rem', verticalAlign: 'middle', textAlign: 'right' }}>
                        <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.35rem' }}>
                          <button
                            onClick={() => setHistoryTask(task)}
                            title="View Complete Stage History"
                            style={{
                              padding: '0.35rem 0.5rem',
                              background: '#f8fafc',
                              border: '1px solid #cbd5e1',
                              borderRadius: '6px',
                              color: '#475569',
                              cursor: 'pointer',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '0.2rem',
                              fontSize: '0.7rem',
                              fontWeight: 700,
                            }}
                          >
                            <History size={13} />
                            <span>{task.stageHistory?.length || 0}</span>
                          </button>
                          {(isUserAdmin || canInputNewDesign) && (
                            <>
                              {task.isCatalogUploaded ? (
                                <span
                                  style={{
                                    padding: '0.3rem 0.55rem',
                                    fontSize: '0.7rem',
                                    background: '#ecfdf5',
                                    border: '1px solid #a7f3d0',
                                    color: '#059669',
                                    borderRadius: '6px',
                                    fontWeight: 800,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    whiteSpace: 'nowrap'
                                  }}
                                  title="Uploaded to Design Catalog"
                                >
                                  <CheckCircle2 size={11} /> In Catalog
                                </span>
                              ) : (
                                <button
                                  onClick={() => handleOpenUploadToCatalog(task)}
                                  title="Approve & Upload to Design Catalog"
                                  style={{
                                    padding: '0.32rem 0.55rem',
                                    background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                                    border: 'none',
                                    borderRadius: '6px',
                                    color: '#ffffff',
                                    cursor: 'pointer',
                                    fontSize: '0.72rem',
                                    fontWeight: 700,
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '3px',
                                    whiteSpace: 'nowrap',
                                    boxShadow: '0 2px 5px rgba(37, 99, 235, 0.25)'
                                  }}
                                >
                                  <UploadCloud size={12} /> To Catalog
                                </button>
                              )}
                              <button
                                onClick={() => handleOpenEdit(task)}
                                title="Edit Task"
                                style={{
                                  padding: '0.35rem 0.5rem',
                                  background: '#eff6ff',
                                  border: '1px solid #bfdbfe',
                                  borderRadius: '6px',
                                  color: '#1d4ed8',
                                  cursor: 'pointer',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                }}
                              >
                                <Edit2 size={13} />
                              </button>
                              {isUserAdmin && (
                                <button
                                  onClick={() => handleDeleteTask(task)}
                                  title="Delete Task"
                                  style={{
                                    padding: '0.35rem 0.5rem',
                                    background: '#fef2f2',
                                    border: '1px solid #fecaca',
                                    borderRadius: '6px',
                                    color: '#dc2626',
                                    cursor: 'pointer',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                  }}
                                >
                                  <Trash2 size={13} />
                                </button>
                              )}
                            </>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        </div>
          )}
        </div>
      )}

      {/* ─── MODAL: UPDATE STATUS & MULTI-IMAGE UPLOAD TO CLOUDFLARE R2 ─── */}
      {activeModalData && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
          onClick={() => !uploading && setActiveModalData(null)}
        >
          <div
            style={{
              position: 'relative',
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '560px',
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 20px 25px -5px rgba(0, 0, 0, 0.2), 0 10px 10px -5px rgba(0, 0, 0, 0.04)',
              maxHeight: '90vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Status & Proof Uploading Loading Screen */}
            {uploading && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(15, 23, 42, 0.85)',
                  backdropFilter: 'blur(12px)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 200,
                  borderRadius: '16px',
                  padding: '2.5rem 1.5rem',
                  animation: 'fadeIn 0.2s ease',
                  textAlign: 'center',
                }}
              >
                <div style={{ position: 'relative', width: '76px', height: '76px', marginBottom: '1.25rem' }}>
                  <div
                    style={{
                      position: 'absolute',
                      inset: '-3px',
                      borderRadius: '50%',
                      border: '3px solid transparent',
                      borderTopColor: '#38bdf8',
                      borderRightColor: '#6366f1',
                      borderBottomColor: '#ec4899',
                      animation: 'spin 1.2s cubic-bezier(0.5, 0, 0.5, 1) infinite',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      inset: '4px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 50%, #7c3aed 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ffffff',
                      boxShadow: '0 0 25px rgba(59, 130, 246, 0.7)',
                      animation: 'pulseGlow 2s ease-in-out infinite',
                    }}
                  >
                    <Upload size={30} />
                  </div>
                </div>

                <h3 style={{ margin: '0 0 0.4rem', fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>
                  Publishing Proofs & Status Update
                </h3>
                <p style={{ margin: '0 0 1.25rem', fontSize: '0.85rem', color: '#cbd5e1', maxWidth: '340px' }}>
                  Compressing and uploading high-resolution proofs directly to Cloudflare R2 bucket...
                </p>

                {/* Live Progress Bar with % */}
                <div style={{ width: '100%', maxWidth: '300px', marginBottom: '0.5rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.78rem', fontWeight: 800, color: '#38bdf8', marginBottom: '0.35rem' }}>
                    <span>Cloudflare R2 Direct Upload</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div style={{ height: '6px', background: 'rgba(255, 255, 255, 0.15)', borderRadius: '999px', overflow: 'hidden' }}>
                    <div style={{ width: `${Math.max(5, uploadProgress)}%`, height: '100%', background: 'linear-gradient(90deg, #38bdf8, #818cf8)', borderRadius: '999px', transition: 'width 0.2s ease' }} />
                  </div>
                </div>

                <div style={{ marginTop: '1rem', fontSize: '0.72rem', color: '#94a3b8', fontWeight: 600 }}>
                  Live Workflow Sync • Please do not close
                </div>
              </div>
            )}
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase', marginBottom: '0.15rem' }}>
                  {activeModalData.statusType || 'Workflow Update'}
                </div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                  Update & Upload Proof(s)
                </h3>
                <p style={{ margin: '0.15rem 0 0', fontSize: '0.78rem', color: '#64748b' }}>
                  Task: {activeModalData.task?.taskNo} • Design: {activeModalData.task?.designName}
                </p>
              </div>

              {!uploading && (
                <button
                  type="button"
                  onClick={() => setActiveModalData(null)}
                  style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
                >
                  <X size={20} />
                </button>
              )}
            </div>

            <form onSubmit={handleSubmitStatusUpdate} style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Status Selector */}
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                  Select Status
                </label>
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.45rem' }}>
                  {(activeModalData.category === 'drow_design'
                    ? DROW_STATUS_OPTIONS
                    : activeModalData.category === 'colour_matching'
                    ? COLOUR_MATCHING_OPTIONS
                    : (activeModalData.category === 'stage_3' || activeModalData.category === 'stage3')
                    ? STAGE_3_OPTIONS
                    : FINAL_DESIGN_OPTIONS
                  ).map((opt) => {
                    const isSelected = activeModalData.newStatus === opt.id;
                    return (
                      <button
                        type="button"
                        key={opt.id}
                        onClick={() => setActiveModalData((prev) => ({ ...prev, newStatus: opt.id }))}
                        style={{
                          padding: '0.45rem 0.75rem',
                          borderRadius: '8px',
                          border: isSelected ? `2px solid ${opt.color}` : '1px solid #cbd5e1',
                          background: isSelected ? opt.bg : '#ffffff',
                          color: isSelected ? opt.color : '#334155',
                          fontSize: '0.78rem',
                          fontWeight: 800,
                          cursor: 'pointer',
                          display: 'flex',
                          alignItems: 'center',
                          gap: '0.35rem',
                          boxShadow: isSelected ? `0 2px 6px ${opt.color}25` : 'none',
                        }}
                      >
                        {isSelected && <Check size={14} />}
                        <span>{opt.label}</span>
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Multi-Image File Input (Direct to Cloudflare R2) */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <Upload size={13} color="#2563eb" />
                    <span>Upload Images (Stored in Cloudflare R2)</span>
                  </label>
                  <span style={{ fontSize: '0.7rem', color: '#2563eb', fontWeight: 700 }}>
                    Multiple files supported
                  </span>
                </div>

                <div
                  onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                  onDrop={(e) => {
                    e.preventDefault();
                    e.stopPropagation();
                    const files = Array.from(e.dataTransfer.files || []).filter(f => f.type && f.type.startsWith('image/'));
                    if (files.length) {
                      setSelectedFiles((prev) => [...prev, ...files]);
                      files.forEach((file) => {
                        const reader = new FileReader();
                        reader.onloadend = () => {
                          setFilePreviews((prev) => [...prev, { name: file.name, size: file.size, previewUrl: reader.result }]);
                        };
                        reader.readAsDataURL(file);
                      });
                    }
                  }}
                  style={{
                    border: '2px dashed #93c5fd',
                    borderRadius: '10px',
                    padding: '1.25rem',
                    textAlign: 'center',
                    background: '#f8faff',
                    cursor: 'pointer',
                    position: 'relative',
                  }}
                  onClick={() => document.getElementById('r2-multi-file-input')?.click()}
                >
                  <input
                    id="r2-multi-file-input"
                    type="file"
                    multiple
                    accept={ACCEPTED_IMAGE_FORMATS}
                    onChange={handleFileChange}
                    style={{ display: 'none' }}
                  />
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginBottom: '0.4rem' }}>
                    <ImageIcon size={26} color="#3b82f6" />
                    <Clipboard size={22} color="#db2777" />
                  </div>
                  <div style={{ fontSize: '0.85rem', fontWeight: 700, color: '#1d4ed8' }}>
                    Drag &amp; Drop images here, paste from clipboard (Ctrl+V), or click to select
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '0.2rem' }}>
                    PNG, JPG, WEBP • Automatically compressed and uploaded to Cloudflare R2
                  </div>
                </div>

                {/* Previews of newly selected files */}
                {filePreviews.length > 0 && (
                  <div style={{ marginTop: '0.75rem' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 700, color: '#475569', marginBottom: '0.35rem' }}>
                      Selected ({filePreviews.length}):
                    </div>
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.5rem' }}>
                      {filePreviews.map((p, idx) => (
                        <div
                          key={idx}
                          style={{
                            width: '64px',
                            height: '64px',
                            borderRadius: '8px',
                            overflow: 'hidden',
                            border: '1px solid #bfdbfe',
                            position: 'relative',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.08)',
                          }}
                        >
                          <img src={p.previewUrl} alt={p.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                          <button
                            type="button"
                            onClick={(e) => {
                              e.stopPropagation();
                              handleRemoveSelectedFile(idx);
                            }}
                            style={{
                              position: 'absolute',
                              top: '2px',
                              right: '2px',
                              background: 'rgba(239, 68, 68, 0.9)',
                              color: '#ffffff',
                              border: 'none',
                              borderRadius: '50%',
                              width: '18px',
                              height: '18px',
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              cursor: 'pointer',
                              padding: 0,
                            }}
                          >
                            <X size={10} />
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}
              </div>

              {/* Note / Comments */}
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                  Comments / Note (Optional)
                </label>
                <textarea
                  rows={2}
                  value={uploadNote}
                  onChange={(e) => setUploadNote(e.target.value)}
                  placeholder="e.g. Swatch matched against Pantone 19-4052. Prepared for final print test..."
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.82rem',
                    color: '#0f172a',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              {/* External Output Link */}
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                  External File / Video Link (Optional)
                </label>
                <input
                  type="url"
                  value={uploadLink}
                  onChange={(e) => setUploadLink(e.target.value)}
                  placeholder="https://drive.google.com/... or Figma link"
                  style={{
                    width: '100%',
                    padding: '0.5rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.82rem',
                    color: '#0f172a',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Upload Progress Bar */}
              {uploading && (
                <div style={{ marginTop: '0.25rem' }}>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 700, color: '#2563eb', marginBottom: '0.25rem' }}>
                    <span>Storing to Cloudflare R2...</span>
                    <span>{uploadProgress}%</span>
                  </div>
                  <div style={{ height: '6px', background: '#dbeafe', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${uploadProgress}%`, height: '100%', background: '#2563eb', transition: 'width 0.2s ease' }} />
                  </div>
                </div>
              )}

              {/* Submit Buttons */}
              <div style={{ display: 'flex', gap: '0.75rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setActiveModalData(null)}
                  disabled={uploading}
                  style={{
                    flex: 1,
                    padding: '0.65rem 1rem',
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.85rem',
                    fontWeight: 700,
                    color: '#64748b',
                    cursor: uploading ? 'not-allowed' : 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploading}
                  style={{
                    flex: 2,
                    padding: '0.65rem 1rem',
                    background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 100%)',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.85rem',
                    fontWeight: 800,
                    color: '#ffffff',
                    cursor: uploading ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.25)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '0.4rem',
                  }}
                >
                  {uploading ? (
                    <>
                      <RefreshCw size={16} className="animate-spin" /> Storing to R2...
                    </>
                  ) : (
                    <>
                      <CheckCircle2 size={16} /> Save Status & Upload
                    </>
                  )}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── MODAL: DEDICATED MULTIPLE IMAGE UPLOAD (DRAG & DROP + COPY/PASTE) ─── */}
      {multipleUploadModalTask && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
          onClick={(e) => {
            if (e.target === e.currentTarget && !multiUploadLoading) {
              setMultipleUploadModalTask(null);
              setMultiUploadFiles([]);
              setMultiUploadPreviews([]);
            }
          }}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '580px',
              width: '100%',
              maxHeight: '90vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              border: '1px solid #e2e8f0',
              display: 'flex',
              flexDirection: 'column',
            }}
          >
            {/* Header */}
            <div
              style={{
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                background: '#f8fafc',
                borderTopLeftRadius: '16px',
                borderTopRightRadius: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#2563eb',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                  }}
                >
                  <Upload size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#0f172a' }}>
                    Upload Multiple Images
                  </h3>
                  <p style={{ margin: '2px 0 0', fontSize: '0.74rem', color: '#64748b' }}>
                    Design: <strong style={{ color: '#2563eb' }}>{multipleUploadModalTask.designName}</strong> • {multipleUploadModalTask.taskNo}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => {
                  if (!multiUploadLoading) {
                    setMultipleUploadModalTask(null);
                    setMultiUploadFiles([]);
                    setMultiUploadPreviews([]);
                  }
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '0.35rem',
                  borderRadius: '6px',
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Body */}
            <div style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.25rem' }}>
              {/* Drag & Drop & Paste Zone */}
              <div
                onDragOver={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingOverModal(true);
                }}
                onDragLeave={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingOverModal(false);
                }}
                onDrop={(e) => {
                  e.preventDefault();
                  e.stopPropagation();
                  setIsDraggingOverModal(false);
                  addMultiUploadFiles(e.dataTransfer.files);
                }}
                onClick={() => document.getElementById('modal-multi-image-file-input')?.click()}
                style={{
                  border: isDraggingOverModal ? '2.5px dashed #2563eb' : '2px dashed #93c5fd',
                  borderRadius: '12px',
                  padding: '1.75rem 1.25rem',
                  textAlign: 'center',
                  background: isDraggingOverModal ? '#eff6ff' : '#f8faff',
                  cursor: 'pointer',
                  transition: 'all 0.15s ease',
                  position: 'relative',
                }}
              >
                <input
                  id="modal-multi-image-file-input"
                  type="file"
                  multiple
                  accept={ACCEPTED_IMAGE_FORMATS}
                  onChange={(e) => {
                    addMultiUploadFiles(e.target.files);
                    e.target.value = '';
                  }}
                  style={{ display: 'none' }}
                />

                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                  <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#dbeafe', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#1d4ed8' }}>
                    <Upload size={22} />
                  </div>
                  <div style={{ width: '40px', height: '40px', borderRadius: '10px', background: '#fce7f3', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#be185d' }}>
                    <Clipboard size={22} />
                  </div>
                </div>

                <div style={{ fontSize: '0.92rem', fontWeight: 800, color: '#1e40af', marginBottom: '0.25rem' }}>
                  Drag &amp; Drop images here, or paste from clipboard
                </div>
                <div style={{ fontSize: '0.75rem', color: '#64748b' }}>
                  Press <kbd style={{ padding: '2px 6px', background: '#e2e8f0', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700, color: '#334155' }}>Ctrl+V</kbd> or <kbd style={{ padding: '2px 6px', background: '#e2e8f0', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 700, color: '#334155' }}>⌘V</kbd> to paste screenshot or copied image
                </div>
                <div style={{ fontSize: '0.7rem', color: '#94a3b8', marginTop: '0.35rem' }}>
                  or click here to browse files • Multiple images supported (JPG, PNG, WEBP)
                </div>
              </div>

              {/* Previews of Queued Images */}
              {multiUploadPreviews.length > 0 && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.5rem' }}>
                    <span style={{ fontSize: '0.78rem', fontWeight: 800, color: '#0f172a' }}>
                      Selected for Upload ({multiUploadPreviews.length}):
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        setMultiUploadFiles([]);
                        setMultiUploadPreviews([]);
                      }}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Clear All
                    </button>
                  </div>
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(95px, 1fr))', gap: '0.6rem', maxHeight: '180px', overflowY: 'auto', padding: '4px' }}>
                    {multiUploadPreviews.map((p, idx) => (
                      <div
                        key={idx}
                        style={{
                          borderRadius: '8px',
                          border: '1px solid #bfdbfe',
                          overflow: 'hidden',
                          position: 'relative',
                          background: '#f8fafc',
                          boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                        }}
                      >
                        <img
                          src={p.previewUrl}
                          alt={p.name}
                          style={{ width: '100%', height: '75px', objectFit: 'cover', display: 'block' }}
                        />
                        <button
                          type="button"
                          onClick={(e) => {
                            e.stopPropagation();
                            handleRemoveQueuedMultiFile(idx);
                          }}
                          style={{
                            position: 'absolute',
                            top: '3px',
                            right: '3px',
                            background: 'rgba(239, 68, 68, 0.9)',
                            color: '#ffffff',
                            border: 'none',
                            borderRadius: '50%',
                            width: '18px',
                            height: '18px',
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'center',
                            cursor: 'pointer',
                            fontSize: '0.7rem',
                            fontWeight: 800,
                            boxShadow: '0 1px 3px rgba(0,0,0,0.2)',
                          }}
                          title="Remove image"
                        >
                          ✕
                        </button>
                        <div style={{ padding: '0.2rem 0.35rem', fontSize: '0.65rem', color: '#475569', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                          {p.name}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {/* Progress Bar when Uploading */}
              {multiUploadLoading && (
                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 700, color: '#2563eb', marginBottom: '0.3rem' }}>
                    <span>Compressing &amp; uploading to Cloudflare R2...</span>
                    <span>{multiUploadProgress}%</span>
                  </div>
                  <div style={{ height: '7px', background: '#dbeafe', borderRadius: '4px', overflow: 'hidden' }}>
                    <div style={{ width: `${multiUploadProgress}%`, height: '100%', background: '#2563eb', transition: 'width 0.2s ease' }} />
                  </div>
                </div>
              )}

              {/* Existing Uploaded Images on Task */}
              {(() => {
                const existingTaskImages = Array.from(
                  new Set([
                    ...(Array.isArray(multipleUploadModalTask.outputImages) ? multipleUploadModalTask.outputImages : []),
                    ...(multipleUploadModalTask.outputImage ? [multipleUploadModalTask.outputImage] : []),
                    ...(Array.isArray(multipleUploadModalTask.finalDesignImages) ? multipleUploadModalTask.finalDesignImages : []),
                    ...(Array.isArray(multipleUploadModalTask.drowDesignImages) ? multipleUploadModalTask.drowDesignImages : []),
                    ...(Array.isArray(multipleUploadModalTask.colourMatchingImages) ? multipleUploadModalTask.colourMatchingImages : []),
                    ...(Array.isArray(multipleUploadModalTask.stage3Images) ? multipleUploadModalTask.stage3Images : []),
                  ])
                ).filter(Boolean);

                if (existingTaskImages.length === 0) return null;

                return (
                  <div style={{ borderTop: '1px solid #f1f5f9', paddingTop: '0.85rem' }}>
                    <div style={{ fontSize: '0.75rem', fontWeight: 800, color: '#64748b', textTransform: 'uppercase', marginBottom: '0.45rem' }}>
                      Currently Attached Images ({existingTaskImages.length}):
                    </div>
                    <div style={{ display: 'flex', gap: '0.5rem', flexWrap: 'wrap', maxHeight: '110px', overflowY: 'auto' }}>
                      {existingTaskImages.map((imgUrl, imgIdx) => (
                        <div
                          key={imgIdx}
                          onClick={() => handleOpenLightbox(existingTaskImages, imgIdx, `Design Images: ${multipleUploadModalTask.designName}`)}
                          style={{
                            width: '54px',
                            height: '54px',
                            borderRadius: '8px',
                            border: '1px solid #cbd5e1',
                            overflow: 'hidden',
                            cursor: 'pointer',
                            position: 'relative',
                            boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                          }}
                          title="Click to view image in full screen"
                        >
                          <img
                            src={getDisplayImageUrl(imgUrl)}
                            alt={`Attached ${imgIdx + 1}`}
                            style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                            onError={(e) => {
                              e.currentTarget.style.display = 'none';
                              const p = e.currentTarget.parentElement;
                              if (p) {
                                const fb = p.querySelector('.img-fb');
                                if (fb) fb.style.display = 'flex';
                              }
                            }}
                          />
                          <div
                            className="img-fb"
                            style={{
                              display: 'none',
                              width: '100%',
                              height: '100%',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: '#eff6ff',
                              color: '#2563eb',
                              fontSize: '0.7rem',
                              fontWeight: 800,
                            }}
                          >
                            {isTiffFile(imgUrl) ? 'TIFF' : 'IMG'}
                          </div>
                          {isTiffFile(imgUrl) && (
                            <span style={{ position: 'absolute', bottom: 0, right: 0, background: '#2563eb', color: '#fff', fontSize: '8px', fontWeight: 800, padding: '1px 3px', borderRadius: '3px 0 0 0' }}>
                              TIF
                            </span>
                          )}
                        </div>
                      ))}
                    </div>
                  </div>
                );
              })()}
            </div>

            {/* Footer */}
            <div
              style={{
                padding: '1rem 1.5rem',
                borderTop: '1px solid #e2e8f0',
                background: '#f8fafc',
                borderBottomLeftRadius: '16px',
                borderBottomRightRadius: '16px',
                display: 'flex',
                justifyContent: 'flex-end',
                gap: '0.65rem',
              }}
            >
              <button
                type="button"
                disabled={multiUploadLoading}
                onClick={() => {
                  setMultipleUploadModalTask(null);
                  setMultiUploadFiles([]);
                  setMultiUploadPreviews([]);
                }}
                style={{
                  padding: '0.55rem 1rem',
                  borderRadius: '8px',
                  border: '1px solid #cbd5e1',
                  background: '#ffffff',
                  color: '#475569',
                  fontSize: '0.8rem',
                  fontWeight: 700,
                  cursor: multiUploadLoading ? 'not-allowed' : 'pointer',
                }}
              >
                Cancel
              </button>
              <button
                type="button"
                disabled={multiUploadLoading || multiUploadFiles.length === 0}
                onClick={handleExecuteModalUpload}
                style={{
                  padding: '0.55rem 1.25rem',
                  borderRadius: '8px',
                  border: 'none',
                  background:
                    multiUploadFiles.length === 0 || multiUploadLoading
                      ? '#94a3b8'
                      : 'linear-gradient(135deg, #16a34a 0%, #15803d 100%)',
                  color: '#ffffff',
                  fontSize: '0.82rem',
                  fontWeight: 800,
                  cursor: multiUploadFiles.length === 0 || multiUploadLoading ? 'not-allowed' : 'pointer',
                  boxShadow: multiUploadFiles.length === 0 ? 'none' : '0 2px 8px rgba(22, 163, 74, 0.25)',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                {multiUploadLoading ? (
                  <>
                    <RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} />
                    <span>Uploading ({multiUploadProgress}%)...</span>
                  </>
                ) : (
                  <>
                    <Upload size={14} />
                    <span>Upload {multiUploadFiles.length > 0 ? `${multiUploadFiles.length} Image(s)` : 'Images'}</span>
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: STAGE AUDIT HISTORY ─────────────────────────────────── */}
      {historyTask && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
          onClick={() => setHistoryTask(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '650px',
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '85vh',
              overflowY: 'auto',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1.25rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase' }}>
                  Audit Trail & History
                </div>
                <h3 style={{ margin: 0, fontSize: '1.2rem', fontWeight: 800, color: '#0f172a' }}>
                  {historyTask.taskNo} -- {historyTask.designName}
                </h3>
              </div>
              <button
                onClick={() => setHistoryTask(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={20} />
              </button>
            </div>

            {(!historyTask.stageHistory || historyTask.stageHistory.length === 0) ? (
              <p style={{ color: '#64748b', fontSize: '0.85rem', textAlign: 'center', margin: '2rem 0' }}>
                No stage history recorded yet.
              </p>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
                {historyTask.stageHistory.slice().reverse().map((entry, idx) => {
                  const isComment = entry.category === 'comment' || entry.statusType === 'Comment' || entry.stage === 'Comment Added';
                  return (
                    <div
                      key={idx}
                      style={{
                        background: isComment ? '#faf5ff' : '#f8fafc',
                        borderRadius: '10px',
                        border: isComment ? '1px solid #e9d5ff' : '1px solid #e2e8f0',
                        padding: '0.85rem',
                      }}
                    >
                      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                        <span
                          style={{
                            fontSize: '0.72rem',
                            fontWeight: 800,
                            padding: '0.15rem 0.55rem',
                            borderRadius: '6px',
                            background: isComment ? '#f3e8ff' : '#eff6ff',
                            color: isComment ? '#7e22ce' : '#1d4ed8',
                            border: isComment ? '1px solid #d8b4fe' : '1px solid #bfdbfe',
                          }}
                        >
                          {isComment ? '💬 Comment' : `${entry.statusType ? `${entry.statusType}: ` : ''}${entry.stage}`}
                        </span>
                        <span style={{ fontSize: '0.7rem', color: '#64748b', fontWeight: 600 }}>
                          {new Date(entry.updatedAt).toLocaleString()}
                        </span>
                      </div>

                      <div style={{ fontSize: '0.78rem', color: '#334155', fontWeight: 600 }}>
                        {isComment ? 'Commented by: ' : 'Updated by: '}
                        <span style={{ color: '#0f172a', fontWeight: 700 }}>{entry.updatedByName || 'Designer'}</span>
                      </div>

                      {entry.note && (
                        <div style={{
                          margin: '0.4rem 0 0',
                          fontSize: '0.82rem',
                          color: isComment ? '#3b0764' : '#475569',
                          background: isComment ? '#ffffff' : 'transparent',
                          border: isComment ? '1px solid #f3e8ff' : 'none',
                          borderLeft: isComment ? '3px solid #9333ea' : 'none',
                          borderRadius: isComment ? '6px' : '0',
                          padding: isComment ? '0.45rem 0.65rem' : '0',
                          lineHeight: '1.4',
                          whiteSpace: 'pre-wrap'
                        }}>
                          &ldquo;{entry.note}&rdquo;
                        </div>
                      )}

                      {/* Stage Images */}
                      {(Array.isArray(entry.images) && entry.images.length > 0) && (
                        <div style={{ display: 'flex', gap: '0.4rem', marginTop: '0.5rem', flexWrap: 'wrap' }}>
                          {entry.images.map((imgUrl, i) => (
                            <div
                              key={i}
                              onClick={() => handleOpenLightbox(entry.images, i, `History Proof (${entry.stage})`)}
                              style={{
                                position: 'relative',
                                width: '44px',
                                height: '44px',
                                borderRadius: '6px',
                                overflow: 'hidden',
                                border: '1px solid #cbd5e1',
                                cursor: 'pointer',
                              }}
                              title={isTiffFile(imgUrl) ? "TIFF Proof (Click to view preview)" : "Click to view image"}
                            >
                              <img
                                src={getDisplayImageUrl(imgUrl)}
                                alt="proof"
                                style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                                onError={(e) => {
                                  e.currentTarget.style.display = 'none';
                                  const p = e.currentTarget.parentElement;
                                  if (p) {
                                    const fb = p.querySelector('.img-fb');
                                    if (fb) fb.style.display = 'flex';
                                  }
                                }}
                              />
                              <div
                                className="img-fb"
                                style={{
                                  display: 'none',
                                  width: '100%',
                                  height: '100%',
                                  alignItems: 'center',
                                  justifyContent: 'center',
                                  background: '#eff6ff',
                                  color: '#2563eb',
                                  fontSize: '0.65rem',
                                  fontWeight: 800,
                                }}
                              >
                                {isTiffFile(imgUrl) ? 'TIFF' : 'IMG'}
                              </div>
                              {isTiffFile(imgUrl) && (
                                <span style={{ position: 'absolute', bottom: 0, right: 0, background: '#2563eb', color: '#fff', fontSize: '7px', fontWeight: 800, padding: '1px 3px', borderRadius: '3px 0 0 0' }}>
                                  TIF
                                </span>
                              )}
                            </div>
                          ))}
                        </div>
                      )}
                    </div>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ─── MODAL: TASK COMMENTS & THREAD HISTORY ─────────────────────── */}
      {commentModalTask && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(4px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 9999,
            padding: '1rem',
          }}
          onClick={() => setCommentModalTask(null)}
        >
          <div
            style={{
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '580px',
              width: '100%',
              padding: '1.5rem',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              maxHeight: '85vh',
              display: 'flex',
              flexDirection: 'column',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Modal Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '1rem', borderBottom: '1px solid #e2e8f0', paddingBottom: '0.75rem' }}>
              <div>
                <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#2563eb', textTransform: 'uppercase', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <MessageSquare size={13} />
                  <span>Comments & History</span>
                </div>
                <h3 style={{ margin: '2px 0 0', fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                  {commentModalTask.taskNo} — {commentModalTask.designName}
                </h3>
              </div>
              <button
                onClick={() => setCommentModalTask(null)}
                style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Comments List */}
            <div style={{ flex: 1, overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.75rem', paddingRight: '0.25rem', marginBottom: '1rem', minHeight: '160px', maxHeight: '420px' }}>
              {(() => {
                const list = Array.isArray(commentModalTask.comments) && commentModalTask.comments.length > 0
                  ? commentModalTask.comments
                  : (commentModalTask.notes ? [{ text: commentModalTask.notes, authorName: 'Admin', createdAt: commentModalTask.updatedAt || commentModalTask.createdAt }] : []);

                if (list.length === 0) {
                  return (
                    <div style={{ textAlign: 'center', color: '#94a3b8', margin: 'auto 0', padding: '2rem 0' }}>
                      <MessageSquare size={36} color="#cbd5e1" style={{ margin: '0 auto 0.5rem' }} />
                      <p style={{ margin: 0, fontSize: '0.85rem' }}>No comments recorded yet.</p>
                      <span style={{ fontSize: '0.75rem', color: '#64748b' }}>Add a note or comment below to start the thread.</span>
                    </div>
                  );
                }

                return list.map((cmt, idx) => (
                  <div
                    key={idx}
                    style={{
                      background: '#f8fafc',
                      border: '1px solid #e2e8f0',
                      borderRadius: '12px',
                      padding: '0.75rem 1rem',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '0.3rem',
                    }}
                  >
                    <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <div style={{
                          width: '24px',
                          height: '24px',
                          borderRadius: '50%',
                          background: 'linear-gradient(135deg, #3b82f6, #1d4ed8)',
                          color: '#ffffff',
                          fontSize: '0.68rem',
                          fontWeight: 800,
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          textTransform: 'uppercase',
                        }}>
                          {(cmt.authorName || 'U').charAt(0)}
                        </div>
                        <span style={{ fontSize: '0.82rem', fontWeight: 800, color: '#0f172a' }}>
                          {cmt.authorName || 'User'}
                        </span>
                        {cmt.authorRole && (
                          <span style={{
                            fontSize: '0.62rem',
                            fontWeight: 700,
                            background: '#eff6ff',
                            color: '#2563eb',
                            border: '1px solid #bfdbfe',
                            borderRadius: '4px',
                            padding: '1px 5px',
                          }}>
                            {cmt.authorRole}
                          </span>
                        )}
                      </div>
                      <span style={{ fontSize: '0.68rem', color: '#94a3b8', fontWeight: 600 }}>
                        {cmt.createdAt ? new Date(cmt.createdAt).toLocaleString([], { month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit' }) : ''}
                      </span>
                    </div>
                    <div style={{ fontSize: '0.82rem', color: '#334155', lineHeight: '1.4', whiteSpace: 'pre-wrap', wordBreak: 'break-word', paddingLeft: '28px' }}>
                      {cmt.text}
                    </div>

                    {/* Comment Attached Images */}
                    {Array.isArray(cmt.images) && cmt.images.length > 0 && (
                      <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', paddingLeft: '28px', marginTop: '0.35rem' }}>
                        {cmt.images.map((imgUrl, imgIdx) => (
                          <div
                            key={imgIdx}
                            onClick={() => handleOpenLightbox(cmt.images, imgIdx, `Attached by ${cmt.authorName || 'User'}`)}
                            style={{
                              position: 'relative',
                              width: '46px',
                              height: '46px',
                              borderRadius: '6px',
                              overflow: 'hidden',
                              border: '1px solid #cbd5e1',
                              cursor: 'pointer',
                              background: '#f1f5f9',
                              boxShadow: '0 1px 3px rgba(0,0,0,0.06)',
                            }}
                            title={isTiffFile(imgUrl) ? "TIFF Artwork (Click to view full preview)" : "Click to view full image"}
                          >
                            <img
                              src={getDisplayImageUrl(imgUrl)}
                              alt="attachment"
                              style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                              onError={(e) => {
                                e.currentTarget.style.display = 'none';
                                const p = e.currentTarget.parentElement;
                                if (p) {
                                  const fb = p.querySelector('.img-fb');
                                  if (fb) fb.style.display = 'flex';
                                }
                              }}
                            />
                            <div
                              className="img-fb"
                              style={{
                                display: 'none',
                                width: '100%',
                                height: '100%',
                                alignItems: 'center',
                                justifyCenter: 'center',
                                background: '#eff6ff',
                                color: '#2563eb',
                                fontSize: '0.65rem',
                                fontWeight: 800,
                              }}
                            >
                              {isTiffFile(imgUrl) ? 'TIFF' : 'IMG'}
                            </div>
                            {isTiffFile(imgUrl) && (
                              <span style={{ position: 'absolute', bottom: 0, right: 0, background: '#2563eb', color: '#fff', fontSize: '7px', fontWeight: 800, padding: '1px 3px', borderRadius: '3px 0 0 0' }}>
                                TIF
                              </span>
                            )}
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                ));
              })()}
            </div>

            {/* Add New Comment & Image Upload Box */}
            <div style={{ borderTop: '1px solid #e2e8f0', paddingTop: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <span>Commenting as <strong style={{ color: '#0f172a' }}>{currentUser?.name || currentUser?.username || 'You'}</strong></span>
                <span style={{ fontSize: '0.68rem', color: '#94a3b8' }}>Paste image with Ctrl+V or attach below</span>
              </div>

              {/* Attached Images Previews in Modal */}
              {modalCommentImages.length > 0 && (
                <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap', background: '#f8fafc', padding: '0.4rem', borderRadius: '8px', border: '1px solid #e2e8f0' }}>
                  {modalCommentImages.map((img, iIdx) => (
                    <div key={iIdx} style={{ position: 'relative', width: '44px', height: '44px', borderRadius: '6px', overflow: 'hidden', border: '1px solid #cbd5e1' }}>
                      <img src={img.previewUrl} alt="preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      <button
                        type="button"
                        onClick={() => setModalCommentImages((prev) => prev.filter((_, idx) => idx !== iIdx))}
                        style={{
                          position: 'absolute',
                          top: 1,
                          right: 1,
                          background: 'rgba(0,0,0,0.7)',
                          color: '#fff',
                          border: 'none',
                          borderRadius: '50%',
                          width: '15px',
                          height: '15px',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          cursor: 'pointer',
                          padding: 0,
                        }}
                      >
                        <X size={10} />
                      </button>
                    </div>
                  ))}
                </div>
              )}

              <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'flex-end' }}>
                <textarea
                  value={modalCommentDraft}
                  onChange={(e) => setModalCommentDraft(e.target.value)}
                  placeholder="Type a new comment... (Paste images directly with Ctrl+V)"
                  rows={2}
                  autoFocus
                  style={{
                    flex: 1,
                    padding: '0.5rem 0.75rem',
                    fontSize: '0.82rem',
                    borderRadius: '8px',
                    border: '1.5px solid #cbd5e1',
                    outline: 'none',
                    fontFamily: 'inherit',
                    resize: 'none',
                    boxSizing: 'border-box',
                  }}
                  onPaste={(e) => {
                    const items = e.clipboardData?.items;
                    if (items) {
                      for (let i = 0; i < items.length; i++) {
                        if (items[i].type.indexOf('image') !== -1) {
                          const file = items[i].getAsFile();
                          if (file) {
                            const previewUrl = URL.createObjectURL(file);
                            setModalCommentImages((prev) => [...prev, { file, previewUrl }]);
                          }
                        }
                      }
                    }
                  }}
                  onKeyDown={(e) => {
                    if (e.key === 'Enter' && (e.ctrlKey || e.metaKey)) {
                      e.preventDefault();
                      if ((modalCommentDraft.trim() || modalCommentImages.length > 0) && !isPostingModalComment) {
                        setIsPostingModalComment(true);
                        handleSaveComment(commentModalTask._id, modalCommentDraft, modalCommentImages)
                          .finally(() => setIsPostingModalComment(false));
                      }
                    }
                  }}
                />

                {/* Attach Image button */}
                <label
                  style={{
                    padding: '0.6rem 0.75rem',
                    borderRadius: '8px',
                    background: '#f1f5f9',
                    color: '#334155',
                    border: '1.5px solid #cbd5e1',
                    fontWeight: 700,
                    fontSize: '0.78rem',
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    height: '42px',
                    boxSizing: 'border-box',
                  }}
                  title="Attach images from computer"
                >
                  <ImageIcon size={15} color="#2563eb" />
                  <span>Image</span>
                  <input
                    type="file"
                    multiple
                    accept={ACCEPTED_IMAGE_FORMATS}
                    style={{ display: 'none' }}
                    onChange={(e) => {
                      if (e.target.files && e.target.files.length > 0) {
                        const rawFiles = Array.from(e.target.files);
                        const validFiles = rawFiles.filter(f => !isTiffFile(f));
                        if (rawFiles.length > validFiles.length) {
                          alert('TIFF files (.tif/.tiff) are not allowed. Please upload JPG, PNG, WEBP, or standard image formats.');
                        }
                        if (validFiles.length > 0) {
                          const newFiles = validFiles.map((f) => ({
                            file: f,
                            previewUrl: URL.createObjectURL(f),
                          }));
                          setModalCommentImages((prev) => [...prev, ...newFiles]);
                        }
                      }
                    }}
                  />
                </label>

                <button
                  type="button"
                  disabled={(!modalCommentDraft.trim() && modalCommentImages.length === 0) || isPostingModalComment}
                  onClick={() => {
                    if ((modalCommentDraft.trim() || modalCommentImages.length > 0) && !isPostingModalComment) {
                      setIsPostingModalComment(true);
                      handleSaveComment(commentModalTask._id, modalCommentDraft, modalCommentImages)
                        .finally(() => setIsPostingModalComment(false));
                    }
                  }}
                  style={{
                    padding: '0.6rem 1rem',
                    borderRadius: '8px',
                    background: (modalCommentDraft.trim() || modalCommentImages.length > 0) ? '#2563eb' : '#94a3b8',
                    color: '#ffffff',
                    border: 'none',
                    fontWeight: 800,
                    fontSize: '0.8rem',
                    cursor: (modalCommentDraft.trim() || modalCommentImages.length > 0) ? 'pointer' : 'not-allowed',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '5px',
                    height: '42px',
                    boxSizing: 'border-box',
                  }}
                >
                  {isPostingModalComment ? (
                    <RefreshCw size={14} style={{ animation: 'spin 1s linear infinite' }} />
                  ) : (
                    <Send size={14} />
                  )}
                  <span>Send</span>
                </button>
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ─── MODAL: FULL RESOLUTION IMAGE LIGHTBOX ─────────────────────── */}
      {lightboxImages && (() => {
        const activeImg = lightboxImages.images[lightboxImages.activeIndex];
        const isTiff = isTiffFile(activeImg);
        const displayActiveSrc = getDisplayImageUrl(activeImg);

        return (
          <div
            style={{
              position: 'fixed',
              inset: 0,
              background: 'rgba(0, 0, 0, 0.92)',
              zIndex: 10000,
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              padding: '1rem',
            }}
            onClick={() => setLightboxImages(null)}
          >
            <div
              style={{
                position: 'absolute',
                top: '1rem',
                right: '1rem',
                display: 'flex',
                gap: '0.75rem',
                alignItems: 'center',
                zIndex: 10001,
              }}
            >
              {isTiff && (
                <span style={{ background: '#2563eb', color: '#fff', fontSize: '0.72rem', fontWeight: 800, padding: '4px 8px', borderRadius: '6px' }}>
                  TIFF Artwork Preview
                </span>
              )}
              <a
                href={activeImg}
                target="_blank"
                rel="noopener noreferrer"
                download
                onClick={(e) => e.stopPropagation()}
                style={{
                  color: '#ffffff',
                  background: 'rgba(255,255,255,0.2)',
                  padding: '0.4rem 0.75rem',
                  borderRadius: '8px',
                  fontSize: '0.78rem',
                  fontWeight: 700,
                  textDecoration: 'none',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '0.35rem',
                }}
              >
                <Download size={14} /> Download Original {isTiff ? 'TIFF' : 'File'}
              </a>
              <button
                onClick={() => setLightboxImages(null)}
                style={{
                  background: 'rgba(255,255,255,0.2)',
                  border: 'none',
                  color: '#ffffff',
                  borderRadius: '8px',
                  width: '32px',
                  height: '32px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                }}
              >
                <X size={18} />
              </button>
            </div>

            <div
              style={{
                maxWidth: '90vw',
                maxHeight: '80vh',
                borderRadius: '10px',
                overflow: 'hidden',
                boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.5)',
                background: '#0f172a',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              onClick={(e) => e.stopPropagation()}
            >
              <img
                src={displayActiveSrc}
                alt={lightboxImages.title}
                style={{ maxWidth: '100%', maxHeight: '80vh', objectFit: 'contain', display: 'block' }}
              />
            </div>

            {lightboxImages.images.length > 1 && (
              <div
                style={{
                  display: 'flex',
                  gap: '0.5rem',
                  marginTop: '1rem',
                  background: 'rgba(0,0,0,0.5)',
                  padding: '0.5rem',
                  borderRadius: '10px',
                }}
                onClick={(e) => e.stopPropagation()}
              >
                {lightboxImages.images.map((img, i) => (
                  <div
                    key={i}
                    onClick={() => setLightboxImages((prev) => ({ ...prev, activeIndex: i }))}
                    style={{
                      width: '42px',
                      height: '42px',
                      borderRadius: '6px',
                      overflow: 'hidden',
                      border: i === lightboxImages.activeIndex ? '2px solid #3b82f6' : '1px solid rgba(255,255,255,0.4)',
                      cursor: 'pointer',
                      opacity: i === lightboxImages.activeIndex ? 1 : 0.6,
                    }}
                  >
                    <img src={getDisplayImageUrl(img)} alt="" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  </div>
                ))}
              </div>
            )}
          </div>
        );
      })()}

      {/* ─── Create / Edit Design Task Modal ─────────────────────────────── */}
      {showCreateModal && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem',
          }}
          onClick={() => setShowCreateModal(false)}
        >
          <div
            style={{
              position: 'relative',
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '680px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              border: '1px solid #cbd5e1',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Create / Update Modal Loading Screen */}
            {(savingTask || uploadingSampleImage) && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(15, 23, 42, 0.85)',
                  backdropFilter: 'blur(12px)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 200,
                  borderRadius: '16px',
                  padding: '2.5rem 1.5rem',
                  animation: 'fadeIn 0.2s ease',
                  textAlign: 'center',
                }}
              >
                {/* Glowing Multi-Ring Pulse */}
                <div style={{ position: 'relative', width: '84px', height: '84px', marginBottom: '1.5rem' }}>
                  <div
                    style={{
                      position: 'absolute',
                      inset: '-4px',
                      borderRadius: '50%',
                      border: '3px solid transparent',
                      borderTopColor: '#38bdf8',
                      borderRightColor: '#818cf8',
                      borderBottomColor: '#ec4899',
                      animation: 'spin 1.2s cubic-bezier(0.5, 0, 0.5, 1) infinite',
                    }}
                  />
                  <div
                    style={{
                      position: 'absolute',
                      inset: '4px',
                      borderRadius: '50%',
                      background: 'linear-gradient(135deg, #1d4ed8 0%, #2563eb 50%, #7c3aed 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      color: '#ffffff',
                      boxShadow: '0 0 30px rgba(59, 130, 246, 0.7)',
                      animation: 'pulseGlow 2s ease-in-out infinite',
                    }}
                  >
                    <Sparkles size={34} />
                  </div>
                </div>

                <h3 style={{ margin: '0 0 0.45rem', fontSize: '1.35rem', fontWeight: 800, color: '#ffffff', letterSpacing: '-0.02em' }}>
                  {uploadingSampleImage
                    ? 'Compressing & Storing Artwork to R2'
                    : editingId
                    ? 'Updating Design Task & Workflow'
                    : 'Publishing New Design to Live Workflow'}
                </h3>
                <p style={{ margin: '0 0 1.75rem', fontSize: '0.86rem', color: '#cbd5e1', maxWidth: '380px', lineHeight: 1.5 }}>
                  {uploadingSampleImage
                    ? 'Optimizing high-res image and streaming to Cloudflare R2 bucket with secure CDN links...'
                    : 'Saving design specifications, updating team assignments and synchronizing live ERP pipeline...'}
                </p>

                {/* Animated Gradient Bar */}
                <div
                  style={{
                    width: '100%',
                    maxWidth: '340px',
                    height: '6px',
                    background: 'rgba(255, 255, 255, 0.15)',
                    borderRadius: '999px',
                    overflow: 'hidden',
                    position: 'relative',
                    marginBottom: '1.5rem',
                  }}
                >
                  <div
                    style={{
                      position: 'absolute',
                      top: 0,
                      left: 0,
                      bottom: 0,
                      width: '60%',
                      background: 'linear-gradient(90deg, #38bdf8, #818cf8, #ec4899, #38bdf8)',
                      backgroundSize: '200% 100%',
                      borderRadius: '999px',
                      animation: 'shimmer 1.8s infinite linear',
                    }}
                  />
                </div>

                {/* Realtime Pipeline Steps */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', width: '100%', maxWidth: '340px' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', fontSize: '0.8rem', color: '#e2e8f0', background: 'rgba(255, 255, 255, 0.08)', padding: '0.5rem 0.85rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                    <CheckCircle2 size={15} color="#34d399" />
                    <span>Design specs & designer tags verified</span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem', fontSize: '0.8rem', color: '#e2e8f0', background: 'rgba(255, 255, 255, 0.08)', padding: '0.5rem 0.85rem', borderRadius: '10px', border: '1px solid rgba(255, 255, 255, 0.12)' }}>
                    <RefreshCw size={14} className="spin-loader" color="#38bdf8" />
                    <span>{uploadingSampleImage ? 'Transmitting sample media to Cloudflare R2' : 'Synchronizing live database records'}</span>
                  </div>
                </div>

                <div style={{ marginTop: '1.25rem', fontSize: '0.72rem', color: '#94a3b8', fontWeight: 600 }}>
                  🔒 Master Admin Live Sync • Please do not close this window
                </div>
              </div>
            )}
            {/* Modal Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
                background: '#f8fafc',
                borderTopLeftRadius: '16px',
                borderTopRightRadius: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '36px',
                    height: '36px',
                    borderRadius: '8px',
                    background: '#eff6ff',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#2563eb',
                  }}
                >
                  <Sparkles size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                    {editingId ? 'Edit Design Task' : 'Input New Design'}
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.75rem', color: '#64748b' }}>
                    Assign designers, colour matching staff, fabrics & sample reference media
                  </p>
                </div>
              </div>
              <button
                onClick={() => setShowCreateModal(false)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '0.35rem',
                  borderRadius: '6px',
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleSubmitTask} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                    Design Date
                  </label>
                  <input
                    type="date"
                    required
                    value={taskFormData.date}
                    onChange={(e) => setTaskFormData((prev) => ({ ...prev, date: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '0.52rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem',
                      color: '#0f172a',
                      boxSizing: 'border-box',
                      outline: 'none',
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                    Priority
                  </label>
                  <select
                    value={taskFormData.priority}
                    onChange={(e) => setTaskFormData((prev) => ({ ...prev, priority: e.target.value }))}
                    style={{
                      width: '100%',
                      padding: '0.52rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem',
                      color: '#0f172a',
                      boxSizing: 'border-box',
                      outline: 'none',
                    }}
                  >
                    <option value="Urgent">🔴 Urgent</option>
                    <option value="High">🟠 High</option>
                    <option value="Medium">🟡 Medium</option>
                    <option value="Low">🟢 Low</option>
                  </select>
                </div>
              </div>

              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.35rem' }}>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', margin: 0 }}>
                    Design Name <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <span style={{ color: '#64748b', fontWeight: 500, fontSize: '0.7rem' }}>
                    {editingId ? 'Editable (Must be unique)' : 'Editable (Auto-assigned initial)'}
                  </span>
                </div>
                <input
                  type="text"
                  name="designName"
                  value={taskFormData.designName}
                  onChange={(e) => {
                    designNameEditedRef.current = true;
                    setTaskFormData((prev) => ({ ...prev, designName: e.target.value }));
                  }}
                  placeholder="e.g. SM-01, ED-709..."
                  required
                  style={{
                    width: '100%',
                    padding: '0.52rem 0.75rem',
                    borderRadius: '8px',
                    border: `1.5px solid ${isDuplicateTaskName ? '#ef4444' : '#cbd5e1'}`,
                    fontSize: '0.95rem',
                    fontWeight: 800,
                    color: isDuplicateTaskName ? '#dc2626' : '#2563eb',
                    background: '#ffffff',
                    boxSizing: 'border-box',
                    letterSpacing: '0.03em',
                    outline: 'none',
                    boxShadow: isDuplicateTaskName ? '0 0 0 3px rgba(239, 68, 68, 0.12)' : 'none',
                    transition: 'all 0.15s ease'
                  }}
                />
                {isDuplicateTaskName && (
                  <div style={{ color: '#dc2626', fontSize: '0.74rem', fontWeight: 700, marginTop: '0.35rem', display: 'flex', alignItems: 'center', gap: '0.35rem' }}>
                    <span>⚠️</span> A sample design named &ldquo;{taskFormData.designName.trim()}&rdquo; already exists. Design name must be unique.
                  </div>
                )}
              </div>

              {/* Category & Colors */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '1rem' }}>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                    Category
                  </label>
                  <input
                    type="text"
                    list="sample-modal-categories"
                    placeholder="e.g. ALLOWER, KURTI-SET, DUPATTA..."
                    value={taskFormData.category}
                    onChange={(e) => setTaskFormData((prev) => ({ ...prev, category: e.target.value.toUpperCase() }))}
                    style={{
                      width: '100%',
                      padding: '0.52rem 0.75rem',
                      borderRadius: '8px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.85rem',
                      color: '#0f172a',
                      boxSizing: 'border-box',
                      outline: 'none',
                    }}
                  />
                  <datalist id="sample-modal-categories">
                    {(Array.isArray(printConfig.categories) && printConfig.categories.length > 0
                      ? printConfig.categories
                      : ['ALLOWER', 'KURTI-SET', 'DUPATTA', 'SUIT', 'TOP', 'BOTTOM', 'SAREE']
                    ).map((c, idx) => (
                      <option key={idx} value={c} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                    Colors / Shade
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {getColorHex(taskFormData.colors) && (
                      <span
                        style={{
                          width: '18px',
                          height: '18px',
                          borderRadius: '4px',
                          backgroundColor: getColorHex(taskFormData.colors),
                          border: '1px solid #cbd5e1',
                          flexShrink: 0
                        }}
                      />
                    )}
                    <input
                      type="text"
                      list="sample-modal-colors"
                      placeholder="e.g. Yellow, Sky Blue, Navy..."
                      value={taskFormData.colors}
                      onChange={(e) => setTaskFormData((prev) => ({ ...prev, colors: e.target.value }))}
                      style={{
                        width: '100%',
                        padding: '0.52rem 0.75rem',
                        borderRadius: '8px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.85rem',
                        color: '#0f172a',
                        boxSizing: 'border-box',
                        outline: 'none',
                      }}
                    />
                  </div>
                  <datalist id="sample-modal-colors">
                    {COLOR_NAMES.map((col, idx) => (
                      <option key={idx} value={col} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* Multi-Select: Party / Client */}
              <MultiSelectBox
                label="Party / Client"
                icon={Building2}
                options={allAvailableParties}
                selected={taskFormData.parties || []}
                onChange={(selected) => setTaskFormData((prev) => ({ ...prev, parties: selected, party: selected[0] || '' }))}
                tagTheme={{ bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' }}
              />

              {/* Multi-Select: Designers */}
              <MultiSelectBox
                label="Assigned Designers"
                icon={User}
                options={printConfig.designers || []}
                selected={taskFormData.designers || []}
                onChange={(selected) => setTaskFormData((prev) => ({ ...prev, designers: selected }))}
                tagTheme={{ bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' }}
              />

              {/* Multi-Select: Colour Matching Staff */}
              <MultiSelectBox
                label="Colour Matching Staff"
                icon={Palette}
                options={printConfig.designers || []}
                selected={taskFormData.colourMatches || []}
                onChange={(selected) => setTaskFormData((prev) => ({ ...prev, colourMatches: selected }))}
                tagTheme={{ bg: '#fdf2f8', color: '#db2777', border: '#fbcfe8' }}
              />

              {/* Multi-Select: Fabrics */}
              <MultiSelectBox
                label="Fabric"
                icon={Scissors}
                options={printConfig.fabrics || []}
                selected={taskFormData.fabrics || []}
                onChange={(selected) => setTaskFormData((prev) => ({ ...prev, fabrics: selected }))}
                tagTheme={{ bg: '#f0f9ff', color: '#0369a1', border: '#bae6fd' }}
              />

              {/* Sample Reference Image Upload (to Cloudflare R2) */}
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                  Sample Reference Image (Stored in Cloudflare R2)
                </label>
                {taskFormData.sampleImage ? (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem', padding: '0.65rem', border: '1px solid #bfdbfe', background: '#eff6ff', borderRadius: '8px' }}>
                    <img
                      src={taskFormData.sampleImage}
                      alt="Sample"
                      style={{ width: '48px', height: '48px', borderRadius: '6px', objectFit: 'cover', border: '1px solid #cbd5e1' }}
                    />
                    <div style={{ flex: 1, minWidth: 0 }}>
                      <p style={{ margin: 0, fontSize: '0.78rem', fontWeight: 700, color: '#1e40af', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {taskFormData.sampleImage}
                      </p>
                      <span style={{ fontSize: '0.7rem', color: '#16a34a', fontWeight: 700 }}>✓ Uploaded to R2</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setTaskFormData((prev) => ({ ...prev, sampleImage: '' }))}
                      style={{
                        padding: '0.3rem 0.5rem',
                        background: '#fee2e2',
                        color: '#dc2626',
                        border: 'none',
                        borderRadius: '6px',
                        cursor: 'pointer',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                      }}
                    >
                      Remove
                    </button>
                  </div>
                ) : (
                  <div
                    onDragOver={(e) => { e.preventDefault(); e.stopPropagation(); }}
                    onDrop={(e) => {
                      e.preventDefault();
                      e.stopPropagation();
                      const file = e.dataTransfer.files?.[0];
                      if (file) processSampleFile(file);
                    }}
                    style={{
                      border: '2px dashed #93c5fd',
                      borderRadius: '8px',
                      padding: '1rem',
                      textAlign: 'center',
                      background: '#f8faff',
                      cursor: 'pointer',
                    }}
                    onClick={() => document.getElementById('task-sample-file-input')?.click()}
                  >
                    <input
                      id="task-sample-file-input"
                      type="file"
                      accept={ACCEPTED_IMAGE_FORMATS}
                      style={{ display: 'none' }}
                      onChange={handleSampleImageUpload}
                    />
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '0.4rem', marginBottom: '0.35rem' }}>
                      <Upload size={20} color="#2563eb" />
                      <Clipboard size={18} color="#db2777" />
                    </div>
                    <p style={{ margin: 0, fontSize: '0.82rem', fontWeight: 700, color: '#1e40af' }}>
                      {uploadingSampleImage ? 'Compressing & Uploading to R2...' : 'Drag & drop, paste (Ctrl+V), or click to select sample image'}
                    </p>
                    <p style={{ margin: '0.2rem 0 0', fontSize: '0.7rem', color: '#64748b' }}>
                      JPG, PNG, WebP up to 10MB
                    </p>
                  </div>
                )}
              </div>

              {/* Sample Link or Reference Video */}
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                  Sample Video / Reference URL (Optional)
                </label>
                <input
                  type="url"
                  placeholder="https://drive.google.com/... or YouTube / Figma link"
                  value={taskFormData.sampleLink}
                  onChange={(e) => setTaskFormData((prev) => ({ ...prev, sampleLink: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '0.52rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    color: '#0f172a',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Notes */}
              <div>
                <label style={{ fontSize: '0.75rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.35rem', display: 'block' }}>
                  Design Notes / Instructions (Optional)
                </label>
                <textarea
                  rows={2}
                  placeholder="Specific requirements, pantone codes, repeat instructions..."
                  value={taskFormData.notes}
                  onChange={(e) => setTaskFormData((prev) => ({ ...prev, notes: e.target.value }))}
                  style={{
                    width: '100%',
                    padding: '0.52rem 0.75rem',
                    borderRadius: '8px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.85rem',
                    color: '#0f172a',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Modal Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateModal(false)}
                  style={{
                    padding: '0.55rem 1.1rem',
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={savingTask || uploadingSampleImage || isDuplicateTaskName}
                  style={{
                    padding: '0.55rem 1.35rem',
                    background: isDuplicateTaskName ? '#94a3b8' : 'linear-gradient(135deg, #2563eb, #1d4ed8)',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: '#ffffff',
                    cursor: (savingTask || uploadingSampleImage || isDuplicateTaskName) ? 'not-allowed' : 'pointer',
                    boxShadow: isDuplicateTaskName ? 'none' : '0 2px 6px rgba(37,99,235,0.25)',
                    opacity: isDuplicateTaskName ? 0.7 : 1,
                  }}
                >
                  {savingTask ? 'Saving Design Task...' : (editingId ? 'Update Design Task' : 'Create Design Task')}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* ─── UPLOAD SAMPLE DESIGN TO DESIGN CATALOG MODAL ─── */}
      {catalogUploadModalTask && (
        <div
          style={{
            position: 'fixed',
            inset: 0,
            background: 'rgba(15, 23, 42, 0.65)',
            backdropFilter: 'blur(5px)',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            zIndex: 10000,
            padding: '1rem',
          }}
          onClick={() => setCatalogUploadModalTask(null)}
        >
          <div
            style={{
              position: 'relative',
              background: '#ffffff',
              borderRadius: '16px',
              maxWidth: '620px',
              width: '100%',
              maxHeight: '92vh',
              overflowY: 'auto',
              boxShadow: '0 25px 50px -12px rgba(0, 0, 0, 0.25)',
              border: '1px solid #cbd5e1',
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {/* Header */}
            <div
              style={{
                display: 'flex',
                justifyContent: 'space-between',
                alignItems: 'center',
                padding: '1.25rem 1.5rem',
                borderBottom: '1px solid #e2e8f0',
                background: 'linear-gradient(135deg, #eff6ff 0%, #ffffff 100%)',
                borderTopLeftRadius: '16px',
                borderTopRightRadius: '16px',
              }}
            >
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                <div
                  style={{
                    width: '38px',
                    height: '38px',
                    borderRadius: '10px',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.3)',
                  }}
                >
                  <UploadCloud size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.15rem', fontWeight: 800, color: '#0f172a' }}>
                    Upload to Design Catalog
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.75rem', color: '#64748b' }}>
                    Approve sample <strong>{catalogUploadModalTask.designName}</strong> and publish directly into live Design Catalog
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setCatalogUploadModalTask(null)}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#94a3b8',
                  cursor: 'pointer',
                  padding: '0.35rem',
                  borderRadius: '6px',
                }}
              >
                <X size={20} />
              </button>
            </div>

            {/* Form */}
            <form onSubmit={handleConfirmCatalogUpload} style={{ padding: '1.5rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Artwork & Target Name Header */}
              <div style={{ display: 'flex', gap: '1rem', alignItems: 'center', background: '#f8fafc', padding: '0.85rem', borderRadius: '12px', border: '1px solid #e2e8f0' }}>
                <div style={{ width: '80px', height: '80px', borderRadius: '8px', overflow: 'hidden', background: '#e2e8f0', flexShrink: 0, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                  {catalogUploadForm.imageUrl ? (
                    <img src={catalogUploadForm.imageUrl} alt="Catalog Design Preview" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                  ) : (
                    <ImageIcon size={28} color="#94a3b8" />
                  )}
                </div>
                <div style={{ flex: 1, minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '0.25rem' }}>
                    <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#1d4ed8', background: '#eff6ff', padding: '2px 7px', borderRadius: '4px', border: '1px solid #bfdbfe' }}>
                      SOURCE: {catalogUploadModalTask.designName}
                    </span>
                    <span style={{ fontSize: '0.7rem', color: '#64748b' }}>➔ Design Catalog</span>
                  </div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', display: 'block', marginBottom: '0.2rem' }}>
                    Catalog Design Name / Number <span style={{ color: '#ef4444' }}>*</span>
                  </label>
                  <input
                    type="text"
                    required
                    value={catalogUploadForm.designName}
                    onChange={(e) => setCatalogUploadForm(prev => ({ ...prev, designName: e.target.value.toUpperCase() }))}
                    placeholder="e.g. ED-720..."
                    style={{
                      width: '100%',
                      padding: '0.45rem 0.65rem',
                      borderRadius: '6px',
                      border: '1.5px solid #2563eb',
                      fontSize: '0.92rem',
                      fontWeight: 800,
                      color: '#1d4ed8',
                      boxSizing: 'border-box',
                      outline: 'none',
                    }}
                  />
                  {/* Quick select pills */}
                  <div style={{ display: 'flex', gap: '6px', marginTop: '0.35rem', flexWrap: 'wrap' }}>
                    {catalogUploadForm.recommendedDesignName && (
                      <button
                        type="button"
                        onClick={() => setCatalogUploadForm(prev => ({ ...prev, designName: prev.recommendedDesignName }))}
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          border: catalogUploadForm.designName === catalogUploadForm.recommendedDesignName ? '1.5px solid #2563eb' : '1px solid #bfdbfe',
                          background: catalogUploadForm.designName === catalogUploadForm.recommendedDesignName ? '#eff6ff' : '#ffffff',
                          color: '#1d4ed8',
                          cursor: 'pointer'
                        }}
                      >
                        ⚡ Use Next ED No: <b>{catalogUploadForm.recommendedDesignName}</b>
                      </button>
                    )}
                    {catalogUploadForm.sampleDesignName && (
                      <button
                        type="button"
                        onClick={() => setCatalogUploadForm(prev => ({ ...prev, designName: prev.sampleDesignName }))}
                        style={{
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          borderRadius: '4px',
                          border: catalogUploadForm.designName === catalogUploadForm.sampleDesignName ? '1.5px solid #2563eb' : '1px solid #bfdbfe',
                          background: catalogUploadForm.designName === catalogUploadForm.sampleDesignName ? '#eff6ff' : '#ffffff',
                          color: '#1d4ed8',
                          cursor: 'pointer'
                        }}
                      >
                        🔖 Keep Sample Name: <b>{catalogUploadForm.sampleDesignName}</b>
                      </button>
                    )}
                  </div>
                </div>
              </div>

              {/* Grid 2-col parameters */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.3rem', display: 'block' }}>
                    Category
                  </label>
                  <input
                    type="text"
                    list="catalog-upload-categories"
                    value={catalogUploadForm.category}
                    onChange={(e) => setCatalogUploadForm(prev => ({ ...prev, category: e.target.value.toUpperCase() }))}
                    placeholder="e.g. ALLOWER, KURTI-SET, DUPATTA..."
                    style={{
                      width: '100%',
                      padding: '0.48rem 0.65rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />
                  <datalist id="catalog-upload-categories">
                    {(Array.isArray(printConfig.categories) && printConfig.categories.length > 0
                      ? printConfig.categories
                      : ['ALLOWER', 'KURTI-SET', 'DUPATTA', 'SUIT', 'TOP', 'BOTTOM', 'SAREE']
                    ).map((c, idx) => (
                      <option key={idx} value={c} />
                    ))}
                  </datalist>
                </div>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.3rem', display: 'block' }}>
                    Fabric
                  </label>
                  <input
                    type="text"
                    value={catalogUploadForm.fabricName}
                    onChange={(e) => setCatalogUploadForm(prev => ({ ...prev, fabricName: e.target.value }))}
                    placeholder="e.g. ARMANI 44, CAMBRIC 58..."
                    style={{
                      width: '100%',
                      padding: '0.48rem 0.65rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
              </div>

              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.3rem', display: 'block' }}>
                    Colour Match
                  </label>
                  <input
                    type="text"
                    value={catalogUploadForm.colourMatching}
                    onChange={(e) => setCatalogUploadForm(prev => ({ ...prev, colourMatching: e.target.value }))}
                    placeholder="e.g. JAY, DJR..."
                    style={{
                      width: '100%',
                      padding: '0.48rem 0.65rem',
                      borderRadius: '6px',
                      border: '1px solid #cbd5e1',
                      fontSize: '0.82rem',
                      boxSizing: 'border-box',
                    }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.73rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.3rem', display: 'block' }}>
                    Colors / Shade
                  </label>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                    {getColorHex(catalogUploadForm.colors) && (
                      <span
                        style={{
                          width: '16px',
                          height: '16px',
                          borderRadius: '4px',
                          backgroundColor: getColorHex(catalogUploadForm.colors),
                          border: '1px solid #cbd5e1',
                          flexShrink: 0
                        }}
                      />
                    )}
                    <input
                      type="text"
                      list="catalog-upload-colors"
                      value={catalogUploadForm.colors}
                      onChange={(e) => setCatalogUploadForm(prev => ({ ...prev, colors: e.target.value }))}
                      placeholder="e.g. Yellow, Sky Blue, Pink..."
                      style={{
                        width: '100%',
                        padding: '0.48rem 0.65rem',
                        borderRadius: '6px',
                        border: '1px solid #cbd5e1',
                        fontSize: '0.82rem',
                        boxSizing: 'border-box',
                      }}
                    />
                  </div>
                  <datalist id="catalog-upload-colors">
                    {COLOR_NAMES.map((col, idx) => (
                      <option key={idx} value={col} />
                    ))}
                  </datalist>
                </div>
              </div>

              {/* MultiSelect: Parties */}
              <MultiSelectBox
                label="Assigned Parties (Clients)"
                icon={Building2}
                options={allAvailableParties}
                selected={catalogUploadForm.parties || []}
                onChange={(selected) => setCatalogUploadForm(prev => ({ ...prev, parties: selected, party: selected[0] || '' }))}
                tagTheme={{ bg: '#eff6ff', color: '#1d4ed8', border: '#bfdbfe' }}
              />

              {/* Image URL preview / edit */}
              <div>
                <label style={{ fontSize: '0.73rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.3rem', display: 'block' }}>
                  Catalog Primary Image URL
                </label>
                <input
                  type="text"
                  value={catalogUploadForm.imageUrl}
                  onChange={(e) => setCatalogUploadForm(prev => ({ ...prev, imageUrl: e.target.value }))}
                  placeholder="https://... artwork image link"
                  style={{
                    width: '100%',
                    padding: '0.48rem 0.65rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.82rem',
                    boxSizing: 'border-box',
                  }}
                />
              </div>

              {/* Notes */}
              <div>
                <label style={{ fontSize: '0.73rem', fontWeight: 700, color: '#334155', textTransform: 'uppercase', marginBottom: '0.3rem', display: 'block' }}>
                  Catalog Notes
                </label>
                <textarea
                  rows={2}
                  value={catalogUploadForm.notes}
                  onChange={(e) => setCatalogUploadForm(prev => ({ ...prev, notes: e.target.value }))}
                  placeholder="Notes for Design Catalog..."
                  style={{
                    width: '100%',
                    padding: '0.48rem 0.65rem',
                    borderRadius: '6px',
                    border: '1px solid #cbd5e1',
                    fontSize: '0.82rem',
                    boxSizing: 'border-box',
                    outline: 'none',
                  }}
                />
              </div>

              {/* Actions */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.75rem', marginTop: '0.5rem', paddingTop: '1rem', borderTop: '1px solid #e2e8f0' }}>
                <button
                  type="button"
                  onClick={() => setCatalogUploadModalTask(null)}
                  style={{
                    padding: '0.55rem 1.1rem',
                    background: '#f1f5f9',
                    border: '1px solid #cbd5e1',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 700,
                    color: '#475569',
                    cursor: 'pointer',
                  }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={uploadingToCatalog}
                  style={{
                    padding: '0.55rem 1.35rem',
                    background: 'linear-gradient(135deg, #2563eb 0%, #1d4ed8 100%)',
                    border: 'none',
                    borderRadius: '8px',
                    fontSize: '0.82rem',
                    fontWeight: 800,
                    color: '#ffffff',
                    cursor: uploadingToCatalog ? 'not-allowed' : 'pointer',
                    boxShadow: '0 4px 12px rgba(37, 99, 235, 0.35)',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px'
                  }}
                >
                  <UploadCloud size={16} />
                  {uploadingToCatalog ? 'Publishing to Design Catalog...' : 'Confirm & Publish to Design Catalog'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Textile Pre-Flight & Kyocera KJ4B Droplet Simulator Modal */}
      <TextilePreFlightModal
        isOpen={isPreflightModalOpen}
        initialUrl={preflightSelectedUrl}
        onClose={() => {
          setIsPreflightModalOpen(false);
          setPreflightSelectedUrl('');
        }}
      />
    </div>
  );
});



export default DesignerScreen;
