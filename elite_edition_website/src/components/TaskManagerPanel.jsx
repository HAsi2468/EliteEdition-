import React, { useState, useEffect, useRef, useCallback } from 'react';
import { api } from '../services/api';
import { loadModuleCache, saveModuleCache, getActiveCacheUserId } from '../services/erpDB';
import { soundEffects } from '../services/soundEffects';
import { celebration } from '../services/celebrationEffects';
import { useSocket } from '../contexts/SocketContext';
import { useFileUpload } from '../hooks/useFileUpload';
import { triggerEliteAlert, triggerEliteConfirm } from '../services/dialogService';
import { triggerPushNotification } from './NotificationToast';
import { openPrintOptionsDialog } from '../utils/printService';
import {
  ERP_DEEPLINK_EVENT,
  peekErpDeepLink,
  clearErpDeepLink,
} from '../utils/erpDeepLink';
import '../styles/taskManager.css';
import {
  Check,
  CheckSquare,
  Clock,
  Plus,
  Search,
  Filter,
  Users,
  Play,
  Square,
  AlertCircle,
  Calendar,
  Building2,
  Tag,
  Paperclip,
  MessageSquare,
  History,
  Trash2,
  Edit2,
  CheckCircle2,
  X,
  ChevronRight,
  UserCheck,
  FileText,
  Printer,
  Briefcase,
  Layers,
  Sparkles,
  LayoutGrid,
  List,
  ArrowRight,
  ExternalLink,
  User,
  UserPlus,
  Trophy,
  Mic,
  MicOff,
  Repeat,
  BarChart2,
  CalendarRange,
  Award,
  Zap,
  TrendingUp,
  Star,
  Download,
  ChevronLeft,
  ChevronDown
} from 'lucide-react';

export default function TaskManagerPanel({ currentUser, onNavigateTab, groupFilter, onClearGroupFilter }) {
  const { socket } = useSocket() || {};
  const [tasks, setTasks] = useState([]);
  const [allUsers, setAllUsers] = useState([]);
  const [loading, setLoading] = useState(true);
  const [activeView, setActiveView] = useState('kanban');
  const [dayTasksModal, setDayTasksModal] = useState(null); // 'kanban' | 'list' | 'calendar' | 'timeline' | 'leaderboard' | 'timesheets'

  const myId = String(currentUser?._id || currentUser?.id || '');
  const myName = currentUser?.name || currentUser?.username || 'Staff';

  const getNormalizedId = (u) => String(u?._id ?? u?.id ?? u ?? '');

  const formatLocalDate = (d) => {
    if (!d) return '';
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) {
      return d.substring(0, 10);
    }
    const dateObj = typeof d === 'string' ? new Date(d) : d;
    if (isNaN(dateObj?.getTime?.())) return '';
    try {
      return new Intl.DateTimeFormat('en-CA', {
        timeZone: 'Asia/Kolkata',
        year: 'numeric',
        month: '2-digit',
        day: '2-digit'
      }).format(dateObj);
    } catch (_) {
      const y = dateObj.getFullYear();
      const m = String(dateObj.getMonth() + 1).padStart(2, '0');
      const day = String(dateObj.getDate()).padStart(2, '0');
      return `${y}-${m}-${day}`;
    }
  };

  const formatTaskDueDateDisplay = (d, options = { day: '2-digit', month: '2-digit', year: 'numeric' }) => {
    if (!d) return '—';
    if (typeof d === 'string' && /^\d{4}-\d{2}-\d{2}/.test(d)) {
      const [y, m, day] = d.substring(0, 10).split('-').map(Number);
      const noonDate = new Date(y, m - 1, day, 12, 0, 0);
      return noonDate.toLocaleDateString('en-GB', options);
    }
    const dateObj = typeof d === 'string' ? new Date(d) : d;
    if (isNaN(dateObj?.getTime?.())) return '—';
    return dateObj.toLocaleDateString('en-GB', { ...options, timeZone: 'Asia/Kolkata' });
  };

  const isTaskOverdue = (task) => {
    if (!task?.dueDate || task.status === 'Done') return false;
    const dueDateStr = typeof task.dueDate === 'string' ? task.dueDate.split('T')[0] : '';
    if (/^\d{4}-\d{2}-\d{2}$/.test(dueDateStr)) {
      const endOfDay = new Date(`${dueDateStr}T23:59:59.999+05:30`);
      return new Date() > endOfDay;
    }
    const due = new Date(task.dueDate);
    due.setHours(23, 59, 59, 999);
    return new Date() > due;
  };

  const isMasterAdmin = Boolean(
    (currentUser?.role || '').toLowerCase() === 'admin' ||
    (currentUser?.role || '').toLowerCase() === 'super_admin' ||
    currentUser?.isAdmin ||
    currentUser?.isMainAdmin ||
    (currentUser?.username || '').toLowerCase() === 'admin'
  );
  const isAdmin = isMasterAdmin;

  // TaskOPad Scope Tabs State
  const [taskScope, setTaskScope] = useState('all'); // 'all' | 'my_tasks' | 'delegated' | 'today' | 'overdue' | 'completed'
  const [mobileKanbanCol, setMobileKanbanCol] = useState('all');

  // TaskOPad Interactive Calendar State
  const [calendarMonth, setCalendarMonth] = useState(new Date());

  // TaskOPad Work Logging Modal & Form State
  const [showLogWorkModal, setShowLogWorkModal] = useState(false);
  const [manualLogHours, setManualLogHours] = useState('');
  const [manualLogDesc, setManualLogDesc] = useState('');
  const [manualLogBillable, setManualLogBillable] = useState(true);
  const [loggingTime, setLoggingTime] = useState(false);

  // Filters (Locked to 'me' for non-admin staff)
  const defaultAssigneeFilter = isMasterAdmin ? 'all' : 'me';
  const [searchQuery, setSearchQuery] = useState('');
  const [assigneeFilter, setAssigneeFilterRaw] = useState(() => (isMasterAdmin ? 'all' : 'me'));
  const [createdByFilter, setCreatedByFilter] = useState('all');
  const [memberFilterMode, setMemberFilterMode] = useState('assigned'); // 'assigned' | 'created_by' | 'either'

  const setAssigneeFilter = useCallback((val) => {
    if (!isMasterAdmin) {
      setAssigneeFilterRaw('me');
      return;
    }
    setAssigneeFilterRaw(val);
  }, [isMasterAdmin]);

  useEffect(() => {
    if (!isMasterAdmin && assigneeFilter !== 'me') {
      setAssigneeFilterRaw('me');
    }
  }, [isMasterAdmin, assigneeFilter]);

  const [priorityFilter, setPriorityFilter] = useState('all');
  const [statusFilter, setStatusFilter] = useState('all');

  // Mobile Dropdowns & Control State
  const [showMobileViewMenu, setShowMobileViewMenu] = useState(false);
  const [showMobileScopeMenu, setShowMobileScopeMenu] = useState(false);
  const [showMobileFilterMenu, setShowMobileFilterMenu] = useState(false);

  // Desktop Dropdown States & Refs
  const [showViewDropdown, setShowViewDropdown] = useState(false);
  const [showScopeDropdown, setShowScopeDropdown] = useState(false);
  const viewDropdownRef = useRef(null);
  const scopeDropdownRef = useRef(null);

  // Task Creation Modal State
  const [showCreateModal, setShowCreateModal] = useState(false);
  const [showExportModal, setShowExportModal] = useState(false);
  const [exportScopeChoice, setExportScopeChoice] = useState('filtered');
  const [exportPaperSize, setExportPaperSize] = useState('A4');
  const [exportOrientation, setExportOrientation] = useState('landscape');
  const [creating, setCreating] = useState(false);
  const [newTitle, setNewTitle] = useState('');
  const [newDesc, setNewDesc] = useState('');
  const [newPriority, setNewPriority] = useState('medium');
  const [newStatus, setNewStatus] = useState('To Do');
  const [newProjectRef, setNewProjectRef] = useState('');
  const [newClientName, setNewClientName] = useState('');
  const [newLotNo, setNewLotNo] = useState('');
  const [newDueDate, setNewDueDate] = useState('');
  const [newEstHours, setNewEstHours] = useState('');
  const [selectedAssigneeIds, setSelectedAssigneeIds] = useState([]);
  const [staffSearch, setStaffSearch] = useState('');

  // Task Edit Modal State
  const [showEditModal, setShowEditModal] = useState(false);
  const [editingTask, setEditingTask] = useState(null);
  const [editingUpdating, setEditingUpdating] = useState(false);
  const [editTitle, setEditTitle] = useState('');
  const [editDesc, setEditDesc] = useState('');
  const [editPriority, setEditPriority] = useState('medium');
  const [editDepartment, setEditDepartment] = useState('General');
  const [editProjectRef, setEditProjectRef] = useState('');
  const [editClientName, setEditClientName] = useState('');
  const [editLotNo, setEditLotNo] = useState('');
  const [editDueDate, setEditDueDate] = useState('');
  const [editEstHours, setEditEstHours] = useState('');
  const [editAssigneeIds, setEditAssigneeIds] = useState([]);
  const [editStaffSearch, setEditStaffSearch] = useState('');
  const [editIsRecurring, setEditIsRecurring] = useState(false);
  const [editRecurrenceFreq, setEditRecurrenceFreq] = useState('daily');

  // Kanban Drag and Drop state
  const [draggingTaskId, setDraggingTaskId] = useState(null);
  const [dragOverColId, setDragOverColId] = useState(null);

  // Comment edit state
  const [editingCommentId, setEditingCommentId] = useState(null);
  const [editingCommentText, setEditingCommentText] = useState('');

  // List View Column Sorting state
  const [listSortField, setListSortField] = useState('createdAt');
  const [listSortAsc, setListSortAsc] = useState(false);

  // Feature 5: Voice-to-Task Creation state
  const [isListening, setIsListening] = useState(false);
  const [voiceTarget, setVoiceTarget] = useState('title'); // 'title' | 'desc'
  const recognitionRef = useRef(null);

  // Feature 8: Automated Recurring Tasks state
  const [isRecurring, setIsRecurring] = useState(false);
  const [recurrenceFreq, setRecurrenceFreq] = useState('daily'); // 'daily' | 'weekly' | 'monthly'

  // Task Attachments (stored in Cloudflare R2)
  const { uploadFile: uploadFileToR2 } = useFileUpload({ folder: 'tasks/attachments' });
  const [newAttachments, setNewAttachments] = useState([]); // [{ fileName, fileUrl, fileSize, fileType }]
  const [uploadingAttachment, setUploadingAttachment] = useState(false);
  const [drawerUploadingAttachment, setDrawerUploadingAttachment] = useState(false);
  const fileInputRef = useRef(null);
  const drawerFileInputRef = useRef(null);
  const isCreatingRef = useRef(false);


  const formatFileSize = (bytes) => {
    if (!bytes || bytes === 0) return '0 B';
    const k = 1024;
    const sizes = ['B', 'KB', 'MB', 'GB'];
    const i = Math.floor(Math.log(bytes) / Math.log(k));
    return parseFloat((bytes / Math.pow(k, i)).toFixed(1)) + ' ' + sizes[i];
  };

  // Speech Recognition Handler
  const startVoiceInput = (targetField = 'title') => {
    const SpeechRecognition = window.SpeechRecognition || window.webkitSpeechRecognition;
    if (!SpeechRecognition) {
      alert('Voice Speech-to-Text is not supported in this browser window. Please use Google Chrome, Safari, or Microsoft Edge.');
      return;
    }

    if (isListening) {
      if (recognitionRef.current) recognitionRef.current.stop();
      setIsListening(false);
      return;
    }

    try {
      const recognition = new SpeechRecognition();
      recognition.continuous = false;
      recognition.interimResults = true;
      recognition.lang = 'en-US';

      recognition.onstart = () => {
        setIsListening(true);
        setVoiceTarget(targetField);
      };

      recognition.onresult = (event) => {
        const transcript = Array.from(event.results)
          .map(result => result[0].transcript)
          .join('');
        
        if (targetField === 'title') {
          setNewTitle(transcript);
        } else {
          setNewDesc(transcript);
        }
      };

      recognition.onerror = (event) => {
        console.error('Speech recognition error:', event.error);
        setIsListening(false);
      };

      recognition.onend = () => {
        setIsListening(false);
      };

      recognitionRef.current = recognition;
      recognition.start();
    } catch (err) {
      console.error('Failed to start speech recognition:', err);
      setIsListening(false);
    }
  };

  // Selected Task Detail Drawer State
  const [selectedTask, setSelectedTask] = useState(null);

  useEffect(() => {
    const applyDeepLink = (dl) => {
      if (!dl || dl.moduleKey !== 'tasks') return;
      if (dl.recordRef || dl.docNumber) setSearchQuery(String(dl.recordRef || dl.docNumber));
      const targetId = String(dl.recordId || dl.docId || '');
      const match = (tasks || []).find(
        (t) =>
          (targetId && String(t._id || t.id) === targetId) ||
          (dl.recordRef && (t.taskNo === dl.recordRef || t.title === dl.recordRef))
      );
      if (match) {
        setSelectedTask(match);
        clearErpDeepLink(dl.recordId || dl.recordRef);
      } else if (dl.doc && (dl.doc._id || dl.doc.id)) {
        setSelectedTask(dl.doc);
        clearErpDeepLink(dl.recordId || dl.recordRef);
      }
    };
    const pending = peekErpDeepLink('tasks');
    if (pending) applyDeepLink(pending);
    const onDeepLink = (e) => applyDeepLink(e?.detail || peekErpDeepLink('tasks'));
    window.addEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    return () => window.removeEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
  }, [tasks]);
  const [createFormError, setCreateFormError] = useState('');
  const [statusUndoToast, setStatusUndoToast] = useState(null);
  const statusUndoTimerRef = useRef(null);
  const [newChecklistText, setNewChecklistText] = useState('');
  const [newCommentText, setNewCommentText] = useState('');
  const [timerLogDesc, setTimerLogDesc] = useState('');

  // Active Timer Live Counter
  const [timerTick, setTimerTick] = useState(0);

  // Keyboard shortcut listener for modal dismissals (capture phase so nested components do not swallow Escape)
  useEffect(() => {
    const handleKeyDown = (e) => {
      if (e.key === 'Escape') {
        if (editingCommentId) {
          e.preventDefault();
          e.stopPropagation();
          setEditingCommentId(null);
          setEditingCommentText('');
          return;
        }
        if (dayTasksModal) {
          e.preventDefault();
          e.stopPropagation();
          setDayTasksModal(null);
        } else if (showCreateModal) {
          e.preventDefault();
          e.stopPropagation();
          setShowCreateModal(false);
        } else if (showEditModal) {
          e.preventDefault();
          e.stopPropagation();
          setShowEditModal(false);
        } else if (showLogWorkModal) {
          e.preventDefault();
          e.stopPropagation();
          setShowLogWorkModal(false);
        } else if (showExportModal) {
          e.preventDefault();
          e.stopPropagation();
          setShowExportModal(false);
        } else if (selectedTask) {
          e.preventDefault();
          e.stopPropagation();
          setSelectedTask(null);
        } else if (showMobileViewMenu) setShowMobileViewMenu(false);
        else if (showMobileScopeMenu) setShowMobileScopeMenu(false);
        else if (showMobileFilterMenu) setShowMobileFilterMenu(false);
      }
    };
    window.addEventListener('keydown', handleKeyDown, true);
    return () => window.removeEventListener('keydown', handleKeyDown, true);
  }, [editingCommentId, dayTasksModal, showCreateModal, showEditModal, showLogWorkModal, showExportModal, selectedTask, showMobileViewMenu, showMobileScopeMenu, showMobileFilterMenu]);

  const KANBAN_COLUMNS = [
    { id: 'To Do', label: 'To Do', color: '#2563eb', bg: '#eff6ff' },
    { id: 'In Progress', label: 'In Progress', color: '#0284c7', bg: '#e0f2fe' },
    { id: 'In Review', label: 'In Review', color: '#7c3aed', bg: '#f3e8ff' },
    { id: 'Done', label: 'Done', color: '#16a34a', bg: '#f0fdf4' },
  ];

  const getTaskId = (t) => {
    if (!t) return '';
    if (typeof t === 'string') return t;
    return String(t._id?.$oid || t._id || t.id || '');
  };

  const isTaskAssignedToMe = (t) => {
    const myName = (currentUser?.name || '').toLowerCase().trim();
    const myUsername = (currentUser?.username || '').toLowerCase().trim();
    return (t?.assignees || []).some((a) => {
      if (!a) return false;
      const aId = String(typeof a === 'object' ? (a?._id || a?.id || '') : a);
      if (myId && aId === myId) return true;
      if (typeof a === 'object') {
        const aName = (a.name || '').toLowerCase().trim();
        const aUsername = (a.username || '').toLowerCase().trim();
        if (myName && aName === myName) return true;
        if (myUsername && aUsername === myUsername) return true;
      }
      return false;
    });
  };

  const isTaskCreatedByMe = (t) => {
    if (!t?.createdBy) return false;
    const cId = String(typeof t?.createdBy === 'object' ? (t?.createdBy?._id || t?.createdBy?.id || '') : t?.createdBy);
    if (myId && cId === myId) return true;
    if (typeof t.createdBy === 'object') {
      const myName = (currentUser?.name || '').toLowerCase().trim();
      const myUsername = (currentUser?.username || '').toLowerCase().trim();
      const cName = (t.createdBy.name || '').toLowerCase().trim();
      const cUsername = (t.createdBy.username || '').toLowerCase().trim();
      if (myName && cName === myName) return true;
      if (myUsername && cUsername === myUsername) return true;
    }
    return false;
  };

  const isTaskVisible = (t) => {
    if (isMasterAdmin) return true;
    return isTaskAssignedToMe(t) || isTaskCreatedByMe(t);
  };

  useEffect(() => {
    fetchInitialData();
  }, []);

  // ── REAL-TIME SOCKET EVENT LISTENERS ──
  useEffect(() => {
    if (!socket) return;

    const handleTaskCreated = (newTask) => {
      if (!isTaskVisible(newTask)) return;
      const nId = getTaskId(newTask);
      if (!nId) return;
      setTasks((prev) => {
        if (prev.some((t) => getTaskId(t) === nId)) return prev;
        return [newTask, ...prev];
      });
    };

    const handleTaskUpdated = (updatedTask) => {
      // Guard against bare event-bus metadata payloads ({ entity: 'task', id, action, payload: null })
      if (!updatedTask || typeof updatedTask !== 'object' || (!('title' in updatedTask) && !('status' in updatedTask))) {
        return;
      }
      const uId = getTaskId(updatedTask);
      if (!uId) return;
      setTasks((prev) => {
        if (!isTaskVisible(updatedTask)) {
          return prev.filter((t) => getTaskId(t) !== uId);
        }
        const exists = prev.some((t) => getTaskId(t) === uId);
        if (exists) {
          return prev.map((t) => (getTaskId(t) === uId ? updatedTask : t));
        }
        return [updatedTask, ...prev];
      });
      setSelectedTask((prev) => {
        if (prev && getTaskId(prev) === uId) {
          return isTaskVisible(updatedTask) ? updatedTask : null;
        }
        return prev;
      });
    };

    const handleTaskDeleted = (deletedData) => {
      const delId = String(deletedData?._id || deletedData?.taskId || deletedData || '');
      if (!delId) return;
      setTasks((prev) => prev.filter((t) => getTaskId(t) !== delId));
      setSelectedTask((prev) => (prev && getTaskId(prev) === delId ? null : prev));
    };

    socket.on('task-created', handleTaskCreated);
    socket.on('task-updated', handleTaskUpdated);
    socket.on('task-deleted', handleTaskDeleted);

    return () => {
      socket.off('task-created', handleTaskCreated);
      socket.off('task-updated', handleTaskUpdated);
      socket.off('task-deleted', handleTaskDeleted);
    };
  }, [socket, isMasterAdmin, myId]);

  // Timer ticker interval
  useEffect(() => {
    const interval = setInterval(() => {
      setTimerTick((t) => t + 1);
    }, 1000);
    return () => clearInterval(interval);
  }, []);

  // Close View and Scope dropdowns on outside click
  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (viewDropdownRef.current && !viewDropdownRef.current.contains(e.target)) {
        setShowViewDropdown(false);
      }
      if (scopeDropdownRef.current && !scopeDropdownRef.current.contains(e.target)) {
        setShowScopeDropdown(false);
      }
    };
    document.addEventListener('mousedown', handleOutsideClick);
    return () => document.removeEventListener('mousedown', handleOutsideClick);
  }, []);

  const fetchStaffUsers = async () => {
    try {
      let usersRes = null;
      try {
        usersRes = await api.getCommunicationStaff(150);
      } catch (err) {
        usersRes = await api.getCommunicationUsers(myId).catch(() => null);
      }

      let loadedUsers = [];
      if (usersRes?.users?.rows && Array.isArray(usersRes.users.rows)) {
        loadedUsers = usersRes.users.rows;
      } else if (usersRes?.users && Array.isArray(usersRes.users)) {
        loadedUsers = usersRes.users;
      } else if (usersRes?.data && Array.isArray(usersRes.data)) {
        loadedUsers = usersRes.data;
      } else if (usersRes?.data?.rows && Array.isArray(usersRes.data.rows)) {
        loadedUsers = usersRes.data.rows;
      } else if (usersRes?.data?.results && Array.isArray(usersRes.data.results)) {
        loadedUsers = usersRes.data.results;
      } else if (usersRes?.results && Array.isArray(usersRes.results)) {
        loadedUsers = usersRes.results;
      } else if (Array.isArray(usersRes)) {
        loadedUsers = usersRes;
      }

      // Filter out system non-human accounts, inactive/suspended staff (C-011), & QA test users from assignees
      const SYSTEM_EXCLUDED_ACCOUNTS = ['general', 'eliteac', 'system', 'bot', 'admin auto'];
      loadedUsers = loadedUsers.filter((u) => {
        const username = (u.username || '').toLowerCase().trim();
        const name = (u.name || '').toLowerCase().trim();
        const email = (u.email || '').toLowerCase().trim();
        const status = String(u.status || 'Active').toLowerCase().trim();
        if (status === 'inactive' || status === 'suspended') return false;
        if (SYSTEM_EXCLUDED_ACCOUNTS.includes(username) || SYSTEM_EXCLUDED_ACCOUNTS.includes(name)) return false;
        if (name.startsWith('test') || username.startsWith('test') || email.includes('test-load') || email.includes('qa-bot') || email.includes('testbot')) return false;
        if (name.includes('bot') || username.includes('bot')) return false;
        return true;
      });

      // Ensure currentUser is always included in allUsers so their data can be filtered
      if (currentUser && (currentUser._id || currentUser.id || currentUser.name)) {
        const myUserId = String(currentUser._id || currentUser.id || '');
        const myNameStr = (currentUser.name || currentUser.username || '').toLowerCase().trim();
        const exists = loadedUsers.some((u) => {
          const uId = String(u._id || u.id || '');
          const uName = (u.name || u.username || '').toLowerCase().trim();
          return (myUserId && uId === myUserId) || (myNameStr && uName === myNameStr);
        });
        if (!exists && (myUserId || myNameStr)) {
          loadedUsers = [
            {
              _id: myUserId || 'me',
              name: currentUser.name || currentUser.username || 'Myself',
              username: currentUser.username,
              role: currentUser.role,
              department: currentUser.department
            },
            ...loadedUsers
          ];
        }
      }

      const normalizedUsers = loadedUsers.map((u) => ({
        ...u,
        _id: String(u._id || u.id || ''),
        id: String(u._id || u.id || '')
      }));

      setAllUsers(normalizedUsers);
      saveModuleCache(`task_users:${getActiveCacheUserId() || 'anon'}`, normalizedUsers);
      return normalizedUsers;
    } catch (err) {
      console.error('Failed to fetch staff members:', err);
      return [];
    }
  };

  const fetchInitialData = async () => {
    const uid = getActiveCacheUserId() || 'anon';
    const tasksCacheKey = `tasks:${uid}`;
    const usersCacheKey = `task_users:${uid}`;

    let hadWarmTasks = tasks.length > 0;
    if (!hadWarmTasks) {
      const [cachedTasks, cachedUsers] = await Promise.all([
        loadModuleCache(tasksCacheKey),
        loadModuleCache(usersCacheKey)
      ]);
      if (Array.isArray(cachedTasks) && cachedTasks.length > 0) {
        setTasks(isMasterAdmin ? cachedTasks : cachedTasks.filter(isTaskVisible));
        if (Array.isArray(cachedUsers) && cachedUsers.length > 0 && allUsers.length === 0) {
          setAllUsers(cachedUsers);
        }
        hadWarmTasks = true;
      }
    }

    if (!hadWarmTasks) {
      setLoading(true);
    }
    try {
      await Promise.allSettled([
        (async () => {
          try {
            let tasksRes;
            try {
              tasksRes = await api.getTasks({ limit: 200 });
            } catch (_) {
              await new Promise((r) => setTimeout(r, 400));
              tasksRes = await api.getTasks({ limit: 200 });
            }
            if (tasksRes?.success && tasksRes?.data) {
              const rawTasks = tasksRes.data;
              setTasks(isMasterAdmin ? rawTasks : rawTasks.filter(isTaskVisible));
              saveModuleCache(tasksCacheKey, rawTasks);
            }
          } catch (tErr) {
            console.error('Failed to load tasks:', tErr);
          }
        })(),
        fetchStaffUsers()
      ]);
      setSelectedAssigneeIds([]);
    } catch (err) {
      console.error('Failed to fetch task management data:', err);
    } finally {
      setLoading(false);
    }
  };

  const handleOpenCreateModal = () => {
    setCreateFormError('');
    setShowCreateModal(true);
    setStaffSearch('');
    setSelectedAssigneeIds([]);
    if (!allUsers || allUsers.length === 0) {
      fetchStaffUsers();
    }
  };

  const toggleAssigneeSelection = (userId) => {
    setSelectedAssigneeIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSelectAllStaff = () => {
    setSelectedAssigneeIds(allUsers.map((u) => String(u._id)));
  };

  const handleDeselectAllStaff = () => {
    setSelectedAssigneeIds([]);
  };

  const handleAssignToSelf = () => {
    if (myId) {
      setSelectedAssigneeIds([myId]);
    }
  };

  const handleOpenEditModal = (task, e) => {
    if (e) e.stopPropagation();
    if (!task) return;
    setEditingTask(task);
    setEditTitle(task.title || '');
    setEditDesc(task.description || '');
    setEditPriority(task.priority || 'medium');
    setEditDepartment(task.department || 'General');
    setEditDueDate(task.dueDate ? formatLocalDate(task.dueDate) : '');
    setEditEstHours(task.estimatedHours != null ? String(task.estimatedHours) : '');
    setEditProjectRef(task.projectRef || '');
    setEditClientName(task.clientName || '');
    setEditLotNo(task.lotNo || task.lotNumber || '');
    setEditAssigneeIds((task.assignees || []).map((a) => String(typeof a === 'object' ? (a._id || a.id) : a)));
    setEditIsRecurring(Boolean(task.recurrence?.isRecurring));
    setEditRecurrenceFreq(task.recurrence?.frequency || 'daily');
    setEditStaffSearch('');
    setShowEditModal(true);
    if (!allUsers || allUsers.length === 0) {
      fetchStaffUsers();
    }
  };

  const toggleEditAssigneeSelection = (userId) => {
    setEditAssigneeIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleEditSelectAllStaff = () => {
    setEditAssigneeIds(allUsers.map((u) => String(u._id)));
  };

  const handleEditDeselectAllStaff = () => {
    setEditAssigneeIds([]);
  };

  const handleEditAssignToSelf = () => {
    if (myId) {
      setEditAssigneeIds([myId]);
    }
  };

  const handleEditTaskSubmit = async (e) => {
    e.preventDefault();
    if (!editingTask) return;
    if (!editTitle.trim()) {
      triggerEliteAlert('Validation', 'Please enter a task title.', 'warning');
      return;
    }
    if (editTitle.trim().length > 200) {
      triggerEliteAlert('Validation', 'Task title cannot exceed 200 characters.', 'warning');
      return;
    }
    const numEstHours = parseFloat(editEstHours) || 0;
    if (numEstHours < 0 || numEstHours > 1000) {
      triggerEliteAlert('Validation', 'Estimated hours must be between 0 and 1,000.', 'warning');
      return;
    }

    setEditingUpdating(true);
    try {
      const updates = {
        title: editTitle.trim(),
        description: editDesc.trim(),
        priority: editPriority,
        department: editDepartment,
        projectRef: editProjectRef.trim(),
        clientName: editClientName.trim(),
        lotNo: editLotNo.trim(),
        dueDate: editDueDate || null,
        estimatedHours: numEstHours,
        assignees: editAssigneeIds,
        recurrence: editIsRecurring ? { isRecurring: true, frequency: editRecurrenceFreq } : { isRecurring: false },
        userId: myId,
        userName: myName
      };

      const res = await api.updateTask(getTaskId(editingTask), updates);
      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
        if (selectedTask && getTaskId(selectedTask) === upId) {
          setSelectedTask(updated);
        }
        setShowEditModal(false);
        setEditingTask(null);
        triggerEliteAlert('Success', 'Task updated successfully!', 'success');
      }
    } catch (err) {
      triggerEliteAlert('Update Error', 'Failed to update task: ' + err.message, 'error');
    } finally {
      setEditingUpdating(false);
    }
  };

  // Client-side upfront attachment validation (C-004, C-016, C-055)
  const validateTaskAttachments = (files) => {
    const MAX_TASK_FILE_SIZE = 10 * 1024 * 1024;
    for (const file of files) {
      const lowerName = String(file.name || '').toLowerCase();
      const mime = String(file.type || '').toLowerCase();
      if (lowerName.endsWith('.svg') || mime.includes('svg')) {
        triggerEliteAlert('Security Block', `SVG files ("${file.name}") are blocked for security reasons. Please upload PNG, JPG, WEBP, or PDF.`, 'error');
        return false;
      }
      if (file.size === 0) {
        triggerEliteAlert('Empty File', `"${file.name}" is empty (0 bytes). Please select a valid file.`, 'error');
        return false;
      }
      if (file.size > MAX_TASK_FILE_SIZE) {
        triggerEliteAlert('File Too Large', `"${file.name}" (${(file.size / (1024 * 1024)).toFixed(1)} MB) exceeds the 10 MB maximum attachment limit.`, 'error');
        return false;
      }
    }
    return true;
  };

  // Cloudflare R2 Attachment Handlers
  const handleUploadNewTaskAttachments = async (e) => {
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (!validateTaskAttachments(files)) {
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }

    setUploadingAttachment(true);
    try {
      for (const file of files) {
        const fileInfo = await uploadFileToR2(file, { folder: 'tasks/attachments' });
        if (fileInfo && fileInfo.fileUrl) {
          setNewAttachments((prev) => [
            ...prev,
            {
              fileName: fileInfo.fileName,
              fileUrl: fileInfo.fileUrl,
              fileSize: fileInfo.fileSize,
              fileType: fileInfo.fileType
            }
          ]);
        }
      }
    } catch (err) {
      console.error('Failed to upload attachment to R2:', err);
      alert('Failed to upload attachment to Cloudflare R2: ' + err.message);
    } finally {
      setUploadingAttachment(false);
      if (fileInputRef.current) fileInputRef.current.value = '';
    }
  };

  const handleRemoveNewAttachment = (indexToRemove) => {
    setNewAttachments((prev) => prev.filter((_, idx) => idx !== indexToRemove));
  };

  const handleUploadDrawerAttachment = async (e) => {
    if (!selectedTask) return;
    const files = Array.from(e.target.files || []);
    if (!files.length) return;
    if (!validateTaskAttachments(files)) {
      if (drawerFileInputRef.current) drawerFileInputRef.current.value = '';
      return;
    }

    setDrawerUploadingAttachment(true);
    try {
      for (const file of files) {
        const fileInfo = await uploadFileToR2(file, { folder: 'tasks/attachments' });
        if (fileInfo && fileInfo.fileUrl) {
          const res = await api.addTaskAttachment(selectedTask._id, {
            fileName: fileInfo.fileName,
            fileUrl: fileInfo.fileUrl,
            fileSize: fileInfo.fileSize,
            fileType: fileInfo.fileType,
            userId: myId,
            userName: myName
          });

          if (res.success && res.data) {
            setSelectedTask(res.data);
            setTasks((prev) => prev.map((t) => (String(t._id) === String(selectedTask._id) ? res.data : t)));
          }
        }
      }
    } catch (err) {
      console.error('Failed to upload drawer attachment:', err);
      alert('Failed to upload attachment to Cloudflare R2: ' + err.message);
    } finally {
      setDrawerUploadingAttachment(false);
      if (drawerFileInputRef.current) drawerFileInputRef.current.value = '';
    }
  };

  const handleDeleteDrawerAttachment = async (attachmentId) => {
    if (!selectedTask || !attachmentId) return;
    const confirmed = await triggerEliteConfirm({
      title: 'Delete Attachment',
      message: 'Are you sure you want to delete this attachment?',
      confirmText: 'Yes',
      cancelText: 'No',
      type: 'danger'
    });
    if (!confirmed) return;

    try {
      const res = await api.deleteTaskAttachment(selectedTask._id, attachmentId);
      if (res.success && res.data) {
        setSelectedTask(res.data);
        setTasks((prev) => prev.map((t) => (String(t._id) === String(selectedTask._id) ? res.data : t)));
      }
    } catch (err) {
      console.error('Failed to delete attachment:', err);
      triggerEliteAlert('Error', 'Failed to delete attachment: ' + err.message, 'error');
    }
  };

  const handleCreateTaskSubmit = async (e) => {
    if (e && typeof e.preventDefault === 'function') e.preventDefault();
    if (creating || isCreatingRef.current) return; // Prevent concurrent submissions
    if (!newTitle.trim()) {
      setCreateFormError('Title is required');
      triggerEliteAlert('Validation', 'Please enter a task title.', 'warning');
      return;
    }
    if (newTitle.trim().length > 200) {
      setCreateFormError('Task title cannot exceed 200 characters.');
      triggerEliteAlert('Validation', 'Task title cannot exceed 200 characters.', 'warning');
      return;
    }
    setCreateFormError('');
    const numEstHours = parseFloat(newEstHours) || 0;
    if (numEstHours < 0 || numEstHours > 1000) {
      triggerEliteAlert('Validation', 'Estimated hours must be between 0 and 1,000.', 'warning');
      return;
    }

    isCreatingRef.current = true;
    setCreating(true);
    try {
      const payload = {
        title: newTitle.trim(),
        description: newDesc.trim(),
        priority: newPriority,
        status: newStatus,
        projectRef: newProjectRef.trim(),
        clientName: newClientName.trim(),
        lotNo: newLotNo.trim(),
        dueDate: newDueDate || undefined,
        estimatedHours: numEstHours,
        assignees: selectedAssigneeIds && selectedAssigneeIds.length > 0 ? selectedAssigneeIds : (myId ? [myId] : []),
        attachments: newAttachments,
        createdBy: myId || undefined,
        createdByName: myName,
        recurrence: isRecurring ? { isRecurring: true, frequency: recurrenceFreq } : { isRecurring: false }
      };

      const res = await api.createTask(payload);

      if (res && (res.success || res.data)) {
        const createdTask = res.data || res;
        const createdId = getTaskId(createdTask);
        setTasks((prev) => {
          const safePrev = Array.isArray(prev) ? prev : [];
          const exists = safePrev.some((t) => getTaskId(t) === createdId);
          if (exists) return safePrev;
          return [createdTask, ...safePrev];
        });
        setSearchQuery('');
        setPriorityFilter('all');
        setStatusFilter('all');
        if (taskScope === 'completed' || taskScope === 'overdue' || taskScope === 'today') {
          setTaskScope('all');
        }
        setShowCreateModal(false);
        resetCreateForm();
        triggerPushNotification('Task Created', `Task "${createdTask.title || newTitle.trim()}" created successfully.`, 'success');
        // Background sync so populated fields and board counters match server immediately
        api.getTasks({ limit: 200 }).then((fresh) => {
          if (fresh?.success && Array.isArray(fresh?.data)) {
            setTasks(isMasterAdmin ? fresh.data : fresh.data.filter(isTaskVisible));
          }
        }).catch(() => {});
      } else {
        throw new Error(res?.message || 'Server did not return created task.');
      }
    } catch (err) {
      console.error('Failed to create task:', err);
      triggerEliteAlert('Task Creation Failed', err.message || 'Unknown error occurred while creating task.', 'error');
    } finally {
      isCreatingRef.current = false;
      setCreating(false);
    }
  };

  const resetCreateForm = () => {
    setNewTitle('');
    setNewDesc('');
    setNewPriority('medium');
    setNewStatus('To Do');
    setNewProjectRef('');
    setNewClientName('');
    setNewLotNo('');
    setNewDueDate('');
    setNewEstHours('');
    setSelectedAssigneeIds([]);
    setIsRecurring(false);
    setRecurrenceFreq('daily');
    setNewAttachments([]);
  };

  const handleStatusChange = async (task, newStatusVal, { isUndo = false } = {}) => {
    const tId = getTaskId(task);
    if (!tId) return;
    const prevStatus = task.status || 'To Do';
    try {
      const res = await api.updateTask(tId, {
        status: newStatusVal,
        userId: myId,
        userName: myName
      });

      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
        if (selectedTask && getTaskId(selectedTask) === upId) {
          setSelectedTask(updated);
        }
        if (newStatusVal === 'Done' || (newStatusVal || '').toLowerCase() === 'done') {
          soundEffects.playTaskDone();
          celebration.trigger();
        }
        if (!isUndo && prevStatus !== updated.status) {
          if (statusUndoTimerRef.current) clearTimeout(statusUndoTimerRef.current);
          setStatusUndoToast({
            task: updated,
            prevStatus,
            newStatus: updated.status,
            title: updated.title || task.title || 'Task',
          });
          statusUndoTimerRef.current = setTimeout(() => {
            setStatusUndoToast(null);
          }, 7000);
        }
      }
    } catch (err) {
      triggerEliteAlert('Status Change Error', err.message || 'Cannot change status', 'error');
    }
  };

  const handleUpdateAssignees = async (task, newAssigneeIds) => {
    const tId = getTaskId(task);
    if (!tId) return;
    try {
      const res = await api.updateTask(tId, {
        assignees: newAssigneeIds,
        userId: myId,
        userName: myName
      });

      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
        if (selectedTask && getTaskId(selectedTask) === upId) {
          setSelectedTask(updated);
        }
      }
    } catch (err) {
      triggerEliteAlert('Error', 'Failed to update task assignees: ' + err.message, 'error');
    }
  };

  const handleStartTimer = async (taskId, e) => {
    if (e) e.stopPropagation();
    const tId = String(taskId);
    try {
      const res = await api.startTaskTimer(tId, myId);
      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
        if (selectedTask && getTaskId(selectedTask) === upId) {
          setSelectedTask(updated);
        }
      }
    } catch (err) {
      triggerEliteAlert('Timer Error', 'Failed to start timer: ' + err.message, 'error');
    }
  };

  const handleStopTimer = async (taskId, e) => {
    if (e) e.stopPropagation();
    const tId = String(taskId);
    try {
      const res = await api.stopTaskTimer(tId, {
        userId: myId,
        userName: myName,
        description: timerLogDesc.trim() || 'Work session',
        isBillable: true
      });

      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setTimerLogDesc('');
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
        if (selectedTask && getTaskId(selectedTask) === upId) {
          setSelectedTask(updated);
        }
        if (res.discarded) {
          triggerEliteAlert('Timer Info', 'Timer was active under 2 seconds — work session discarded without 0h entry.', 'info');
        } else {
          triggerEliteAlert('Work Logged', `Timer stopped! Logged ${res.loggedHours || 0} hours.`, 'success');
        }
      }
    } catch (err) {
      triggerEliteAlert('Timer Error', 'Failed to stop timer: ' + err.message, 'error');
    }
  };

  const handleAddChecklist = async (e) => {
    e.preventDefault();
    if (!selectedTask || !newChecklistText.trim()) return;

    try {
      const res = await api.addTaskChecklistItem(getTaskId(selectedTask), {
        text: newChecklistText.trim()
      });
      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setSelectedTask(updated);
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
        setNewChecklistText('');
      }
    } catch (err) {
      triggerEliteAlert('Checklist Error', 'Failed to add checklist item: ' + err.message, 'error');
    }
  };

  const handleToggleChecklist = async (itemId, currentCompleted) => {
    if (!selectedTask) return;
    try {
      const res = await api.toggleTaskChecklistItem(getTaskId(selectedTask), itemId, !currentCompleted);
      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setSelectedTask(updated);
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
      }
    } catch (err) {
      console.error('Failed to toggle checklist item:', err);
    }
  };

  const handleDeleteChecklist = async (itemId) => {
    if (!selectedTask) return;
    try {
      const res = await api.deleteTaskChecklistItem(getTaskId(selectedTask), itemId);
      if (res.success && res.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setSelectedTask(updated);
        setTasks((prev) => prev.map((t) => (getTaskId(t) === upId ? updated : t)));
      }
    } catch (err) {
      triggerEliteAlert('Checklist Error', 'Failed to delete checklist item: ' + err.message, 'error');
    }
  };

  const handleAddComment = async (e) => {
    e.preventDefault();
    if (!selectedTask || !newCommentText.trim()) return;

    try {
      const res = await api.addTaskComment(getTaskId(selectedTask), {
        text: newCommentText.trim(),
        userId: myId,
        senderName: myName
      });
      if (res?.success && res?.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setSelectedTask(updated);
        setTasks((prev) => (Array.isArray(prev) ? prev.map((t) => (t && getTaskId(t) === upId ? updated : t)) : []));
        setNewCommentText('');
      } else if (res?.message) {
        triggerEliteAlert('Comment Error', res.message, 'error');
      }
    } catch (err) {
      triggerEliteAlert('Comment Error', 'Failed to add comment: ' + (err?.message || 'Unknown error'), 'error');
    }
  };

  const handleEditComment = async (commentId, text) => {
    if (!selectedTask || !text || !text.trim() || !commentId) return;
    try {
      const res = await api.editTaskComment(getTaskId(selectedTask), commentId, { text: text.trim() });
      if (res?.success && res?.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setSelectedTask(updated);
        setTasks((prev) => (Array.isArray(prev) ? prev.map((t) => (t && getTaskId(t) === upId ? updated : t)) : []));
        setEditingCommentId(null);
        setEditingCommentText('');
      } else if (res?.message) {
        triggerEliteAlert('Comment Error', res.message, 'error');
      }
    } catch (err) {
      triggerEliteAlert('Comment Error', 'Failed to edit comment: ' + (err?.message || 'Unknown error'), 'error');
    }
  };

  const handleDeleteComment = async (commentId) => {
    if (!selectedTask || !commentId) return;
    const confirmed = await triggerEliteConfirm({
      title: 'Delete Comment',
      message: 'Are you sure you want to delete this comment?',
      confirmText: 'Delete',
      cancelText: 'Cancel',
      type: 'danger'
    });
    if (!confirmed) return;
    try {
      const res = await api.deleteTaskComment(getTaskId(selectedTask), commentId);
      if (res?.success && res?.data) {
        const updated = res.data;
        const upId = getTaskId(updated);
        setSelectedTask(updated);
        setTasks((prev) => (Array.isArray(prev) ? prev.map((t) => (t && getTaskId(t) === upId ? updated : t)) : []));
      } else if (res?.message) {
        triggerEliteAlert('Comment Error', res.message, 'error');
      }
    } catch (err) {
      triggerEliteAlert('Comment Error', 'Failed to delete comment: ' + (err?.message || 'Unknown error'), 'error');
    }
  };

  const handleDeleteTask = async (taskId, e) => {
    if (e) e.stopPropagation();
    const targetId = String(taskId);
    const targetTask = (selectedTask && getTaskId(selectedTask) === targetId)
      ? selectedTask
      : (tasks || []).find((t) => getTaskId(t) === targetId);
    const taskLabel = targetTask?.title ? `"${targetTask.title}"` : 'this task';
    const confirmed = await triggerEliteConfirm({
      title: 'Delete Task',
      message: `Are you sure you want to delete ${taskLabel}? This action cannot be undone.`,
      confirmText: 'Yes',
      cancelText: 'No',
      type: 'danger'
    });
    if (!confirmed) return;
    // Optimistic immediate UI removal to prevent lingering and duplicate clicks
    const backupTasks = tasks;
    setTasks((prev) => prev.filter((t) => getTaskId(t) !== targetId));
    if (selectedTask && getTaskId(selectedTask) === targetId) {
      setSelectedTask(null);
    }

    try {
      const res = await api.deleteTask(targetId);
      if (!res.success) {
        setTasks(backupTasks);
        triggerEliteAlert('Error', 'Failed to delete task: ' + (res.message || 'Unknown error'), 'error');
      }
    } catch (err) {
      setTasks(backupTasks);
      triggerEliteAlert('Error', 'Failed to delete task: ' + err.message, 'error');
    }
  };

  // Tasks filtered by role visibility (defense in depth)
  const visibleTasks = React.useMemo(() => {
    return isMasterAdmin ? tasks : tasks.filter(isTaskVisible);
  }, [tasks, isMasterAdmin, myId]);

  // TaskOPad Scope Badge Counters
  const allCount = visibleTasks.length;
  const myTasksCount = visibleTasks.filter((t) => isTaskAssignedToMe(t) || isTaskCreatedByMe(t)).length;
  const delegatedCount = visibleTasks.filter((t) => {
    const cId = String(typeof t.createdBy === 'object' ? (t.createdBy?._id || t.createdBy?.id) : (t.createdBy || ''));
    if (cId !== String(myId)) return false;
    return (t.assignees || []).some(
      (a) => getNormalizedId(a) !== String(myId)
    );
  }).length;
  const todayCount = visibleTasks.filter((t) => {
    if (!t.dueDate || t.status === 'Done') return false;
    return new Date(t.dueDate).toDateString() === new Date().toDateString();
  }).length;
  const overdueCount = visibleTasks.filter((t) => isTaskOverdue(t)).length;
  const completedCount = visibleTasks.filter((t) => t.status === 'Done').length;

  // Filter tasks logic based on TaskOPad Scope, Priority, Status, Assignee, Search
  const filteredTasks = visibleTasks.filter((t) => {
    // Filter by groupFilter (when opened from "Group Tasks & Kanban")
    if (groupFilter) {
      const gDept = (groupFilter.department || '').trim().toLowerCase();
      const gName = (groupFilter.name || '').trim().toLowerCase();
      const gId = String(groupFilter.groupId || '');
      const memberIds = new Set((groupFilter.members || []).map(String));

      const tDept = (t.department || '').trim().toLowerCase();
      const tOriginRoom = String(t.originRoomId || '');

      const matchesOrigin = tOriginRoom && tOriginRoom === gId;
      const matchesDept = (gDept && tDept === gDept) || (gName && tDept === gName);
      const matchesMember = (t.assignees || []).some((a) => memberIds.has(getNormalizedId(a))) ||
                            memberIds.has(getNormalizedId(t.createdBy));

      if (!matchesOrigin && !matchesDept && !matchesMember) {
        return false;
      }
    }

    if (priorityFilter !== 'all') {
      if (priorityFilter === 'none') {
        if (['urgent', 'high', 'medium', 'low'].includes(String(t.priority || '').toLowerCase())) return false;
      } else if (t.priority !== priorityFilter) {
        return false;
      }
    }
    if (statusFilter !== 'all' && t.status !== statusFilter) return false;

    // Filter by Member / Assignee (unless inspecting delegated tasks created by me)
    if (taskScope !== 'delegated' && assigneeFilter === 'me') {
      if (!isTaskAssignedToMe(t)) return false;
    } else if (assigneeFilter !== 'all' && assigneeFilter !== 'me') {
      const targetId = String(assigneeFilter);
      const isAssigned = (t.assignees || []).some((a) => {
        if (getNormalizedId(a) === targetId) return true;
        if (typeof a === 'object' && a.name) {
          const matched = allUsers.find((u) => getNormalizedId(u) === targetId);
          if (matched && (matched.name || '').toLowerCase() === (a.name || '').toLowerCase()) return true;
        }
        return false;
      });

      const isCreator = getNormalizedId(t.createdBy) === targetId;

      if (memberFilterMode === 'assigned' && !isAssigned) return false;
      if (memberFilterMode === 'created_by' && !isCreator) return false;
      if (memberFilterMode === 'either' && !isAssigned && !isCreator) return false;
    }

    // Filter by explicit Created By filter if specified
    if (createdByFilter !== 'all') {
      const targetCreatorId = String(createdByFilter);
      const isCreator = getNormalizedId(t.createdBy) === targetCreatorId;
      if (!isCreator) return false;
    }

    if (taskScope === 'my_tasks') {
      if (!isTaskAssignedToMe(t) && !isTaskCreatedByMe(t)) return false;
    } else if (taskScope === 'delegated') {
      const cId = getNormalizedId(t.createdBy);
      if (cId !== String(myId)) return false;
      const isDelegated = (t.assignees || []).some(
        (a) => getNormalizedId(a) !== String(myId)
      );
      if (!isDelegated) return false;
    } else if (taskScope === 'today') {
      if (!t.dueDate) return false;
      if (new Date(t.dueDate).toDateString() !== new Date().toDateString()) return false;
    } else if (taskScope === 'overdue') {
      if (!isTaskOverdue(t)) return false;
    } else if (taskScope === 'completed') {
      if (t.status !== 'Done') return false;
    }

    const term = searchQuery.toLowerCase().trim();
    if (!term) return true;
    const cleanTerm = term.startsWith('@') ? term.slice(1).trim() : term;

    const titleMatch = (t.title || '').toLowerCase().includes(term) || (cleanTerm && (t.title || '').toLowerCase().includes(cleanTerm));
    const descMatch = (t.description || '').toLowerCase().includes(term) || (cleanTerm && (t.description || '').toLowerCase().includes(cleanTerm));
    const refMatch = (t.projectRef || '').toLowerCase().includes(term) || (cleanTerm && (t.projectRef || '').toLowerCase().includes(cleanTerm));
    const clientMatch = (t.clientName || '').toLowerCase().includes(term) || (cleanTerm && (t.clientName || '').toLowerCase().includes(cleanTerm));
    const lotMatch = (t.lotNo || t.lotNumber || '').toLowerCase().includes(term) || (cleanTerm && (t.lotNo || t.lotNumber || '').toLowerCase().includes(cleanTerm));

    const assigneeMatch = (t.assignees || []).some((a) => {
      const aName = typeof a === 'object' ? (a.name || a.username || '') : String(a);
      return aName.toLowerCase().includes(term) || (cleanTerm && aName.toLowerCase().includes(cleanTerm));
    });

    const creatorMatch = t.createdBy && (
      (typeof t.createdBy === 'object' ? (t.createdBy.name || t.createdBy.username || '') : String(t.createdBy)).toLowerCase().includes(term) ||
      (cleanTerm && (typeof t.createdBy === 'object' ? (t.createdBy.name || t.createdBy.username || '') : String(t.createdBy)).toLowerCase().includes(cleanTerm))
    );

    const commentsMatch = (t.comments || []).filter(Boolean).some((c) =>
      String(c.text || '').toLowerCase().includes(term) ||
      (cleanTerm && String(c.text || '').toLowerCase().includes(cleanTerm)) ||
      String(c.senderName || '').toLowerCase().includes(term) ||
      (cleanTerm && String(c.senderName || '').toLowerCase().includes(cleanTerm))
    );

    return titleMatch || descMatch || refMatch || clientMatch || lotMatch || assigneeMatch || creatorMatch || commentsMatch;
  });

  // Task Management PDF Report Generator & Export Handler
  const handleExportPDF = async (targetScope = 'filtered', chosenPaperSize = exportPaperSize, chosenOrientation = exportOrientation) => {
    let tasksToExport = filteredTasks;
    let targetMemberLabel = 'All Team Members';
    let scopeText = 'Filtered Tasks';

    const scopeLabels = {
      all: 'All Tasks',
      my_tasks: 'My Assigned Tasks',
      delegated: 'Delegated Tasks',
      today: "Today's Tasks",
      overdue: 'Overdue Tasks',
      completed: 'Completed Tasks'
    };

    if (targetScope === 'all') {
      tasksToExport = visibleTasks;
      targetMemberLabel = 'All Team Members';
      scopeText = 'All Company / Workspace Tasks (Complete Backlog)';
    } else if (targetScope === 'my') {
      tasksToExport = visibleTasks.filter((t) => isTaskAssignedToMe(t));
      targetMemberLabel = `Myself (${currentUser?.name || currentUser?.username || 'Current User'})`;
      scopeText = 'My Assigned Tasks';
    } else {
      tasksToExport = filteredTasks;
      scopeText = scopeLabels[taskScope] || taskScope;
      if (assigneeFilter === 'me') {
        targetMemberLabel = `Myself (${currentUser?.name || currentUser?.username || 'Current User'})`;
      } else if (assigneeFilter !== 'all') {
        const matchedUser = allUsers.find((u) => String(u._id || u.id) === String(assigneeFilter));
        targetMemberLabel = matchedUser ? (matchedUser.name || matchedUser.username) : 'Selected Member';
        if (String(assigneeFilter) === myId || (matchedUser && currentUser?.name && (matchedUser.name || '').toLowerCase() === currentUser.name.toLowerCase())) {
          targetMemberLabel = `Myself (${currentUser?.name || currentUser?.username || targetMemberLabel})`;
        }
      } else if (taskScope === 'my_tasks') {
        targetMemberLabel = `Myself (${currentUser?.name || currentUser?.username || 'Current User'})`;
      } else if (taskScope === 'delegated') {
        targetMemberLabel = `Delegated by ${currentUser?.name || currentUser?.username || 'Me'}`;
      }
    }

    if (!tasksToExport.length) {
      triggerEliteAlert('No Tasks Found', 'No tasks found for the selected export scope.', 'info');
      return;
    }

    const nowStr = new Date().toLocaleDateString('en-GB', { day: '2-digit', month: '2-digit', year: 'numeric' }) + ' ' + new Date().toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' });

    // Analytics calculations
    const totalCount = tasksToExport.length;
    const doneCount = tasksToExport.filter((t) => t.status === 'Done').length;
    const inProgressCount = tasksToExport.filter((t) => t.status === 'In Progress').length;
    const inReviewCount = tasksToExport.filter((t) => t.status === 'In Review').length;
    const pendingCount = tasksToExport.filter((t) => t.status === 'To Do' || t.status === 'Backlog').length;
    const overdueCount = tasksToExport.filter((t) => isTaskOverdue(t)).length;
    const totalEstHours = tasksToExport.reduce((sum, t) => sum + (Number(t.estimatedHours) || 0), 0);
    const totalLoggedHours = tasksToExport.reduce((sum, t) => sum + (t.timeLogs || []).reduce((s, l) => s + (Number(l.hours) || 0), 0), 0);

    const priorityColors = {
      urgent: { bg: '#fef2f2', color: '#dc2626', border: '#fecaca', label: 'Urgent' },
      high: { bg: '#fff7ed', color: '#ea580c', border: '#fed7aa', label: 'High' },
      medium: { bg: '#eff6ff', color: '#2563eb', border: '#bfdbfe', label: 'Medium' },
      low: { bg: '#f8fafc', color: '#64748b', border: '#e2e8f0', label: 'Low' }
    };

    const statusColors = {
      'Backlog': { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' },
      'To Do': { bg: '#e0f2fe', color: '#0369a1', border: '#bae6fd' },
      'In Progress': { bg: '#eff6ff', color: '#2563eb', border: '#bfdbfe' },
      'In Review': { bg: '#fef3c7', color: '#b45309', border: '#fde68a' },
      'Done': { bg: '#dcfce7', color: '#15803d', border: '#86efac' }
    };

    const escapeHtml = (str) => {
      if (!str) return '';
      return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&#039;');
    };

    const htmlContent = `
      <div class="task-pdf-root" style="font-family: -apple-system, BlinkMacSystemFont, 'Segoe UI', Roboto, Helvetica, Arial, sans-serif; color: #0f172a; padding: 4px; font-size: 8.5px; line-height: 1.35;">
        <style>
          @page {
            size: ${chosenPaperSize || 'A4'} ${chosenOrientation || 'landscape'};
            margin: 6mm 6mm;
          }
          @media print {
            html, body {
              height: auto !important;
              min-height: 0 !important;
              max-height: none !important;
              overflow: visible !important;
              overflow-x: visible !important;
              overflow-y: visible !important;
              position: static !important;
              -webkit-print-color-adjust: exact !important;
              print-color-adjust: exact !important;
              margin: 0 !important;
              padding: 0 !important;
              font-size: 8.5px !important;
              background: #ffffff !important;
            }
            .task-pdf-root {
              padding: 0 !important;
              margin: 0 !important;
              width: 100% !important;
            }
            table.task-pdf-table {
              width: 100% !important;
              page-break-inside: auto !important;
              break-inside: auto !important;
            }
            table.task-pdf-table tr {
              page-break-inside: avoid !important;
              break-inside: avoid !important;
            }
            thead {
              display: table-header-group !important;
            }
            tfoot {
              display: table-footer-group !important;
            }
          }
          .task-pdf-header { display: flex; justify-content: space-between; align-items: flex-end; border-bottom: 2px solid #2563eb; padding-bottom: 5px; margin-bottom: 6px; }
          .task-pdf-title { font-size: 14px; font-weight: 900; color: #1e3a8a; letter-spacing: -0.01em; text-transform: uppercase; line-height: 1.1; }
          .task-pdf-subtitle { font-size: 8px; color: #64748b; margin-top: 1px; font-weight: 600; }
          .task-pdf-meta { text-align: right; font-size: 8px; color: #475569; line-height: 1.35; }
          
          .task-pdf-filter-bar { display: flex; gap: 6px; background: #f8fafc; border: 1px solid #e2e8f0; border-radius: 5px; padding: 4px 8px; margin-bottom: 6px; font-size: 8px; flex-wrap: wrap; align-items: center; }
          .task-pdf-filter-item { display: inline-flex; align-items: center; gap: 3px; }
          .task-pdf-filter-label { color: #64748b; font-weight: 700; text-transform: uppercase; font-size: 7px; }
          .task-pdf-filter-val { font-weight: 800; color: #0f172a; }

          .task-pdf-kpis { display: flex; gap: 6px; margin-bottom: 6px; }
          .task-pdf-kpi-card { flex: 1; padding: 4px 6px; border-radius: 5px; background: #ffffff; border: 1px solid #cbd5e1; border-left: 3px solid #94a3b8; }
          .task-pdf-kpi-label { font-size: 7px; font-weight: 700; color: #64748b; text-transform: uppercase; letter-spacing: 0.02em; }
          .task-pdf-kpi-val { font-size: 11px; font-weight: 900; color: #0f172a; margin-top: 0.5px; line-height: 1.1; }

          table.task-pdf-table { width: 100%; border-collapse: collapse; font-size: 8px; margin-top: 2px; }
          table.task-pdf-table th { background: #0f172a; color: #ffffff; font-size: 7.5px; text-transform: uppercase; padding: 4px 5px; text-align: left; font-weight: 800; letter-spacing: 0.02em; }
          table.task-pdf-table td { padding: 3.5px 5px; border-bottom: 1px solid #e2e8f0; color: #334155; vertical-align: top; }
          table.task-pdf-table tr:nth-child(even) td { background: #f8fafc; }
          
          .badge { display: inline-block; padding: 1.5px 5px; border-radius: 3px; font-size: 7px; font-weight: 700; white-space: nowrap; }
          .badge-overdue { background: #fef2f2; color: #dc2626; border: 1px solid #fecaca; }
          
          .task-pdf-footer { margin-top: 8px; border-top: 1px solid #cbd5e1; padding-top: 4px; font-size: 7.5px; color: #94a3b8; display: flex; justify-content: space-between; align-items: center; }
        </style>

        <!-- Header -->
        <div class="task-pdf-header">
          <div>
            <div class="task-pdf-title">Elite Edition Enterprise ERP — Task Management Report</div>
            <div class="task-pdf-subtitle">Complete Task Registry, Worklog Audit &amp; Assignee Deliverables</div>
          </div>
          <div class="task-pdf-meta">
            <div><strong>Report Date:</strong> ${nowStr}</div>
            <div><strong>Generated By:</strong> ${escapeHtml(currentUser?.name || currentUser?.username || 'Staff')}</div>
          </div>
        </div>

        <!-- Filter Bar -->
        <div class="task-pdf-filter-bar">
          <div class="task-pdf-filter-item">
            <span class="task-pdf-filter-label">Export Scope:</span>
            <span class="task-pdf-filter-val" style="color: #2563eb; background: #eff6ff; padding: 0.5px 5px; border-radius: 3px; border: 1px solid #bfdbfe;">${escapeHtml(scopeText)}</span>
          </div>
          <div class="task-pdf-filter-item">
            <span class="task-pdf-filter-label">Target Member:</span>
            <span class="task-pdf-filter-val">${escapeHtml(targetMemberLabel)}</span>
          </div>
          <div class="task-pdf-filter-item">
            <span class="task-pdf-filter-label">Status Filter:</span>
            <span class="task-pdf-filter-val">${escapeHtml(targetScope === 'all' ? 'All Statuses' : (statusFilter !== 'all' ? statusFilter : 'All Statuses'))}</span>
          </div>
          <div class="task-pdf-filter-item">
            <span class="task-pdf-filter-label">Priority Filter:</span>
            <span class="task-pdf-filter-val">${escapeHtml(targetScope === 'all' ? 'All Priorities' : (priorityFilter !== 'all' ? priorityFilter.toUpperCase() : 'All Priorities'))}</span>
          </div>
          ${searchQuery && targetScope === 'filtered' ? `
            <div class="task-pdf-filter-item">
              <span class="task-pdf-filter-label">Search Query:</span>
              <span class="task-pdf-filter-val">"${escapeHtml(searchQuery)}"</span>
            </div>
          ` : ''}
        </div>

        <!-- KPIs Summary -->
        <div class="task-pdf-kpis">
          <div class="task-pdf-kpi-card" style="border-left-color: #2563eb;">
            <div class="task-pdf-kpi-label">Total Tasks in Report</div>
            <div class="task-pdf-kpi-val" style="color: #2563eb;">${totalCount}</div>
          </div>
          <div class="task-pdf-kpi-card" style="border-left-color: #16a34a;">
            <div class="task-pdf-kpi-label">Completed (Done)</div>
            <div class="task-pdf-kpi-val" style="color: #16a34a;">${doneCount}</div>
          </div>
          <div class="task-pdf-kpi-card" style="border-left-color: #0284c7;">
            <div class="task-pdf-kpi-label">In Progress</div>
            <div class="task-pdf-kpi-val" style="color: #0284c7;">${inProgressCount}</div>
          </div>
          <div class="task-pdf-kpi-card" style="border-left-color: #f59e0b;">
            <div class="task-pdf-kpi-label">In Review / Pending</div>
            <div class="task-pdf-kpi-val" style="color: #b45309;">${inReviewCount + pendingCount}</div>
          </div>
          <div class="task-pdf-kpi-card" style="border-left-color: #ef4444;">
            <div class="task-pdf-kpi-label">Overdue Tasks</div>
            <div class="task-pdf-kpi-val" style="color: #dc2626;">${overdueCount}</div>
          </div>
          <div class="task-pdf-kpi-card" style="border-left-color: #8b5cf6;">
            <div class="task-pdf-kpi-label">Logged / Est Hours</div>
            <div class="task-pdf-kpi-val" style="color: #7c3aed;">${totalLoggedHours.toFixed(1)}h / ${totalEstHours}h</div>
          </div>
        </div>

        <!-- Tasks Table -->
        <table class="task-pdf-table">
          <thead>
            <tr>
              <th style="width: 22px; text-align: center;">#</th>
              <th>Task Title &amp; Complete Details</th>
              <th style="width: 110px;">Assignees</th>
              <th style="width: 58px; text-align: center;">Priority</th>
              <th style="width: 68px; text-align: center;">Status</th>
              <th style="width: 76px; text-align: center;">Due Date</th>
              <th style="width: 65px; text-align: center;">Hours (Log/Est)</th>
              <th style="width: 85px;">Created By</th>
            </tr>
          </thead>
          <tbody>
            ${tasksToExport.map((t, idx) => {
              const pri = priorityColors[t.priority] || priorityColors.medium;
              const sta = statusColors[t.status] || { bg: '#f1f5f9', color: '#475569', border: '#cbd5e1' };
              const taskIsOverdue = isTaskOverdue(t);
              const assigneesStr = (t.assignees || []).map((a) => (typeof a === 'object' ? (a.name || a.username) : 'Staff')).join(', ') || 'Unassigned';
              const checkTotal = (t.checklist || []).length;
              const checkDone = (t.checklist || []).filter((c) => c.completed).length;
              const logged = (t.timeLogs || []).reduce((sum, l) => sum + (l.hours || 0), 0).toFixed(1);
              const assigner = t.createdBy ? (typeof t.createdBy === 'object' ? (t.createdBy.name || t.createdBy.username) : 'Staff') : 'Admin';
              const dueStr = formatTaskDueDateDisplay(t.dueDate);
              const tagsList = Array.isArray(t.tags) ? t.tags.map(tag => (typeof tag === 'object' && tag ? tag.text : tag)).filter(Boolean) : [];
              const attachmentsList = Array.isArray(t.attachments) ? t.attachments.filter(Boolean) : [];

              return `
                <tr style="page-break-inside: avoid !important; break-inside: avoid !important;">
                  <td style="text-align: center; font-weight: 800; color: #64748b; font-size: 8px;">${idx + 1}</td>
                  <td style="word-break: break-word;">
                    <div style="display: flex; align-items: center; gap: 4px; flex-wrap: wrap;">
                      <span style="font-weight: 800; color: #0f172a; font-size: 9px;">${escapeHtml(t.title || 'Untitled Task')}</span>
                      ${t.department ? `<span style="font-size: 6.8px; font-weight: 700; color: #475569; background: #e2e8f0; padding: 0.5px 4px; border-radius: 3px;">${escapeHtml(t.department)}</span>` : ''}
                    </div>

                    ${(t.projectRef || t.clientName || t.lotNo || t.lotNumber) ? `
                      <div style="font-size: 7.5px; color: #2563eb; font-weight: 700; margin-top: 1px; display: flex; gap: 6px; flex-wrap: wrap;">
                        ${(t.lotNo || t.lotNumber) ? `<span style="color: #059669; background: #ecfdf5; padding: 0.5px 4px; border-radius: 3px; border: 1px solid #a7f3d0;">🏷️ Lot No: <strong>#${escapeHtml(t.lotNo || t.lotNumber)}</strong></span>` : ''}
                        ${t.clientName ? `<span>👤 Client: <strong>${escapeHtml(t.clientName)}</strong></span>` : ''}
                        ${t.projectRef ? `<span>📁 Project/JC: <strong>${escapeHtml(t.projectRef)}</strong></span>` : ''}
                      </div>
                    ` : ''}

                    ${tagsList.length > 0 ? `
                      <div style="margin-top: 1px; display: flex; gap: 3px; flex-wrap: wrap;">
                        ${tagsList.map(tag => `<span style="font-size: 6.8px; font-weight: 700; color: #0284c7; background: #f0f9ff; border: 1px solid #bae6fd; padding: 0 3px; border-radius: 2px;">#${escapeHtml(tag)}</span>`).join('')}
                      </div>
                    ` : ''}

                    ${t.description ? `
                      <div style="font-size: 7.8px; color: #475569; margin-top: 2px; line-height: 1.3; word-break: break-word;">
                        <span style="font-weight: 700; color: #334155; font-size: 7px; text-transform: uppercase;">Note:</span>
                        <span>${escapeHtml(t.description)}</span>
                      </div>
                    ` : ''}

                    ${checkTotal > 0 ? `
                      <div style="margin-top: 2px; font-size: 7.5px; color: #475569; line-height: 1.25;">
                        <span style="font-weight: 700; color: #2563eb;">Subtasks (${checkDone}/${checkTotal}):</span>
                        ${(t.checklist || []).slice(0, 4).map(c => `
                          <span style="margin-left: 3px; ${c.completed ? 'text-decoration: line-through; color: #16a34a;' : 'color: #334155;'}">
                            ${c.completed ? '☑' : '☐'} ${escapeHtml(c.text)}
                          </span>
                        `).join('; ')}
                        ${checkTotal > 4 ? `<span style="color: #64748b; font-style: italic;"> +${checkTotal - 4} more</span>` : ''}
                      </div>
                    ` : ''}

                    ${(t.comments && t.comments.length > 0) ? `
                      <div style="margin-top: 1.5px; font-size: 7.2px; color: #0369a1; line-height: 1.2;">
                        <span style="font-weight: 700;">💬 Latest Update:</span>
                        <span>${escapeHtml(t.comments[t.comments.length - 1].senderName || 'Staff')}: ${escapeHtml(t.comments[t.comments.length - 1].text)}</span>
                      </div>
                    ` : ''}

                    ${attachmentsList.length > 0 ? `
                      <div style="margin-top: 1px; font-size: 7px; color: #64748b;">
                        📎 <strong>Attachments (${attachmentsList.length}):</strong> ${attachmentsList.map(a => escapeHtml(a.fileName)).join(', ')}
                      </div>
                    ` : ''}
                  </td>
                  <td>
                    <div style="font-weight: 700; color: #1e293b; font-size: 8px;">${escapeHtml(assigneesStr)}</div>
                  </td>
                  <td style="text-align: center;">
                    <span class="badge" style="background: ${pri.bg}; color: ${pri.color}; border: 1px solid ${pri.border};">
                      ${pri.label}
                    </span>
                  </td>
                  <td style="text-align: center;">
                    <span class="badge" style="background: ${sta.bg}; color: ${sta.color}; border: 1px solid ${sta.border};">
                      ${t.status}
                    </span>
                  </td>
                  <td style="text-align: center;">
                    <div style="font-weight: 700; font-size: 8px; color: ${taskIsOverdue ? '#dc2626' : '#1e293b'};">
                      ${dueStr}
                    </div>
                    ${taskIsOverdue ? `<span class="badge badge-overdue" style="font-size: 6.5px; margin-top: 1px;">OVERDUE</span>` : ''}
                  </td>
                  <td style="text-align: center; font-size: 8px;">
                    ${(Number(logged) > 0 || Number(t.estimatedHours) > 0)
                      ? `<span style="font-weight: 700; color: #7c3aed;">${logged}h</span> / <span style="color: #64748b;">${t.estimatedHours || 0}h</span>`
                      : `<span style="color: #cbd5e1; font-weight: 600;">—</span>`
                    }
                  </td>
                  <td>
                    <div style="font-weight: 700; color: #334155; font-size: 8px;">${escapeHtml(assigner)}</div>
                    <div style="font-size: 7px; color: #94a3b8; margin-top: 0.5px;">${t.createdAt ? new Date(t.createdAt).toLocaleDateString('en-GB') : '—'}</div>
                  </td>
                </tr>
              `;
            }).join('')}
          </tbody>
        </table>

        <!-- Footer -->
        <div class="task-pdf-footer">
          <div>Elite Edition Enterprise ERP — Task Management &amp; Production Operations Report</div>
          <div>Total Tasks Listed: <strong>${tasksToExport.length}</strong></div>
        </div>
      </div>
    `;

    await openPrintOptionsDialog({
      title: `Task Report — ${targetMemberLabel} (${new Date().toLocaleDateString('en-GB')})`,
      content: htmlContent,
      defaultSettings: {
        paperSize: chosenPaperSize || 'A4',
        orientation: chosenOrientation || 'landscape',
        margin: 'minimum'
      }
    });
  };

  // TaskOPad CSV Export Fallback Handler (available if needed)
  const handleExportCSV = () => {
    if (!filteredTasks.length) {
      triggerEliteAlert('No Tasks Found', 'No tasks found to export with the current filters.', 'info');
      return;
    }

    const headers = [
      'Task ID',
      'Title',
      'Status',
      'Priority',
      'Project Ref',
      'Client',
      'Due Date',
      'Est Hours',
      'Logged Hours',
      'Subtasks Done',
      'Total Subtasks',
      'Assignees',
      'Created By',
      'Created At'
    ];

    const rows = filteredTasks.map((t) => {
      const assigneesStr = (t.assignees || [])
        .map((a) => (typeof a === 'object' ? (a.name || a.username) : 'Staff'))
        .join('; ');
      const checkTotal = (t.checklist || []).length;
      const checkDone = (t.checklist || []).filter((c) => c.completed).length;
      const logged = (t.timeLogs || []).reduce((sum, l) => sum + (l.hours || 0), 0).toFixed(1);
      const assigner = t.createdBy
        ? (typeof t.createdBy === 'object' ? (t.createdBy.name || t.createdBy.username) : 'Staff')
        : 'Admin';

      return [
        `"${t._id}"`,
        `"${(t.title || '').replace(/"/g, '""')}"`,
        `"${t.status}"`,
        `"${t.priority}"`,
        `"${(t.projectRef || '').replace(/"/g, '""')}"`,
        `"${(t.clientName || '').replace(/"/g, '""')}"`,
        `"${t.dueDate ? new Date(t.dueDate).toLocaleDateString() : ''}"`,
        t.estimatedHours || 0,
        logged,
        checkDone,
        checkTotal,
        `"${assigneesStr}"`,
        `"${assigner}"`,
        `"${t.createdAt ? new Date(t.createdAt).toLocaleDateString() : ''}"`
      ].join(',');
    });

    const csvContent = 'data:text/csv;charset=utf-8,' + [headers.join(','), ...rows].join('\n');
    const encodedUri = encodeURI(csvContent);
    const link = document.createElement('a');
    link.setAttribute('href', encodedUri);
    link.setAttribute('download', `elite_tasks_${taskScope}_${new Date().toISOString().slice(0, 10)}.csv`);
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
  };

  // TaskOPad Manual Work Logging Handler
  const handleLogManualWork = async (e) => {
    e.preventDefault();
    if (!selectedTask) return;
    const numHours = parseFloat(manualLogHours);
    if (!manualLogHours || isNaN(numHours) || numHours <= 0) {
      alert('Please enter a valid positive number of hours.');
      return;
    }

    setLoggingTime(true);
    try {
      const res = await api.addTaskTimeLog(selectedTask._id, {
        userId: myId,
        userName: myName,
        hours: numHours,
        description: manualLogDesc.trim() || 'Work session completed',
        isBillable: manualLogBillable
      });

      if (res.success && res.data) {
        setSelectedTask(res.data);
        setTasks((prev) => prev.map((t) => (String(t._id) === String(selectedTask._id) ? res.data : t)));
        setManualLogHours('');
        setManualLogDesc('');
        setShowLogWorkModal(false);
      }
    } catch (err) {
      alert('Failed to log work: ' + err.message);
    } finally {
      setLoggingTime(false);
    }
  };

  // TaskOPad Calendar Grid Calculations
  const calendarGridDays = React.useMemo(() => {
    const year = calendarMonth.getFullYear();
    const month = calendarMonth.getMonth();

    const firstDay = new Date(year, month, 1);
    const lastDay = new Date(year, month + 1, 0);

    const days = [];
    const startDayOfWeek = firstDay.getDay();
    for (let i = startDayOfWeek - 1; i >= 0; i--) {
      const d = new Date(year, month, -i);
      days.push({ date: d, isCurrentMonth: false });
    }

    for (let d = 1; d <= lastDay.getDate(); d++) {
      days.push({ date: new Date(year, month, d), isCurrentMonth: true });
    }

    const remaining = (7 - (days.length % 7)) % 7;
    for (let i = 1; i <= remaining; i++) {
      days.push({ date: new Date(year, month + 1, i), isCurrentMonth: false });
    }

    return days;
  }, [calendarMonth]);

  const getPriorityBadge = (priority) => {
    switch ((priority || '').toLowerCase()) {
      case 'urgent': return { label: 'Urgent', color: '#dc2626', bg: '#fef2f2', border: '#fecaca' };
      case 'high': return { label: 'High', color: '#ea580c', bg: '#fff7ed', border: '#fed7aa' };
      case 'medium': return { label: 'Medium', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' };
      case 'low': return { label: 'Low', color: '#16a34a', bg: '#f0fdf4', border: '#bbf7d0' };
      default: return { label: 'Medium', color: '#2563eb', bg: '#eff6ff', border: '#bfdbfe' };
    }
  };

  const getInitials = (name) => {
    if (!name) return '?';
    const clean = String(name).replace(/\(.*?\)/g, '').trim();
    const parts = clean.split(/\s+/).filter(Boolean);
    if (parts.length === 0) return '?';
    if (parts.length === 1) return parts[0].substring(0, 2).toUpperCase();
    return (parts[0][0] + parts[parts.length - 1][0]).toUpperCase();
  };

  const getAvatarStyle = (name) => {
    if (!name) return { bg: '#f1f5f9', color: '#475569' };
    const palettes = [
      { bg: '#dbeafe', color: '#1d4ed8' },
      { bg: '#ede9fe', color: '#6d28d9' },
      { bg: '#fce7f3', color: '#be185d' },
      { bg: '#ccfbf1', color: '#0f766e' },
      { bg: '#ffedd5', color: '#c2410c' },
      { bg: '#e0e7ff', color: '#4338ca' },
      { bg: '#dcfce7', color: '#15803d' },
      { bg: '#fef3c7', color: '#b45309' },
    ];
    let hash = 0;
    for (let i = 0; i < name.length; i++) {
      hash = name.charCodeAt(i) + ((hash << 5) - hash);
    }
    const index = Math.abs(hash) % palettes.length;
    return palettes[index];
  };

  const calculateTotalLoggedHours = (timeLogs = []) => {
    return timeLogs.reduce((acc, log) => acc + (log.hours || 0), 0).toFixed(1);
  };

  const formatElapsedTimer = (startTimeISO) => {
    if (!startTimeISO) return '00:00:00';
    const elapsedSec = Math.max(0, Math.floor((new Date() - new Date(startTimeISO)) / 1000));
    const h = String(Math.floor(elapsedSec / 3600)).padStart(2, '0');
    const m = String(Math.floor((elapsedSec % 3600) / 60)).padStart(2, '0');
    const s = String(elapsedSec % 60).padStart(2, '0');
    return `${h}:${m}:${s}`;
  };

  const getAssignerName = (task) => {
    if (!task) return 'Admin';
    if (task.createdBy && typeof task.createdBy === 'object') {
      return task.createdBy.name || task.createdBy.username || 'Admin';
    }
    if (task.auditLogs && task.auditLogs.length > 0) {
      const createdLog = task.auditLogs.find((l) => l.fieldChanged === 'Task Created') || task.auditLogs[0];
      if (createdLog && createdLog.userName) return createdLog.userName;
    }
    return 'Admin';
  };

  const viewsList = [
    { id: 'kanban', label: 'Kanban Board', shortLabel: 'Kanban', icon: LayoutGrid },
    { id: 'list', label: 'List View', shortLabel: 'List', icon: List },
    { id: 'calendar', label: 'Calendar View', shortLabel: 'Calendar', icon: Calendar },
    ...(isAdmin ? [
      { id: 'timeline', label: 'Timeline / Gantt', shortLabel: 'Timeline', icon: CalendarRange },
      { id: 'leaderboard', label: 'Leaderboard', shortLabel: 'Leaderboard', icon: Trophy },
      { id: 'timesheets', label: 'Timesheets', shortLabel: 'Timesheets', icon: Clock },
    ] : [])
  ];

  const scopeTabs = [
    { id: 'all', label: isMasterAdmin ? 'All Tasks' : 'All My Tasks', shortLabel: isMasterAdmin ? 'All Tasks' : 'My Tasks', icon: '🎯', count: allCount, color: '#2563eb' },
    { id: 'my_tasks', label: 'My Tasks', shortLabel: 'My Tasks', icon: '👤', count: myTasksCount, color: '#0284c7' },
    { id: 'delegated', label: 'Assigned by Me (Delegated)', shortLabel: 'Delegated', icon: '🤝', count: delegatedCount, color: '#7c3aed' },
    { id: 'today', label: 'Due Today', shortLabel: 'Due Today', icon: '⏰', count: todayCount, color: '#d97706' },
    { id: 'overdue', label: 'Overdue', shortLabel: 'Overdue', icon: '🚨', count: overdueCount, color: '#dc2626', isAlert: overdueCount > 0 },
    { id: 'completed', label: 'Completed', shortLabel: 'Completed', icon: '✅', count: completedCount, color: '#16a34a' }
  ];

  const currentViewObj = viewsList.find(v => v.id === activeView) || viewsList[0];
  const currentScopeObj = scopeTabs.find(s => s.id === taskScope) || scopeTabs[0];
  const CurrentViewIcon = currentViewObj.icon;

  useEffect(() => {
    if (!isAdmin && ['timeline', 'leaderboard', 'timesheets'].includes(activeView)) {
      setActiveView('kanban');
    }
  }, [isAdmin, activeView]);

  return (
    <div className="task-manager-container">
      
      {/* ── RESPONSIVE EMBEDDED CSS OVERRIDES ── */}
      <style>{`
        @media (max-width: 768px) {
          .task-manager-container { padding: 6px 8px !important; gap: 8px !important; }
          .task-desktop-header-wrap { display: none !important; }
          .task-mobile-control-card { display: flex !important; flex-direction: column !important; }
          .kanban-grid-responsive {
            grid-template-columns: repeat(4, minmax(84vw, 1fr)) !important;
            scroll-snap-type: x mandatory;
            -webkit-overflow-scrolling: touch;
          }
          .kanban-grid-responsive.single-col-mode {
            grid-template-columns: 1fr !important;
            overflow-x: hidden !important;
          }
          .kanban-col-snap {
            scroll-snap-align: start;
          }
        }
        @media (min-width: 769px) {
          .task-desktop-header-wrap { display: flex !important; flex-direction: column !important; }
          .task-mobile-control-card { display: none !important; }
          .task-mobile-col-bar { display: none !important; }
          .kanban-grid-responsive {
            grid-template-columns: repeat(4, minmax(260px, 1fr)) !important;
          }
        }

        /* ── TASK DETAIL MODAL (CENTERED) ── */
        /* Desktop: centered modal */
        .task-detail-drawer-panel {
          width: 100%;
          max-width: 880px;
          height: 88vh;
          max-height: 88vh;
          border-radius: 16px;
          overflow: hidden;
          display: flex;
          flex-direction: column;
          background: var(--bg-modal, #ffffff);
          box-shadow: 0 24px 60px -10px rgba(15, 23, 42, 0.28), 0 0 1px rgba(15, 23, 42, 0.15);
          position: relative;
          animation: modalCenterZoom 0.2s cubic-bezier(0.16, 1, 0.3, 1);
        }
        @keyframes modalCenterZoom {
          from { transform: scale(0.96); opacity: 0; }
          to   { transform: scale(1);    opacity: 1; }
        }

        /* Desktop: 2-column body */
        .task-detail-body-grid {
          display: grid;
          grid-template-columns: 1fr 300px;
          flex: 1;
          min-height: 0;
          overflow: hidden;
        }

        /* Mobile: bottom sheet */
        @media (max-width: 768px) {
          .task-detail-drawer-overlay {
            justify-content: center !important;
            align-items: flex-end !important;
            padding: 0 !important;
          }
          .task-detail-drawer-panel {
            max-width: 100% !important;
            width: 100% !important;
            height: 92dvh !important;
            max-height: 92dvh !important;
            border-radius: 20px 20px 0 0 !important;
            box-shadow: 0 -12px 40px rgba(0,0,0,0.25) !important;
            animation: slideUpSheet 0.25s cubic-bezier(0.34, 1.22, 0.64, 1) !important;
          }
          @keyframes slideUpSheet {
            from { transform: translateY(80px); opacity: 0; }
            to   { transform: translateY(0);    opacity: 1; }
          }
          /* Bottom-sheet drag handle */
          .task-detail-drawer-panel::before {
            content: '';
            display: block;
            width: 40px;
            height: 4px;
            background: #cbd5e1;
            border-radius: 2px;
            margin: 10px auto 0;
            flex-shrink: 0;
          }
          /* Stack columns vertically on mobile */
          .task-detail-body-grid {
            grid-template-columns: 1fr !important;
            overflow-y: auto !important;
            display: flex !important;
            flex-direction: column !important;
          }
          .task-detail-sidebar-col {
            border-top: 1px solid var(--border-light) !important;
            border-right: none !important;
            overflow-y: visible !important;
          }
          /* Assignees list — compact on mobile */
          .task-assignee-list {
            max-height: none !important;
            display: grid !important;
            grid-template-columns: 1fr 1fr !important;
            gap: 4px !important;
          }
        }

        /* ── Inputs / Selects inside the drawer: reset global overrides ── */
        .task-detail-drawer-panel input,
        .task-detail-drawer-panel select,
        .task-detail-drawer-panel textarea {
          font-size: 0.8rem !important;
          min-height: unset !important;
          width: auto !important;
          max-width: 100% !important;
          padding: 5px 8px !important;
          line-height: 1.4 !important;
        }
        .task-detail-drawer-panel textarea {
          min-height: 60px !important;
          width: 100% !important;
          resize: vertical;
        }
        /* Full-width comment / checklist inputs */
        .task-detail-drawer-panel .task-full-input {
          width: 100% !important;
          box-sizing: border-box !important;
        }
        /* Status select */
        .task-detail-drawer-panel select {
          width: 100% !important;
        }

        /* ── Checkboxes inside the drawer ── */
        .task-detail-drawer-panel input[type="checkbox"] {
          width: 16px !important;
          min-height: 16px !important;
          height: 16px !important;
          flex-shrink: 0 !important;
          cursor: pointer !important;
          accent-color: #2563eb;
          border-radius: 3px;
          padding: 0 !important;
        }

        /* Edit Task Modal – same resets */
        .task-edit-modal input,
        .task-edit-modal select,
        .task-edit-modal textarea {
          font-size: 0.82rem !important;
          min-height: unset !important;
          width: 100% !important;
          max-width: 100% !important;
          padding: 6px 10px !important;
          box-sizing: border-box !important;
        }
        .task-edit-modal textarea {
          min-height: 70px !important;
        }
        .task-edit-modal input[type="checkbox"] {
          width: 16px !important;
          height: 16px !important;
          min-height: 16px !important;
          padding: 0 !important;
          flex-shrink: 0 !important;
          accent-color: #2563eb;
        }

        /* ── Create Task Modal ── */
        .task-create-modal input,
        .task-create-modal select,
        .task-create-modal textarea {
          font-size: 0.82rem !important;
          min-height: unset !important;
          width: 100% !important;
          padding: 6px 10px !important;
          box-sizing: border-box !important;
        }
        .task-create-modal textarea { min-height: 70px !important; }
        .task-create-modal input[type="checkbox"] {
          width: 16px !important; height: 16px !important; min-height: 16px !important;
          padding: 0 !important; flex-shrink: 0 !important; accent-color: #2563eb;
        }
      `}</style>

      {/* ── DESKTOP: UNIFIED ENTERPRISE TASK HEADER ── */}
      <div className="task-unified-header task-desktop-header-wrap">
        {/* Row 1: Brand / Title + View Switcher + Export + Create */}
        <div className="task-header-row-top">
          <div className="task-title-group">
            <div className="task-title-icon">
              <CheckSquare size={18} />
            </div>
            <div>
              <div className="task-main-title">Workforce Task Manager</div>
              <div className="task-meta-subtitle">
                <span>{filteredTasks.length} tasks</span>
                {tasks.filter(t => (t.activeTimer && t.activeTimer.startTime) || (Array.isArray(t.liveTimers) && t.liveTimers.some(lt => lt.isRunning))).length > 0 && (
                  <span className="task-active-timer-badge">
                    ⏱️ {tasks.filter(t => (t.activeTimer && t.activeTimer.startTime) || (Array.isArray(t.liveTimers) && t.liveTimers.some(lt => lt.isRunning))).length} Active Timers
                  </span>
                )}
              </div>
            </div>
          </div>

          <div className="task-actions-group">
            {/* ── BUTTON 1: VIEW SELECTOR DROPDOWN (Replaces view tabs bar) ── */}
            <div ref={viewDropdownRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => {
                  setShowViewDropdown((prev) => !prev);
                  setShowScopeDropdown(false);
                }}
                className="task-btn-secondary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0 10px',
                  height: '32px',
                  borderRadius: '8px',
                  background: showViewDropdown ? '#eff6ff' : '#ffffff',
                  border: showViewDropdown ? '1.5px solid #2563eb' : '1px solid #cbd5e1',
                  color: showViewDropdown ? '#1d4ed8' : '#1e293b',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                  whiteSpace: 'nowrap'
                }}
                title="Change Task View"
              >
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', width: 20, height: 20, borderRadius: 5, background: '#eff6ff', color: '#2563eb' }}>
                  <CurrentViewIcon size={13} />
                </div>
                <span style={{ fontWeight: 800 }}>{currentViewObj.shortLabel}</span>
                <ChevronDown size={13} color="#64748b" style={{ transform: showViewDropdown ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
              </button>

              {showViewDropdown && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 5px)',
                    right: 0,
                    minWidth: '210px',
                    background: '#0b1120',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 163, 184, 0.32)',
                    boxShadow: '0 18px 42px rgba(2, 6, 23, 0.85)',
                    zIndex: 9999,
                    padding: '6px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    animation: 'fadeIn 0.15s ease'
                  }}
                >
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', padding: '4px 8px', letterSpacing: '0.04em' }}>
                    Select View
                  </div>
                  {viewsList.map((v) => {
                    const IconComp = v.icon;
                    const isActive = activeView === v.id;
                    return (
                      <button
                        key={v.id}
                        type="button"
                        onClick={() => {
                          setActiveView(v.id);
                          setShowViewDropdown(false);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '6px 8px',
                          borderRadius: '6px',
                          background: isActive ? 'rgba(37, 99, 235, 0.25)' : 'transparent',
                          border: 'none',
                          cursor: 'pointer',
                          color: isActive ? '#38bdf8' : '#e2e8f0',
                          fontSize: '0.76rem',
                          fontWeight: isActive ? 800 : 600,
                          textAlign: 'left',
                          transition: 'background 0.12s'
                        }}
                        onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = 'rgba(255, 255, 255, 0.08)'; }}
                        onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = 'transparent'; }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                          <IconComp size={13} color={isActive ? '#38bdf8' : '#94a3b8'} />
                          <span>{v.label}</span>
                        </div>
                        {isActive && <Check size={13} color="#38bdf8" style={{ flexShrink: 0 }} />}
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* ── BUTTON 2: CATEGORY / SCOPE FILTER DROPDOWN (Replaces scope pills bar) ── */}
            <div ref={scopeDropdownRef} style={{ position: 'relative' }}>
              <button
                type="button"
                onClick={() => {
                  setShowScopeDropdown((prev) => !prev);
                  setShowViewDropdown(false);
                }}
                className="task-btn-secondary"
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '6px',
                  padding: '0 10px',
                  height: '32px',
                  borderRadius: '8px',
                  background: showScopeDropdown ? '#eff6ff' : (currentScopeObj.isAlert ? '#fef2f2' : '#ffffff'),
                  border: showScopeDropdown ? '1.5px solid #2563eb' : (currentScopeObj.isAlert ? '1.5px solid #fecaca' : '1px solid #cbd5e1'),
                  color: currentScopeObj.isAlert ? '#dc2626' : (showScopeDropdown ? '#1d4ed8' : '#1e293b'),
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                  whiteSpace: 'nowrap'
                }}
                title="Filter by Task Scope / Category"
              >
                <span>{currentScopeObj.icon}</span>
                <span style={{ fontWeight: 800 }}>{currentScopeObj.shortLabel}</span>
                <span
                  style={{
                    background: currentScopeObj.isAlert ? '#dc2626' : '#2563eb',
                    color: '#ffffff',
                    padding: '1px 6px',
                    borderRadius: '10px',
                    fontSize: '0.64rem',
                    fontWeight: 800
                  }}
                >
                  {currentScopeObj.count}
                </span>
                <ChevronDown size={13} color="#64748b" style={{ transform: showScopeDropdown ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s' }} />
              </button>

              {showScopeDropdown && (
                <div
                  style={{
                    position: 'absolute',
                    top: 'calc(100% + 5px)',
                    right: 0,
                    minWidth: '230px',
                    background: '#0b1120',
                    borderRadius: '10px',
                    border: '1px solid rgba(148, 163, 184, 0.32)',
                    boxShadow: '0 18px 42px rgba(2, 6, 23, 0.85)',
                    zIndex: 9999,
                    padding: '6px',
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '2px',
                    animation: 'fadeIn 0.15s ease'
                  }}
                >
                  <div style={{ fontSize: '0.64rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', padding: '4px 8px', letterSpacing: '0.04em' }}>
                    Filter by Scope
                  </div>
                  {scopeTabs.map((tab) => {
                    const isActive = taskScope === tab.id;
                    return (
                      <button
                        key={tab.id}
                        type="button"
                        onClick={() => {
                          setTaskScope(tab.id);
                          setShowScopeDropdown(false);
                        }}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          gap: '8px',
                          padding: '6px 8px',
                          borderRadius: '6px',
                          background: isActive ? '#eff6ff' : (tab.isAlert ? '#fef2f2' : 'transparent'),
                          border: 'none',
                          cursor: 'pointer',
                          color: tab.isAlert ? '#dc2626' : (isActive ? '#1d4ed8' : '#334155'),
                          fontSize: '0.76rem',
                          fontWeight: isActive ? 800 : 600,
                          textAlign: 'left',
                          transition: 'background 0.12s'
                        }}
                        onMouseEnter={(e) => { if (!isActive) e.currentTarget.style.background = tab.isAlert ? '#fee2e2' : '#f8fafc'; }}
                        onMouseLeave={(e) => { if (!isActive) e.currentTarget.style.background = tab.isAlert ? '#fef2f2' : 'transparent'; }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '7px' }}>
                          <span>{tab.icon}</span>
                          <span>{tab.label}</span>
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <span
                            style={{
                              background: tab.isAlert ? '#dc2626' : (isActive ? '#2563eb' : '#e2e8f0'),
                              color: (tab.isAlert || isActive) ? '#ffffff' : '#475569',
                              padding: '1px 6px',
                              borderRadius: '8px',
                              fontSize: '0.64rem',
                              fontWeight: 800
                            }}
                          >
                            {tab.count}
                          </span>
                          {isActive && <Check size={13} color="#2563eb" style={{ flexShrink: 0 }} />}
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>

            {/* Export PDF Button */}
            <button
              type="button"
              onClick={() => setShowExportModal(true)}
              className="task-btn-pdf"
              title="Export tasks to PDF Report"
            >
              <FileText size={14} color="#dc2626" />
              <span>Export PDF</span>
            </button>

            {/* Create Task Button */}
            <button
              type="button"
              onClick={handleOpenCreateModal}
              className="task-btn-primary"
            >
              <Plus size={15} />
              <span>Create Task</span>
            </button>
          </div>
        </div>

        {/* Group Filter Active Banner */}
        {groupFilter && (
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            background: 'linear-gradient(135deg, #eff6ff 0%, #dbeafe 100%)',
            border: '1px solid #bfdbfe',
            borderRadius: '8px',
            padding: '6px 12px',
            margin: '0 0 6px 0',
            fontSize: '0.78rem',
            color: '#1e40af',
            fontWeight: 700
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
              <Layers size={14} color="#2563eb" />
              <span>Filtered by Group: <strong>{groupFilter.name}</strong> ({filteredTasks.length} tasks)</span>
            </div>
            {onClearGroupFilter && (
              <button
                type="button"
                onClick={onClearGroupFilter}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#dc2626',
                  cursor: 'pointer',
                  fontWeight: 800,
                  fontSize: '0.74rem',
                  display: 'flex',
                  alignItems: 'center',
                  gap: '4px'
                }}
              >
                <X size={12} />
                <span>Clear Filter</span>
              </button>
            )}
          </div>
        )}

        {/* Row 2: Search + Filters */}
        <div className="task-header-row-bottom">
          {/* Integrated Search Input */}
          <div className="task-search-input-wrap">
            <Search size={14} className="task-search-icon" />
            <input
              type="text"
              placeholder="Search tasks, title, member, client or project..."
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              className="task-search-input"
            />
            {searchQuery && (
              <button
                type="button"
                onClick={() => setSearchQuery('')}
                className="task-search-clear"
              >
                <X size={12} />
              </button>
            )}
          </div>

          {/* Filters: Assignee, Created By & Priority */}
          <div className="task-filter-dropdowns" style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
            {isMasterAdmin ? (
              <>
                <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                  <select
                    value={assigneeFilter}
                    onChange={(e) => setAssigneeFilter(e.target.value)}
                    className="task-select"
                    title="Filter by member"
                  >
                    <option value="all">👥 Member: All</option>
                    <option value="me" style={{ fontWeight: 700, color: '#2563eb' }}>
                      👤 My Tasks Only ({currentUser?.name || currentUser?.username || 'Myself'})
                    </option>
                    <optgroup label="Team Members">
                      {allUsers.map((u) => {
                        const uId = getNormalizedId(u);
                        const isMe = (myId && uId === myId) || (currentUser?.name && (u.name || '').toLowerCase() === currentUser.name.toLowerCase());
                        return (
                          <option key={uId} value={uId}>
                            {u.name || u.username} {isMe ? '(Me)' : ''}
                          </option>
                        );
                      })}
                    </optgroup>
                  </select>

                  {assigneeFilter !== 'all' && assigneeFilter !== 'me' && (
                    <div style={{ display: 'inline-flex', borderRadius: '6px', border: '1px solid #cbd5e1', overflow: 'hidden', fontSize: '0.68rem', fontWeight: 700 }}>
                      <button
                        type="button"
                        onClick={() => setMemberFilterMode('assigned')}
                        style={{
                          padding: '3px 7px',
                          border: 'none',
                          background: memberFilterMode === 'assigned' ? '#2563eb' : '#f8fafc',
                          color: memberFilterMode === 'assigned' ? '#ffffff' : '#64748b',
                          cursor: 'pointer'
                        }}
                        title="Show tasks assigned to this member"
                      >
                        Assigned
                      </button>
                      <button
                        type="button"
                        onClick={() => setMemberFilterMode('created_by')}
                        style={{
                          padding: '3px 7px',
                          border: 'none',
                          borderLeft: '1px solid #cbd5e1',
                          borderRight: '1px solid #cbd5e1',
                          background: memberFilterMode === 'created_by' ? '#2563eb' : '#f8fafc',
                          color: memberFilterMode === 'created_by' ? '#ffffff' : '#64748b',
                          cursor: 'pointer'
                        }}
                        title="Show tasks created by this member"
                      >
                        Created By
                      </button>
                      <button
                        type="button"
                        onClick={() => setMemberFilterMode('either')}
                        style={{
                          padding: '3px 7px',
                          border: 'none',
                          background: memberFilterMode === 'either' ? '#2563eb' : '#f8fafc',
                          color: memberFilterMode === 'either' ? '#ffffff' : '#64748b',
                          cursor: 'pointer'
                        }}
                        title="Show tasks assigned to OR created by this member"
                      >
                        Either
                      </button>
                    </div>
                  )}
                </div>

                <select
                  value={createdByFilter}
                  onChange={(e) => setCreatedByFilter(e.target.value)}
                  className="task-select"
                  title="Filter explicitly by Creator"
                >
                  <option value="all">✍️ Created by: All</option>
                  {allUsers.map((u) => {
                    const uId = getNormalizedId(u);
                    return (
                      <option key={`creator_${uId}`} value={uId}>
                        ✍️ {u.name || u.username}
                      </option>
                    );
                  })}
                </select>
              </>
            ) : (
              <select
                value="me"
                disabled
                className="task-select"
                title="Locked: You can only view your own tasks"
                style={{
                  cursor: 'not-allowed',
                  backgroundColor: '#f8fafc',
                  borderColor: '#cbd5e1',
                  color: '#1e3a8a',
                  fontWeight: 700,
                  opacity: 0.95
                }}
              >
                <option value="me">
                  👤 My Tasks Only ({currentUser?.name || currentUser?.username || 'Myself'})
                </option>
              </select>
            )}

            <select
              value={priorityFilter}
              onChange={(e) => setPriorityFilter(e.target.value)}
              className="task-select"
            >
              <option value="all">All Priorities</option>
              <option value="urgent">Urgent</option>
              <option value="high">High</option>
              <option value="medium">Medium</option>
              <option value="low">Low</option>
              <option value="none">Normal / Unset</option>
            </select>
          </div>
        </div>
      </div>

      {/* ── MOBILE: COMPACT ACTION & DROPDOWN BAR ── */}
      <div className="glass-panel task-mobile-control-card" style={{ padding: '0.6rem 0.75rem', borderRadius: '12px', background: '#ffffff', border: '1px solid var(--border-light)', boxShadow: '0 2px 8px rgba(37,99,235,0.06)', gap: '0.5rem', position: 'relative', zIndex: (showMobileViewMenu || showMobileScopeMenu) ? 1000 : 1 }}>
        
        {/* Mobile Row 1: Header + Create Task */}
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ width: 32, height: 32, borderRadius: '8px', background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: '0 2px 8px rgba(37,99,235,0.25)', flexShrink: 0 }}>
              <CheckSquare size={17} />
            </div>
            <div>
              <div style={{ fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)', lineHeight: 1.2 }}>
                Workforce Tasks
              </div>
              <div style={{ fontSize: '0.64rem', color: 'var(--text-muted)', fontWeight: 600, display: 'flex', alignItems: 'center', gap: '5px' }}>
                <span>{filteredTasks.length} tasks</span>
                {tasks.filter(t => (t.activeTimer && t.activeTimer.startTime) || (Array.isArray(t.liveTimers) && t.liveTimers.some(lt => lt.isRunning))).length > 0 && (
                  <span style={{ color: '#16a34a', background: '#dcfce7', padding: '1px 5px', borderRadius: '3px', fontWeight: 800 }}>
                    ⏱️ {tasks.filter(t => (t.activeTimer && t.activeTimer.startTime) || (Array.isArray(t.liveTimers) && t.liveTimers.some(lt => lt.isRunning))).length}
                  </span>
                )}
              </div>
            </div>
          </div>

          <button
            onClick={handleOpenCreateModal}
            className="btn-primary"
            style={{ fontSize: '0.74rem', padding: '0.4rem 0.75rem', gap: '0.3rem', borderRadius: '8px', background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)', boxShadow: '0 3px 10px rgba(37,99,235,0.25)', whiteSpace: 'nowrap' }}
          >
            <Plus size={14} />
            <span>Create</span>
          </button>
        </div>

        {/* Mobile Row 2: View Switcher Button + Scope Selector Button + Filter Toggle + Export */}
        <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
          
          {/* 1. View Selector Dropdown Button */}
          <button
            onClick={() => {
              setShowMobileViewMenu(prev => !prev);
              setShowMobileScopeMenu(false);
            }}
            style={{
              flex: 1,
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '4px',
              padding: '0.42rem 0.6rem',
              borderRadius: '8px',
              background: showMobileViewMenu ? '#eff6ff' : '#f8fafc',
              border: showMobileViewMenu ? '1.5px solid #2563eb' : '1px solid var(--border-light)',
              cursor: 'pointer',
              color: showMobileViewMenu ? '#2563eb' : 'var(--text-primary)',
              fontSize: '0.74rem',
              fontWeight: 700
            }}
            title="Switch View"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '5px', overflow: 'hidden', whiteSpace: 'nowrap' }}>
              <CurrentViewIcon size={13} color={showMobileViewMenu ? '#2563eb' : '#64748b'} style={{ flexShrink: 0 }} />
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{currentViewObj.shortLabel}</span>
            </div>
            <ChevronDown size={13} color="#64748b" style={{ transform: showMobileViewMenu ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }} />
          </button>

          {/* 2. Scope Selector Dropdown Button */}
          <button
            onClick={() => {
              setShowMobileScopeMenu(prev => !prev);
              setShowMobileViewMenu(false);
            }}
            style={{
              flex: 1.2,
              minWidth: 0,
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              gap: '4px',
              padding: '0.42rem 0.6rem',
              borderRadius: '8px',
              background: showMobileScopeMenu ? '#eff6ff' : (currentScopeObj.isAlert ? '#fef2f2' : '#f8fafc'),
              border: showMobileScopeMenu ? '1.5px solid #2563eb' : (currentScopeObj.isAlert ? '1px solid #fecaca' : '1px solid var(--border-light)'),
              cursor: 'pointer',
              color: currentScopeObj.isAlert ? '#dc2626' : (showMobileScopeMenu ? '#2563eb' : 'var(--text-primary)'),
              fontSize: '0.74rem',
              fontWeight: 700
            }}
            title="Filter by Scope"
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', overflow: 'hidden', whiteSpace: 'nowrap' }}>
              <span style={{ fontSize: '0.78rem', flexShrink: 0 }}>{currentScopeObj.icon}</span>
              <span style={{ overflow: 'hidden', textOverflow: 'ellipsis' }}>{currentScopeObj.shortLabel}</span>
              <span style={{
                background: currentScopeObj.isAlert ? '#dc2626' : '#2563eb',
                color: '#ffffff',
                padding: '1px 5px',
                borderRadius: '8px',
                fontSize: '0.62rem',
                fontWeight: 800,
                flexShrink: 0
              }}>
                {currentScopeObj.count}
              </span>
            </div>
            <ChevronDown size={13} color="#64748b" style={{ transform: showMobileScopeMenu ? 'rotate(180deg)' : 'none', transition: 'transform 0.2s', flexShrink: 0 }} />
          </button>

          {/* 3. Filter Toggle Button */}
          <button
            onClick={() => setShowMobileFilterMenu(prev => !prev)}
            style={{
              padding: '0.42rem 0.55rem',
              borderRadius: '8px',
              background: (showMobileFilterMenu || searchQuery || assigneeFilter !== defaultAssigneeFilter || priorityFilter !== 'all') ? '#eff6ff' : '#f8fafc',
              border: (showMobileFilterMenu || searchQuery || assigneeFilter !== defaultAssigneeFilter || priorityFilter !== 'all') ? '1.5px solid #2563eb' : '1px solid var(--border-light)',
              cursor: 'pointer',
              color: (showMobileFilterMenu || searchQuery || assigneeFilter !== defaultAssigneeFilter || priorityFilter !== 'all') ? '#2563eb' : '#64748b',
              display: 'flex',
              alignItems: 'center',
              gap: '3px',
              position: 'relative'
            }}
            title="Search & Filters"
          >
            <Filter size={13} />
            {(searchQuery || assigneeFilter !== defaultAssigneeFilter || priorityFilter !== 'all') && (
              <span style={{ width: 6, height: 6, borderRadius: '50%', background: '#2563eb' }} />
            )}
          </button>

          {/* 4. Export PDF Button */}
          <button
            onClick={() => setShowExportModal(true)}
            style={{
              padding: '0.42rem 0.55rem',
              borderRadius: '8px',
              background: '#fef2f2',
              border: '1px solid #fca5a5',
              cursor: 'pointer',
              color: '#dc2626',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center'
            }}
            title="Export PDF Report"
          >
            <FileText size={13} color="#dc2626" />
          </button>
        </div>

        {/* ── MOBILE VIEW DROPDOWN MENU ── */}
        {showMobileViewMenu && (
          <>
            <div
              onClick={(e) => {
                e.stopPropagation();
                setShowMobileViewMenu(false);
              }}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1001,
                background: 'rgba(15, 23, 42, 0.25)',
                backdropFilter: 'blur(1px)'
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: '0.75rem',
                right: '0.75rem',
                marginTop: '4px',
                background: '#ffffff',
                borderRadius: '12px',
                border: '1px solid var(--border-light)',
                boxShadow: '0 12px 30px rgba(15,23,42,0.22)',
                zIndex: 1002,
                padding: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}
            >
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', padding: '4px 8px' }}>
                Select View
              </div>
              {viewsList.map((v) => {
                const IconComp = v.icon;
                const isSelected = activeView === v.id;
                return (
                  <button
                    key={v.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setActiveView(v.id);
                      setShowMobileViewMenu(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: isSelected ? '#eff6ff' : 'transparent',
                      border: 'none',
                      color: isSelected ? '#2563eb' : 'var(--text-primary)',
                      fontWeight: isSelected ? 800 : 600,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      textAlign: 'left',
                      minHeight: '42px',
                      touchAction: 'manipulation'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <IconComp size={16} color={isSelected ? '#2563eb' : '#64748b'} />
                      <span>{v.label}</span>
                    </div>
                    {isSelected && <span style={{ color: '#2563eb', fontWeight: 800 }}>✓</span>}
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* ── MOBILE SCOPE DROPDOWN MENU ── */}
        {showMobileScopeMenu && (
          <>
            <div
              onClick={(e) => {
                e.stopPropagation();
                setShowMobileScopeMenu(false);
              }}
              style={{
                position: 'fixed',
                inset: 0,
                zIndex: 1001,
                background: 'rgba(15, 23, 42, 0.25)',
                backdropFilter: 'blur(1px)'
              }}
            />
            <div
              style={{
                position: 'absolute',
                top: '100%',
                left: '0.75rem',
                right: '0.75rem',
                marginTop: '4px',
                background: '#ffffff',
                borderRadius: '12px',
                border: '1px solid var(--border-light)',
                boxShadow: '0 12px 30px rgba(15,23,42,0.22)',
                zIndex: 1002,
                padding: '8px',
                display: 'flex',
                flexDirection: 'column',
                gap: '4px'
              }}
            >
              <div style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-muted)', textTransform: 'uppercase', padding: '4px 8px' }}>
                Filter by Task Scope
              </div>
              {scopeTabs.map((tab) => {
                const isSelected = taskScope === tab.id;
                return (
                  <button
                    key={tab.id}
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      setTaskScope(tab.id);
                      setShowMobileScopeMenu(false);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '10px 12px',
                      borderRadius: '8px',
                      background: isSelected ? '#eff6ff' : 'transparent',
                      border: 'none',
                      color: isSelected ? '#2563eb' : 'var(--text-primary)',
                      fontWeight: isSelected ? 800 : 600,
                      fontSize: '0.84rem',
                      cursor: 'pointer',
                      textAlign: 'left',
                      minHeight: '42px',
                      touchAction: 'manipulation'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                      <span style={{ fontSize: '1rem' }}>{tab.icon}</span>
                      <span>{tab.label}</span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                      <span
                        style={{
                          background: isSelected ? '#2563eb' : (tab.isAlert ? '#fee2e2' : '#e2e8f0'),
                          color: isSelected ? '#ffffff' : (tab.isAlert ? '#dc2626' : 'var(--text-muted)'),
                          padding: '2px 8px',
                          borderRadius: '10px',
                          fontSize: '0.72rem',
                          fontWeight: 800
                        }}
                      >
                        {tab.count}
                      </span>
                      {isSelected && <span style={{ color: '#2563eb', fontWeight: 800 }}>✓</span>}
                    </div>
                  </button>
                );
              })}
            </div>
          </>
        )}

        {/* ── MOBILE COLLAPSIBLE FILTER PANEL ── */}
        {showMobileFilterMenu && (
          <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', paddingTop: '0.35rem', borderTop: '1px solid var(--border-light)' }}>
            <div style={{ position: 'relative', width: '100%' }}>
              <Search size={13} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
              <input
                type="text"
                placeholder="Search tasks by title, JC, client..."
                value={searchQuery}
                onChange={(e) => setSearchQuery(e.target.value)}
                style={{ width: '100%', paddingLeft: '28px', paddingRight: '24px', fontSize: '0.75rem', height: '30px', background: 'var(--bg-input)', border: '1px solid var(--border-light)', borderRadius: '6px', boxSizing: 'border-box' }}
              />
              {searchQuery && (
                <button
                  onClick={() => setSearchQuery('')}
                  style={{ position: 'absolute', right: '6px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', fontSize: '0.8rem', padding: 0 }}
                >
                  ✕
                </button>
              )}
            </div>

            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.4rem' }}>
              {isMasterAdmin ? (
                <select
                  value={assigneeFilter}
                  onChange={(e) => setAssigneeFilter(e.target.value)}
                  style={{ fontSize: '0.72rem', height: '30px', padding: '0 0.4rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', color: 'var(--text-primary)', fontWeight: 600, width: '100%' }}
                >
                  <option value="all">👥 All Staff</option>
                  <option value="me" style={{ fontWeight: 700, color: '#2563eb' }}>
                    👤 My Tasks Only ({currentUser?.name || currentUser?.username || 'Myself'})
                  </option>
                  <optgroup label="Team Members">
                    {allUsers.map((u) => {
                      const uId = String(u._id || u.id);
                      const isMe = (myId && uId === myId) || (currentUser?.name && (u.name || '').toLowerCase() === currentUser.name.toLowerCase());
                      return (
                        <option key={uId} value={uId}>
                          {u.name || u.username} {isMe ? '(Me)' : ''}
                        </option>
                      );
                    })}
                  </optgroup>
                </select>
              ) : (
                <select
                  value="me"
                  disabled
                  title="Locked: You can only view your own tasks"
                  style={{ fontSize: '0.72rem', height: '30px', padding: '0 0.4rem', borderRadius: '6px', border: '1px solid #cbd5e1', background: '#f8fafc', color: '#1e3a8a', fontWeight: 700, width: '100%', cursor: 'not-allowed', opacity: 0.95 }}
                >
                  <option value="me">
                    👤 My Tasks Only ({currentUser?.name || currentUser?.username || 'Myself'})
                  </option>
                </select>
              )}

              <select
                value={priorityFilter}
                onChange={(e) => setPriorityFilter(e.target.value)}
                style={{ fontSize: '0.72rem', height: '30px', padding: '0 0.4rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', color: 'var(--text-primary)', fontWeight: 600, width: '100%' }}
              >
                <option value="all">All Priorities</option>
                <option value="urgent">Urgent</option>
                <option value="high">High</option>
                <option value="medium">Medium</option>
                <option value="low">Low</option>
                <option value="none">Normal / Unset</option>
              </select>
            </div>

            {(searchQuery || assigneeFilter !== defaultAssigneeFilter || priorityFilter !== 'all') && (
              <button
                onClick={() => {
                  setSearchQuery('');
                  setAssigneeFilter(defaultAssigneeFilter);
                  setPriorityFilter('all');
                }}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#2563eb',
                  fontSize: '0.68rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  textAlign: 'right',
                  padding: '2px 0'
                }}
              >
                Reset All Filters
              </button>
            )}
          </div>
        )}

      </div>


      {/* ── MAIN CONTENT AREA ── */}
      <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflowY: 'auto', overflowX: 'hidden', WebkitOverflowScrolling: 'touch' }}>
        
        {loading ? (
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '0.85rem', padding: '0.25rem 0' }}>
            {[1, 2, 3, 4].map((col) => (
              <div key={col} style={{ background: 'rgba(15, 23, 42, 0.72)', border: '1px solid rgba(148, 163, 184, 0.18)', borderRadius: '12px', padding: '0.85rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
                <div className="erp-shimmer-box" style={{ height: '24px', width: '55%' }} />
                <div className="erp-shimmer-box" style={{ height: '86px', width: '100%' }} />
                <div className="erp-shimmer-box" style={{ height: '86px', width: '100%' }} />
                <div className="erp-shimmer-box" style={{ height: '72px', width: '100%' }} />
              </div>
            ))}
          </div>
        ) : activeView === 'kanban' ? (
          
          /* ════ VIEW 1: KANBAN BOARD ════ */
          <div className="task-kanban-board" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', overflow: 'visible' }}>
            {/* Mobile Column Bar Switcher */}
            <div className="task-mobile-col-bar" style={{ flexShrink: 0 }}>
              <button
                type="button"
                className={`task-mobile-col-pill ${mobileKanbanCol === 'all' ? 'active' : ''}`}
                onClick={() => setMobileKanbanCol('all')}
                title="Show all columns"
              >
                <span>All</span>
                <span className="task-mobile-col-count">{filteredTasks.length}</span>
              </button>
              {KANBAN_COLUMNS.map((col) => {
                const count = filteredTasks.filter((t) => {
                  const s = (t.status || '').trim().toLowerCase();
                  const norm = (!s || s === 'backlog') ? 'to do' : s;
                  return norm === col.id.toLowerCase();
                }).length;
                return (
                  <button
                    key={col.id}
                    type="button"
                    className={`task-mobile-col-pill ${mobileKanbanCol === col.id ? 'active' : ''}`}
                    onClick={() => setMobileKanbanCol(col.id)}
                    title={`View ${col.label} column`}
                  >
                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: col.color, display: 'inline-block', flexShrink: 0 }} />
                    <span>{col.label}</span>
                    <span className="task-mobile-col-count">{count}</span>
                  </button>
                );
              })}
            </div>

            <div
              className={`kanban-grid-responsive ${mobileKanbanCol !== 'all' ? 'single-col-mode' : ''}`}
              style={{
                display: 'grid',
                gridTemplateColumns: mobileKanbanCol !== 'all' ? '1fr' : 'repeat(4, minmax(260px, 1fr))',
                gap: '0.75rem',
                flex: 1,
                minHeight: 0,
                overflowX: 'auto',
                overflowY: 'visible',
                paddingBottom: '0.75rem'
              }}
            >
              {(mobileKanbanCol === 'all' ? KANBAN_COLUMNS : KANBAN_COLUMNS.filter(c => c.id === mobileKanbanCol)).map((col) => {
                const colTasks = filteredTasks.filter((t) => {
                  const s = (t.status || '').trim().toLowerCase();
                  const norm = (!s || s === 'backlog') ? 'to do' : s;
                  return norm === col.id.toLowerCase();
                });

                return (
                  <div
                    key={col.id}
                    className="kanban-col-snap task-kanban-col"
                    onDragOver={(e) => {
                      e.preventDefault();
                      e.dataTransfer.dropEffect = 'move';
                      if (dragOverColId !== col.id) setDragOverColId(col.id);
                    }}
                    onDragLeave={(e) => {
                      if (e.currentTarget.contains(e.relatedTarget)) return;
                      if (dragOverColId === col.id) setDragOverColId(null);
                    }}
                    onDrop={(e) => {
                      e.preventDefault();
                      setDragOverColId(null);
                      const droppedTaskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
                      setDraggingTaskId(null);
                      if (!droppedTaskId) return;
                      const targetTask = tasks.find(x => getTaskId(x) === droppedTaskId);
                      if (targetTask && (targetTask.status || '').trim().toLowerCase() !== col.id.toLowerCase()) {
                        handleStatusChange(targetTask, col.id);
                      }
                    }}
                    style={{
                      background: dragOverColId === col.id ? `${col.color}0d` : '#f8fafc',
                      border: dragOverColId === col.id ? `2px dashed ${col.color}` : '1px solid var(--border-light)',
                      borderRadius: '12px',
                      display: 'flex',
                      flexDirection: 'column',
                      minHeight: '320px',
                      maxHeight: '72vh',
                      overflow: 'hidden',
                      transition: 'border 0.2s ease, background 0.2s ease'
                    }}
                  >
                    {/* Column Header */}
                    <div
                      className="task-kanban-col-header"
                      style={{
                        padding: '0.65rem 0.85rem',
                        borderBottom: '1px solid var(--border-light)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: col.bg,
                        flexShrink: 0
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: col.color }} />
                        <h4 style={{ margin: 0, fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                          {col.label}
                        </h4>
                      </div>
                      <span style={{ fontSize: '0.68rem', fontWeight: 800, color: col.color, background: '#ffffff', padding: '1px 7px', borderRadius: '10px', border: `1px solid ${col.color}30` }}>
                        {colTasks.length}
                      </span>
                    </div>

                    {/* Task Cards Container */}
                    <div
                      className="task-kanban-cards-stream"
                      onDragOver={(e) => {
                        e.preventDefault();
                        e.dataTransfer.dropEffect = 'move';
                        if (dragOverColId !== col.id) setDragOverColId(col.id);
                      }}
                      onDrop={(e) => {
                        e.preventDefault();
                        setDragOverColId(null);
                        const droppedTaskId = e.dataTransfer.getData('text/plain') || draggingTaskId;
                        setDraggingTaskId(null);
                        if (!droppedTaskId) return;
                        const targetTask = tasks.find(x => getTaskId(x) === droppedTaskId);
                        if (targetTask && (targetTask.status || '').trim().toLowerCase() !== col.id.toLowerCase()) {
                          handleStatusChange(targetTask, col.id);
                        }
                      }}
                      style={{
                        flex: 1,
                        minHeight: 0,
                        overflowY: 'auto',
                        overflowX: 'hidden',
                        padding: '0.5rem',
                        display: 'flex',
                        flexDirection: 'column',
                        gap: '0.5rem',
                        WebkitOverflowScrolling: 'touch'
                      }}
                    >
                      {colTasks.length === 0 ? (
                        <div style={{ padding: '2rem 0.5rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.75rem' }}>
                          No tasks in {col.label}
                        </div>
                      ) : (
                        colTasks.map((t) => {
                          const pri = getPriorityBadge(t.priority);
                          const completedCheck = (t.checklist || []).filter((c) => c.completed).length;
                          const totalCheck = (t.checklist || []).length;
                          const assignerName = getAssignerName(t);
                          const isOverdue = isTaskOverdue(t);
                          const firstAssignee = (t.assignees || [])[0];
                          const assigneeFullName = typeof firstAssignee === 'object' ? (firstAssignee.name || firstAssignee.username || 'Staff') : (firstAssignee || 'Staff');
                          const avStyle = getAvatarStyle(assigneeFullName);
                          const nextMap = { 'Backlog': 'To Do', 'To Do': 'In Progress', 'In Progress': 'In Review', 'In Review': 'Done' };
                          const taskId = getTaskId(t) || t._id;

                          return (
                            <div
                              key={taskId}
                              draggable={true}
                              onDragStart={(e) => {
                                e.dataTransfer.setData('text/plain', taskId);
                                e.dataTransfer.effectAllowed = 'move';
                                setDraggingTaskId(taskId);
                              }}
                              onDragEnd={() => {
                                setDraggingTaskId(null);
                                setDragOverColId(null);
                              }}
                              onClick={() => setSelectedTask(t)}
                              className={`task-card ${isOverdue ? 'overdue' : ''} ${draggingTaskId === taskId ? 'kanban-card-dragging' : ''}`}
                              style={{
                                cursor: 'grab',
                                flexShrink: 0,
                                opacity: draggingTaskId === taskId ? 0.45 : 1,
                                transition: 'transform 0.15s, box-shadow 0.15s, opacity 0.15s'
                              }}
                            >
                              {/* 1. Header: Priority Badge, Overdue Tag, Attachments, and Actions */}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexWrap: 'wrap', minWidth: 0 }}>
                                  {/* Priority Badge */}
                                  <span style={{
                                    fontSize: '0.66rem',
                                    fontWeight: 700,
                                    color: pri.color,
                                    background: pri.bg,
                                    border: `1px solid ${pri.border}`,
                                    padding: '2.5px 8px',
                                    borderRadius: '6px',
                                    display: 'inline-flex',
                                    alignItems: 'center',
                                    gap: '4px',
                                    flexShrink: 0,
                                    letterSpacing: '0.01em'
                                  }}>
                                    <span style={{ width: 6, height: 6, borderRadius: '50%', background: pri.color, flexShrink: 0 }} />
                                    <span>{pri.label}</span>
                                  </span>

                                  {/* Overdue Badge */}
                                  {isOverdue && (
                                    <span style={{
                                      fontSize: '0.64rem',
                                      fontWeight: 700,
                                      color: '#dc2626',
                                      background: '#fef2f2',
                                      border: '1px solid #fecaca',
                                      padding: '2.5px 7px',
                                      borderRadius: '6px',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      flexShrink: 0
                                    }}>
                                      <AlertCircle size={11} color="#dc2626" />
                                      <span>Overdue{t.dueDate ? ` (${formatTaskDueDateDisplay(t.dueDate, { day: '2-digit', month: 'short' })})` : ''}</span>
                                    </span>
                                  )}

                                  {/* Attachments */}
                                  {t.attachments && t.attachments.length > 0 && (
                                    <span style={{
                                      fontSize: '0.62rem',
                                      fontWeight: 600,
                                      color: '#0284c7',
                                      background: '#f0f9ff',
                                      border: '1px solid #bae6fd',
                                      padding: '2px 5px',
                                      borderRadius: '5px',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '2px',
                                      flexShrink: 0
                                    }} title={`${t.attachments.length} attachment(s)`}>
                                      <Paperclip size={10} />
                                      <span>{t.attachments.length}</span>
                                    </span>
                                  )}

                                  {/* Recurrence */}
                                  {t.recurrence && t.recurrence.isRecurring && (
                                    <span style={{
                                      fontSize: '0.62rem',
                                      fontWeight: 600,
                                      color: '#7c3aed',
                                      background: '#f5f3ff',
                                      border: '1px solid #ede9fe',
                                      padding: '2px 6px',
                                      borderRadius: '5px',
                                      display: 'inline-flex',
                                      alignItems: 'center',
                                      gap: '3px',
                                      flexShrink: 0
                                    }} title={`Recurs ${t.recurrence.frequency || 'periodically'}`}>
                                      <Repeat size={10} />
                                      <span style={{ textTransform: 'capitalize' }}>{t.recurrence.frequency || 'Recurring'}</span>
                                    </span>
                                  )}
                                </div>

                                {/* Top Right: Ghost Edit & Delete Actions */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: '2px', flexShrink: 0 }} onClick={(e) => e.stopPropagation()}>
                                  <button
                                    type="button"
                                    onClick={(e) => handleOpenEditModal(t, e)}
                                    className="task-card-action-btn"
                                    title="Edit Task"
                                  >
                                    <Edit2 size={13} />
                                  </button>
                                  <button
                                    type="button"
                                    onClick={(e) => handleDeleteTask(t._id, e)}
                                    className="task-card-action-btn delete-action"
                                    title="Delete Task"
                                  >
                                    <Trash2 size={13} />
                                  </button>
                                </div>
                              </div>

                              {/* Cover Image if available */}
                              {(() => {
                                const coverImg = t.coverImage || t.imageUrl || (t.attachments || []).find(a => (a.fileType && a.fileType.startsWith('image')) || (a.url && a.url.match(/\.(jpeg|jpg|png|webp|gif)/i)))?.url;
                                return coverImg ? (
                                  <img 
                                    src={coverImg} 
                                    alt="" 
                                    className="kanban-cover-image" 
                                    style={{ width: '100%', height: 110, objectFit: 'cover', borderRadius: '8px', margin: '1px 0 2px' }} 
                                  />
                                ) : null;
                              })()}

                              {/* Tag Pills */}
                              {t.tags && t.tags.length > 0 && (
                                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px' }}>
                                  {t.tags.map((tag, idx) => (
                                    <span key={idx} className="kanban-tag-pill feature" style={{ fontSize: '0.62rem', padding: '1px 6px', borderRadius: '4px' }}>
                                      #{typeof tag === 'object' && tag ? tag.text : tag}
                                    </span>
                                  ))}
                                </div>
                              )}

                              {/* 2. Title & Project Ref & Lot No */}
                              <div style={{ display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                <h5 style={{
                                  margin: '0',
                                  fontSize: '0.88rem',
                                  fontWeight: 650,
                                  color: 'var(--text-primary, #0f172a)',
                                  lineHeight: 1.38,
                                  display: '-webkit-box',
                                  WebkitLineClamp: 2,
                                  WebkitBoxOrient: 'vertical',
                                  overflow: 'hidden',
                                  overflowWrap: 'anywhere',
                                  wordBreak: 'break-word',
                                  maxWidth: '100%',
                                  letterSpacing: '-0.01em'
                                }} title={t.title || ''}>
                                  {t.title}
                                </h5>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                                  {(t.lotNo || t.lotNumber) && (
                                    <div style={{ fontSize: '0.68rem', color: '#059669', fontWeight: 700, display: 'inline-flex', alignItems: 'center', gap: '2px', background: '#ecfdf5', padding: '1px 5px', borderRadius: '4px', border: '1px solid #a7f3d0' }}>
                                      <span>🏷️ Lot #{t.lotNo || t.lotNumber}</span>
                                    </div>
                                  )}
                                  {t.projectRef && (
                                    <div style={{ fontSize: '0.68rem', color: '#2563eb', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                      <ExternalLink size={10} />
                                      <span>{t.projectRef}</span>
                                    </div>
                                  )}
                                  {t.clientName && (
                                    <div style={{ fontSize: '0.66rem', color: '#475569', fontWeight: 600, display: 'inline-flex', alignItems: 'center', gap: '2px' }}>
                                      <span>👤 {t.clientName}</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* 3. Sub-Task Checklist Visual Progress Bar */}
                              {totalCheck > 0 && (
                                <div style={{ background: '#f8fafc', padding: '5px 8px', borderRadius: '6px', border: '1px solid #f1f5f9' }}>
                                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.64rem', color: 'var(--text-muted)', fontWeight: 600, marginBottom: '3px' }}>
                                    <span style={{ display: 'flex', alignItems: 'center', gap: '3px' }}>
                                      <CheckSquare size={11} color={completedCheck === totalCheck ? '#16a34a' : '#2563eb'} />
                                      <span>Checklist</span>
                                    </span>
                                    <span>{completedCheck}/{totalCheck} ({Math.round((completedCheck / totalCheck) * 100)}%)</span>
                                  </div>
                                  <div style={{ width: '100%', height: '4px', background: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
                                    <div style={{ width: `${(completedCheck / totalCheck) * 100}%`, height: '100%', background: completedCheck === totalCheck ? '#16a34a' : '#2563eb', transition: 'width 0.3s ease' }} />
                                  </div>
                                </div>
                              )}

                              {/* 4. Assignee & Due Date Row */}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', fontSize: '0.7rem' }}>
                                {/* Assignee Avatar & Name */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', minWidth: 0 }}>
                                  {(t.assignees || []).length > 0 ? (
                                    <>
                                      <span
                                        style={{
                                          width: '22px',
                                          height: '22px',
                                          borderRadius: '50%',
                                          background: avStyle.bg,
                                          color: avStyle.color,
                                          fontSize: '0.62rem',
                                          fontWeight: 800,
                                          display: 'inline-flex',
                                          alignItems: 'center',
                                          justifyContent: 'center',
                                          flexShrink: 0,
                                          textTransform: 'uppercase',
                                          boxShadow: '0 1px 2px rgba(0,0,0,0.06)'
                                        }}
                                        title={(t.assignees || []).map(a => typeof a === 'object' ? (a.name || a.username) : 'Staff').join(', ')}
                                      >
                                        {getInitials(assigneeFullName)}
                                      </span>
                                      <span
                                        style={{
                                          fontSize: '0.72rem',
                                          fontWeight: 600,
                                          color: '#334155',
                                          whiteSpace: 'nowrap',
                                          overflow: 'hidden',
                                          textOverflow: 'ellipsis',
                                          maxWidth: '90px'
                                        }}
                                        title={(t.assignees || []).map(a => typeof a === 'object' ? (a.name || a.username) : 'Staff').join(', ')}
                                      >
                                        {assigneeFullName.split(' ')[0]}
                                        {(t.assignees || []).length > 1 ? ` +${t.assignees.length - 1}` : ''}
                                      </span>
                                    </>
                                  ) : (
                                    <span style={{ fontSize: '0.68rem', color: '#94a3b8', display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                                      <User size={12} />
                                      <span>Unassigned</span>
                                    </span>
                                  )}
                                </div>

                                {/* Due Date & Est Hours */}
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', flexShrink: 0 }}>
                                  {t.dueDate ? (
                                    <div
                                      style={{
                                        display: 'inline-flex',
                                        alignItems: 'center',
                                        gap: '3.5px',
                                        fontWeight: 650,
                                        fontSize: '0.68rem',
                                        padding: '2.5px 6.5px',
                                        borderRadius: '5px',
                                        background: isOverdue ? '#fef2f2' : '#f8fafc',
                                        border: `1px solid ${isOverdue ? '#fecaca' : '#e2e8f0'}`,
                                        color: isOverdue ? '#dc2626' : '#475569'
                                      }}
                                      title={`Due date: ${formatTaskDueDateDisplay(t.dueDate)}`}
                                    >
                                      <Calendar size={11} color={isOverdue ? '#dc2626' : '#64748b'} />
                                      <span>{formatTaskDueDateDisplay(t.dueDate)}</span>
                                    </div>
                                  ) : null}

                                  {t.estimatedHours > 0 && (
                                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '2px', fontSize: '0.64rem', fontWeight: 600, color: '#64748b' }} title={`Estimated: ${t.estimatedHours}h`}>
                                      <Clock size={10} />
                                      <span>{t.estimatedHours}h</span>
                                    </div>
                                  )}
                                </div>
                              </div>

                              {/* 5. Footer: Creator info on left, Modern Unified Status Switcher on right */}
                              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', paddingTop: '8px', marginTop: '2px', borderTop: '1px solid #f1f5f9' }}>
                                {/* Subtle Created By Tag */}
                                <span style={{
                                  fontSize: '0.66rem',
                                  color: '#94a3b8',
                                  whiteSpace: 'nowrap',
                                  overflow: 'hidden',
                                  textOverflow: 'ellipsis',
                                  maxWidth: '95px',
                                  display: 'inline-flex',
                                  alignItems: 'center',
                                  gap: '3px'
                                }} title={`Created by ${assignerName}`}>
                                  <UserCheck size={11} color="#94a3b8" />
                                  <span>{assignerName.split(' ')[0]}</span>
                                </span>

                                {/* Status Switcher & Advance Button Group */}
                                <div className="task-card-status-group" onClick={(e) => e.stopPropagation()}>
                                  <select
                                    value={t.status}
                                    onClick={(e) => e.stopPropagation()}
                                    onChange={(e) => handleStatusChange(t, e.target.value)}
                                    className="task-card-status-select"
                                    style={{ minWidth: '112px' }}
                                    title="Change status"
                                  >
                                    {KANBAN_COLUMNS.map((c) => (
                                      <option key={c.id} value={c.id}>{c.label}</option>
                                    ))}
                                  </select>

                                  {t.status !== 'Done' ? (
                                    <button
                                      type="button"
                                      onClick={(e) => {
                                        e.stopPropagation();
                                        if (nextMap[t.status]) handleStatusChange(t, nextMap[t.status]);
                                      }}
                                      className={`task-card-advance-btn ${t.status === 'In Review' ? 'in-review' : ''}`}
                                      title={t.status === 'In Review' ? 'Mark Done' : `Advance to ${nextMap[t.status] || 'Next'}`}
                                    >
                                      {t.status === 'In Review' ? <CheckCircle2 size={13} /> : <ArrowRight size={13} />}
                                    </button>
                                  ) : (
                                    <div className="task-card-done-badge" title="Completed">
                                      <CheckCircle2 size={13} />
                                    </div>
                                  )}
                                </div>
                              </div>

                            </div>
                          );
                        })
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        ) : activeView === 'list' ? (

          /* ════ VIEW 2: GRID LIST VIEW ════ */
          <div className="task-list-table-container">
            <table className="task-list-table">
              <thead>
                <tr>
                  <th
                    onClick={() => {
                      if (listSortField === 'title') {
                        setListSortAsc(!listSortAsc);
                      } else {
                        setListSortField('title');
                        setListSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    title="Sort by Title"
                  >
                    Task Title {listSortField === 'title' ? (listSortAsc ? '▲' : '▼') : ''}
                  </th>
                  <th
                    onClick={() => {
                      if (listSortField === 'status') {
                        setListSortAsc(!listSortAsc);
                      } else {
                        setListSortField('status');
                        setListSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    title="Sort by Status"
                  >
                    Status {listSortField === 'status' ? (listSortAsc ? '▲' : '▼') : ''}
                  </th>
                  <th
                    onClick={() => {
                      if (listSortField === 'priority') {
                        setListSortAsc(!listSortAsc);
                      } else {
                        setListSortField('priority');
                        setListSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    title="Sort by Priority"
                  >
                    Priority {listSortField === 'priority' ? (listSortAsc ? '▲' : '▼') : ''}
                  </th>
                  <th
                    onClick={() => {
                      if (listSortField === 'dueDate') {
                        setListSortAsc(!listSortAsc);
                      } else {
                        setListSortField('dueDate');
                        setListSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    title="Sort by Due Date"
                  >
                    Due Date {listSortField === 'dueDate' ? (listSortAsc ? '▲' : '▼') : ''}
                  </th>
                  <th>Subtasks</th>
                  <th>Assigned To</th>
                  <th>Assigned By</th>
                  <th>Project Ref</th>
                  <th
                    onClick={() => {
                      if (listSortField === 'hours') {
                        setListSortAsc(!listSortAsc);
                      } else {
                        setListSortField('hours');
                        setListSortAsc(true);
                      }
                    }}
                    style={{ cursor: 'pointer', userSelect: 'none' }}
                    title="Sort by Logged Hours"
                  >
                    Hours Logged {listSortField === 'hours' ? (listSortAsc ? '▲' : '▼') : ''}
                  </th>
                  <th style={{ textAlign: 'right' }}>Actions</th>
                </tr>
              </thead>
              <tbody>
                {filteredTasks.length === 0 ? (
                  <tr>
                    <td colSpan={10} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                      No tasks found matching criteria.
                    </td>
                  </tr>
                ) : (
                  [...filteredTasks].sort((a, b) => {
                    let valA, valB;
                    if (listSortField === 'title') {
                      valA = (a.title || '').toLowerCase();
                      valB = (b.title || '').toLowerCase();
                      return listSortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
                    } else if (listSortField === 'status') {
                      valA = (a.status || '').toLowerCase();
                      valB = (b.status || '').toLowerCase();
                      return listSortAsc ? valA.localeCompare(valB) : valB.localeCompare(valA);
                    } else if (listSortField === 'priority') {
                      const pOrder = { urgent: 4, high: 3, medium: 2, low: 1 };
                      valA = pOrder[a.priority] || 0;
                      valB = pOrder[b.priority] || 0;
                      return listSortAsc ? valA - valB : valB - valA;
                    } else if (listSortField === 'dueDate') {
                      valA = a.dueDate ? new Date(a.dueDate).getTime() : 0;
                      valB = b.dueDate ? new Date(b.dueDate).getTime() : 0;
                      return listSortAsc ? valA - valB : valB - valA;
                    } else if (listSortField === 'hours') {
                      valA = (a.timeLogs || []).reduce((s, l) => s + (l.hours || 0), 0);
                      valB = (b.timeLogs || []).reduce((s, l) => s + (l.hours || 0), 0);
                      return listSortAsc ? valA - valB : valB - valA;
                    }
                    return 0;
                  }).map((t) => {
                    const pri = getPriorityBadge(t.priority);
                    const assignerName = getAssignerName(t);
                    const isOverdue = isTaskOverdue(t);
                    const checkTotal = (t.checklist || []).length;
                    const checkDone = (t.checklist || []).filter(c => c.completed).length;
                    const checkPct = checkTotal > 0 ? Math.round((checkDone / checkTotal) * 100) : 0;

                    return (
                      <tr
                        key={getTaskId(t) || t._id}
                        onClick={() => setSelectedTask(t)}
                        className="task-list-row"
                      >
                        <td style={{ fontWeight: 700, color: 'var(--text-primary)' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                            <span>{t.title}</span>
                            {t.attachments && t.attachments.length > 0 && (
                              <span style={{ fontSize: '0.6rem', fontWeight: 800, color: '#0284c7', background: '#f0f9ff', border: '1px solid #bae6fd', padding: '1px 5px', borderRadius: '4px', display: 'inline-flex', alignItems: 'center', gap: '2px' }} title={`${t.attachments.length} attachment(s)`}>
                                <Paperclip size={10} />
                                <span>{t.attachments.length}</span>
                              </span>
                            )}
                            {t.recurrence && t.recurrence.isRecurring && (
                              <span style={{ fontSize: '0.6rem', fontWeight: 800, color: '#7c3aed', background: '#f3e8ff', padding: '1px 5px', borderRadius: '4px' }}>
                                🔄 {t.recurrence.frequency}
                              </span>
                            )}
                          </div>
                        </td>
                        <td>
                          <select
                            value={t.status}
                            onClick={(e) => e.stopPropagation()}
                            onChange={(e) => handleStatusChange(t, e.target.value)}
                            style={{ fontSize: '0.68rem', fontWeight: 800, padding: '2px 6px', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', color: '#2563eb', cursor: 'pointer' }}
                          >
                            {KANBAN_COLUMNS.map((c) => (
                              <option key={c.id} value={c.id}>{c.label}</option>
                            ))}
                          </select>
                        </td>
                        <td>
                          <span style={{ fontSize: '0.65rem', fontWeight: 800, color: pri.color, background: pri.bg, padding: '2px 7px', borderRadius: '4px' }}>
                            {pri.label}
                          </span>
                        </td>
                        <td style={{ whiteSpace: 'nowrap' }}>
                          {t.dueDate ? (
                            <div style={{ display: 'flex', alignItems: 'center', gap: '4px', fontSize: '0.72rem', fontWeight: 700, color: isOverdue ? '#dc2626' : 'var(--text-primary)' }}>
                              <Calendar size={12} />
                              <span>{new Date(t.dueDate).toLocaleDateString()}</span>
                              {isOverdue && (
                                <span style={{ fontSize: '0.6rem', color: '#dc2626', background: '#fee2e2', padding: '1px 4px', borderRadius: '4px', fontWeight: 800 }}>
                                  OVERDUE
                                </span>
                              )}
                            </div>
                          ) : (
                            <span style={{ color: 'var(--text-muted)', fontSize: '0.72rem' }}>No due date</span>
                          )}
                        </td>
                        <td style={{ minWidth: 110 }}>
                          {checkTotal > 0 ? (
                            <div>
                              <div style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', marginBottom: '2px' }}>
                                {checkDone}/{checkTotal} ({checkPct}%)
                              </div>
                              <div style={{ width: '100%', height: '4px', background: '#e2e8f0', borderRadius: '4px', overflow: 'hidden' }}>
                                <div style={{ width: `${checkPct}%`, height: '100%', background: checkPct === 100 ? '#16a34a' : '#2563eb' }} />
                              </div>
                            </div>
                          ) : (
                            <span style={{ color: '#94a3b8', fontSize: '0.72rem' }}>-</span>
                          )}
                        </td>
                        <td style={{ maxWidth: 220, verticalAlign: 'top' }}>
                          <div style={{ display: 'flex', gap: '3px', flexWrap: 'wrap', alignItems: 'center' }}>
                            {(t.assignees || []).slice(0, 3).map((a, aIdx) => (
                              <span key={a._id || a.id || aIdx} style={{ fontSize: '0.65rem', fontWeight: 700, background: '#eff6ff', color: '#2563eb', padding: '1px 6px', borderRadius: '4px', whiteSpace: 'nowrap' }}>
                                {typeof a === 'object' ? (a.name || a.username) : 'Staff'}
                              </span>
                            ))}
                            {(t.assignees || []).length > 3 && (
                              <span
                                title={(t.assignees || []).map(a => typeof a === 'object' ? (a.name || a.username) : 'Staff').join(', ')}
                                style={{ fontSize: '0.62rem', fontWeight: 800, background: '#f1f5f9', color: '#475569', padding: '1px 5px', borderRadius: '4px', border: '1px solid #cbd5e1', cursor: 'pointer', whiteSpace: 'nowrap' }}
                              >
                                +{(t.assignees || []).length - 3} more
                              </span>
                            )}
                            {(!t.assignees || t.assignees.length === 0) && (
                              <span style={{ color: '#94a3b8', fontSize: '0.72rem' }}>Unassigned</span>
                            )}
                          </div>
                        </td>
                        <td style={{ fontWeight: 700, color: '#475569' }}>
                          {assignerName}
                        </td>
                        <td style={{ color: '#2563eb', fontWeight: 700 }}>
                          {(t.lotNo || t.lotNumber) && (
                            <div style={{ color: '#059669', fontSize: '0.72rem', fontWeight: 800 }}>🏷️ #{t.lotNo || t.lotNumber}</div>
                          )}
                          <div>{t.projectRef || (t.lotNo ? '' : '-')}</div>
                        </td>
                        <td style={{ fontWeight: 600 }}>
                          {calculateTotalLoggedHours(t.timeLogs)}h {t.estimatedHours ? `/ ${t.estimatedHours}h` : ''}
                        </td>
                        <td style={{ textAlign: 'right', whiteSpace: 'nowrap' }}>
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '6px' }}>
                            <button
                              onClick={(e) => handleOpenEditModal(t, e)}
                              style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb', cursor: 'pointer', padding: '3px 6px', borderRadius: '4px', display: 'flex', alignItems: 'center' }}
                              title="Edit Task"
                            >
                              <Edit2 size={13} />
                            </button>
                            <button
                              onClick={(e) => handleDeleteTask(getTaskId(t) || t._id, e)}
                              style={{ background: '#fee2e2', border: '1px solid #fca5a5', color: '#ef4444', cursor: 'pointer', padding: '3px 6px', borderRadius: '4px', display: 'flex', alignItems: 'center' }}
                              title="Delete Task"
                            >
                              <Trash2 size={13} />
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })
                )}
              </tbody>
            </table>
          </div>

        ) : activeView === 'calendar' ? (

          /* ════ VIEW 2.5: TASKOPAD INTERACTIVE CALENDAR VIEW ════ */
          <div className="glass-panel" style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', background: 'rgba(15, 23, 42, 0.82)', borderRadius: '12px', border: '1px solid rgba(148, 163, 184, 0.22)', overflow: 'hidden', padding: '1rem', boxSizing: 'border-box' }}>
            
            {/* Calendar Controls Bar */}
            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.8rem', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.8rem' }}>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#f8fafc' }}>
                  {calendarMonth.toLocaleString('default', { month: 'long', year: 'numeric' })}
                </h3>
                <div style={{ display: 'flex', alignItems: 'center', gap: '3px', background: 'rgba(11, 17, 32, 0.78)', border: '1px solid rgba(148, 163, 184, 0.24)', borderRadius: '8px', padding: '2px' }}>
                  <button
                    type="button"
                    onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() - 1, 1))}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px 6px', borderRadius: '4px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center' }}
                    title="Previous Month"
                  >
                    <ChevronLeft size={16} />
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarMonth(new Date())}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px 8px', borderRadius: '4px', fontSize: '0.72rem', fontWeight: 800, color: '#2563eb' }}
                  >
                    Today
                  </button>
                  <button
                    type="button"
                    onClick={() => setCalendarMonth(new Date(calendarMonth.getFullYear(), calendarMonth.getMonth() + 1, 1))}
                    style={{ border: 'none', background: 'transparent', cursor: 'pointer', padding: '4px 6px', borderRadius: '4px', color: 'var(--text-primary)', display: 'flex', alignItems: 'center' }}
                    title="Next Month"
                  >
                    <ChevronRight size={16} />
                  </button>
                </div>
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontSize: '0.7rem', fontWeight: 700, color: 'var(--text-muted)' }}>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#dc2626' }} /> Urgent</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#d97706' }} /> High</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#2563eb' }} /> Medium</span>
                  <span style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}><span style={{ width: 8, height: 8, borderRadius: '50%', background: '#16a34a' }} /> Done</span>
                </div>
              </div>
            </div>

            {/* Days of Week Header */}
            <div className="keep-grid-cols" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', background: '#f8fafc', border: '1px solid var(--border-light)', borderRadius: '8px 8px 0 0', textAlign: 'center', padding: '0.45rem 0', fontWeight: 800, fontSize: '0.72rem', color: 'var(--text-muted)' }}>
              {['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'].map((d) => (
                <div key={d}>{d}</div>
              ))}
            </div>

            {/* Calendar Cells Grid */}
            <div className="keep-grid-cols" style={{ display: 'grid', gridTemplateColumns: 'repeat(7, 1fr)', gridAutoRows: 'minmax(110px, 1fr)', flex: 1, minHeight: 0, overflowY: 'auto', border: '1px solid var(--border-light)', borderTop: 'none', borderRadius: '0 0 8px 8px' }}>
              {calendarGridDays.map((cell, idx) => {
                const isToday = cell.date.toDateString() === new Date().toDateString();
                const dayTasks = filteredTasks.filter((t) => t.dueDate && new Date(t.dueDate).toDateString() === cell.date.toDateString());

                return (
                  <div
                    key={idx}
                    style={{
                      borderRight: (idx + 1) % 7 === 0 ? 'none' : '1px solid var(--border-light)',
                      borderBottom: '1px solid var(--border-light)',
                      padding: '4px 6px',
                      background: isToday ? '#eff6ff' : cell.isCurrentMonth ? '#ffffff' : '#f8fafc',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '3px',
                      overflow: 'hidden'
                    }}
                  >
                    {/* Date Number Badge */}
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '2px' }}>
                      <span
                        style={{
                          fontSize: '0.72rem',
                          fontWeight: isToday ? 900 : 700,
                          width: 22,
                          height: 22,
                          borderRadius: '50%',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          background: isToday ? '#2563eb' : 'transparent',
                          color: isToday ? '#ffffff' : cell.isCurrentMonth ? 'var(--text-primary)' : '#94a3b8'
                        }}
                      >
                        {cell.date.getDate()}
                      </span>
                      {cell.isCurrentMonth && (
                        <button
                          type="button"
                          onClick={() => {
                            const y = cell.date.getFullYear();
                            const m = String(cell.date.getMonth() + 1).padStart(2, '0');
                            const d = String(cell.date.getDate()).padStart(2, '0');
                            setNewDueDate(`${y}-${m}-${d}`);
                            setShowCreateModal(true);
                          }}
                          style={{
                            border: 'none',
                            background: 'transparent',
                            color: '#2563eb',
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            cursor: 'pointer',
                            padding: '0 4px',
                            opacity: 0.6
                          }}
                          title="Add task on this date"
                        >
                          + Add
                        </button>
                      )}
                    </div>

                    {/* Task Chips for Day */}
                    <div style={{ display: 'flex', flexDirection: 'column', gap: '3px', overflowY: 'auto', flex: 1 }}>
                      {dayTasks.slice(0, 2).map((t) => {
                        const pri = getPriorityBadge(t.priority);
                        const isDone = t.status === 'Done';
                        return (
                          <div
                            key={t._id}
                            onClick={() => setSelectedTask(t)}
                            style={{
                              background: isDone ? '#f0fdf4' : pri.bg,
                              borderLeft: `3px solid ${isDone ? '#16a34a' : pri.color}`,
                              borderRadius: '4px',
                              padding: '2px 5px',
                              cursor: 'pointer',
                              display: 'flex',
                              flexDirection: 'column',
                              gap: '1px',
                              boxShadow: '0 1px 2px rgba(0,0,0,0.04)',
                              transition: 'transform 0.1s ease'
                            }}
                            title={`${t.title} - Status: ${t.status}`}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '4px' }}>
                              <span style={{ fontSize: '0.68rem', fontWeight: 700, color: isDone ? '#16a34a' : 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                {isDone ? '✓ ' : ''}{t.title}
                              </span>
                            </div>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.6rem', color: 'var(--text-muted)' }}>
                              <span>{t.status}</span>
                              {(t.assignees || []).length > 0 && (
                                <span style={{ fontWeight: 700, color: '#2563eb' }}>
                                  {typeof t.assignees[0] === 'object' ? (t.assignees[0].name || t.assignees[0].username || '').split(' ')[0] : 'Staff'}
                                </span>
                              )}
                            </div>
                          </div>
                        );
                      })}
                      {dayTasks.length > 2 && (
                        <button
                          type="button"
                          onClick={() => setDayTasksModal({ date: cell.date, tasks: dayTasks })}
                          style={{
                            background: '#eff6ff',
                            border: '1px solid #bfdbfe',
                            borderRadius: '4px',
                            color: '#2563eb',
                            fontSize: '0.66rem',
                            fontWeight: 800,
                            padding: '2px 4px',
                            cursor: 'pointer',
                            textAlign: 'center',
                            marginTop: '2px'
                          }}
                          title="View all tasks on this date"
                        >
                          +{dayTasks.length - 2} more
                        </button>
                      )}
                    </div>
                  </div>
                );
              })}
            </div>
          </div>

        ) : activeView === 'timeline' ? (

          /* ════ VIEW 3: GANTT CHART & TIMELINE VIEW ════ */
          <div className="glass-panel" style={{ flex: 1, minHeight: 0, borderRadius: '12px', overflow: 'auto', background: 'rgba(15, 23, 42, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <CalendarRange size={18} color="#38bdf8" />
                  <span>14-Day Gantt Schedule &amp; Production Timeline</span>
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#94a3b8' }}>
                  Interactive visual timeline showing start dates, due dates, and real-time sub-task completion progress.
                </p>
              </div>
            </div>

            {/* Timeline Table */}
            <div style={{ flex: 1, minHeight: 0, overflowX: 'auto', overflowY: 'auto', border: '1px solid rgba(148, 163, 184, 0.22)', borderRadius: '10px' }}>
              {(() => {
                const today = new Date();
                const calendarDays = Array.from({ length: 14 }).map((_, i) => {
                  const d = new Date(today);
                  d.setDate(today.getDate() + i);
                  return d;
                });

                return (
                  <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.75rem', minWidth: 1000 }}>
                    <thead>
                      <tr style={{ background: 'rgba(11, 17, 32, 0.92)', borderBottom: '1px solid rgba(148, 163, 184, 0.22)' }}>
                        <th style={{ width: 280, padding: '0.6rem 0.8rem', textAlign: 'left', color: '#94a3b8', position: 'sticky', left: 0, background: '#0b1120', zIndex: 2 }}>
                          Task &amp; Assignees
                        </th>
                        {calendarDays.map((date, idx) => {
                          const isToday = idx === 0;
                          return (
                            <th key={idx} style={{ padding: '0.5rem 0.3rem', textAlign: 'center', borderLeft: '1px solid rgba(148, 163, 184, 0.16)', background: isToday ? 'rgba(37, 99, 235, 0.22)' : 'rgba(11, 17, 32, 0.92)' }}>
                              <div style={{ fontSize: '0.62rem', color: isToday ? '#2563eb' : 'var(--text-muted)', textTransform: 'uppercase', fontWeight: 800 }}>
                                {date.toLocaleDateString('en-US', { weekday: 'short' })}
                              </div>
                              <div style={{ fontSize: '0.78rem', fontWeight: 800, color: isToday ? '#1d4ed8' : 'var(--text-primary)' }}>
                                {date.getDate()} {date.toLocaleDateString('en-US', { month: 'short' })}
                              </div>
                            </th>
                          );
                        })}
                      </tr>
                    </thead>
                    <tbody>
                      {filteredTasks.length === 0 ? (
                        <tr>
                          <td colSpan={15} style={{ padding: '2rem', textAlign: 'center', color: 'var(--text-muted)' }}>
                            No tasks scheduled in timeline.
                          </td>
                        </tr>
                      ) : (
                        filteredTasks.map((t) => {
                          const pri = getPriorityBadge(t.priority);
                          const totalCheck = (t.checklist || []).length;
                          const completedCheck = (t.checklist || []).filter((c) => c.completed).length;
                          const progressPct = totalCheck > 0 ? Math.round((completedCheck / totalCheck) * 100) : (t.status === 'Done' ? 100 : 25);

                          // Calculate start day index and duration span
                          const created = t.createdAt ? new Date(t.createdAt) : today;
                          const due = t.dueDate ? new Date(t.dueDate) : new Date(today.getTime() + 86400000 * 3);
                          
                          let startIdx = calendarDays.findIndex(d => d.toDateString() === created.toDateString());
                          if (startIdx < 0) startIdx = 0;

                          let endIdx = calendarDays.findIndex(d => d.toDateString() === due.toDateString());
                          if (endIdx < 0) endIdx = Math.min(startIdx + 2, 13);
                          const spanDays = Math.max(1, endIdx - startIdx + 1);

                          return (
                            <tr key={t._id} onClick={() => setSelectedTask(t)} style={{ borderBottom: '1px solid var(--border-light)', cursor: 'pointer' }}>
                              {/* Task Info Cell */}
                              <td style={{ padding: '0.6rem 0.8rem', position: 'sticky', left: 0, background: '#ffffff', zIndex: 1, borderRight: '1px solid var(--border-light)' }}>
                                <div style={{ fontWeight: 700, color: 'var(--text-primary)', fontSize: '0.8rem', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: 260 }}>
                                  {t.title}
                                </div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '4px', marginTop: '3px' }}>
                                  <span style={{ fontSize: '0.6rem', fontWeight: 800, padding: '1px 5px', borderRadius: '4px', background: pri.bg, color: pri.color }}>
                                    {t.priority.toUpperCase()}
                                  </span>
                                  <span style={{ fontSize: '0.6rem', fontWeight: 800, padding: '1px 5px', borderRadius: '4px', background: 'rgba(37,99,235,0.1)', color: '#2563eb' }}>
                                    {t.status}
                                  </span>
                                </div>
                              </td>

                              {/* Calendar Day Grid Cells */}
                              {calendarDays.map((_, dayIdx) => {
                                const isBarStart = dayIdx === startIdx;
                                const isInsideBar = dayIdx >= startIdx && dayIdx < (startIdx + spanDays);

                                return (
                                  <td key={dayIdx} style={{ borderLeft: '1px solid var(--border-light)', padding: '0.2rem', verticalAlign: 'middle', position: 'relative' }}>
                                    {isBarStart && (
                                      <div
                                        style={{
                                          position: 'absolute',
                                          top: '50%',
                                          transform: 'translateY(-50%)',
                                          left: '4px',
                                          width: `calc(${spanDays * 100}% + ${(spanDays - 1) * 2}px - 8px)`,
                                          height: '24px',
                                          borderRadius: '6px',
                                          background: t.status === 'Done' ? 'linear-gradient(90deg, #16a34a, #22c55e)' : t.status === 'In Progress' ? 'linear-gradient(90deg, #0284c7, #38bdf8)' : 'linear-gradient(90deg, #2563eb, #60a5fa)',
                                          color: '#ffffff',
                                          padding: '0 8px',
                                          display: 'flex',
                                          alignItems: 'center',
                                          justifyContent: 'space-between',
                                          boxShadow: '0 2px 6px rgba(37,99,235,0.2)',
                                          zIndex: 5,
                                          fontSize: '0.65rem',
                                          fontWeight: 800
                                        }}
                                      >
                                        <span style={{ whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
                                          {t.title}
                                        </span>
                                        <span style={{ background: 'rgba(255,255,255,0.25)', padding: '1px 5px', borderRadius: '4px', fontSize: '0.6rem' }}>
                                          {progressPct}%
                                        </span>
                                      </div>
                                    )}
                                  </td>
                                );
                              })}
                            </tr>
                          );
                        })
                      )}
                    </tbody>
                  </table>
                );
              })()}
            </div>
          </div>

        ) : activeView === 'leaderboard' ? (

          /* ════ VIEW 4: STAFF PRODUCTIVITY LEADERBOARD ════ */
          <div className="glass-panel" style={{ flex: 1, minHeight: 0, borderRadius: '12px', overflowY: 'auto', background: 'rgba(15, 23, 42, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)', padding: '1rem', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
            
            {/* Header */}
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
              <div>
                <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                  <Trophy size={20} color="#d97706" />
                  <span>Staff Productivity &amp; Performance Leaderboard</span>
                </h3>
                <p style={{ margin: '2px 0 0', fontSize: '0.74rem', color: 'var(--text-muted)' }}>
                  Real-time workforce rankings calculated from task completions, billable hours logged, and on-time performance.
                </p>
              </div>
            </div>

            {/* Compute Leaderboard Statistics */}
            {(() => {
              const staffStats = allUsers.map((user) => {
                const uId = String(user._id);
                const userTasks = tasks.filter((t) =>
                  (t.assignees || []).some((a) => {
                    const aId = String(typeof a === 'object' ? (a._id || a.id) : a);
                    if (aId === uId) return true;
                    if (typeof a === 'object' && a.name && user.name && a.name.trim().toLowerCase() === user.name.trim().toLowerCase()) return true;
                    return false;
                  })
                );
                const completed = userTasks.filter((t) => t.status === 'Done');

                let totalLoggedHours = 0;
                tasks.forEach((t) => {
                  (t.timeLogs || []).forEach((log) => {
                    const logUId = String(log.user?._id || log.user || log.userId || '');
                    if (logUId === uId || (log.userName && user.name && log.userName.trim().toLowerCase() === user.name.trim().toLowerCase())) {
                      const logHours = typeof log.hours === 'number' ? log.hours : ((log.durationMinutes || log.minutes || 0) / 60);
                      totalLoggedHours += (logHours || 0);
                    }
                  });
                });

                const overdueUnfinished = userTasks.filter((t) => isTaskOverdue(t)).length;

                const onTimeCount = completed.filter((t) => {
                  if (!t.dueDate) return true;
                  const due = new Date(t.dueDate).setHours(23, 59, 59, 999);
                  const finishedAt = new Date(t.updatedAt || t.createdAt).getTime();
                  return finishedAt <= due;
                }).length;

                const totalEvaluated = completed.length + overdueUnfinished;
                const onTimeRate = totalEvaluated > 0
                  ? Math.max(0, Math.min(100, Math.round((onTimeCount / totalEvaluated) * 100)))
                  : 0;

                const score = (completed.length * 15) + (totalLoggedHours * 3) + Math.round(onTimeRate * 0.5) - (overdueUnfinished * 5);

                return {
                  user,
                  totalAssigned: userTasks.length,
                  completedCount: completed.length,
                  hoursLogged: totalLoggedHours.toFixed(1),
                  onTimeRate,
                  score
                };
              }).sort((a, b) => b.score - a.score);

              const topThree = staffStats.slice(0, 3);

              return (
                <>
                  {/* Top 3 Winners Podium Cards */}
                  <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit, minmax(240px, 1fr))', gap: '1rem' }}>
                    
                    {topThree[0] && (
                      <div style={{ padding: '1.2rem', borderRadius: '14px', background: 'linear-gradient(135deg, #fefce8 0%, #fef3c7 100%)', border: '2px solid #fde047', boxShadow: '0 8px 20px rgba(234,179,8,0.18)', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', position: 'relative' }}>
                        <div style={{ position: 'absolute', top: '-12px', background: '#eab308', color: '#fff', fontSize: '0.65rem', fontWeight: 900, padding: '2px 10px', borderRadius: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          🥇 1st Place Champion
                        </div>
                        <div style={{ width: 50, height: 50, borderRadius: '50%', background: '#f59e0b', color: '#fff', fontSize: '1.4rem', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '6px', border: '3px solid #ffffff', boxShadow: '0 4px 10px rgba(0,0,0,0.1)' }}>
                          {(topThree[0].user.name || 'U').charAt(0)}
                        </div>
                        <h4 style={{ margin: '8px 0 2px', fontSize: '1rem', fontWeight: 800, color: '#78350f' }}>
                          {topThree[0].user.name || topThree[0].user.username}
                        </h4>
                        <div style={{ fontSize: '0.72rem', color: '#b45309', fontWeight: 600 }}>{topThree[0].user.email}</div>
                        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                          <span style={{ background: '#ffffff', color: '#92400e', padding: '3px 8px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>
                            ✅ {topThree[0].completedCount} Done
                          </span>
                          <span style={{ background: '#ffffff', color: '#92400e', padding: '3px 8px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>
                            ⏱️ {topThree[0].hoursLogged}h Logged
                          </span>
                        </div>
                        <div style={{ marginTop: '10px', fontSize: '1.1rem', fontWeight: 900, color: '#854d0e' }}>
                          🔥 {topThree[0].score} Pts
                        </div>
                      </div>
                    )}

                    {topThree[1] && (
                      <div style={{ padding: '1.2rem', borderRadius: '14px', background: 'linear-gradient(135deg, #f8fafc 0%, #e2e8f0 100%)', border: '2px solid #cbd5e1', boxShadow: '0 6px 16px rgba(100,116,139,0.15)', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', position: 'relative' }}>
                        <div style={{ position: 'absolute', top: '-12px', background: '#64748b', color: '#fff', fontSize: '0.65rem', fontWeight: 900, padding: '2px 10px', borderRadius: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          🥈 2nd Place
                        </div>
                        <div style={{ width: 46, height: 46, borderRadius: '50%', background: '#64748b', color: '#fff', fontSize: '1.2rem', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '6px', border: '3px solid #ffffff' }}>
                          {(topThree[1].user.name || 'U').charAt(0)}
                        </div>
                        <h4 style={{ margin: '8px 0 2px', fontSize: '0.95rem', fontWeight: 800, color: '#1e293b' }}>
                          {topThree[1].user.name || topThree[1].user.username}
                        </h4>
                        <div style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>{topThree[1].user.email}</div>
                        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                          <span style={{ background: '#ffffff', color: '#334155', padding: '3px 8px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>
                            ✅ {topThree[1].completedCount} Done
                          </span>
                          <span style={{ background: '#ffffff', color: '#334155', padding: '3px 8px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>
                            ⏱️ {topThree[1].hoursLogged}h Logged
                          </span>
                        </div>
                        <div style={{ marginTop: '10px', fontSize: '1rem', fontWeight: 900, color: '#334155' }}>
                          ⚡ {topThree[1].score} Pts
                        </div>
                      </div>
                    )}

                    {topThree[2] && (
                      <div style={{ padding: '1.2rem', borderRadius: '14px', background: 'linear-gradient(135deg, #fff7ed 0%, #ffedd5 100%)', border: '2px solid #fdba74', boxShadow: '0 6px 16px rgba(194,65,12,0.15)', display: 'flex', flexDirection: 'column', alignItems: 'center', textAlign: 'center', position: 'relative' }}>
                        <div style={{ position: 'absolute', top: '-12px', background: '#c2410c', color: '#fff', fontSize: '0.65rem', fontWeight: 900, padding: '2px 10px', borderRadius: '12px', textTransform: 'uppercase', letterSpacing: '0.05em' }}>
                          🥉 3rd Place
                        </div>
                        <div style={{ width: 44, height: 44, borderRadius: '50%', background: '#ea580c', color: '#fff', fontSize: '1.1rem', fontWeight: 900, display: 'flex', alignItems: 'center', justifyContent: 'center', marginTop: '6px', border: '3px solid #ffffff' }}>
                          {(topThree[2].user.name || 'U').charAt(0)}
                        </div>
                        <h4 style={{ margin: '8px 0 2px', fontSize: '0.95rem', fontWeight: 800, color: '#7c2d12' }}>
                          {topThree[2].user.name || topThree[2].user.username}
                        </h4>
                        <div style={{ fontSize: '0.72rem', color: '#9a3412', fontWeight: 600 }}>{topThree[2].user.email}</div>
                        <div style={{ display: 'flex', gap: '8px', marginTop: '12px' }}>
                          <span style={{ background: '#ffffff', color: '#9a3412', padding: '3px 8px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>
                            ✅ {topThree[2].completedCount} Done
                          </span>
                          <span style={{ background: '#ffffff', color: '#9a3412', padding: '3px 8px', borderRadius: '8px', fontSize: '0.7rem', fontWeight: 800 }}>
                            ⏱️ {topThree[2].hoursLogged}h Logged
                          </span>
                        </div>
                        <div style={{ marginTop: '10px', fontSize: '1rem', fontWeight: 900, color: '#9a3412' }}>
                          ⭐ {topThree[2].score} Pts
                        </div>
                      </div>
                    )}

                  </div>

                  {/* Full Staff Rankings Table */}
                  <div style={{ border: '1px solid var(--border-light)', borderRadius: '10px', overflow: 'hidden' }}>
                    <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
                      <thead>
                        <tr style={{ background: '#f8fafc', borderBottom: '1px solid var(--border-light)', textAlign: 'left', color: 'var(--text-muted)' }}>
                          <th style={{ padding: '0.65rem 0.85rem' }}>Rank</th>
                          <th style={{ padding: '0.65rem 0.85rem' }}>Staff User</th>
                          <th style={{ padding: '0.65rem 0.85rem' }}>Completed Tasks</th>
                          <th style={{ padding: '0.65rem 0.85rem' }}>Hours Logged</th>
                          <th style={{ padding: '0.65rem 0.85rem' }}>On-Time Rate</th>
                          <th style={{ padding: '0.65rem 0.85rem', textAlign: 'right' }}>Performance Score</th>
                        </tr>
                      </thead>
                      <tbody>
                        {staffStats.map((item, index) => {
                          const rankPill = index === 0 ? '🥇 #1' : index === 1 ? '🥈 #2' : index === 2 ? '🥉 #3' : `#${index + 1}`;
                          return (
                            <tr key={item.user._id} style={{ borderBottom: '1px solid var(--border-light)' }}>
                              <td style={{ padding: '0.65rem 0.85rem', fontWeight: 900, color: index < 3 ? '#2563eb' : 'var(--text-muted)' }}>
                                {rankPill}
                              </td>
                              <td style={{ padding: '0.65rem 0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                                {item.user.name || item.user.username}
                              </td>
                              <td style={{ padding: '0.65rem 0.85rem', fontWeight: 700 }}>
                                <span style={{ color: '#16a34a' }}>{item.completedCount}</span> / {item.totalAssigned} tasks
                              </td>
                              <td style={{ padding: '0.65rem 0.85rem', fontWeight: 700, color: '#2563eb' }}>
                                {item.hoursLogged} hrs
                              </td>
                              <td style={{ padding: '0.65rem 0.85rem' }}>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                                  <div style={{ flex: 1, height: '6px', background: '#e2e8f0', borderRadius: '4px', overflow: 'hidden', maxWidth: 80 }}>
                                    <div style={{ width: `${item.onTimeRate}%`, height: '100%', background: item.onTimeRate >= 80 ? '#16a34a' : '#d97706' }} />
                                  </div>
                                  <span style={{ fontWeight: 800, fontSize: '0.72rem' }}>{item.onTimeRate}%</span>
                                </div>
                              </td>
                              <td style={{ padding: '0.65rem 0.85rem', textAlign: 'right', fontWeight: 900, color: '#1e293b', fontSize: '0.85rem' }}>
                                {item.score} pts
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </div>
                </>
              );
            })()}

          </div>

        ) : (

          /* ════ VIEW 3: TIMESHEETS & UTILIZATION VIEW ════ */
          <div className="glass-panel" style={{ flex: 1, minHeight: 0, borderRadius: '12px', overflowY: 'auto', padding: '1rem', background: 'rgba(15, 23, 42, 0.82)', border: '1px solid rgba(148, 163, 184, 0.22)' }}>
            <h3 style={{ margin: '0 0 1rem', fontSize: '1rem', fontWeight: 800, color: '#f8fafc' }}>
              Workforce Time Logs &amp; Utilization Summary
            </h3>

            <div className="glass-scroll-track" style={{ marginBottom: '1rem' }}>
              <div style={{ padding: '1rem', borderRadius: '10px', background: 'rgba(37, 99, 235, 0.16)', border: '1px solid rgba(56, 189, 248, 0.35)' }}>
                <div style={{ fontSize: '0.75rem', color: '#93c5fd', fontWeight: 700 }}>Total Hours Logged</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#38bdf8', marginTop: '4px' }}>
                  {tasks.reduce((acc, t) => acc + parseFloat(calculateTotalLoggedHours(t.timeLogs)), 0).toFixed(1)} hrs
                </div>
              </div>

              <div style={{ padding: '1rem', borderRadius: '10px', background: 'rgba(16, 185, 129, 0.16)', border: '1px solid rgba(52, 211, 153, 0.35)' }}>
                <div style={{ fontSize: '0.75rem', color: '#6ee7b7', fontWeight: 700 }}>Total Billable Hours</div>
                <div style={{ fontSize: '1.4rem', fontWeight: 800, color: '#34d399', marginTop: '4px' }}>
                  {tasks.reduce((acc, t) => acc + (t.timeLogs || []).filter(l => l.isBillable !== false).reduce((a, l) => a + (l.hours || 0), 0), 0).toFixed(1)} hrs
                </div>
              </div>
            </div>

            <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.78rem' }}>
              <thead>
                <tr style={{ background: 'rgba(11, 17, 32, 0.92)', borderBottom: '1px solid rgba(148, 163, 184, 0.22)', textAlign: 'left', color: '#94a3b8' }}>
                  <th style={{ padding: '0.6rem 0.8rem' }}>Staff User</th>
                  <th style={{ padding: '0.6rem 0.8rem' }}>Task Title</th>
                  <th style={{ padding: '0.6rem 0.8rem' }}>Hours</th>
                  <th style={{ padding: '0.6rem 0.8rem' }}>Description</th>
                  <th style={{ padding: '0.6rem 0.8rem' }}>Billable</th>
                  <th style={{ padding: '0.6rem 0.8rem' }}>Date</th>
                </tr>
              </thead>
              <tbody>
                {tasks.flatMap(t => (t.timeLogs || []).map(l => ({ ...l, taskTitle: t.title, taskId: t._id }))).map((log, idx) => (
                  <tr key={idx} style={{ borderBottom: '1px solid var(--border-light)' }}>
                    <td style={{ padding: '0.6rem 0.8rem', fontWeight: 700 }}>{log.userName}</td>
                    <td style={{ padding: '0.6rem 0.8rem', color: '#2563eb', fontWeight: 700 }}>{log.taskTitle}</td>
                    <td style={{ padding: '0.6rem 0.8rem', fontWeight: 800 }}>{log.hours}h</td>
                    <td style={{ padding: '0.6rem 0.8rem', color: 'var(--text-muted)' }}>{log.description || '-'}</td>
                    <td style={{ padding: '0.6rem 0.8rem' }}>
                      <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', background: log.isBillable !== false ? '#dcfce7' : '#f1f5f9', color: log.isBillable !== false ? '#15803d' : '#64748b' }}>
                        {log.isBillable !== false ? 'BILLABLE' : 'NON-BILLABLE'}
                      </span>
                    </td>
                    <td style={{ padding: '0.6rem 0.8rem', color: 'var(--text-muted)' }}>
                      {log.createdAt ? new Date(log.createdAt).toLocaleDateString() : '-'}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* ── EXPORT PDF MODAL (REDESIGNED) ── */}
      {showExportModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(6px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div style={{ width: '100%', maxWidth: 540, background: '#ffffff', borderRadius: '18px', overflow: 'hidden', boxShadow: '0 25px 50px -12px rgba(15, 23, 42, 0.35)', border: '1px solid #e2e8f0', animation: 'slideUp 0.2s ease-out' }}>
            
            {/* Header with Gradient */}
            <div style={{ padding: '1.1rem 1.4rem', background: 'linear-gradient(135deg, #0f172a 0%, #1e3a8a 55%, #2563eb 100%)', color: '#fff', display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: 38, height: 38, borderRadius: '10px', background: 'rgba(255,255,255,0.15)', display: 'flex', alignItems: 'center', justifyContent: 'center', border: '1px solid rgba(255,255,255,0.2)' }}>
                  <Printer size={20} color="#fff" />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, letterSpacing: '-0.01em' }}>Export Task PDF Report</h3>
                  <p style={{ margin: '2px 0 0', fontSize: '0.72rem', color: '#bfdbfe', fontWeight: 500 }}>High-resolution, complete audit &amp; worklog document</p>
                </div>
              </div>
              <button 
                type="button"
                onClick={() => setShowExportModal(false)} 
                style={{ background: 'rgba(255,255,255,0.15)', border: 'none', color: '#fff', width: 30, height: 30, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer', transition: 'background 0.15s ease' }}
                onMouseEnter={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.25)'}
                onMouseLeave={(e) => e.currentTarget.style.background = 'rgba(255,255,255,0.15)'}
              >
                <X size={16} />
              </button>
            </div>

            <div style={{ padding: '1.25rem 1.4rem' }}>
              
              {/* Scope Selection Title */}
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                <label style={{ fontSize: '0.76rem', fontWeight: 800, color: '#1e293b', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                  1. Select Tasks to Include:
                </label>
                <span style={{ fontSize: '0.72rem', color: '#64748b', fontWeight: 600 }}>Click an option below</span>
              </div>

              {/* 3 Selectable Modern Cards (Custom Radio UI - No native inputs that stretch) */}
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.55rem', marginBottom: '1.1rem' }}>
                
                {/* Option 1: Current Filtered */}
                <div 
                  onClick={() => setExportScopeChoice('filtered')}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.85rem', padding: '0.75rem 0.95rem',
                    borderRadius: '10px',
                    border: `1.5px solid ${exportScopeChoice === 'filtered' ? '#2563eb' : '#e2e8f0'}`,
                    background: exportScopeChoice === 'filtered' ? 'linear-gradient(135deg, #eff6ff 0%, #f0f7ff 100%)' : '#ffffff',
                    boxShadow: exportScopeChoice === 'filtered' ? '0 4px 12px rgba(37, 99, 235, 0.12)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{
                    width: 34, height: 34, minWidth: 34, borderRadius: '8px',
                    background: exportScopeChoice === 'filtered' ? '#2563eb' : '#f1f5f9',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <Filter size={17} color={exportScopeChoice === 'filtered' ? '#ffffff' : '#64748b'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 800, color: exportScopeChoice === 'filtered' ? '#1e40af' : '#0f172a' }}>
                        Current Filtered Tasks
                      </div>
                      <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: '12px', background: exportScopeChoice === 'filtered' ? '#2563eb' : '#e2e8f0', color: exportScopeChoice === 'filtered' ? '#ffffff' : '#475569' }}>
                        {filteredTasks.length} Tasks
                      </span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Filters: Scope ({taskScope}) • Status ({statusFilter}) • Priority ({priorityFilter})
                    </div>
                  </div>
                  <div style={{
                    width: 20, height: 20, minWidth: 20, maxWidth: 20, borderRadius: '50%',
                    border: exportScopeChoice === 'filtered' ? '6px solid #2563eb' : '2px solid #cbd5e1',
                    background: '#ffffff', boxSizing: 'border-box', flexShrink: 0
                  }} />
                </div>

                {/* Option 2: My Assigned Tasks */}
                <div 
                  onClick={() => setExportScopeChoice('my')}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.85rem', padding: '0.75rem 0.95rem',
                    borderRadius: '10px',
                    border: `1.5px solid ${exportScopeChoice === 'my' ? '#2563eb' : '#e2e8f0'}`,
                    background: exportScopeChoice === 'my' ? 'linear-gradient(135deg, #eff6ff 0%, #f0f7ff 100%)' : '#ffffff',
                    boxShadow: exportScopeChoice === 'my' ? '0 4px 12px rgba(37, 99, 235, 0.12)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{
                    width: 34, height: 34, minWidth: 34, borderRadius: '8px',
                    background: exportScopeChoice === 'my' ? '#059669' : '#f1f5f9',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <UserCheck size={17} color={exportScopeChoice === 'my' ? '#ffffff' : '#64748b'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 800, color: exportScopeChoice === 'my' ? '#1e40af' : '#0f172a' }}>
                        My Assigned Tasks
                      </div>
                      <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: '12px', background: exportScopeChoice === 'my' ? '#059669' : '#e2e8f0', color: exportScopeChoice === 'my' ? '#ffffff' : '#475569' }}>
                        {myTasksCount} Tasks
                      </span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      All tasks assigned to {currentUser?.name || currentUser?.username || 'You'} across entire workspace
                    </div>
                  </div>
                  <div style={{
                    width: 20, height: 20, minWidth: 20, maxWidth: 20, borderRadius: '50%',
                    border: exportScopeChoice === 'my' ? '6px solid #2563eb' : '2px solid #cbd5e1',
                    background: '#ffffff', boxSizing: 'border-box', flexShrink: 0
                  }} />
                </div>

                {/* Option 3: All Company Backlog */}
                <div 
                  onClick={() => setExportScopeChoice('all')}
                  style={{
                    display: 'flex', alignItems: 'center', gap: '0.85rem', padding: '0.75rem 0.95rem',
                    borderRadius: '10px',
                    border: `1.5px solid ${exportScopeChoice === 'all' ? '#2563eb' : '#e2e8f0'}`,
                    background: exportScopeChoice === 'all' ? 'linear-gradient(135deg, #eff6ff 0%, #f0f7ff 100%)' : '#ffffff',
                    boxShadow: exportScopeChoice === 'all' ? '0 4px 12px rgba(37, 99, 235, 0.12)' : 'none',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  <div style={{
                    width: 34, height: 34, minWidth: 34, borderRadius: '8px',
                    background: exportScopeChoice === 'all' ? '#7c3aed' : '#f1f5f9',
                    display: 'flex', alignItems: 'center', justifyContent: 'center'
                  }}>
                    <Layers size={17} color={exportScopeChoice === 'all' ? '#ffffff' : '#64748b'} />
                  </div>
                  <div style={{ flex: 1, minWidth: 0 }}>
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                      <div style={{ fontSize: '0.86rem', fontWeight: 800, color: exportScopeChoice === 'all' ? '#1e40af' : '#0f172a' }}>
                        All Company / Workspace Tasks
                      </div>
                      <span style={{ fontSize: '0.7rem', fontWeight: 800, padding: '2px 8px', borderRadius: '12px', background: exportScopeChoice === 'all' ? '#7c3aed' : '#e2e8f0', color: exportScopeChoice === 'all' ? '#ffffff' : '#475569' }}>
                        {visibleTasks.length} Tasks
                      </span>
                    </div>
                    <div style={{ fontSize: '0.72rem', color: '#64748b', marginTop: '2px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                      Complete registry across all departments, jobcards, lots, and staff
                    </div>
                  </div>
                  <div style={{
                    width: 20, height: 20, minWidth: 20, maxWidth: 20, borderRadius: '50%',
                    border: exportScopeChoice === 'all' ? '6px solid #2563eb' : '2px solid #cbd5e1',
                    background: '#ffffff', boxSizing: 'border-box', flexShrink: 0
                  }} />
                </div>

              </div>

              {/* 2. Paper Size & Orientation Quick Pickers */}
              <div style={{ background: '#f8fafc', border: '1px solid #e2e8f0', borderRadius: '10px', padding: '0.75rem 0.9rem', marginBottom: '1rem' }}>
                <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.8rem' }}>
                  
                  {/* Paper Size */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>
                      📄 Paper Size:
                    </label>
                    <div style={{ display: 'flex', gap: '5px' }}>
                      <button
                        type="button"
                        onClick={() => setExportPaperSize('A4')}
                        style={{
                          flex: 1, padding: '5px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer',
                          border: `1.5px solid ${exportPaperSize === 'A4' ? '#2563eb' : '#cbd5e1'}`,
                          background: exportPaperSize === 'A4' ? '#eff6ff' : '#ffffff',
                          color: exportPaperSize === 'A4' ? '#1d4ed8' : '#475569'
                        }}
                      >
                        A4 (Standard)
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportPaperSize('A5')}
                        style={{
                          flex: 1, padding: '5px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer',
                          border: `1.5px solid ${exportPaperSize === 'A5' ? '#2563eb' : '#cbd5e1'}`,
                          background: exportPaperSize === 'A5' ? '#eff6ff' : '#ffffff',
                          color: exportPaperSize === 'A5' ? '#1d4ed8' : '#475569'
                        }}
                      >
                        A5 (Compact)
                      </button>
                    </div>
                  </div>

                  {/* Orientation */}
                  <div>
                    <label style={{ display: 'block', fontSize: '0.7rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase', marginBottom: '4px' }}>
                      🔄 Orientation:
                    </label>
                    <div style={{ display: 'flex', gap: '5px' }}>
                      <button
                        type="button"
                        onClick={() => setExportOrientation('landscape')}
                        style={{
                          flex: 1, padding: '5px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer',
                          border: `1.5px solid ${exportOrientation === 'landscape' ? '#2563eb' : '#cbd5e1'}`,
                          background: exportOrientation === 'landscape' ? '#eff6ff' : '#ffffff',
                          color: exportOrientation === 'landscape' ? '#1d4ed8' : '#475569'
                        }}
                      >
                        Landscape ↔
                      </button>
                      <button
                        type="button"
                        onClick={() => setExportOrientation('portrait')}
                        style={{
                          flex: 1, padding: '5px 8px', borderRadius: '6px', fontSize: '0.75rem', fontWeight: 700, cursor: 'pointer',
                          border: `1.5px solid ${exportOrientation === 'portrait' ? '#2563eb' : '#cbd5e1'}`,
                          background: exportOrientation === 'portrait' ? '#eff6ff' : '#ffffff',
                          color: exportOrientation === 'portrait' ? '#1d4ed8' : '#475569'
                        }}
                      >
                        Portrait ↕
                      </button>
                    </div>
                  </div>

                </div>
              </div>

              {/* Data Checklist Highlights */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap', padding: '0.5rem 0.75rem', background: '#f0fdf4', border: '1px solid #bbf7d0', borderRadius: '8px', marginBottom: '1.2rem', fontSize: '0.71rem', color: '#166534', fontWeight: 600 }}>
                <span>✨ <strong>Complete Data:</strong></span>
                <span>✔ Descriptions</span>
                <span>•</span>
                <span>✔ Subtask Checklists</span>
                <span>•</span>
                <span>✔ Lot No &amp; References</span>
                <span>•</span>
                <span>✔ Time Breakdown</span>
                <span>•</span>
                <span>✔ Comments</span>
              </div>

              {/* Action Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.65rem' }}>
                <button
                  type="button"
                  onClick={() => setShowExportModal(false)}
                  style={{
                    padding: '0.6rem 1.1rem', borderRadius: '8px', border: '1.5px solid #cbd5e1',
                    background: '#ffffff', color: '#475569', fontSize: '0.82rem', fontWeight: 700, cursor: 'pointer'
                  }}
                >
                  Cancel
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setShowExportModal(false);
                    handleExportPDF(exportScopeChoice, exportPaperSize, exportOrientation);
                  }}
                  style={{
                    padding: '0.6rem 1.4rem', borderRadius: '8px', border: 'none',
                    background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)', color: '#ffffff',
                    fontSize: '0.84rem', fontWeight: 800, cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '7px',
                    boxShadow: '0 4px 14px rgba(37, 99, 235, 0.35)'
                  }}
                >
                  <Printer size={16} />
                  <span>Generate &amp; Print PDF</span>
                </button>
              </div>

            </div>
          </div>
        </div>
      )}

      {/* ── CREATE TASK MODAL ── */}
      {showCreateModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel task-create-modal" style={{ width: '100%', maxWidth: 620, maxHeight: '90vh', borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out', background: '#ffffff' }}>
            
            <div style={{ padding: '1.1rem 1.4rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)', color: '#fff' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <CheckSquare size={20} color="#ffffff" />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#fff' }}>
                  Create &amp; Assign New Task
                </h3>
              </div>
              <button type="button" tabIndex={-1} aria-label="Close Create Task Modal" onClick={() => setShowCreateModal(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>

            <form id="create-task-form" onSubmit={handleCreateTaskSubmit} noValidate style={{ padding: '1.2rem 1.4rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              
              {/* Task Title & Feature 5: Voice-to-Task */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label htmlFor="create-task-title-input" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Task Title *
                  </label>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => startVoiceInput('title')}
                    style={{
                      background: isListening && voiceTarget === 'title' ? '#fee2e2' : '#eff6ff',
                      border: `1px solid ${isListening && voiceTarget === 'title' ? '#fca5a5' : '#bfdbfe'}`,
                      color: isListening && voiceTarget === 'title' ? '#dc2626' : '#2563eb',
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    {isListening && voiceTarget === 'title' ? <MicOff size={11} className="pulse-mic" /> : <Mic size={11} />}
                    <span>{isListening && voiceTarget === 'title' ? '🔴 Listening... Speak Title' : '🎤 Voice Input'}</span>
                  </button>
                </div>
                <input
                  id="create-task-title-input"
                  type="text"
                  placeholder="e.g. Prepare Fabric Printing Output Batch #102"
                  value={newTitle}
                  onChange={(e) => {
                    setNewTitle(e.target.value);
                    if (createFormError && e.target.value.trim()) setCreateFormError('');
                  }}
                  style={{ width: '100%', padding: '0.55rem', fontSize: '0.82rem', borderRadius: '6px', border: createFormError ? '1.5px solid #ef4444' : '1px solid var(--border-light)', background: 'var(--bg-input)' }}
                />
                {createFormError && (
                  <div role="alert" style={{ color: '#ef4444', fontSize: '0.74rem', fontWeight: 600, marginTop: '4px' }}>
                    {createFormError}
                  </div>
                )}
              </div>

              {/* Description & Voice Input */}
              <div>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                  <label htmlFor="create-task-desc-input" style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Description &amp; Work Instructions
                  </label>
                  <button
                    type="button"
                    tabIndex={-1}
                    onClick={() => startVoiceInput('desc')}
                    style={{
                      background: isListening && voiceTarget === 'desc' ? '#fee2e2' : '#eff6ff',
                      border: `1px solid ${isListening && voiceTarget === 'desc' ? '#fca5a5' : '#bfdbfe'}`,
                      color: isListening && voiceTarget === 'desc' ? '#dc2626' : '#2563eb',
                      padding: '2px 8px',
                      borderRadius: '12px',
                      fontSize: '0.68rem',
                      fontWeight: 800,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    {isListening && voiceTarget === 'desc' ? <MicOff size={11} className="pulse-mic" /> : <Mic size={11} />}
                    <span>{isListening && voiceTarget === 'desc' ? '🔴 Listening... Speak Details' : '🎤 Voice Input'}</span>
                  </button>
                </div>
                <textarea
                  id="create-task-desc-input"
                  rows={3}
                  placeholder="Enter detailed task instructions or dictate using voice input..."
                  value={newDesc}
                  onChange={(e) => setNewDesc(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-input)' }}
                />
              </div>

              {/* Feature 8: Automated Recurring Task Setup */}
              <div style={{ background: '#fcf5ff', padding: '0.7rem 0.85rem', borderRadius: '10px', border: '1px solid #e9d5ff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    id="recurringTaskToggle"
                    checked={isRecurring}
                    onChange={(e) => setIsRecurring(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  <label htmlFor="recurringTaskToggle" style={{ fontSize: '0.78rem', fontWeight: 800, color: '#6b21a8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Repeat size={14} color="#7c3aed" />
                    <span>🔄 Automated Recurring Task Schedule</span>
                  </label>
                </div>

                {isRecurring && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#7c3aed' }}>Repeat Frequency:</span>
                    <select
                      value={recurrenceFreq}
                      onChange={(e) => setRecurrenceFreq(e.target.value)}
                      style={{ fontSize: '0.75rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', border: '1px solid #ddd6fe', background: '#ffffff', color: '#6b21a8', cursor: 'pointer' }}
                    >
                      <option value="daily">📅 Daily (Every Morning)</option>
                      <option value="weekly">📅 Weekly (Every Monday)</option>
                      <option value="monthly">📅 Monthly (1st of Month)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Assigned By, Priority & Due Date */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Assigned By (Creator)
                  </label>
                  <div style={{ padding: '0.55rem', fontSize: '0.8rem', fontWeight: 700, borderRadius: '6px', background: '#f1f5f9', border: '1px solid var(--border-light)', color: '#2563eb', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <User size={14} />
                    <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{myName}</span>
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Priority
                  </label>
                  <select
                    value={newPriority}
                    onChange={(e) => setNewPriority(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', color: '#0f172a' }}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Calendar size={13} color="#2563eb" />
                      <span>Due Date</span>
                    </label>
                    {newDueDate && (
                      <button
                        type="button"
                        onClick={() => setNewDueDate('')}
                        style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="date"
                    value={newDueDate}
                    onChange={(e) => setNewDueDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.55rem',
                      fontSize: '0.8rem',
                      borderRadius: '6px',
                      border: newDueDate ? '1.5px solid #2563eb' : '1px solid var(--border-light)',
                      background: newDueDate ? '#eff6ff' : '#ffffff',
                      color: '#0f172a',
                      boxSizing: 'border-box'
                    }}
                  />
                  <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        const today = new Date().toISOString().split('T')[0];
                        setNewDueDate(today);
                      }}
                      style={{
                        flex: 1,
                        fontSize: '0.66rem',
                        padding: '2px 4px',
                        borderRadius: '4px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#2563eb',
                        cursor: 'pointer',
                        fontWeight: 600,
                        textAlign: 'center'
                      }}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 1);
                        setNewDueDate(d.toISOString().split('T')[0]);
                      }}
                      style={{
                        flex: 1,
                        fontSize: '0.66rem',
                        padding: '2px 4px',
                        borderRadius: '4px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#2563eb',
                        cursor: 'pointer',
                        fontWeight: 600,
                        textAlign: 'center'
                      }}
                    >
                      Tmrw
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 7);
                        setNewDueDate(d.toISOString().split('T')[0]);
                      }}
                      style={{
                        flex: 1,
                        fontSize: '0.66rem',
                        padding: '2px 4px',
                        borderRadius: '4px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#2563eb',
                        cursor: 'pointer',
                        fontWeight: 600,
                        textAlign: 'center'
                      }}
                    >
                      +1 Wk
                    </button>
                  </div>
                </div>
              </div>

              {/* Assigned To Staff Selection Checkboxes */}
              <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: '10px', border: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Users size={14} color="#2563eb" /> Assign Task To Staff
                    </label>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '12px',
                        background: selectedAssigneeIds.length > 0 ? '#eff6ff' : '#f0fdf4',
                        color: selectedAssigneeIds.length > 0 ? '#2563eb' : '#16a34a',
                        border: `1px solid ${selectedAssigneeIds.length > 0 ? '#bfdbfe' : '#bbf7d0'}`
                      }}
                    >
                      {selectedAssigneeIds.length > 0 ? `✓ ${selectedAssigneeIds.length} Staff Selected` : `Auto: ${myName}`}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {myId && (
                      <button
                        type="button"
                        onClick={handleAssignToSelf}
                        style={{ background: '#ffffff', border: '1px solid #cbd5e1', padding: '2px 7px', borderRadius: '4px', color: '#0f172a', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Assign Myself
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleSelectAllStaff}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Select All
                    </button>
                    <span style={{ color: '#cbd5e1', fontSize: '0.72rem' }}>|</span>
                    <button
                      type="button"
                      onClick={handleDeselectAllStaff}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Selected Staff Tags Ribbon */}
                {selectedAssigneeIds.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '8px', padding: '4px 6px', background: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                    {selectedAssigneeIds.map((id) => {
                      const u = allUsers.find((user) => String(user._id) === String(id));
                      const displayName = u ? (u.name || u.username) : (id === myId ? myName : 'Staff');
                      return (
                        <span
                          key={id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 7px',
                            borderRadius: '12px',
                            background: '#dbeafe',
                            color: '#1e40af',
                            fontSize: '0.72rem',
                            fontWeight: 700
                          }}
                        >
                          👤 {displayName}
                          <button
                            type="button"
                            onClick={() => toggleAssigneeSelection(id)}
                            style={{ background: 'none', border: 'none', color: '#1e40af', cursor: 'pointer', padding: 0, fontSize: '0.8rem', lineHeight: 1, display: 'flex', alignItems: 'center' }}
                            title="Remove"
                          >
                            ✕
                          </button>
                        </span>
                      );
                    })}
                  </div>
                ) : (
                  <div style={{ marginBottom: '8px', padding: '6px 10px', background: '#f0fdf4', borderRadius: '6px', border: '1px solid #bbf7d0', fontSize: '0.72rem', color: '#15803d', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <span>💡 No staff selected — this task will automatically be assigned to you (<strong>{myName}</strong>).</span>
                    <span style={{ fontSize: '0.68rem', color: '#16a34a' }}>Select one or more below to delegate</span>
                  </div>
                )}

                {/* Search staff input */}
                <div style={{ position: 'relative', marginBottom: '0.4rem' }}>
                  <Search size={13} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input
                    type="text"
                    placeholder="Type to filter staff by name, email, or department..."
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    style={{
                      width: '100%',
                      paddingLeft: '28px',
                      paddingRight: staffSearch ? '24px' : '8px',
                      fontSize: '0.75rem',
                      height: '30px',
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      boxSizing: 'border-box'
                    }}
                  />
                  {staffSearch && (
                    <button
                      type="button"
                      onClick={() => setStaffSearch('')}
                      style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Staff list box */}
                <div style={{ maxHeight: 170, overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.35rem', display: 'flex', flexDirection: 'column', gap: '3px', background: '#ffffff' }}>
                  {allUsers.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '1.25rem', color: '#64748b', fontSize: '0.76rem' }}>
                      <p style={{ margin: '0 0 6px', fontWeight: 600 }}>Loading staff members...</p>
                      <button
                        type="button"
                        onClick={() => fetchStaffUsers()}
                        style={{ padding: '3px 10px', fontSize: '0.72rem', background: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}
                      >
                        🔄 Reload Staff List
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const filtered = allUsers.filter((u) => {
                        const term = staffSearch.toLowerCase().trim();
                        if (!term) return true;
                        return (u.name || '').toLowerCase().includes(term) ||
                               (u.username || '').toLowerCase().includes(term) ||
                               (u.email || '').toLowerCase().includes(term) ||
                               (u.department || '').toLowerCase().includes(term);
                      });

                      if (filtered.length === 0) {
                        return (
                          <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.74rem' }}>
                            No staff members found matching "{staffSearch}".
                          </div>
                        );
                      }

                      return filtered.map((u) => {
                        const uId = String(u._id || u.id);
                        const isChecked = selectedAssigneeIds.includes(uId);
                        const initials = (u.name || u.username || 'U')
                          .split(' ')
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase();
                        const isMe = uId === myId;

                        return (
                          <div
                            key={uId}
                            onClick={() => toggleAssigneeSelection(uId)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.4rem 0.6rem',
                              borderRadius: '6px',
                              background: isChecked ? '#eff6ff' : 'transparent',
                              border: isChecked ? '1px solid #93c5fd' : '1px solid #f1f5f9',
                              cursor: 'pointer',
                              transition: 'background 0.12s'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                style={{ cursor: 'pointer', width: '14px', height: '14px' }}
                                aria-label={`Assign to ${u.name || u.username}`}
                              />
                              <div
                                style={{
                                  width: '24px',
                                  height: '24px',
                                  borderRadius: '50%',
                                  background: isChecked ? '#2563eb' : '#e2e8f0',
                                  color: isChecked ? '#ffffff' : '#334155',
                                  fontSize: '0.65rem',
                                  fontWeight: 800,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center'
                                }}
                              >
                                {initials}
                              </div>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>
                                    {u.name || u.username}
                                  </span>
                                  {isMe && (
                                    <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: '#dcfce7', color: '#15803d', fontWeight: 800 }}>
                                      You
                                    </span>
                                  )}
                                  {u.role === 'admin' && (
                                    <span style={{ fontSize: '0.62rem', padding: '1px 5px', borderRadius: '4px', background: '#fef3c7', color: '#92400e', fontWeight: 800 }}>
                                      Admin
                                    </span>
                                  )}
                                </div>
                                {u.department && u.department !== 'General' && (
                                  <span style={{ fontSize: '0.65rem', color: '#64748b' }}>{u.department}</span>
                                )}
                              </div>
                            </div>
                            <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{u.email}</span>
                          </div>
                        );
                      });
                    })()
                  )}
                </div>
              </div>

              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.8fr', gap: '0.65rem' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Project / JC Ref (Opt)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. @JC-1004"
                    value={newProjectRef}
                    onChange={(e) => setNewProjectRef(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Lot No (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 6662 / 315"
                    value={newLotNo}
                    onChange={(e) => setNewLotNo(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Est. Hours
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    placeholder="e.g. 2.0"
                    value={newEstHours}
                    onChange={(e) => setNewEstHours(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Attachments Section (Cloudflare R2) */}
              <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: '10px', border: '1px solid #e2e8f0' }}>
                <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '6px' }}>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                    <Paperclip size={14} color="#0284c7" />
                    <span>Attachments ({newAttachments.length})</span>
                    <span style={{ fontSize: '0.64rem', fontWeight: 700, color: '#0284c7', background: '#e0f2fe', padding: '1px 6px', borderRadius: '4px' }}>Cloudflare R2</span>
                  </label>
                  <button
                    type="button"
                    onClick={() => fileInputRef.current && fileInputRef.current.click()}
                    disabled={uploadingAttachment}
                    style={{
                      background: '#eff6ff',
                      border: '1px solid #bfdbfe',
                      color: '#2563eb',
                      padding: '3px 8px',
                      borderRadius: '6px',
                      fontSize: '0.72rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px'
                    }}
                  >
                    <Plus size={12} />
                    <span>{uploadingAttachment ? 'Uploading to R2...' : '+ Attach Files'}</span>
                  </button>
                  <input
                    type="file"
                    ref={fileInputRef}
                    multiple
                    onChange={handleUploadNewTaskAttachments}
                    style={{ display: 'none' }}
                  />
                </div>

                {uploadingAttachment && (
                  <div style={{ fontSize: '0.72rem', color: '#0284c7', fontWeight: 600, padding: '4px 0', display: 'flex', alignItems: 'center', gap: '6px' }}>
                    <span style={{ width: 12, height: 12, border: '2px solid #bae6fd', borderTopColor: '#0284c7', borderRadius: '50%', animation: 'spin 0.8s linear infinite', display: 'inline-block' }} />
                    <span>Uploading attachment to Cloudflare R2...</span>
                  </div>
                )}

                {newAttachments.length > 0 ? (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '4px' }}>
                    {newAttachments.map((att, idx) => (
                      <div
                        key={idx}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          gap: '6px',
                          background: '#ffffff',
                          border: '1px solid #cbd5e1',
                          borderRadius: '6px',
                          padding: '4px 8px',
                          fontSize: '0.72rem'
                        }}
                      >
                        {/\.(jpg|jpeg|png|webp|gif)$/i.test(att.fileName) ? (
                          <img src={att.fileUrl} alt={att.fileName} style={{ width: 22, height: 22, borderRadius: 4, objectFit: 'cover' }} />
                        ) : (
                          <FileText size={14} color="#64748b" />
                        )}
                        <span style={{ fontWeight: 600, color: 'var(--text-primary)', maxWidth: 140, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={att.fileName}>
                          {att.fileName}
                        </span>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.65rem' }}>({formatFileSize(att.fileSize)})</span>
                        <button
                          type="button"
                          onClick={() => handleRemoveNewAttachment(idx)}
                          style={{ background: 'none', border: 'none', color: '#ef4444', padding: 0, cursor: 'pointer', display: 'flex', alignItems: 'center' }}
                          title="Remove attachment"
                        >
                          <X size={13} />
                        </button>
                      </div>
                    ))}
                  </div>
                ) : (
                  !uploadingAttachment && (
                    <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', fontStyle: 'italic' }}>
                      Optional: Attach job card proofs, artwork files, or specs. Files will be stored in Cloudflare R2.
                    </div>
                  )
                )}
              </div>

            </form>

            {/* Pinned Sticky Footer with Cancel & Submit */}
            <div style={{
              padding: '0.85rem 1.4rem',
              borderTop: '1px solid var(--border-light, #e2e8f0)',
              background: '#f8fafc',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'flex-end',
              gap: '10px'
            }}>
              <button
                type="button"
                onClick={() => setShowCreateModal(false)}
                className="btn-secondary"
                style={{
                  padding: '0.55rem 1.1rem',
                  fontSize: '0.84rem',
                  borderRadius: '8px',
                  fontWeight: 600,
                  cursor: 'pointer'
                }}
              >
                Cancel
              </button>
              <button
                type="submit"
                form="create-task-form"
                disabled={creating}
                className="btn-primary"
                style={{
                  padding: '0.55rem 1.3rem',
                  fontSize: '0.84rem',
                  borderRadius: '8px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  gap: '8px',
                  cursor: creating ? 'not-allowed' : 'pointer',
                  opacity: creating ? 0.75 : 1,
                  fontWeight: 700
                }}
              >
                {creating ? (
                  <>
                    <span style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#ffffff', borderRadius: '50%', animation: 'spin 0.8s linear infinite', display: 'inline-block' }} />
                    <span>Creating & Assigning Task...</span>
                  </>
                ) : (
                  'Create & Assign Task'
                )}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* ── CALENDAR DAY TASKS POPOVER MODAL ── */}
      {dayTasksModal && (
        <div
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
          onClick={() => setDayTasksModal(null)}
        >
          <div
            className="glass-panel"
            style={{ width: '100%', maxWidth: 440, maxHeight: '80vh', borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', background: '#ffffff', boxShadow: '0 20px 50px rgba(0,0,0,0.25)' }}
            onClick={(e) => e.stopPropagation()}
          >
            <div style={{ padding: '0.9rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                <Calendar size={16} color="#2563eb" />
                <h4 style={{ margin: 0, fontSize: '0.92rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Tasks for {dayTasksModal.date.toLocaleDateString('en-GB', { day: 'numeric', month: 'short', year: 'numeric' })} ({dayTasksModal.tasks.length})
                </h4>
              </div>
              <button
                onClick={() => setDayTasksModal(null)}
                style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '4px' }}
                aria-label="Close day tasks modal"
                title="Close"
              >
                <X size={16} />
              </button>
            </div>
            <div style={{ padding: '0.8rem 1.2rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '6px' }}>
              {dayTasksModal.tasks.map((t) => {
                const pri = getPriorityBadge(t.priority);
                const isDone = t.status === 'Done';
                return (
                  <div
                    key={t._id}
                    onClick={() => {
                      setDayTasksModal(null);
                      setSelectedTask(t);
                    }}
                    style={{
                      padding: '8px 10px',
                      borderRadius: '8px',
                      background: isDone ? '#f0fdf4' : '#ffffff',
                      border: `1px solid ${isDone ? '#86efac' : '#e2e8f0'}`,
                      borderLeft: `4px solid ${isDone ? '#16a34a' : pri.color}`,
                      cursor: 'pointer',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '8px'
                    }}
                  >
                    <div style={{ minWidth: 0, flex: 1 }}>
                      <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        {t.title}
                      </div>
                      <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                        {t.status} • {t.priority}
                      </div>
                    </div>
                    <ChevronRight size={14} color="#94a3b8" />
                  </div>
                );
              })}
            </div>
          </div>
        </div>
      )}

      {/* ── EDIT TASK MODAL ── */}
      {showEditModal && editingTask && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 10000, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel task-edit-modal" style={{ width: '100%', maxWidth: 620, maxHeight: '90vh', borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out', background: '#ffffff', boxShadow: '0 20px 50px rgba(0,0,0,0.3)' }}>
            
            {/* Modal Header */}
            <div style={{ padding: '1.1rem 1.4rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)', color: '#fff' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <Edit2 size={18} color="#ffffff" />
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: '#fff' }}>
                  Edit Task Details
                </h3>
              </div>
              <button onClick={() => setShowEditModal(false)} style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}>
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleEditTaskSubmit} style={{ padding: '1.2rem 1.4rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '0.9rem' }}>
              
              {/* Task Title */}
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                  Task Title *
                </label>
                <input
                  type="text"
                  placeholder="Task title..."
                  value={editTitle}
                  onChange={(e) => setEditTitle(e.target.value)}
                  required
                  style={{ width: '100%', padding: '0.55rem', fontSize: '0.82rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                />
              </div>

              {/* Description */}
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                  Description &amp; Work Instructions
                </label>
                <textarea
                  rows={3}
                  placeholder="Enter detailed task instructions..."
                  value={editDesc}
                  onChange={(e) => setEditDesc(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                />
              </div>

              {/* Priority, Department & Due Date */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr 1fr', gap: '0.75rem' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Priority
                  </label>
                  <select
                    value={editPriority}
                    onChange={(e) => setEditPriority(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }}
                  >
                    <option value="low">Low</option>
                    <option value="medium">Medium</option>
                    <option value="high">High</option>
                    <option value="urgent">Urgent</option>
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Department
                  </label>
                  <select
                    value={editDepartment}
                    onChange={(e) => setEditDepartment(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', color: '#0f172a', boxSizing: 'border-box' }}
                  >
                    <option value="General">General</option>
                    <option value="Fabric">Fabric</option>
                    <option value="Digital Print">Digital Print</option>
                    <option value="Stitching">Stitching</option>
                    <option value="Garments">Garments</option>
                    <option value="Accounts">Accounts</option>
                    <option value="Dispatch">Dispatch</option>
                    <option value="Sampling">Sampling</option>
                    <option value="Maintenance">Maintenance</option>
                  </select>
                </div>

                <div>
                  <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '4px' }}>
                    <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Calendar size={13} color="#2563eb" />
                      <span>Due Date</span>
                    </label>
                    {editDueDate && (
                      <button
                        type="button"
                        onClick={() => setEditDueDate('')}
                        style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.68rem', fontWeight: 700, cursor: 'pointer', padding: 0 }}
                      >
                        Clear
                      </button>
                    )}
                  </div>
                  <input
                    type="date"
                    value={editDueDate}
                    onChange={(e) => setEditDueDate(e.target.value)}
                    style={{
                      width: '100%',
                      padding: '0.5rem 0.55rem',
                      fontSize: '0.8rem',
                      borderRadius: '6px',
                      border: editDueDate ? '1.5px solid #2563eb' : '1px solid var(--border-light)',
                      background: editDueDate ? '#eff6ff' : '#ffffff',
                      color: '#0f172a',
                      boxSizing: 'border-box'
                    }}
                  />
                  <div style={{ display: 'flex', gap: '4px', marginTop: '4px' }}>
                    <button
                      type="button"
                      onClick={() => {
                        const today = new Date().toISOString().split('T')[0];
                        setEditDueDate(today);
                      }}
                      style={{
                        flex: 1,
                        fontSize: '0.66rem',
                        padding: '2px 4px',
                        borderRadius: '4px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#2563eb',
                        cursor: 'pointer',
                        fontWeight: 600,
                        textAlign: 'center'
                      }}
                    >
                      Today
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 1);
                        setEditDueDate(d.toISOString().split('T')[0]);
                      }}
                      style={{
                        flex: 1,
                        fontSize: '0.66rem',
                        padding: '2px 4px',
                        borderRadius: '4px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#2563eb',
                        cursor: 'pointer',
                        fontWeight: 600,
                        textAlign: 'center'
                      }}
                    >
                      Tmrw
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        const d = new Date();
                        d.setDate(d.getDate() + 7);
                        setEditDueDate(d.toISOString().split('T')[0]);
                      }}
                      style={{
                        flex: 1,
                        fontSize: '0.66rem',
                        padding: '2px 4px',
                        borderRadius: '4px',
                        border: '1px solid #e2e8f0',
                        background: '#f8fafc',
                        color: '#2563eb',
                        cursor: 'pointer',
                        fontWeight: 600,
                        textAlign: 'center'
                      }}
                    >
                      +1 Wk
                    </button>
                  </div>
                </div>
              </div>

              {/* Assigned To Staff Selection */}
              <div style={{ background: '#f8fafc', padding: '0.75rem', borderRadius: '10px', border: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '8px', flexWrap: 'wrap', gap: '0.5rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <label style={{ fontSize: '0.8rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Users size={14} color="#2563eb" /> Assigned Staff
                    </label>
                    <span
                      style={{
                        fontSize: '0.7rem',
                        fontWeight: 700,
                        padding: '2px 8px',
                        borderRadius: '12px',
                        background: editAssigneeIds.length > 0 ? '#eff6ff' : '#fef2f2',
                        color: editAssigneeIds.length > 0 ? '#2563eb' : '#dc2626',
                        border: `1px solid ${editAssigneeIds.length > 0 ? '#bfdbfe' : '#fecaca'}`
                      }}
                    >
                      {editAssigneeIds.length > 0 ? `✓ ${editAssigneeIds.length} Staff Selected` : '⚠️ No staff assigned'}
                    </span>
                  </div>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    {myId && (
                      <button
                        type="button"
                        onClick={handleEditAssignToSelf}
                        style={{ background: '#ffffff', border: '1px solid #cbd5e1', padding: '2px 7px', borderRadius: '4px', color: '#0f172a', fontSize: '0.7rem', fontWeight: 700, cursor: 'pointer' }}
                      >
                        Assign Myself
                      </button>
                    )}
                    <button
                      type="button"
                      onClick={handleEditSelectAllStaff}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Select All
                    </button>
                    <span style={{ color: '#cbd5e1', fontSize: '0.72rem' }}>|</span>
                    <button
                      type="button"
                      onClick={handleEditDeselectAllStaff}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.72rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      Clear
                    </button>
                  </div>
                </div>

                {/* Selected Staff Tags Ribbon */}
                {editAssigneeIds.length > 0 && (
                  <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '8px', padding: '4px 6px', background: '#ffffff', borderRadius: '6px', border: '1px solid #e2e8f0' }}>
                    {editAssigneeIds.map((id) => {
                      const u = allUsers.find((user) => String(user._id) === String(id));
                      const displayName = u ? (u.name || u.username) : (id === myId ? myName : 'Staff');
                      return (
                        <span
                          key={id}
                          style={{
                            display: 'inline-flex',
                            alignItems: 'center',
                            gap: '4px',
                            padding: '2px 7px',
                            borderRadius: '12px',
                            background: '#dbeafe',
                            color: '#1e40af',
                            fontSize: '0.72rem',
                            fontWeight: 700
                          }}
                        >
                          👤 {displayName}
                          <button
                            type="button"
                            onClick={() => toggleEditAssigneeSelection(id)}
                            style={{ background: 'none', border: 'none', color: '#1e40af', cursor: 'pointer', padding: 0, fontSize: '0.8rem', lineHeight: 1, display: 'flex', alignItems: 'center' }}
                            title="Remove"
                          >
                            ✕
                          </button>
                        </span>
                      );
                    })}
                  </div>
                )}

                {/* Search staff input */}
                <div style={{ position: 'relative', marginBottom: '0.4rem' }}>
                  <Search size={13} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: '#64748b' }} />
                  <input
                    type="text"
                    placeholder="Type to filter staff by name, email, or department..."
                    value={editStaffSearch}
                    onChange={(e) => setEditStaffSearch(e.target.value)}
                    style={{
                      width: '100%',
                      paddingLeft: '28px',
                      paddingRight: editStaffSearch ? '24px' : '8px',
                      fontSize: '0.75rem',
                      height: '30px',
                      background: '#ffffff',
                      border: '1px solid #cbd5e1',
                      borderRadius: '6px',
                      boxSizing: 'border-box'
                    }}
                  />
                  {editStaffSearch && (
                    <button
                      type="button"
                      onClick={() => setEditStaffSearch('')}
                      style={{ position: 'absolute', right: '8px', top: '50%', transform: 'translateY(-50%)', background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: 0 }}
                    >
                      ✕
                    </button>
                  )}
                </div>

                {/* Staff list box */}
                <div style={{ maxHeight: 170, overflowY: 'auto', border: '1px solid #cbd5e1', borderRadius: '8px', padding: '0.35rem', display: 'flex', flexDirection: 'column', gap: '3px', background: '#ffffff' }}>
                  {allUsers.length === 0 ? (
                    <div style={{ textAlign: 'center', padding: '1.25rem', color: '#64748b', fontSize: '0.76rem' }}>
                      <p style={{ margin: '0 0 6px', fontWeight: 600 }}>Loading staff members...</p>
                      <button
                        type="button"
                        onClick={() => fetchStaffUsers()}
                        style={{ padding: '3px 10px', fontSize: '0.72rem', background: '#2563eb', color: '#ffffff', border: 'none', borderRadius: '4px', cursor: 'pointer', fontWeight: 700 }}
                      >
                        🔄 Reload Staff List
                      </button>
                    </div>
                  ) : (
                    (() => {
                      const filtered = allUsers.filter((u) => {
                        const term = editStaffSearch.toLowerCase().trim();
                        if (!term) return true;
                        return (u.name || '').toLowerCase().includes(term) ||
                               (u.username || '').toLowerCase().includes(term) ||
                               (u.email || '').toLowerCase().includes(term) ||
                               (u.department || '').toLowerCase().includes(term);
                      });

                      if (filtered.length === 0) {
                        return (
                          <div style={{ textAlign: 'center', padding: '1rem', color: '#64748b', fontSize: '0.74rem' }}>
                            No staff members found matching "{editStaffSearch}".
                          </div>
                        );
                      }

                      return filtered.map((u) => {
                        const uId = String(u._id || u.id);
                        const isChecked = editAssigneeIds.includes(uId);
                        const initials = (u.name || u.username || 'U')
                          .split(' ')
                          .map((n) => n[0])
                          .slice(0, 2)
                          .join('')
                          .toUpperCase();
                        const isMe = uId === myId;

                        return (
                          <div
                            key={uId}
                            onClick={() => toggleEditAssigneeSelection(uId)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.4rem 0.6rem',
                              borderRadius: '6px',
                              background: isChecked ? '#eff6ff' : 'transparent',
                              border: isChecked ? '1px solid #93c5fd' : '1px solid #f1f5f9',
                              cursor: 'pointer',
                              transition: 'background 0.12s'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => {}}
                                style={{ cursor: 'pointer', width: '14px', height: '14px' }}
                                aria-label={`Assign to ${u.name || u.username}`}
                              />
                              <div
                                style={{
                                  width: '24px',
                                  height: '24px',
                                  borderRadius: '50%',
                                  background: isChecked ? '#2563eb' : '#e2e8f0',
                                  color: isChecked ? '#ffffff' : '#334155',
                                  fontSize: '0.65rem',
                                  fontWeight: 800,
                                  display: 'flex',
                                  alignItems: 'center',
                                  justifyContent: 'center'
                                }}
                              >
                                {initials}
                              </div>
                              <div>
                                <div style={{ display: 'flex', alignItems: 'center', gap: '5px' }}>
                                  <span style={{ fontSize: '0.78rem', fontWeight: 700, color: '#0f172a' }}>
                                    {u.name || u.username}
                                  </span>
                                  {isMe && (
                                    <span style={{ fontSize: '0.65rem', padding: '1px 5px', borderRadius: '4px', background: '#dcfce7', color: '#15803d', fontWeight: 800 }}>
                                      You
                                    </span>
                                  )}
                                  {u.role === 'admin' && (
                                    <span style={{ fontSize: '0.62rem', padding: '1px 5px', borderRadius: '4px', background: '#fef3c7', color: '#92400e', fontWeight: 800 }}>
                                      Admin
                                    </span>
                                  )}
                                </div>
                                {u.department && u.department !== 'General' && (
                                  <span style={{ fontSize: '0.65rem', color: '#64748b' }}>{u.department}</span>
                                )}
                              </div>
                            </div>
                            <span style={{ fontSize: '0.68rem', color: '#64748b' }}>{u.email}</span>
                          </div>
                        );
                      });
                    })()
                  )}
                </div>
              </div>

              {/* Client Name */}
              <div>
                <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                  Client Name (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Acme Corp / Retail Client"
                  value={editClientName}
                  onChange={(e) => setEditClientName(e.target.value)}
                  style={{ width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                />
              </div>

              {/* Project Ref, Lot No & Est Hours */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1.2fr 1fr 0.8fr', gap: '0.65rem' }}>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Project / JC Ref (Opt)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. @JC-1004"
                    value={editProjectRef}
                    onChange={(e) => setEditProjectRef(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Lot No (Optional)
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. 6662 / 315"
                    value={editLotNo}
                    onChange={(e) => setEditLotNo(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
                <div>
                  <label style={{ fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', display: 'block', marginBottom: '4px' }}>
                    Est. Hours
                  </label>
                  <input
                    type="number"
                    step="0.5"
                    min="0"
                    max="1000"
                    placeholder="e.g. 2.0"
                    value={editEstHours}
                    onChange={(e) => setEditEstHours(e.target.value)}
                    style={{ width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', boxSizing: 'border-box' }}
                  />
                </div>
              </div>

              {/* Automated Recurring Task Setup */}
              <div style={{ background: '#fcf5ff', padding: '0.7rem 0.85rem', borderRadius: '10px', border: '1px solid #e9d5ff', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                  <input
                    type="checkbox"
                    id="editRecurringTaskToggle"
                    checked={editIsRecurring}
                    onChange={(e) => setEditIsRecurring(e.target.checked)}
                    style={{ width: 16, height: 16, cursor: 'pointer' }}
                  />
                  <label htmlFor="editRecurringTaskToggle" style={{ fontSize: '0.78rem', fontWeight: 800, color: '#6b21a8', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Repeat size={14} color="#7c3aed" />
                    <span>🔄 Automated Recurring Task Schedule</span>
                  </label>
                </div>

                {editIsRecurring && (
                  <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 700, color: '#7c3aed' }}>Repeat Frequency:</span>
                    <select
                      value={editRecurrenceFreq}
                      onChange={(e) => setEditRecurrenceFreq(e.target.value)}
                      style={{ fontSize: '0.75rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', border: '1px solid #ddd6fe', background: '#ffffff', color: '#6b21a8', cursor: 'pointer' }}
                    >
                      <option value="daily">📅 Daily (Every Morning)</option>
                      <option value="weekly">📅 Weekly (Every Monday)</option>
                      <option value="monthly">📅 Monthly (1st of Month)</option>
                    </select>
                  </div>
                )}
              </div>

              {/* Submit / Cancel Buttons */}
              <div style={{ display: 'flex', gap: '0.6rem', marginTop: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setShowEditModal(false)}
                  style={{ flex: 1, padding: '0.6rem', fontSize: '0.82rem', fontWeight: 700, borderRadius: '8px', border: '1px solid var(--border-light)', background: '#f8fafc', color: 'var(--text-primary)', cursor: 'pointer' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={editingUpdating}
                  className="btn-primary"
                  style={{
                    flex: 2,
                    padding: '0.6rem',
                    fontSize: '0.85rem',
                    fontWeight: 800,
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    gap: '8px',
                    cursor: editingUpdating ? 'not-allowed' : 'pointer',
                    opacity: editingUpdating ? 0.75 : 1
                  }}
                >
                  {editingUpdating ? (
                    <>
                      <span style={{ width: 14, height: 14, border: '2px solid rgba(255,255,255,0.3)', borderTopColor: '#ffffff', borderRadius: '50%', animation: 'spin 0.8s linear infinite', display: 'inline-block' }} />
                      <span>Saving Changes...</span>
                    </>
                  ) : (
                    'Save Task Changes'
                  )}
                </button>
              </div>

            </form>
          </div>
        </div>
      )}

      {/* ── TASK DETAIL DRAWER / MODAL ── */}
      {selectedTask && (
        <div 
          onClick={() => setSelectedTask(null)}
          className="task-detail-drawer-overlay"
          style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.45)', backdropFilter: 'blur(4px)', display: 'flex', justifyContent: 'center', alignItems: 'center', padding: '1rem' }}
        >
          <div 
            onClick={(e) => e.stopPropagation()}
            className="task-detail-drawer-panel"
          >
            
            {/* Header */}
            <div style={{ padding: '0.9rem 1.4rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#f8fafc', flexWrap: 'wrap', gap: '0.6rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem', flex: 1, minWidth: 200 }}>
                <span style={{ fontSize: '0.68rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px', background: '#2563eb', color: '#fff', whiteSpace: 'nowrap' }}>
                  {selectedTask.status}
                </span>
                <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, color: 'var(--text-primary)', overflowWrap: 'anywhere', wordBreak: 'break-word' }} title={selectedTask.title || ''}>
                  {selectedTask.title}
                </h3>
              </div>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => handleOpenEditModal(selectedTask)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 10px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    background: '#eff6ff',
                    border: '1px solid #bfdbfe',
                    color: '#2563eb',
                    cursor: 'pointer'
                  }}
                  title="Edit Task"
                >
                  <Edit2 size={13} />
                  <span>Edit Task</span>
                </button>
                <button
                  type="button"
                  onClick={(e) => handleDeleteTask(selectedTask._id, e)}
                  style={{
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '4px',
                    padding: '4px 10px',
                    fontSize: '0.74rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    background: '#fee2e2',
                    border: '1px solid #fca5a5',
                    color: '#dc2626',
                    cursor: 'pointer'
                  }}
                  title="Delete Task"
                >
                  <Trash2 size={13} />
                  <span>Delete</span>
                </button>
                <button onClick={() => setSelectedTask(null)} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '4px', display: 'flex', alignItems: 'center' }}>
                  <X size={20} />
                </button>
              </div>
            </div>

            {/* Two-Column Body Layout */}
            <div className="task-detail-body-grid">
              
              {/* LEFT COLUMN: Main Details, Checklists, Comments */}
              <div style={{ padding: '1.2rem', overflowY: 'auto', borderRight: '1px solid var(--border-light)', display: 'flex', flexDirection: 'column', gap: '1.2rem' }}>
                
                {/* Description */}
                <div>
                  <h4 style={{ margin: '0 0 0.4rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Description
                  </h4>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)', background: '#f8fafc', padding: '0.75rem', borderRadius: '8px', border: '1px solid var(--border-light)', whiteSpace: 'pre-wrap' }}>
                    {selectedTask.description || 'No description provided.'}
                  </div>
                </div>

                {/* Checklist / Subtasks */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                      Subtasks &amp; Checklist ({ (selectedTask.checklist || []).filter(c => c.completed).length } / { (selectedTask.checklist || []).length })
                    </h4>
                    {(selectedTask.checklist || []).length > 0 && (
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: (selectedTask.checklist || []).filter(c => c.completed).length === (selectedTask.checklist || []).length ? '#16a34a' : '#2563eb' }}>
                        {Math.round(((selectedTask.checklist || []).filter(c => c.completed).length / (selectedTask.checklist || []).length) * 100)}% Completed
                      </span>
                    )}
                  </div>

                  {(selectedTask.checklist || []).length > 0 && (
                    <div style={{ width: '100%', height: '5px', background: '#e2e8f0', borderRadius: '4px', overflow: 'hidden', marginBottom: '0.6rem' }}>
                      <div
                        style={{
                          height: '100%',
                          width: `${((selectedTask.checklist || []).filter(c => c.completed).length / (selectedTask.checklist || []).length) * 100}%`,
                          background: (selectedTask.checklist || []).filter(c => c.completed).length === (selectedTask.checklist || []).length ? '#16a34a' : '#2563eb',
                          transition: 'width 0.3s ease'
                        }}
                      />
                    </div>
                  )}
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', marginBottom: '0.6rem' }}>
                    {(selectedTask.checklist || []).map((item) => (
                      <div key={item._id} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.5rem', padding: '0.45rem 0.65rem', borderRadius: '6px', background: '#f8fafc', border: '1px solid var(--border-light)' }}>
                        <div onClick={() => handleToggleChecklist(item._id, item.completed)} style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', flex: 1, cursor: 'pointer', minWidth: 0 }}>
                          <input type="checkbox" checked={item.completed} onChange={() => {}} style={{ cursor: 'pointer', flexShrink: 0 }} />
                          <span style={{ fontSize: '0.8rem', textDecoration: item.completed ? 'line-through' : 'none', color: item.completed ? 'var(--text-muted)' : 'var(--text-primary)', wordBreak: 'break-word' }}>
                            {item.text}
                          </span>
                        </div>
                        <button
                          type="button"
                          onClick={(e) => { e.stopPropagation(); handleDeleteChecklist(item._id); }}
                          title="Delete checklist item"
                          style={{ background: 'transparent', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px 4px', display: 'flex', alignItems: 'center', flexShrink: 0 }}
                          onMouseEnter={(e) => e.currentTarget.style.color = '#ef4444'}
                          onMouseLeave={(e) => e.currentTarget.style.color = '#94a3b8'}
                        >
                          <Trash2 size={13} />
                        </button>
                      </div>
                    ))}
                  </div>

                  <form onSubmit={handleAddChecklist} style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="text"
                      className="task-full-input"
                      placeholder="+ Add checklist item..."
                      value={newChecklistText}
                      onChange={(e) => setNewChecklistText(e.target.value)}
                      style={{ flex: 1, padding: '0.4rem', fontSize: '0.78rem', borderRadius: '6px', border: '1px solid var(--border-light)', minWidth: 0 }}
                    />
                    <button type="submit" className="btn-primary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.75rem', whiteSpace: 'nowrap', flexShrink: 0 }}>Add</button>
                  </form>
                </div>

                {/* Attachments (Stored in Cloudflare R2) */}
                <div>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                    <h4 style={{ margin: 0, fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                      <Paperclip size={15} color="#0284c7" />
                      <span>Attachments ({ (selectedTask.attachments || []).length })</span>
                      <span style={{ fontSize: '0.64rem', fontWeight: 700, color: '#0284c7', background: '#e0f2fe', padding: '1px 6px', borderRadius: '4px' }}>Cloudflare R2</span>
                    </h4>
                    <button
                      type="button"
                      onClick={() => drawerFileInputRef.current && drawerFileInputRef.current.click()}
                      disabled={drawerUploadingAttachment}
                      style={{
                        background: '#eff6ff',
                        border: '1px solid #bfdbfe',
                        color: '#2563eb',
                        padding: '3px 8px',
                        borderRadius: '6px',
                        fontSize: '0.72rem',
                        fontWeight: 700,
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        gap: '4px'
                      }}
                    >
                      <Plus size={12} />
                      <span>{drawerUploadingAttachment ? 'Uploading to R2...' : '+ Add File'}</span>
                    </button>
                    <input
                      type="file"
                      ref={drawerFileInputRef}
                      multiple
                      onChange={handleUploadDrawerAttachment}
                      style={{ display: 'none' }}
                    />
                  </div>

                  {drawerUploadingAttachment && (
                    <div style={{ fontSize: '0.72rem', color: '#0284c7', fontWeight: 600, padding: '4px 0', display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                      <span style={{ width: 12, height: 12, border: '2px solid #bae6fd', borderTopColor: '#0284c7', borderRadius: '50%', animation: 'spin 0.8s linear infinite', display: 'inline-block' }} />
                      <span>Uploading and storing attachment in Cloudflare R2...</span>
                    </div>
                  )}

                  {(selectedTask.attachments || []).length > 0 ? (
                    <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(200px, 1fr))', gap: '0.5rem', marginBottom: '0.6rem' }}>
                      {(selectedTask.attachments || []).map((att) => {
                        const isImg = /\.(jpg|jpeg|png|webp|gif)$/i.test(att.fileName) || (att.fileType && att.fileType.startsWith('image/'));
                        return (
                          <div
                            key={att._id || att.fileUrl}
                            style={{
                              background: '#f8fafc',
                              border: '1px solid var(--border-light)',
                              borderRadius: '8px',
                              padding: '0.55rem',
                              display: 'flex',
                              flexDirection: 'column',
                              justifyContent: 'space-between',
                              gap: '6px'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '8px' }}>
                              {isImg ? (
                                <a href={att.fileUrl} target="_blank" rel="noopener noreferrer" style={{ display: 'block', flexShrink: 0 }}>
                                  <img
                                    src={att.fileUrl}
                                    alt={att.fileName}
                                    style={{ width: 42, height: 42, borderRadius: 6, objectFit: 'cover', border: '1px solid #e2e8f0' }}
                                  />
                                </a>
                              ) : (
                                <div style={{ width: 42, height: 42, borderRadius: 6, background: '#e0f2fe', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                  <FileText size={20} color="#0284c7" />
                                </div>
                              )}
                              <div style={{ flex: 1, minWidth: 0 }}>
                                <a
                                  href={att.fileUrl}
                                  target="_blank"
                                  rel="noopener noreferrer"
                                  style={{
                                    fontSize: '0.75rem',
                                    fontWeight: 700,
                                    color: '#2563eb',
                                    textDecoration: 'none',
                                    display: 'block',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                  }}
                                  title={att.fileName}
                                >
                                  {att.fileName}
                                </a>
                                <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                                  {formatFileSize(att.fileSize)}
                                </div>
                                {att.uploadedAt && (
                                  <div style={{ fontSize: '0.62rem', color: '#94a3b8' }}>
                                    {new Date(att.uploadedAt).toLocaleDateString()}
                                  </div>
                                )}
                              </div>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'flex-end', gap: '6px', borderTop: '1px solid #e2e8f0', paddingTop: '4px' }}>
                              <a
                                href={att.fileUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                download={att.fileName}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#2563eb',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  textDecoration: 'none',
                                  cursor: 'pointer'
                                }}
                              >
                                <Download size={11} />
                                <span>Open / Download</span>
                              </a>
                              <button
                                type="button"
                                onClick={() => handleDeleteDrawerAttachment(att._id)}
                                style={{
                                  background: 'none',
                                  border: 'none',
                                  color: '#ef4444',
                                  fontSize: '0.68rem',
                                  fontWeight: 700,
                                  display: 'flex',
                                  alignItems: 'center',
                                  gap: '3px',
                                  cursor: 'pointer',
                                  padding: '2px 4px'
                                }}
                                title="Delete attachment"
                              >
                                <Trash2 size={11} />
                              </button>
                            </div>
                          </div>
                        );
                      })}
                    </div>
                  ) : (
                    !drawerUploadingAttachment && (
                      <div style={{ fontSize: '0.75rem', color: 'var(--text-muted)', background: '#f8fafc', padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px dashed var(--border-light)', textAlign: 'center', marginBottom: '0.6rem' }}>
                        No files attached to this task. Click <strong>+ Add File</strong> to upload to Cloudflare R2.
                      </div>
                    )
                  )}
                </div>

                {/* Activity Feed & Comments */}
                <div>
                  <h4 style={{ margin: '0 0 0.4rem', fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Comments &amp; Activity
                  </h4>
                  
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem', marginBottom: '0.6rem', maxHeight: 200, overflowY: 'auto' }}>
                    {(selectedTask.comments || []).filter(Boolean).map((c, idx) => {
                      const commentId = c._id || `idx_${idx}`;
                      const hasServerId = Boolean(c._id);
                      const isEditing = editingCommentId === commentId;
                      const commentSenderId = String(c.sender?._id || c.sender || c.user || c.userId || '');
                      const senderLabel = typeof c.senderName === 'string' ? c.senderName : (c.sender?.name || 'Staff');
                      const canModify = hasServerId && (isMasterAdmin || commentSenderId === String(myId) || senderLabel.toLowerCase() === String(myName || '').toLowerCase());
                      const commentTimeStr = c.createdAt ? new Date(c.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : '';

                      return (
                        <div key={commentId} style={{ padding: '0.5rem 0.75rem', borderRadius: '8px', background: '#f8fafc', border: '1px solid var(--border-light)' }}>
                          <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '2px', gap: '6px' }}>
                            <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexWrap: 'wrap' }}>
                              <span style={{ fontSize: '0.7rem', fontWeight: 700, color: '#2563eb' }}>{senderLabel}</span>
                              {commentTimeStr && (
                                <span style={{ fontSize: '0.65rem', color: '#94a3b8' }}>
                                  {commentTimeStr}{c.editedAt ? ' (edited)' : ''}
                                </span>
                              )}
                            </div>
                            {canModify && !isEditing && (
                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                <button
                                  type="button"
                                  onClick={() => {
                                    setEditingCommentId(commentId);
                                    setEditingCommentText(String(c.text || ''));
                                  }}
                                  style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', padding: '1px 3px' }}
                                  title="Edit comment"
                                >
                                  <Edit2 size={11} />
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleDeleteComment(commentId)}
                                  style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '1px 3px' }}
                                  title="Delete comment"
                                >
                                  <Trash2 size={11} />
                                </button>
                              </div>
                            )}
                          </div>
                          {isEditing ? (
                            <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', marginTop: '4px' }}>
                              <input
                                type="text"
                                value={editingCommentText}
                                onChange={(e) => setEditingCommentText(e.target.value)}
                                style={{ width: '100%', padding: '0.35rem 0.5rem', fontSize: '0.78rem', borderRadius: '4px', border: '1px solid var(--border-light)', background: '#fff', boxSizing: 'border-box' }}
                              />
                              <div style={{ display: 'flex', gap: '4px', justifyContent: 'flex-end' }}>
                                <button
                                  type="button"
                                  onClick={() => setEditingCommentId(null)}
                                  style={{ fontSize: '0.68rem', padding: '2px 6px', borderRadius: '4px', border: '1px solid #cbd5e1', background: '#fff', cursor: 'pointer' }}
                                >
                                  Cancel
                                </button>
                                <button
                                  type="button"
                                  onClick={() => handleEditComment(commentId, editingCommentText)}
                                  style={{ fontSize: '0.68rem', padding: '2px 8px', borderRadius: '4px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 700, cursor: 'pointer' }}
                                >
                                  Save
                                </button>
                              </div>
                            </div>
                          ) : (
                            <div style={{ fontSize: '0.78rem', color: 'var(--text-primary)', marginTop: '2px', wordBreak: 'break-word' }}>{String(c.text || '')}</div>
                          )}
                        </div>
                      );
                    })}
                    {(selectedTask.auditLogs || []).length > 0 && (
                      <div style={{ marginTop: '0.35rem', paddingTop: '0.35rem', borderTop: '1px dashed var(--border-light)', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                        <div style={{ fontSize: '0.68rem', fontWeight: 700, color: '#64748b', textTransform: 'uppercase' }}>Activity Log</div>
                        {(selectedTask.auditLogs || []).slice(-10).reverse().map((log, lIdx) => {
                          const changeSummary = log?.fieldChanged
                            ? `${log.fieldChanged}${log.oldValue || log.newValue ? `: ${log.oldValue ? `${log.oldValue}${log.newValue ? ' → ' : ''}` : ''}${log.newValue || ''}` : ''}`
                            : (log?.action || log?.details || 'Updated task');
                          return (
                            <div key={log?._id || `log_${lIdx}`} style={{ fontSize: '0.68rem', color: '#64748b', display: 'flex', justifyContent: 'space-between', gap: '6px' }}>
                              <span>• <strong>{log?.actorName || log?.userName || 'System'}</strong>: {changeSummary}</span>
                              {(log?.timestamp || log?.createdAt) && (
                                <span style={{ whiteSpace: 'nowrap', color: '#94a3b8' }}>
                                  {new Date(log.timestamp || log.createdAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })}
                                </span>
                              )}
                            </div>
                          );
                        })}
                      </div>
                    )}
                  </div>

                  <form onSubmit={handleAddComment} style={{ display: 'flex', gap: '0.4rem' }}>
                    <input
                      type="text"
                      className="task-full-input"
                      placeholder="Write a comment or mention @staff..."
                      value={newCommentText}
                      onChange={(e) => setNewCommentText(e.target.value)}
                      style={{ flex: 1, padding: '0.4rem', fontSize: '0.78rem', borderRadius: '6px', border: '1px solid var(--border-light)', minWidth: 0 }}
                    />
                    <button type="submit" className="btn-primary" style={{ padding: '0.4rem 0.8rem', fontSize: '0.75rem', whiteSpace: 'nowrap', flexShrink: 0 }}>Send</button>
                  </form>
                </div>

              </div>

              {/* RIGHT COLUMN: Sidebar Controls */}
              <div className="task-detail-sidebar-col" style={{ padding: '1.2rem', background: '#f8fafc', display: 'flex', flexDirection: 'column', gap: '1rem', overflowY: 'auto' }}>
                
                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Status</label>
                  <select
                    value={selectedTask.status}
                    onChange={(e) => handleStatusChange(selectedTask, e.target.value)}
                    style={{ width: '100%', padding: '0.45rem', fontSize: '0.78rem', fontWeight: 700, borderRadius: '6px', border: '1px solid var(--border-light)', background: '#ffffff', color: '#2563eb' }}
                  >
                    {KANBAN_COLUMNS.map((c) => (
                      <option key={c.id} value={c.id}>{c.label}</option>
                    ))}
                  </select>
                </div>

                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Priority</label>
                  <span style={{ fontSize: '0.75rem', fontWeight: 800, padding: '3px 8px', borderRadius: '4px', background: getPriorityBadge(selectedTask.priority).bg, color: getPriorityBadge(selectedTask.priority).color }}>
                    {String(selectedTask.priority || 'medium').toUpperCase()}
                  </span>
                </div>

                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Due Date</label>
                  <div style={{ fontSize: '0.78rem', fontWeight: 700, color: isTaskOverdue(selectedTask) ? '#dc2626' : 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                    <Calendar size={13} />
                    <span>{selectedTask.dueDate ? formatTaskDueDateDisplay(selectedTask.dueDate) : 'No deadline set'}</span>
                    {isTaskOverdue(selectedTask) && (
                      <span style={{ fontSize: '0.6rem', color: '#dc2626', background: '#fee2e2', padding: '1px 5px', borderRadius: '4px', fontWeight: 800 }}>
                        OVERDUE
                      </span>
                    )}
                  </div>
                </div>

                {/* References: Department, Lot No, Project, Client */}
                {(selectedTask.department || selectedTask.lotNo || selectedTask.lotNumber || selectedTask.projectRef || selectedTask.clientName) && (
                  <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid var(--border-light)', padding: '0.65rem 0.8rem', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                    <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#475569', textTransform: 'uppercase' }}>References &amp; Details</div>
                    {selectedTask.department && (
                      <div style={{ fontSize: '0.75rem', color: '#1e293b' }}>
                        <span style={{ color: '#64748b' }}>Department:</span> <strong>{selectedTask.department}</strong>
                      </div>
                    )}
                    {(selectedTask.lotNo || selectedTask.lotNumber) && (
                      <div style={{ fontSize: '0.75rem', color: '#059669', fontWeight: 800 }}>
                        <span>🏷️ Lot No:</span> <strong>#{selectedTask.lotNo || selectedTask.lotNumber}</strong>
                      </div>
                    )}
                    {selectedTask.projectRef && (
                      <div style={{ fontSize: '0.75rem', color: '#2563eb' }}>
                        <span style={{ color: '#64748b' }}>Project/JC:</span> <strong>{selectedTask.projectRef}</strong>
                      </div>
                    )}
                    {selectedTask.clientName && (
                      <div style={{ fontSize: '0.75rem', color: '#1e293b' }}>
                        <span style={{ color: '#64748b' }}>Client:</span> <strong>{selectedTask.clientName}</strong>
                      </div>
                    )}
                  </div>
                )}

                {/* ── TaskOPad Work Logs & Time Tracking ── */}
                <div style={{ background: '#ffffff', borderRadius: '8px', border: '1px solid var(--border-light)', padding: '0.8rem', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                    <div style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '4px' }}>
                      <Clock size={13} color="#2563eb" />
                      <span>Time Tracking</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => setShowLogWorkModal((prev) => !prev)}
                      style={{ background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb', padding: '2px 6px', borderRadius: '4px', fontSize: '0.68rem', fontWeight: 800, cursor: 'pointer' }}
                    >
                      {showLogWorkModal ? '✕ Close' : '+ Log Work'}
                    </button>
                  </div>

                  <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.72rem', fontWeight: 700 }}>
                    <span style={{ color: '#2563eb' }}>⏱️ {calculateTotalLoggedHours(selectedTask.timeLogs)}h Logged</span>
                    <span style={{ color: 'var(--text-muted)' }}>Est: {selectedTask.estimatedHours || 0}h</span>
                  </div>

                  {/* Stopwatch Button */}
                  {(() => {
                    const isRunning = (selectedTask.liveTimers || []).some(
                      (lt) => String(typeof lt.user === 'object' ? (lt.user._id || lt.user.id) : lt.user) === String(myId) && lt.isRunning
                    );
                    const runningTimer = (selectedTask.liveTimers || []).find(
                      (lt) => String(typeof lt.user === 'object' ? (lt.user._id || lt.user.id) : lt.user) === String(myId) && lt.isRunning
                    );

                    return isRunning ? (
                      <button
                        type="button"
                        onClick={(e) => handleStopTimer(selectedTask._id, e)}
                        style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', background: '#fee2e2', border: '1px solid #fca5a5', color: '#dc2626', fontSize: '0.72rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', cursor: 'pointer' }}
                      >
                        <Square size={12} fill="#dc2626" />
                        <span>Stop Timer ({formatElapsedTimer(runningTimer?.startTime)})</span>
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={(e) => handleStartTimer(selectedTask._id, e)}
                        style={{ width: '100%', padding: '0.4rem', borderRadius: '6px', background: '#eff6ff', border: '1px solid #bfdbfe', color: '#2563eb', fontSize: '0.72rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: '5px', cursor: 'pointer' }}
                      >
                        <Play size={12} fill="#2563eb" />
                        <span>Start Stopwatch</span>
                      </button>
                    );
                  })()}

                  {/* Manual Log Work Form */}
                  {showLogWorkModal && (
                    <form onSubmit={handleLogManualWork} style={{ background: '#f8fafc', border: '1px solid #bfdbfe', borderRadius: '6px', padding: '0.6rem', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                      <div style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                        <div style={{ flex: 1 }}>
                          <label style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block' }}>Hours</label>
                          <input
                            type="number"
                            step="0.1"
                            min="0.1"
                            placeholder="e.g. 1.5"
                            value={manualLogHours}
                            onChange={(e) => setManualLogHours(e.target.value)}
                            style={{ width: '100%', padding: '3px 6px', fontSize: '0.72rem', borderRadius: '4px', border: '1px solid var(--border-light)', boxSizing: 'border-box' }}
                            required
                          />
                        </div>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '3px', paddingTop: '12px' }}>
                          <input
                            type="checkbox"
                            id="drawerBillable"
                            checked={manualLogBillable}
                            onChange={(e) => setManualLogBillable(e.target.checked)}
                          />
                          <label htmlFor="drawerBillable" style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-primary)', cursor: 'pointer' }}>Billable</label>
                        </div>
                      </div>

                      <div>
                        <label style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block' }}>Notes</label>
                        <input
                          type="text"
                          placeholder="What did you work on?"
                          value={manualLogDesc}
                          onChange={(e) => setManualLogDesc(e.target.value)}
                          style={{ width: '100%', padding: '3px 6px', fontSize: '0.72rem', borderRadius: '4px', border: '1px solid var(--border-light)', boxSizing: 'border-box' }}
                        />
                      </div>

                      <button
                        type="submit"
                        disabled={loggingTime}
                        className="btn-primary"
                        style={{ padding: '0.35rem', fontSize: '0.72rem', fontWeight: 800 }}
                      >
                        {loggingTime ? 'Saving...' : 'Save Work Log'}
                      </button>
                    </form>
                  )}

                  {/* Recent Logs List */}
                  {(selectedTask.timeLogs || []).length > 0 && (
                    <div style={{ maxHeight: '110px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                      {(selectedTask.timeLogs || []).map((l, idx) => (
                        <div key={idx} style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '3px 6px', background: '#f8fafc', borderRadius: '4px', fontSize: '0.68rem' }}>
                          <span style={{ color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                            <strong>{l.userName || 'Staff'}</strong>: {l.description || 'Logged work'}
                          </span>
                          <span style={{ fontWeight: 800, color: '#2563eb', whiteSpace: 'nowrap', marginLeft: '6px' }}>{l.hours}h</span>
                        </div>
                      ))}
                    </div>
                  )}
                </div>

                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Assigned By</label>
                  <div style={{ fontSize: '0.8rem', fontWeight: 700, color: '#475569' }}>
                    {getAssignerName(selectedTask)}
                  </div>
                </div>

                <div>
                  <label style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-muted)', display: 'block', marginBottom: '3px' }}>Assigned To ({(selectedTask.assignees || []).length})</label>
                  
                  {/* Top Assigned Members Tag Row */}
                  {(selectedTask.assignees || []).length > 0 && (
                    <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', marginBottom: '6px' }}>
                      {(selectedTask.assignees || []).map((a, idx) => {
                        const aId = String(typeof a === 'object' ? (a._id || a.id) : a);
                        const matchedUser = allUsers.find((u) => String(u._id) === aId);
                        const aName = (typeof a === 'object' ? a.name : null) || matchedUser?.name || matchedUser?.username || 'Member';
                        return (
                          <span
                            key={idx}
                            style={{
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '4px',
                              background: '#eff6ff',
                              border: '1px solid #bfdbfe',
                              color: '#1d4ed8',
                              fontSize: '0.72rem',
                              fontWeight: 700,
                              padding: '2px 8px',
                              borderRadius: '12px'
                            }}
                          >
                            <span>👤 {aName}</span>
                            <button
                              type="button"
                              onClick={(e) => {
                                e.stopPropagation();
                                const currentIds = (selectedTask.assignees || []).map((cur) => String(typeof cur === 'object' ? (cur._id || cur.id) : cur));
                                const updated = currentIds.filter((id) => id !== aId);
                                handleUpdateAssignees(selectedTask, updated);
                              }}
                              style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: 0, display: 'flex', alignItems: 'center' }}
                              aria-label={`Unassign ${aName}`}
                              title={`Unassign ${aName}`}
                            >
                              <X size={11} />
                            </button>
                          </span>
                        );
                      })}
                    </div>
                  )}

                  <div className="task-assignee-list" style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '180px', overflowY: 'auto' }}>
                    {[...allUsers].sort((a, b) => {
                      const aAss = (selectedTask.assignees || []).some(
                        (cur) => String(typeof cur === 'object' ? (cur._id || cur.id) : cur) === String(a._id)
                      );
                      const bAss = (selectedTask.assignees || []).some(
                        (cur) => String(typeof cur === 'object' ? (cur._id || cur.id) : cur) === String(b._id)
                      );
                      return bAss - aAss;
                    }).map((u) => {
                      const isAssigned = (selectedTask.assignees || []).some(
                        (a) => String(typeof a === 'object' ? (a._id || a.id) : a) === String(u._id)
                      );
                      return (
                        <div
                          key={u._id}
                          onClick={() => {
                            const currentIds = (selectedTask.assignees || []).map((a) => String(typeof a === 'object' ? (a._id || a.id) : a));
                            const updated = isAssigned ? currentIds.filter((id) => id !== String(u._id)) : [...currentIds, String(u._id)];
                            handleUpdateAssignees(selectedTask, updated);
                          }}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            gap: '8px',
                            padding: '6px 8px',
                            borderRadius: '6px',
                            background: isAssigned ? '#eff6ff' : '#ffffff',
                            border: isAssigned ? '1px solid #bfdbfe' : '1px solid var(--border-light)',
                            cursor: 'pointer',
                            minHeight: '36px'
                          }}
                        >
                          <input
                            type="checkbox"
                            checked={isAssigned}
                            onChange={() => {}}
                            aria-label={`Assign to ${u.name || u.username}`}
                            title={`Assign to ${u.name || u.username}`}
                          />
                          <span style={{ fontSize: '0.78rem', fontWeight: isAssigned ? 700 : 500, color: isAssigned ? '#2563eb' : 'var(--text-primary)' }}>
                            {u.name || u.username}
                          </span>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>

            </div>

          </div>
        </div>
      )}

      {statusUndoToast && (
        <div
          role="status"
          style={{
            position: 'fixed',
            bottom: '20px',
            left: '50%',
            transform: 'translateX(-50%)',
            zIndex: 10050,
            background: '#0f172a',
            color: '#f8fafc',
            border: '1px solid rgba(56, 189, 248, 0.45)',
            borderRadius: '10px',
            padding: '10px 14px',
            display: 'flex',
            alignItems: 'center',
            gap: '12px',
            boxShadow: '0 12px 30px rgba(0,0,0,0.35)',
            fontSize: '0.82rem',
            maxWidth: '92vw'
          }}
        >
          <span>
            Moved <strong>{statusUndoToast.title}</strong> to <strong>{statusUndoToast.newStatus}</strong>
          </span>
          <button
            type="button"
            onClick={() => {
              const target = statusUndoToast;
              setStatusUndoToast(null);
              if (statusUndoTimerRef.current) clearTimeout(statusUndoTimerRef.current);
              handleStatusChange(target.task, target.prevStatus, { isUndo: true });
            }}
            style={{
              background: '#2563eb',
              color: '#ffffff',
              border: 'none',
              borderRadius: '6px',
              padding: '4px 10px',
              fontWeight: 700,
              cursor: 'pointer',
              fontSize: '0.78rem'
            }}
          >
            Undo
          </button>
          <button
            type="button"
            onClick={() => setStatusUndoToast(null)}
            aria-label="Dismiss status toast"
            style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px', display: 'flex' }}
          >
            <X size={14} />
          </button>
        </div>
      )}

    </div>
  );
}
