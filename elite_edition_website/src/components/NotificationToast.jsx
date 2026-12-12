import React, { useState, useEffect, useMemo, useRef, useCallback } from 'react';
import { CheckCircle2, AlertTriangle, XCircle, Info, X, Bell, Trash2, CheckCheck, BellRing, ExternalLink } from 'lucide-react';
import { webPushClient } from '../services/webPushClient';
import { soundEffects } from '../services/soundEffects';
import { api } from '../services/api';

let _globalRefreshTimer = null;
let _queuedRefreshDetail = null;

export const triggerGlobalDataRefresh = (detail = 'all') => {
  const normalized = typeof detail === 'string'
    ? { source: detail, timestamp: Date.now() }
    : { ...(detail || {}), timestamp: Date.now() };

  // Coalesce burst Socket.io / UI triggers into a single dispatch per 450ms
  // so 10 concurrent events don't fire 10 parallel re-fetch storms per user.
  if (normalized.immediate) {
    if (_globalRefreshTimer) {
      clearTimeout(_globalRefreshTimer);
      _globalRefreshTimer = null;
      _queuedRefreshDetail = null;
    }
    window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: normalized }));
    return;
  }

  if (!_queuedRefreshDetail) {
    _queuedRefreshDetail = {
      ...normalized,
      sources: normalized.source ? [normalized.source] : [],
    };
  } else {
    const prevSource = _queuedRefreshDetail.source || _queuedRefreshDetail.entity;
    const nextSource = normalized.source || normalized.entity;
    const mergedSources = new Set(_queuedRefreshDetail.sources || (prevSource ? [prevSource] : []));
    if (nextSource) mergedSources.add(nextSource);
    _queuedRefreshDetail.sources = Array.from(mergedSources);
    if (prevSource === 'all' || nextSource === 'all') {
      _queuedRefreshDetail.source = 'all';
      delete _queuedRefreshDetail.entity;
    } else if (prevSource && nextSource && prevSource !== nextSource) {
      _queuedRefreshDetail.source = 'multi';
    }
    _queuedRefreshDetail.timestamp = normalized.timestamp;
  }

  if (_globalRefreshTimer) return;
  _globalRefreshTimer = setTimeout(() => {
    const payload = _queuedRefreshDetail || { source: 'all', timestamp: Date.now() };
    _globalRefreshTimer = null;
    _queuedRefreshDetail = null;
    window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: payload }));
  }, 450);
};

export const getNotificationHistory = () => {
  try {
    const raw = localStorage.getItem('elite_notification_history');
    return raw ? JSON.parse(raw) : [];
  } catch (e) {
    return [];
  }
};

export const saveNotificationHistory = (history) => {
  try {
    localStorage.setItem('elite_notification_history', JSON.stringify(history.slice(0, 100))); // Keep max 100 history items
    window.dispatchEvent(new CustomEvent('elite-notification-history-update'));
  } catch (e) {
    console.warn('Failed to save notification history', e);
  }
};

// ── Audio Chime Synthesizer & Subtle Haptic Feedback ──
const playNotificationSound = (type = 'info', title = '', message = '') => {
  try {
    const combined = `${title} ${message}`.toLowerCase();
    if (type === 'warning' || type === 'error' || type === 'danger') {
      soundEffects.playWarning();
    } else if (/payment|invoice|voucher|paid|receipt/i.test(combined)) {
      soundEffects.playPaymentSuccess();
    } else if (/completed|done|finished|delivered/i.test(combined)) {
      soundEffects.playMilestone();
    } else if (/deleted|removed/i.test(combined)) {
      soundEffects.playDelete();
    } else if (/message|chat|mentioned|replied/i.test(combined)) {
      soundEffects.playChatReceive();
    } else if (type === 'success') {
      soundEffects.playSuccess();
    } else {
      soundEffects.playClick();
    }
  } catch (e) {
    // Audio Context un-muted on user interaction
  }
};

// ── Tab Title Flasher (Bounces browser tab title when on another tab/window) ──
let titleFlashTimer = null;
let originalDocumentTitle = (typeof document !== 'undefined' && document.title) ? document.title : 'Elite Edition';

const flashBrowserTabTitle = (text) => {
  if (document.hidden) {
    if (titleFlashTimer) clearInterval(titleFlashTimer);
    let step = 0;
    titleFlashTimer = setInterval(() => {
      document.title = (step % 2 === 0) ? `🔔 ${text}` : `⚡ ${originalDocumentTitle}`;
      step++;
    }, 1000);

    const onFocus = () => {
      clearInterval(titleFlashTimer);
      document.title = originalDocumentTitle;
      window.removeEventListener('focus', onFocus);
    };
    window.addEventListener('focus', onFocus);
  }
};

export const clearRoomNotifications = (roomId) => {
  if (!roomId) return;
  const target = String(roomId);
  const history = getNotificationHistory();
  const filtered = history.filter((h) => String(h?.meta?.roomId || '') !== target);
  if (filtered.length !== history.length) {
    saveNotificationHistory(filtered);
  }
};

export const triggerPushNotification = (title, message, type = 'info', actionTab = null, meta = null) => {
  const item = {
    id: Date.now() + Math.random().toString(36).substring(2, 7),
    title,
    message: message || '',
    type,
    actionTab,
    ...(meta && typeof meta === 'object' ? { meta } : {}),
    timestamp: new Date().toISOString(),
    read: false,
  };

  // 1. Save to persistent notification history
  const history = getNotificationHistory();
  saveNotificationHistory([item, ...history]);

  // 2. Play context-aware audio sound alert (HTTP & HTTPS supported)
  playNotificationSound(type, title, message);

  // 3. Flash browser tab title if window/tab is in background
  flashBrowserTabTitle(title);

  // 4. Dispatch custom event for floating toast
  const event = new CustomEvent('elite-toast', { detail: item });
  window.dispatchEvent(event);

  // 5. Trigger native OS/Browser push notification (if HTTPS and permission granted)
  if ('Notification' in window && Notification.permission === 'granted') {
    try {
      new Notification(title, {
        body: message || '',
        icon: '/pwa-192x192.png',
        badge: '/pwa-192x192.png',
        tag: 'elite-notification-' + item.id,
      });
    } catch (e) {
      console.warn('Native notification failed:', e);
    }
  }
};

const showNonBlockingToast = (title, message, type = 'warning') => {
  try {
    window.dispatchEvent(new CustomEvent('elite-toast', {
      detail: {
        id: Date.now() + Math.random().toString(36).substring(2, 7),
        title,
        message,
        type,
        timestamp: new Date().toISOString(),
      }
    }));
  } catch (e) {
    // ignore
  }
};

export const requestNotificationPermission = async () => {
  // 1. Strict iOS Standalone Guard: Apple Safari only supports Push API inside standalone Home Screen PWAs
  if (webPushClient.isIOS() && !webPushClient.isStandalone()) {
    showNonBlockingToast(
      'Home Screen Required on iOS',
      'Tap Share -> Add to Home Screen, then open Elite Edition from your Home Screen to enable push notifications.',
      'warning'
    );
    return 'ios_not_standalone';
  }

  if (!('Notification' in window)) {
    showNonBlockingToast('Unsupported Browser', 'This browser does not support desktop/mobile push notifications.', 'warning');
    return 'unsupported';
  }

  try {
    const res = await webPushClient.subscribeToPush();
    if (res.success) {
      window.dispatchEvent(new CustomEvent('elite-permission-change', { detail: 'granted' }));
      triggerPushNotification('Push Notifications Enabled!', 'You will now receive real-time alerts for Chat, Tasks, and Operations even when closed.', 'success');
      return 'granted';
    } else {
      if (res.error === 'IOS_NOT_STANDALONE') {
        showNonBlockingToast('Home Screen Required', res.message || 'Add this app to Home Screen to enable notifications.', 'warning');
        return 'ios_not_standalone';
      }
      if (Notification.permission === 'denied') {
        window.dispatchEvent(new CustomEvent('elite-permission-change', { detail: 'denied' }));
        showNonBlockingToast(
          'Notifications Blocked',
          'Allow notifications in your browser site settings, then click Refresh or Enable Push.',
          'warning'
        );
        return 'denied';
      }
      return Notification.permission;
    }
  } catch (e) {
    console.error('Failed to request notification permission:', e);
    const curr = Notification.permission;
    window.dispatchEvent(new CustomEvent('elite-permission-change', { detail: curr }));
    return curr;
  }
};

export default function NotificationToastContainer({ toasts, setToasts }) {
  useEffect(() => {
    const handleToastEvent = (e) => {
      const toastDetail = e.detail;
      setToasts(prev => [toastDetail, ...prev.slice(0, 4)]);

      setTimeout(() => {
        setToasts(prev => prev.filter(t => t.id !== toastDetail.id));
      }, 5000);
    };

    window.addEventListener('elite-toast', handleToastEvent);
    return () => window.removeEventListener('elite-toast', handleToastEvent);
  }, [setToasts]);

  if (!toasts || !toasts.length) return null;

  return (
    <div style={styles.container}>
      {toasts.map(toast => {
        const isError = toast.type === 'error' || toast.type === 'danger';
        const isWarning = toast.type === 'warning';
        const isSuccess = toast.type === 'success';

        const getIcon = () => {
          if (isError) return <XCircle size={18} color="#ef4444" />;
          if (isWarning) return <AlertTriangle size={18} color="#f59e0b" />;
          if (isSuccess) return <CheckCircle2 size={18} color="#10b981" />;
          return <Info size={18} color="#2563eb" />;
        };

        const borderColor = isError
          ? '#ef4444'
          : isWarning
          ? '#f59e0b'
          : isSuccess
          ? '#10b981'
          : '#2563eb';

        return (
          <div
            key={toast.id}
            className="liquid-glass-toast-card"
            onTouchStart={(e) => {
              e.currentTarget.dataset.swipeStartX = String(e.touches[0]?.clientX || 0);
            }}
            onTouchEnd={(e) => {
              const startX = Number(e.currentTarget.dataset.swipeStartX || 0);
              const endX = e.changedTouches[0]?.clientX || 0;
              if (endX - startX > 55) {
                setToasts(prev => prev.filter(t => t.id !== toast.id));
              }
            }}
            onClick={() => {
              if (toast.actionTab || toast.meta?.roomId) {
                const tab = toast.actionTab || 'communication';
                window.dispatchEvent(new CustomEvent('elite-navigate-tab', { detail: { tab } }));
                if (toast.meta?.roomId) {
                  const jumpDetail = {
                    roomId: String(toast.meta.roomId),
                    messageId: toast.meta.messageId ? String(toast.meta.messageId) : null,
                  };
                  window.__elitePendingChatJump = jumpDetail;
                  window.dispatchEvent(new CustomEvent('elite-open-chat-room', { detail: jumpDetail }));
                }
                setToasts(prev => prev.filter(t => t.id !== toast.id));
              }
            }}
            style={{
              ...styles.toastCard,
              borderLeft: `4px solid ${borderColor}`,
              cursor: (toast.actionTab || toast.meta?.roomId) ? 'pointer' : 'default',
              position: 'relative',
              overflow: 'hidden',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
              <div style={{ marginTop: '2px', flexShrink: 0 }}>{getIcon()}</div>
              <div style={{ flex: 1, minWidth: 0 }}>
                <div style={styles.title}>{toast.title}</div>
                {toast.message && <div style={styles.message}>{toast.message}</div>}
              </div>
              <button
                onClick={(e) => {
                  e.stopPropagation();
                  setToasts(prev => prev.filter(t => t.id !== toast.id));
                }}
                style={styles.closeBtn}
                title="Dismiss"
              >
                <X size={14} />
              </button>
            </div>
            <div
              className="liquid-toast-countdown"
              style={{ background: borderColor }}
            />
          </div>
        );
      })}
    </div>
  );
}

// ── Notification History Drawer / Modal ──────────────────────────────────────
export function NotificationHistoryDrawer({ isOpen, onClose, onSelectTab, chatUnreadCount = 0 }) {
  const [history, setHistory] = useState(getNotificationHistory());
  const [unreadChatRooms, setUnreadChatRooms] = useState([]);
  const [dismissedChatKeys, setDismissedChatKeys] = useState(() => {
    try {
      const raw = sessionStorage.getItem('elite_dismissed_chat_notifs');
      return raw ? JSON.parse(raw) : {};
    } catch {
      return {};
    }
  });
  const [permStatus, setPermStatus] = useState(() => ('Notification' in window ? Notification.permission : 'unsupported'));
  const [selectedNotifIds, setSelectedNotifIds] = useState([]);
  const [filterTab, setFilterTab] = useState('all'); // 'all' | 'unread' | 'alerts'

  const refreshHistory = () => setHistory(getNotificationHistory());

  const refreshUnreadChats = useCallback(async () => {
    try {
      const res = await api.getCommunicationGroups();
      const list = res?.data || (Array.isArray(res) ? res : []);
      const unread = list.filter((g) => (Number(g.unreadCount) || 0) > 0);
      setUnreadChatRooms(unread);
      const total = unread.reduce((acc, g) => acc + (Number(g.unreadCount) || 0), 0);
      window.dispatchEvent(new CustomEvent('chat-unread-count-change', { detail: { count: total } }));
    } catch (e) {
      // ignore if unauthenticated or offline
    }
  }, []);

  useEffect(() => {
    if (isOpen) {
      refreshHistory();
      refreshUnreadChats();
    }
    const handleUpdate = () => refreshHistory();
    window.addEventListener('elite-notification-history-update', handleUpdate);
    window.addEventListener('storage', handleUpdate);

    const handleKeyDown = (e) => {
      if (isOpen && e.key === 'Escape' && onClose) {
        onClose();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    
    const updatePerm = () => {
      if ('Notification' in window) {
        setPermStatus(Notification.permission);
      }
    };
    updatePerm();

    window.addEventListener('focus', updatePerm);
    window.addEventListener('elite-permission-change', updatePerm);

    if (navigator.permissions && navigator.permissions.query) {
      navigator.permissions.query({ name: 'notifications' }).then((status) => {
        status.onchange = () => {
          updatePerm();
        };
      }).catch(() => {});
    }

    return () => {
      window.removeEventListener('elite-notification-history-update', handleUpdate);
      window.removeEventListener('storage', handleUpdate);
      window.removeEventListener('keydown', handleKeyDown);
      window.removeEventListener('focus', updatePerm);
      window.removeEventListener('elite-permission-change', updatePerm);
    };
  }, [isOpen, onClose, refreshUnreadChats]);

  const syncedChatItems = useMemo(() => {
    return unreadChatRooms
      .map((room) => {
        const roomId = String(room._id);
        const snapKey = `${room.unreadCount}_${room.lastMessage?._id || room.updatedAt || ''}`;
        if (dismissedChatKeys[roomId] === snapKey) return null;
        // Skip if local history already has an unread entry for this room with recent timestamp
        const hasLocalUnread = history.some((h) => !h.read && String(h?.meta?.roomId || '') === roomId);
        if (hasLocalUnread) return null;
        const preview = room.lastMessage?.content
          ? (room.lastMessage.isDeleted ? 'Message deleted' : room.lastMessage.content)
          : `${room.unreadCount} unread message${room.unreadCount !== 1 ? 's' : ''}`;
        return {
          id: `chat_unread_${roomId}`,
          title: `💬 ${room.name || 'Chat Conversation'} (${room.unreadCount} unread)`,
          message: preview,
          type: 'info',
          actionTab: 'communication',
          timestamp: room.lastMessage?.createdAt || room.updatedAt || new Date().toISOString(),
          read: false,
          meta: {
            roomId,
            messageId: room.lastMessage?._id || null,
            isSyncedChatRoom: true,
            snapKey,
            unreadCount: room.unreadCount,
          },
        };
      })
      .filter(Boolean);
  }, [unreadChatRooms, history, dismissedChatKeys]);

  const combinedHistory = useMemo(() => {
    return [...syncedChatItems, ...history];
  }, [syncedChatItems, history]);

  const historyUnreadCount = history.filter(h => !h.read).length;
  const unreadCount = historyUnreadCount + syncedChatItems.length;
  const alertCount = combinedHistory.filter(h => h.type === 'danger' || h.type === 'warning' || (h.title && (h.title.toLowerCase().includes('alert') || h.title.toLowerCase().includes('error')))).length;

  // Smart deduplication & grouping of identical notifications
  const groupedNotifications = useMemo(() => {
    if (!isOpen) return [];
    let list = combinedHistory;
    if (filterTab === 'unread') {
      list = list.filter(h => !h.read);
    } else if (filterTab === 'alerts') {
      list = list.filter(h => h.type === 'danger' || h.type === 'warning' || (h.title && (h.title.toLowerCase().includes('alert') || h.title.toLowerCase().includes('error'))));
    }

    const groups = [];
    const map = new Map();

    list.forEach(item => {
      const key = `${(item.title || '').trim()}|||${(item.message || '').trim()}`;
      if (map.has(key)) {
        const existing = map.get(key);
        existing.count += 1;
        existing.ids.push(item.id);
        if (!item.read) existing.hasUnread = true;
        if (new Date(item.timestamp).getTime() > new Date(existing.timestamp).getTime()) {
          existing.timestamp = item.timestamp;
          if (item.meta) existing.meta = item.meta;
        }
      } else {
        const entry = {
          ...item,
          count: item?.meta?.unreadCount > 1 ? item.meta.unreadCount : 1,
          ids: [item.id],
          hasUnread: !item.read
        };
        map.set(key, entry);
        groups.push(entry);
      }
    });

    return groups;
  }, [combinedHistory, filterTab, isOpen]);

  const visibleNotifIds = useMemo(() => {
    return groupedNotifications.flatMap(g => g.ids || []).filter(id => !String(id).startsWith('chat_unread_'));
  }, [groupedNotifications]);

  const visibleSelectedIds = useMemo(() => {
    const visibleSet = new Set(visibleNotifIds);
    return selectedNotifIds.filter(id => visibleSet.has(id));
  }, [selectedNotifIds, visibleNotifIds]);

  useEffect(() => {
    setSelectedNotifIds([]);
  }, [filterTab, isOpen]);

  const toggleSelectGroup = (itemIds, e) => {
    if (e) e.stopPropagation();
    const allSelected = itemIds.every(id => selectedNotifIds.includes(id));
    if (allSelected) {
      setSelectedNotifIds(prev => prev.filter(x => !itemIds.includes(x)));
    } else {
      setSelectedNotifIds(prev => Array.from(new Set([...prev, ...itemIds])));
    }
  };

  const handleSelectAllNotifs = () => {
    if (visibleNotifIds.length === 0) {
      setSelectedNotifIds([]);
      return;
    }
    const allVisibleSelected = visibleNotifIds.every(id => selectedNotifIds.includes(id));
    if (allVisibleSelected) {
      setSelectedNotifIds([]);
    } else {
      setSelectedNotifIds([...visibleNotifIds]);
    }
  };

  const markSelectedRead = () => {
    if (visibleSelectedIds.length === 0) return;
    const updated = history.map(h => visibleSelectedIds.includes(h.id) ? { ...h, read: true } : h);
    saveNotificationHistory(updated);
    setHistory(updated);
    setSelectedNotifIds([]);
  };

  const deleteSelectedNotifs = () => {
    if (visibleSelectedIds.length === 0) return;
    const updated = history.filter(h => !visibleSelectedIds.includes(h.id));
    saveNotificationHistory(updated);
    setHistory(updated);
    setSelectedNotifIds([]);
  };

  const markAllAsRead = async () => {
    const updated = history.map(h => ({ ...h, read: true }));
    saveNotificationHistory(updated);
    setHistory(updated);
    if (unreadChatRooms.length > 0) {
      try {
        await Promise.allSettled(unreadChatRooms.map(r => api.toggleMarkChatUnread(r._id, false)));
        setUnreadChatRooms([]);
        window.dispatchEvent(new CustomEvent('chat-unread-count-change', { detail: { count: 0 } }));
        window.dispatchEvent(new CustomEvent('elite-chat-rooms-refresh'));
      } catch (e) {
        // ignore
      }
    }
  };

  const clearHistory = () => {
    saveNotificationHistory([]);
    setHistory([]);
    setSelectedNotifIds([]);
    if (unreadChatRooms.length > 0) {
      const nextDismissed = { ...dismissedChatKeys };
      unreadChatRooms.forEach((r) => {
        nextDismissed[String(r._id)] = `${r.unreadCount}_${r.lastMessage?._id || r.updatedAt || ''}`;
      });
      setDismissedChatKeys(nextDismissed);
      try {
        sessionStorage.setItem('elite_dismissed_chat_notifs', JSON.stringify(nextDismissed));
      } catch {}
    }
  };

  const markGroupRead = (itemIds) => {
    const updated = history.map(h => itemIds.includes(h.id) ? { ...h, read: true } : h);
    saveNotificationHistory(updated);
    setHistory(updated);
  };

  const removeGroupFromHistory = (itemIds) => {
    const updated = history.filter(h => !itemIds.includes(h.id));
    saveNotificationHistory(updated);
    setHistory(updated);
    setSelectedNotifIds(prev => prev.filter(id => !itemIds.includes(id)));
  };

  const handleEnablePush = async () => {
    const res = await requestNotificationPermission();
    setPermStatus(res);
  };

  const formatTime = (isoStr) => {
    if (!isoStr) return '';
    try {
      const dt = new Date(isoStr);
      const diffMs = Date.now() - dt.getTime();
      const diffMins = Math.floor(diffMs / 60000);
      if (diffMins < 1) return 'Just now';
      if (diffMins < 60) return `${diffMins}m ago`;
      const diffHrs = Math.floor(diffMins / 60);
      if (diffHrs < 24) return `${diffHrs}h ago`;
      return dt.toLocaleDateString('en-IN', { day: 'numeric', month: 'short' });
    } catch (e) {
      return '';
    }
  };

  if (!isOpen) return null;

  const resolveNotificationTargetTab = (item) => {
    const text = `${item?.title || ''} ${item?.message || ''}`;
    if (/Voucher #|Expense Voucher|-EXP-/i.test(text)) return 'expense_dashboard';
    if (/Job #|JC-|Job Card/i.test(text)) return 'jobcards_list';
    if (/Invoice #|EDP\/\d+/i.test(text)) return 'exedp_invoices';
    if (/OVERDUE TASK|Task/i.test(text)) return 'task_management';
    return item?.actionTab || null;
  };

  return (
    <div
      onClick={onClose}
      style={{ position: 'fixed', top: 0, left: 0, right: 0, bottom: 0, background: 'rgba(0,0,0,0.55)', backdropFilter: 'blur(8px)', zIndex: 1000001, display: 'flex', justifyContent: 'flex-end' }}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{ width: '440px', maxWidth: '100vw', height: '100%', background: 'var(--bg-card, #161b26)', borderLeft: '1px solid var(--border-light)', display: 'flex', flexDirection: 'column', boxShadow: '-12px 0 45px rgba(0,0,0,0.6)', animation: 'slideInRight 0.25s cubic-bezier(0.16, 1, 0.3, 1)' }}
      >
        
        {/* Drawer Header */}
        <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-light)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', background: 'rgba(255,255,255,0.02)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div style={{ width: 34, height: 34, borderRadius: 8, background: 'rgba(56,189,248,0.12)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
              <BellRing size={18} color="var(--primary)" />
            </div>
            <div>
              <h3 style={{ fontSize: '1.05rem', fontWeight: 800, margin: 0, color: 'var(--text-primary)' }}>Notification Center</h3>
              <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)' }}>{unreadCount} unread notification{unreadCount !== 1 ? 's' : ''}</span>
            </div>
          </div>
          <button onClick={onClose} style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '0.35rem', borderRadius: '6px' }}>
            <X size={18} />
          </button>
        </div>

        {/* Category Filter Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid var(--border-light)', background: 'rgba(0,0,0,0.1)' }}>
          <button
            onClick={() => setFilterTab('all')}
            style={{
              flex: 1,
              padding: '0.6rem 0.5rem',
              fontSize: '0.75rem',
              fontWeight: filterTab === 'all' ? 800 : 600,
              color: filterTab === 'all' ? 'var(--primary)' : 'var(--text-muted)',
              borderBottom: filterTab === 'all' ? '2px solid var(--primary)' : '2px solid transparent',
              background: 'none',
              border: 'none',
              borderBottomWidth: 2,
              borderBottomStyle: 'solid',
              borderBottomColor: filterTab === 'all' ? 'var(--primary)' : 'transparent',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4
            }}
          >
            All <span style={{ padding: '1px 6px', borderRadius: 10, fontSize: '0.65rem', background: filterTab === 'all' ? 'rgba(56,189,248,0.2)' : 'rgba(255,255,255,0.06)' }}>{combinedHistory.length}</span>
          </button>

          <button
            onClick={() => setFilterTab('unread')}
            style={{
              flex: 1,
              padding: '0.6rem 0.5rem',
              fontSize: '0.75rem',
              fontWeight: filterTab === 'unread' ? 800 : 600,
              color: filterTab === 'unread' ? 'var(--primary)' : 'var(--text-muted)',
              border: 'none',
              borderBottomWidth: 2,
              borderBottomStyle: 'solid',
              borderBottomColor: filterTab === 'unread' ? 'var(--primary)' : 'transparent',
              background: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4
            }}
          >
            Unread <span style={{ padding: '1px 6px', borderRadius: 10, fontSize: '0.65rem', background: unreadCount > 0 ? '#38bdf8' : 'rgba(255,255,255,0.06)', color: unreadCount > 0 ? '#0f172a' : 'inherit', fontWeight: 800 }}>{unreadCount}</span>
          </button>

          <button
            onClick={() => setFilterTab('alerts')}
            style={{
              flex: 1,
              padding: '0.6rem 0.5rem',
              fontSize: '0.75rem',
              fontWeight: filterTab === 'alerts' ? 800 : 600,
              color: filterTab === 'alerts' ? '#ef4444' : 'var(--text-muted)',
              border: 'none',
              borderBottomWidth: 2,
              borderBottomStyle: 'solid',
              borderBottomColor: filterTab === 'alerts' ? '#ef4444' : 'transparent',
              background: 'none',
              cursor: 'pointer',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              gap: 4
            }}
          >
            Alerts <span style={{ padding: '1px 6px', borderRadius: 10, fontSize: '0.65rem', background: alertCount > 0 ? 'rgba(239,68,68,0.2)' : 'rgba(255,255,255,0.06)', color: alertCount > 0 ? '#ef4444' : 'inherit' }}>{alertCount}</span>
          </button>
        </div>

        {/* Browser Push Permission / HTTP Notice Banner */}
        {window.location.protocol !== 'https:' && window.location.hostname !== 'localhost' && window.location.hostname !== '127.0.0.1' ? (
          <div style={{ padding: '0.75rem 1.25rem', background: 'rgba(245,158,11,0.12)', borderBottom: '1px solid rgba(245,158,11,0.25)', display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
            <Info size={18} color="#fbbf24" style={{ flexShrink: 0 }} />
            <div style={{ fontSize: '0.73rem', color: '#fbbf24', lineHeight: 1.3 }}>
              <strong>HTTP Mode Active:</strong> Audio Chimes 🎵, Browser Tab Flashing 🔔 & In-App Toasts work 100%! <em>(OS desktop popups require HTTPS/SSL)</em>.
            </div>
          </div>
        ) : permStatus !== 'granted' ? (
          <div style={{ padding: '0.75rem 1.25rem', background: 'rgba(56,189,248,0.12)', borderBottom: '1px solid rgba(56,189,248,0.25)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '0.75rem' }}>
            <div style={{ fontSize: '0.75rem', color: 'var(--primary)' }}>
              Enable OS Desktop Notifications for real-time alerts.
            </div>
            <button onClick={handleEnablePush} className="btn-primary" style={{ padding: '0.25rem 0.65rem', fontSize: '0.72rem', flexShrink: 0 }}>
              Enable Push
            </button>
          </div>
        ) : null}

        {/* Toolbar & Multi-Select Action Bar */}
        <div style={{ padding: '0.65rem 1.25rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: visibleSelectedIds.length > 0 ? 'rgba(56,189,248,0.1)' : 'rgba(0,0,0,0.1)', flexWrap: 'wrap', gap: '0.5rem' }}>
          {visibleNotifIds.length > 0 && (
            <label style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.74rem', color: 'var(--text-muted)', cursor: 'pointer', fontWeight: 600 }}>
              <input
                type="checkbox"
                checked={visibleNotifIds.length > 0 && visibleNotifIds.every(id => selectedNotifIds.includes(id))}
                onChange={handleSelectAllNotifs}
                style={{ cursor: 'pointer', width: '15px', height: '15px', accentColor: 'var(--primary)' }}
              />
              <span>Select All</span>
            </label>
          )}

          {visibleSelectedIds.length > 0 ? (
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                onClick={markSelectedRead}
                style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.75rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontWeight: 700 }}
              >
                <CheckCheck size={14} /> Read ({visibleSelectedIds.length})
              </button>
              <button
                onClick={deleteSelectedNotifs}
                style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.75rem', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem', fontWeight: 700 }}
              >
                <Trash2 size={14} /> Delete ({visibleSelectedIds.length})
              </button>
            </div>
          ) : (
            <div style={{ display: 'flex', alignItems: 'center', gap: '1rem', marginLeft: 'auto' }}>
              <button onClick={markAllAsRead} disabled={unreadCount === 0 && unreadChatRooms.length === 0} style={{ background: 'rgba(56,189,248,0.1)', border: '1px solid rgba(56,189,248,0.25)', borderRadius: '6px', padding: '4px 10px', color: (unreadCount > 0 || unreadChatRooms.length > 0) ? 'var(--primary)' : 'var(--text-muted)', fontSize: '0.75rem', cursor: (unreadCount > 0 || unreadChatRooms.length > 0) ? 'pointer' : 'default', display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                <CheckCheck size={14} /> Mark all read
              </button>
              <button onClick={clearHistory} disabled={combinedHistory.length === 0} style={{ background: 'none', border: '1px solid rgba(239,68,68,0.25)', borderRadius: '6px', padding: '4px 10px', color: combinedHistory.length > 0 ? 'var(--danger)' : 'var(--text-muted)', fontSize: '0.75rem', cursor: combinedHistory.length > 0 ? 'pointer' : 'default', display: 'flex', alignItems: 'center', gap: '0.35rem', fontWeight: 600 }}>
                <Trash2 size={14} /> Clear all
              </button>
            </div>
          )}
        </div>

        {/* Grouped Notification List */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '0.75rem' }}>
          {groupedNotifications.length === 0 ? (
            <div style={{ padding: '4rem 1rem', textAlign: 'center', color: 'var(--text-muted)' }}>
              <Bell size={36} style={{ opacity: 0.3, marginBottom: '0.75rem' }} />
              <p style={{ margin: 0, fontSize: '0.88rem' }}>No notifications found.</p>
              <span style={{ fontSize: '0.75rem', opacity: 0.7 }}>Notifications for chat messages, tasks, and system events will appear here.</span>
            </div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
              {groupedNotifications.map(item => {
                const getIcon = () => {
                  switch (item.type) {
                    case 'success': return <CheckCircle2 size={16} color="var(--success)" />;
                    case 'warning': return <AlertTriangle size={16} color="var(--warning)" />;
                    case 'danger': return <XCircle size={16} color="var(--danger)" />;
                    default: return <Info size={16} color="var(--primary)" />;
                  }
                };

                const isGroupSelected = item.ids.every(id => selectedNotifIds.includes(id));
                const targetTab = resolveNotificationTargetTab(item);

                return (
                  <div
                    key={item.id}
                    onClick={() => {
                      removeGroupFromHistory(item.ids);
                      const resolvedTab = targetTab || (item?.meta?.roomId ? 'communication' : null);
                      if (resolvedTab && onSelectTab) {
                        onSelectTab(resolvedTab);
                      }
                      if (item?.meta?.roomId) {
                        clearRoomNotifications(item.meta.roomId);
                        const jumpDetail = {
                          roomId: String(item.meta.roomId),
                          messageId: item.meta.messageId ? String(item.meta.messageId) : null,
                        };
                        window.__elitePendingChatJump = jumpDetail;
                        window.dispatchEvent(new CustomEvent('elite-open-chat-room', { detail: jumpDetail }));
                        setTimeout(() => {
                          window.dispatchEvent(new CustomEvent('elite-open-chat-room', { detail: jumpDetail }));
                        }, 120);
                      }
                      if (resolvedTab) {
                        onClose();
                      }
                    }}
                    style={{
                      padding: '0.85rem 1rem',
                      borderRadius: '10px',
                      background: isGroupSelected ? 'rgba(56, 189, 248, 0.15)' : !item.hasUnread ? 'rgba(255,255,255,0.02)' : 'rgba(56,189,248,0.08)',
                      border: isGroupSelected ? '1px solid var(--primary)' : !item.hasUnread ? '1px solid rgba(255,255,255,0.05)' : '1px solid rgba(56,189,248,0.25)',
                      cursor: targetTab ? 'pointer' : 'default',
                      transition: 'all 0.15s ease',
                      position: 'relative'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'flex-start', gap: '0.65rem' }}>
                      <input
                        type="checkbox"
                        checked={isGroupSelected}
                        onChange={(e) => toggleSelectGroup(item.ids, e)}
                        onClick={(e) => e.stopPropagation()}
                        style={{ cursor: 'pointer', width: '15px', height: '15px', accentColor: 'var(--primary)', marginTop: '2px', flexShrink: 0 }}
                        title="Select notification"
                      />
                      <div style={{ marginTop: '2px', flexShrink: 0 }}>{getIcon()}</div>
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.2rem', gap: 6, flexWrap: 'wrap' }}>
                          <div style={{ display: 'flex', alignItems: 'center', gap: 6 }}>
                            <span style={{ fontSize: '0.85rem', fontWeight: !item.hasUnread ? 600 : 800, color: 'var(--text-primary)' }}>{item.title}</span>
                            {item.count > 1 && (
                              <span style={{ padding: '1px 6px', borderRadius: 99, fontSize: '0.68rem', fontWeight: 800, background: 'rgba(56,189,248,0.18)', color: 'var(--primary)', border: '1px solid rgba(56,189,248,0.3)' }}>
                                ×{item.count}
                              </span>
                            )}
                          </div>
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{formatTime(item.timestamp)}</span>
                        </div>
                        {item.message && <p style={{ fontSize: '0.78rem', color: 'var(--text-muted)', margin: 0, lineHeight: 1.35, overflowWrap: 'anywhere', wordBreak: 'break-word', whiteSpace: 'pre-wrap' }}>{item.message}</p>}
                        {targetTab && (
                          <div style={{ display: 'inline-flex', alignItems: 'center', gap: '0.25rem', fontSize: '0.7rem', color: 'var(--primary)', marginTop: '0.4rem', fontWeight: 600 }}>
                            <span>Open Module</span> <ExternalLink size={10} />
                          </div>
                        )}
                      </div>
                      {item.hasUnread && <div style={{ width: '7px', height: '7px', borderRadius: '50%', background: 'var(--primary)', flexShrink: 0, marginTop: '5px' }} />}
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

const styles = {
  container: {
    position: 'fixed',
    top: '1.25rem',
    right: '1.25rem',
    zIndex: 1000000,
    display: 'flex',
    flexDirection: 'column',
    gap: '0.65rem',
    maxWidth: '380px',
    width: 'calc(100vw - 2.5rem)',
    pointerEvents: 'none',
  },
  toastCard: {
    pointerEvents: 'auto',
    background: 'rgba(15, 23, 42, 0.94)',
    border: '1px solid rgba(148, 163, 184, 0.28)',
    borderRadius: '12px',
    padding: '0.85rem 1rem',
    boxShadow: '0 16px 36px rgba(0, 0, 0, 0.55), inset 0 1px 0 rgba(255, 255, 255, 0.1)',
    animation: 'toastSlideIn 0.3s cubic-bezier(0.16, 1, 0.3, 1)',
    position: 'relative',
    overflow: 'hidden',
  },
  title: {
    fontSize: '0.88rem',
    fontWeight: '700',
    color: '#f8fafc',
    lineHeight: '1.3',
  },
  message: {
    fontSize: '0.8rem',
    color: '#cbd5e1',
    marginTop: '0.25rem',
    lineHeight: '1.4',
    wordBreak: 'break-word',
  },
  closeBtn: {
    background: 'none',
    border: 'none',
    color: '#94a3b8',
    cursor: 'pointer',
    padding: '4px',
    borderRadius: '4px',
    lineHeight: 1,
    display: 'flex',
    alignItems: 'center',
    justifyContent: 'center',
  }
};
