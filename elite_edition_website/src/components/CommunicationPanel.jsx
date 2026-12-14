import React, { useState, useEffect, useLayoutEffect, useRef, useMemo, useCallback } from 'react';
import ReactDOM from 'react-dom';
import { api, getBaseUrl, getAccessToken, authFetch } from '../services/api';
import { useSocket } from '../contexts/SocketContext';
import socketManager from '../services/socketManager';
const TaskManagerPanel = React.lazy(() => import('./TaskManagerPanel'));
const JobCardPdfModal = React.lazy(() => import('./JobCardPdfModal'));
import ErrorBoundary from './common/ErrorBoundary';
import ToggleSwitch from './common/ToggleSwitch';
import ToolResultDispatcher from './cards/ToolResultDispatcher';
import ChatContainer from './cards/ChatContainer';
import EmojiPickerPopover from './EmojiPickerPopover';
import { useFileUpload } from '../hooks/useFileUpload';
import { triggerEliteAlert, showToast } from '../services/dialogService';
import soundEffects from '../services/soundEffects';
import webPushClient from '../services/webPushClient';
import { clearRoomNotifications } from './NotificationToast';
import {
  saveMessages as idbSaveMessages,
  loadMessages as idbLoadMessages,
  appendMessage as idbAppendMessage,
  removeMessage as idbRemoveMessage,
} from '../services/chatDB';
import { ChatStreamSkeleton } from './common/Skeletons';
import {
  dispatchErpDeepLink,
  resolveBillingRouteTarget,
  resolveModuleRouteTarget,
  inferEntityFromDocRef,
} from '../utils/erpDeepLink';
import '../styles/communication.css';
import {
  MessageSquare,
  Activity,
  Bot,
  Send,
  Users,
  Search,
  RefreshCw,
  Filter,
  Shield,
  Layers,
  CheckCircle2,
  Clock,
  ExternalLink,
  ChevronRight,
  ChevronLeft,
  MoreVertical,
  Phone,
  PhoneOff,
  Video,
  VideoOff,
  MicOff,
  Monitor,
  MonitorOff,
  PhoneIncoming,
  PhoneCall,
  Grid,
  MoreHorizontal,
  UserCheck,
  Building2,
  Zap,
  Bookmark,
  Bell,
  Minimize2,
  Sparkles,
  Info,
  Paperclip,
  AlertTriangle,
  AlertCircle,
  FileText,
  Image as ImageIcon,
  X,
  Maximize2,
  ThumbsUp,
  PlayCircle,
  CheckCircle,
  User,
  Plus,
  Lock,
  PlusCircle,
  Sliders,
  Trash2,
  Eraser,
  CheckSquare,
  Mic,
  Square,
  Pin,
  PinOff,
  Folder,
  Volume2,
  VolumeX,
  Smile,
  Play,
  Pause,
  Eye,
  Check,
  CheckCheck,
  Globe,
  Share2,
  FilePlus,
  BarChart2,
  Reply,
  CornerUpRight,
  ChevronDown,
  Calendar,
  Tag,
  PhoneMissed,
  Download,
  FileSpreadsheet,
  Edit3,
  ArrowLeft,
  ZoomIn,
  ZoomOut,
  RotateCw,
  Settings,
  Camera,
  Film,
  Star,
  Timer,
  Archive,
  MapPin,
  Radio,
  UserPlus,
  HardDrive,
  ListFilter
} from 'lucide-react';
import {
  ChatCameraModal
} from './chat/ChatCameraModal';
import {
  ChatMediaGalleryModal
} from './chat/ChatMediaGalleryModal';
import {
  CustomStickerMakerModal
} from './chat/CustomStickerMakerModal';
import {
  GroupPermissionsModal
} from './chat/GroupPermissionsModal';
import {
  CustomListsModal
} from './chat/CustomListsModal';
import {
  GroupCallGrid,
  CallWaitingBanner
} from './chat/GroupCallGrid';
import {
  ensureIdentityKeypair,
  resolveRoomSessionKey
} from '../utils/chatE2eeCrypto';
import {
  getWallpaperStyle,
  ChatLockModal,
  WallpaperPickerModal,
  LocationShareModal,
  ContactShareModal,
  GroupInviteModal,
  BroadcastListModal,
  ChatSettingsModal,
  ViewOnceViewerModal,
  LocationBubbleCard,
  ContactBubbleCard,
  ViewOnceBubbleCard,
  VideoNoteBubble,
} from './ChatWhatsAppFeatures';
import {
  encryptRoomMessage,
  decryptRoomMessage,
  playRoomNotificationTone,
  E2EEVerifyModal,
  CommunityModal,
  GroupEventModal,
  EventBubbleCard,
  CallLinkModal,
  CallLinkBubbleCard,
  CustomToneModal,
  ImageMarkupModal,
  MessageReminderModal,
  DraggablePiPCallWindow,
} from './ChatWhatsAppExtra';
import {
  ThreadDrawer,
  MessageInfoModal,
  ScheduleMessageModal,
  StarredMessagesModal,
  DisappearTimerModal,
  LinkPreviewCard,
  BulkActionToolbar
} from './ChatAdvancedFeatures';

function decodeHtmlEntities(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .replace(/&lt;/g, '<')
    .replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"')
    .replace(/&#x27;/gi, "'")
    .replace(/&#39;/g, "'")
    .replace(/&#x2F;/gi, '/')
    .replace(/&amp;/g, '&');
}

function formatChatPreviewSnippet(text) {
  if (!text || typeof text !== 'string') return '';
  let cleaned = decodeHtmlEntities(text);
  cleaned = cleaned.replace(/https?:\/\/(www\.)?([^\s/]+)[^\s]*/gi, (match, p1, domain) => `🔗 ${domain}`);
  cleaned = cleaned.replace(/[*_`~]/g, '');
  cleaned = cleaned.replace(/\s+/g, ' ').trim();
  return cleaned;
}

function formatFileSize(bytes) {
  if (!bytes || isNaN(bytes)) return '';
  const num = Number(bytes);
  if (num < 1024) return `${num} B`;
  if (num < 1024 * 1024) return `${(num / 1024).toFixed(1)} KB`;
  return `${(num / (1024 * 1024)).toFixed(1)} MB`;
}

const ICE_SERVERS = [
  { urls: 'stun:stun.l.google.com:19302' },
  { urls: 'stun:stun1.l.google.com:19302' },
  { urls: 'stun:stun2.l.google.com:19302' },
  { urls: 'stun:stun.cloudflare.com:3478' },
  {
    urls: 'turn:openrelay.metered.ca:80',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    urls: 'turn:openrelay.metered.ca:443',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  },
  {
    urls: 'turn:openrelay.metered.ca:443?transport=tcp',
    username: 'openrelayproject',
    credential: 'openrelayproject'
  }
];

function CsvDataViewer({ fileUrl, fileName }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [data, setData] = useState({ headers: [], rows: [], totalRows: 0 });

  useEffect(() => {
    let active = true;
    setLoading(true);

    const loadCsv = async () => {
      let text = null;
      const isCrossOriginR2 = /^https?:\/\/[^/]*r2\.dev\//i.test(fileUrl) || (
        typeof window !== 'undefined' && /^https?:\/\//i.test(fileUrl) && !fileUrl.startsWith(window.location.origin)
      );

      if (isCrossOriginR2) {
        try {
          const proxyUrl = `/v1/upload/download?url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(fileName || 'file.csv')}`;
          const res = await authFetch(proxyUrl);
          if (res.ok) {
            text = await res.text();
          } else {
            throw new Error('Failed to load spreadsheet stream');
          }
        } catch (err) {
          if (!active) return;
          setError(err.message || 'Unable to load preview');
          setLoading(false);
          return;
        }
      } else {
        try {
          const res = await fetch(fileUrl);
          if (res.ok) {
            text = await res.text();
          }
        } catch (e) {
          // Direct fetch failed, fallback to download proxy
        }

        if (!text) {
          try {
            const proxyUrl = `/v1/upload/download?url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(fileName || 'file.csv')}`;
            const res = await authFetch(proxyUrl);
            if (res.ok) {
              text = await res.text();
            } else {
              throw new Error('Failed to load spreadsheet stream');
            }
          } catch (err) {
            if (!active) return;
            setError(err.message || 'Unable to load preview');
            setLoading(false);
            return;
          }
        }
      }

      if (!active) return;
      const lines = text.split(/\r?\n/).filter((l) => l.trim().length > 0);
      if (lines.length === 0) {
        setData({ headers: ['(Empty File)'], rows: [], totalRows: 0 });
        setLoading(false);
        return;
      }

      const firstLine = lines[0];
      let delimiter = ',';
      if (firstLine.includes('\t')) delimiter = '\t';
      else if (firstLine.includes(';') && !firstLine.includes(',')) delimiter = ';';

      const parseLine = (line) => {
        const result = [];
        let cur = '';
        let inQuotes = false;
        for (let i = 0; i < line.length; i++) {
          const ch = line[i];
          if (ch === '"' || ch === "'") {
            inQuotes = !inQuotes;
          } else if (ch === delimiter && !inQuotes) {
            result.push(cur.trim());
            cur = '';
          } else {
            cur += ch;
          }
        }
        result.push(cur.trim());
        return result;
      };

      const headers = parseLine(lines[0]);
      const rows = lines.slice(1, 101).map((l) => parseLine(l));
      setData({ headers, rows, totalRows: lines.length - 1 });
      setLoading(false);
    };

    loadCsv();
    return () => { active = false; };
  }, [fileUrl, fileName]);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', gap: '10px' }}>
        <div style={{ width: 28, height: 28, border: '3px solid rgba(255,255,255,0.2)', borderTopColor: '#3874ff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <span style={{ fontSize: '0.85rem' }}>Reading spreadsheet data...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#f87171' }}>
        <p style={{ margin: 0, fontWeight: 700 }}>Could not preview spreadsheet.</p>
        <p style={{ fontSize: '0.8rem', opacity: 0.8, marginTop: '4px' }}>Please use the Download button above to open this file.</p>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#ffffff', borderRadius: '8px', overflow: 'hidden' }}>
      <div style={{ padding: '8px 14px', background: '#f8fafc', borderBottom: '1px solid #e2e8f0', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', color: '#64748b', fontWeight: 600 }}>
        <span>Showing first {Math.min(50, data.rows.length)} rows {data.totalRows > 50 ? `(of ${data.totalRows} total)` : ''}</span>
        <span style={{ color: '#059669', fontWeight: 700 }}>● Live Table Preview</span>
      </div>
      <div style={{ flex: 1, overflow: 'auto' }}>
        <table style={{ width: '100%', borderCollapse: 'collapse', fontSize: '0.8rem', textAlign: 'left' }}>
          <thead>
            <tr style={{ background: '#f1f5f9', position: 'sticky', top: 0, zIndex: 2 }}>
              <th style={{ padding: '7px 10px', borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #e2e8f0', width: '40px', color: '#64748b', fontSize: '0.7rem' }}>#</th>
              {data.headers.map((h, i) => (
                <th key={i} style={{ padding: '7px 12px', borderBottom: '1px solid #cbd5e1', borderRight: '1px solid #e2e8f0', fontWeight: 700, color: '#1e293b', whiteSpace: 'nowrap' }}>
                  {h || `Col ${i + 1}`}
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {data.rows.map((row, rIdx) => (
              <tr key={rIdx} style={{ background: rIdx % 2 === 0 ? '#ffffff' : '#f8fafc', borderBottom: '1px solid #f1f5f9' }}>
                <td style={{ padding: '6px 10px', borderRight: '1px solid #e2e8f0', color: '#94a3b8', fontSize: '0.7rem', fontWeight: 600 }}>{rIdx + 1}</td>
                {data.headers.map((_, cIdx) => (
                  <td key={cIdx} style={{ padding: '6px 12px', borderRight: '1px solid #f1f5f9', color: '#334155', whiteSpace: 'nowrap' }}>
                    {row[cIdx] !== undefined ? row[cIdx] : ''}
                  </td>
                ))}
              </tr>
            ))}
          </tbody>
        </table>
      </div>
    </div>
  );
}

function TextFileViewer({ fileUrl, fileName }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [content, setContent] = useState('');
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let active = true;
    setLoading(true);

    const loadText = async () => {
      let text = null;
      const isCrossOriginR2 = /^https?:\/\/[^/]*r2\.dev\//i.test(fileUrl) || (
        typeof window !== 'undefined' && /^https?:\/\//i.test(fileUrl) && !fileUrl.startsWith(window.location.origin)
      );

      if (isCrossOriginR2) {
        try {
          const proxyUrl = `/v1/upload/download?url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(fileName || 'file.txt')}`;
          const res = await authFetch(proxyUrl);
          if (res.ok) {
            text = await res.text();
          } else {
            throw new Error('Failed to load text preview');
          }
        } catch (err) {
          if (!active) return;
          setError(err.message || 'Unable to preview text');
          setLoading(false);
          return;
        }
      } else {
        try {
          const res = await fetch(fileUrl);
          if (res.ok) text = await res.text();
        } catch (e) {
          // Direct fetch failed, fallback to proxy
        }

        if (text === null) {
          try {
            const proxyUrl = `/v1/upload/download?url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(fileName || 'file.txt')}`;
            const res = await authFetch(proxyUrl);
            if (res.ok) {
              text = await res.text();
            } else {
              throw new Error('Failed to load text preview');
            }
          } catch (err) {
            if (!active) return;
            setError(err.message || 'Unable to preview text');
            setLoading(false);
            return;
          }
        }
      }

      if (!active) return;
      setContent(text || '');
      setLoading(false);
    };

    loadText();
    return () => { active = false; };
  }, [fileUrl, fileName]);

  const handleCopy = () => {
    if (navigator?.clipboard?.writeText) {
      navigator.clipboard.writeText(content);
      setCopied(true);
      setTimeout(() => setCopied(false), 2000);
    }
  };

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', gap: '10px' }}>
        <div style={{ width: 28, height: 28, border: '3px solid rgba(255,255,255,0.2)', borderTopColor: '#3874ff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <span style={{ fontSize: '0.85rem' }}>Loading text document...</span>
      </div>
    );
  }

  if (error) {
    return (
      <div style={{ padding: '2rem', textAlign: 'center', color: '#f87171' }}>
        <p style={{ margin: 0, fontWeight: 700 }}>Could not preview text document.</p>
        <p style={{ fontSize: '0.8rem', opacity: 0.8, marginTop: '4px' }}>Please use the Download button above to open this file.</p>
      </div>
    );
  }

  const lineCount = content ? content.split('\n').length : 0;

  return (
    <div style={{ width: '100%', height: '100%', display: 'flex', flexDirection: 'column', background: '#0f172a', borderRadius: '8px', overflow: 'hidden', color: '#e2e8f0' }}>
      <div style={{ padding: '8px 14px', background: '#1e293b', borderBottom: '1px solid #334155', display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.75rem', fontWeight: 600 }}>
        <span style={{ color: '#94a3b8' }}>{fileName} • {content.length} characters • {lineCount} line{lineCount !== 1 ? 's' : ''}</span>
        <button
          type="button"
          onClick={handleCopy}
          style={{ background: copied ? '#059669' : '#334155', color: '#ffffff', border: 'none', padding: '4px 10px', borderRadius: '4px', fontSize: '0.72rem', cursor: 'pointer', fontWeight: 600, transition: 'background 0.2s' }}
        >
          {copied ? '✓ Copied' : 'Copy Text'}
        </button>
      </div>
      <div style={{ flex: 1, overflow: 'auto', padding: '16px' }}>
        <pre style={{ margin: 0, fontFamily: 'ui-monospace, SFMono-Regular, Menlo, Monaco, Consolas, monospace', fontSize: '0.82rem', lineHeight: '1.5', whiteSpace: 'pre-wrap', wordBreak: 'break-word', color: '#f1f5f9' }}>
          {content}
        </pre>
      </div>
    </div>
  );
}

function PdfViewer({ fileUrl, fileName, onDownload }) {
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState(null);
  const [blobUrl, setBlobUrl] = useState('');

  useEffect(() => {
    let active = true;
    let createdUrl = null;
    setLoading(true);
    setError(null);

    const loadPdf = async () => {
      let pdfBlob = null;
      const isCrossOriginR2 = /^https?:\/\/[^/]*r2\.dev\//i.test(fileUrl) || (
        typeof window !== 'undefined' && /^https?:\/\//i.test(fileUrl) && !fileUrl.startsWith(window.location.origin)
      );

      // 1. Go straight through authenticated download proxy for cross-origin R2 URLs (avoids CORS errors)
      if (isCrossOriginR2) {
        try {
          const proxyUrl = `/v1/upload/download?url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(fileName || 'document.pdf')}`;
          const res = await authFetch(proxyUrl);
          if (res.ok) {
            pdfBlob = await res.blob();
          } else {
            throw new Error(`Server returned HTTP ${res.status}`);
          }
        } catch (err) {
          if (!active) return;
          setError(err.message || 'Unable to load PDF stream');
          setLoading(false);
          return;
        }
      } else {
        try {
          const res = await fetch(fileUrl);
          if (res.ok) {
            pdfBlob = await res.blob();
          }
        } catch (e) {
          // Direct fetch failed, proceed to fallback proxy
        }

        if (!pdfBlob) {
          try {
            const proxyUrl = `/v1/upload/download?url=${encodeURIComponent(fileUrl)}&filename=${encodeURIComponent(fileName || 'document.pdf')}`;
            const res = await authFetch(proxyUrl);
            if (res.ok) {
              pdfBlob = await res.blob();
            } else {
              throw new Error(`Server returned HTTP ${res.status}`);
            }
          } catch (err) {
            if (!active) return;
            setError(err.message || 'Unable to load PDF stream');
            setLoading(false);
            return;
          }
        }
      }

      if (!active) return;

      if (pdfBlob) {
        const typedBlob = pdfBlob.type === 'application/pdf' ? pdfBlob : new Blob([pdfBlob], { type: 'application/pdf' });
        createdUrl = window.URL.createObjectURL(typedBlob);
        setBlobUrl(createdUrl);
      } else {
        setError('Empty PDF response received');
      }
      setLoading(false);
    };

    loadPdf();

    return () => {
      active = false;
      if (createdUrl) {
        window.URL.revokeObjectURL(createdUrl);
      }
    };
  }, [fileUrl, fileName]);

  if (loading) {
    return (
      <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', color: '#94a3b8', gap: '14px', background: '#1e293b' }}>
        <div style={{ width: 36, height: 36, border: '3px solid rgba(255,255,255,0.2)', borderTopColor: '#3874ff', borderRadius: '50%', animation: 'spin 0.8s linear infinite' }} />
        <span style={{ fontSize: '0.88rem', fontWeight: 600, color: '#e2e8f0' }}>Preparing PDF document preview...</span>
      </div>
    );
  }

  if (error || !blobUrl) {
    return (
      <div style={{ padding: '3rem 2rem', textAlign: 'center', color: '#f87171', display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', height: '100%', background: '#0f172a' }}>
        <FileText size={48} style={{ opacity: 0.7, marginBottom: '12px' }} />
        <p style={{ margin: 0, fontWeight: 700, fontSize: '1.05rem', color: '#ffffff' }}>Could not display PDF inline.</p>
        <p style={{ fontSize: '0.82rem', color: '#94a3b8', marginTop: '6px', maxWidth: '400px' }}>
          This document could not be loaded into the browser frame ({error || 'Unknown error'}). You can open or download it directly.
        </p>
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginTop: '18px' }}>
          {onDownload && (
            <button
              type="button"
              onClick={onDownload}
              style={{
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                padding: '8px 18px',
                borderRadius: '6px',
                fontWeight: 700,
                fontSize: '0.82rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: '6px'
              }}
            >
              <Download size={15} /> Download PDF
            </button>
          )}
          <a
            href={fileUrl}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              background: '#334155',
              color: '#ffffff',
              padding: '8px 18px',
              borderRadius: '6px',
              fontWeight: 700,
              fontSize: '0.82rem',
              textDecoration: 'none',
              display: 'inline-flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            <ExternalLink size={15} /> Open in New Tab
          </a>
        </div>
      </div>
    );
  }

  return (
    <div style={{ width: '100%', height: '100%', position: 'relative', background: '#525659' }}>
      <object
        data={`${blobUrl}#toolbar=1&navpanes=0`}
        type="application/pdf"
        style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
      >
        <embed
          src={`${blobUrl}#toolbar=1&navpanes=0`}
          type="application/pdf"
          style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
        />
        <iframe
          src={`${blobUrl}#toolbar=1&navpanes=0`}
          title={fileName}
          style={{ width: '100%', height: '100%', border: 'none', display: 'block' }}
        />
      </object>
    </div>
  );
}

// Unified Message Deduplication & Monotonic Ordering Helper
const mergeMessages = (prev = [], incoming = []) => {
  const map = new Map();
  const clientMsgIdMap = new Map();
  const signatureMap = new Map();

  const getSignature = (m) => {
    if (!m) return '';
    const sId = typeof m.senderId === 'object' ? (m.senderId?._id || m.senderId?.id) : m.senderId;
    const time = m.createdAt ? new Date(m.createdAt).toISOString().slice(0, 19) : '';
    const content = (m.content || '').trim().slice(0, 80);
    return `${sId}_${time}_${content}`;
  };

  const processMsg = (m) => {
    if (!m) return;
    const id = m._id ? String(m._id) : null;
    const cId = m.clientMsgId ? String(m.clientMsgId) : null;
    const sig = getSignature(m);

    let matchedKey = null;
    if (id && map.has(id)) {
      matchedKey = id;
    } else if (cId && clientMsgIdMap.has(cId)) {
      matchedKey = clientMsgIdMap.get(cId);
    } else if (sig && signatureMap.has(sig)) {
      matchedKey = signatureMap.get(sig);
    }

    if (matchedKey && map.has(matchedKey)) {
      const existing = map.get(matchedKey);
      const isExistingTemp = existing.isOptimistic || String(existing._id).startsWith('temp_');
      const isNewReal = !m.isOptimistic && !String(m._id).startsWith('temp_');

      if (isExistingTemp && isNewReal) {
        map.delete(matchedKey);
        map.set(id || matchedKey, { ...existing, ...m, isOptimistic: false });
      } else {
        map.set(matchedKey, { ...existing, ...m });
      }
    } else {
      const key = id || cId || `temp_${Math.random()}`;
      map.set(key, m);
      if (cId) clientMsgIdMap.set(cId, key);
      if (sig) signatureMap.set(sig, key);
    }
  };

  for (const m of (prev || [])) processMsg(m);
  for (const m of (incoming || [])) processMsg(m);

  return Array.from(map.values()).sort((a, b) => {
    if (a.roomSeq != null && b.roomSeq != null && a.roomSeq !== b.roomSeq) {
      return a.roomSeq - b.roomSeq;
    }
    const timeA = new Date(a.createdAt || 0).getTime();
    const timeB = new Date(b.createdAt || 0).getTime();
    if (timeA !== timeB) return timeA - timeB;
    return String(a._id || '').localeCompare(String(b._id || ''));
  });
};

const MemoizedRender = React.memo(
  ({ renderFn }) => renderFn(),
  (prev, next) =>
    prev.deps.length === next.deps.length &&
    prev.deps.every((d, i) => Object.is(d, next.deps[i]))
);

export default function CommunicationPanel({ currentUser, onNavigateTab, initialMainTab = 'chat', activeTab = 'communication', onUnreadChange }) {
  const [mainTab, setMainTab] = useState(initialMainTab); // 'chat' | 'task'
  const isChatVisible = (activeTab === 'communication' || activeTab === 'workspace') && mainTab === 'chat';
  const isChatVisibleRef = useRef(isChatVisible);
  isChatVisibleRef.current = isChatVisible;

  const canMarkChatAsRead = useCallback(() => {
    return (
      isChatVisibleRef.current &&
      (typeof document === 'undefined' || document.visibilityState === 'visible')
    );
  }, []);

  useEffect(() => {
    if (initialMainTab) {
      setMainTab(initialMainTab);
    }
  }, [initialMainTab]);
  const [groups, setGroups] = useState(() => {
    try {
      const cached = typeof localStorage !== 'undefined' ? localStorage.getItem('elite_cached_groups') : null;
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return parsed;
      }
    } catch (e) { }
    return [];
  });
  const [activeGroup, setActiveGroup] = useState(null);
  const [messages, setMessages] = useState([]);
  const [inputMessage, setInputMessage] = useState('');
  const draftStorageKey = `elite_chat_drafts_v1_${String(currentUser?._id || currentUser?.id || 'anon')}`;
  const loadStoredDrafts = (key) => {
    try {
      if (typeof localStorage === 'undefined') return {};
      const raw = localStorage.getItem(key);
      const parsed = raw ? JSON.parse(raw) : {};
      return parsed && typeof parsed === 'object' ? parsed : {};
    } catch (_) {
      return {};
    }
  };
  const roomDraftsRef = useRef(null);
  if (roomDraftsRef.current === null) {
    roomDraftsRef.current = loadStoredDrafts(draftStorageKey);
  }
  const [roomDraftsMap, setRoomDraftsMap] = useState(() => ({ ...roomDraftsRef.current }));
  const saveRoomDraft = useCallback((roomId, text) => {
    if (!roomId) return;
    const key = String(roomId);
    const val = typeof text === 'string' ? text : '';
    if (val.trim()) {
      roomDraftsRef.current[key] = val;
    } else {
      delete roomDraftsRef.current[key];
    }
    setRoomDraftsMap((prev) => {
      if (val.trim()) {
        if (prev[key] === val) return prev;
        return { ...prev, [key]: val };
      }
      if (!(key in prev)) return prev;
      const next = { ...prev };
      delete next[key];
      return next;
    });
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem(draftStorageKey, JSON.stringify(roomDraftsRef.current));
      }
    } catch (_) { }
  }, [draftStorageKey]);
  const [roomScheduledMsgs, setRoomScheduledMsgs] = useState([]);
  const [showScheduledBar, setShowScheduledBar] = useState(false);
  const swipeTouchRef = useRef({ startX: 0, startY: 0, msgId: null, axis: null });
  const [swipeState, setSwipeState] = useState({ msgId: null, offsetX: 0 });
  const [searchQuery, setSearchQuery] = useState('');
  const [messageSearchResults, setMessageSearchResults] = useState([]);
  const [isSearchingMessages, setIsSearchingMessages] = useState(false);
  const [streamHistoryError, setStreamHistoryError] = useState(null);
  const [translatedMap, setTranslatedMap] = useState({});
  const [translatingMsgId, setTranslatingMsgId] = useState(null);
  const [preferredTranslateLang, setPreferredTranslateLang] = useState(() => {
    try {
      return (typeof localStorage !== 'undefined' && localStorage.getItem('elite_chat_translate_lang')) || 'English';
    } catch (_) {
      return 'English';
    }
  });

  const handleTranslateMessage = async (msg, langOverride) => {
    if (!msg?._id) return;
    const targetLang = langOverride || preferredTranslateLang || 'English';
    if (langOverride) {
      setPreferredTranslateLang(langOverride);
      try {
        if (typeof localStorage !== 'undefined') localStorage.setItem('elite_chat_translate_lang', langOverride);
      } catch (_) { }
    }
    const decryptedText = (msg.isEncrypted && decryptedMap[msg._id]) ? decryptedMap[msg._id] : undefined;
    const overrideText = (msg.transcript && msg.transcript.trim()) ? msg.transcript : decryptedText;
    setTranslatingMsgId(msg._id);
    try {
      const res = await api.translateChatMessage(msg._id, targetLang, overrideText);
      if (res && res.success && res.translatedText) {
        setTranslatedMap((prev) => ({
          ...prev,
          [msg._id]: { text: res.translatedText, lang: res.targetLanguage || targetLang }
        }));
      } else {
        showToast('Translation', res?.message || 'Could not translate message', 'warning');
      }
    } catch (err) {
      showToast('Translation', err?.message || 'Translation failed', 'error');
    } finally {
      setTranslatingMsgId(null);
    }
  };
  const [showCopilotModal, setShowCopilotModal] = useState(false);

  const handleCopilotCardAction = (actionType, payload) => {
    if (actionType === "advance_stage") {
      setInputMessage(`Advance job card ${payload.jobCardId} to the next stage`);
    } else if (actionType === "reserve_stock") {
      setInputMessage(`Reserve 500 meters of item ${payload.itemCode} for our next job`);
    } else if (actionType === "view_details") {
      window.open(`/job-cards?search=${encodeURIComponent(payload.jobCardId)}`, "_blank");
    }
  };

  // Mobile View Guarantee: When user navigates to Communication, ALWAYS display the Chats list screen on mobile!
  useEffect(() => {
    const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
    if (isMobile && (activeTab === 'communication' || activeTab === 'workspace')) {
      setActiveGroup(null);
      setMainTab('chat');
    }
  }, [activeTab]);

  useEffect(() => {
    const handleOpenChatList = () => {
      const isMobile = typeof window !== 'undefined' && window.innerWidth < 768;
      if (isMobile) {
        setActiveGroup(null);
        setMainTab('chat');
      }
    };
    window.addEventListener('elite-open-chat-list', handleOpenChatList);
    return () => window.removeEventListener('elite-open-chat-list', handleOpenChatList);
  }, []);

  // Real-time unread count badges calculations
  const groupUnreadCount = useMemo(() => {
    return groups
      .filter((g) => g.type !== 'direct')
      .reduce((acc, g) => acc + (Number(g.unreadCount) || 0), 0);
  }, [groups]);

  const dmUnreadCount = useMemo(() => {
    return groups
      .filter((g) => g.type === 'direct')
      .reduce((acc, g) => acc + (Number(g.unreadCount) || 0), 0);
  }, [groups]);

  const totalChatUnreadCount = groupUnreadCount + dmUnreadCount;

  useEffect(() => {
    if (typeof onUnreadChange === 'function') {
      onUnreadChange(totalChatUnreadCount);
    }
    if (typeof window !== 'undefined') {
      window.dispatchEvent(new CustomEvent('chat-unread-count-change', { detail: { count: totalChatUnreadCount } }));
      const baseTitle = 'Elite Edition ERP';
      if (totalChatUnreadCount > 0) {
        document.title = `(${totalChatUnreadCount}) ${baseTitle}`;
      } else {
        document.title = baseTitle;
      }
    }
  }, [totalChatUnreadCount, onUnreadChange]);

  // Auto-restore draft message per room/DM conversation
  useEffect(() => {
    if (!activeGroup?._id) return;
    setInputMessage(roomDraftsRef.current[activeGroup._id] || '');
  }, [activeGroup?._id]);
  const [msgFilter, setMsgFilter] = useState('all'); // 'all' | 'human' | 'system_activity' | 'urgent' | 'media'
  const [rosterTab, setRosterTab] = useState('all'); // 'all' | 'groups' | 'direct'
  const [phoenixFilter, setPhoenixFilter] = useState('all'); // 'all' | 'read' | 'unread'
  const [isUrgent, setIsUrgent] = useState(false);
  const [taskGroupFilter, setTaskGroupFilter] = useState(null);
  const [showDesktopAttachMenu, setShowDesktopAttachMenu] = useState(false);
  const [attachedFile, setAttachedFile] = useState(null);
  const [attachmentViewer, setAttachmentViewer] = useState(null);
  const [viewerZoom, setViewerZoom] = useState(1);
  const [viewerRotation, setViewerRotation] = useState(0);

  const setZoomImg = useCallback((val) => {
    setViewerZoom(1);
    setViewerRotation(0);
    if (!val) {
      setAttachmentViewer(null);
      return;
    }
    if (typeof val === 'string') {
      const fileName = val.split('/').pop().split('?')[0] || 'Image';
      setAttachmentViewer({ url: val, fileName, fileType: 'image' });
    } else {
      setAttachmentViewer(val);
    }
  }, []);
  const [showInRoomSearch, setShowInRoomSearch] = useState(false);
  const [inRoomQuery, setInRoomQuery] = useState('');
  const [threadParentMsg, setThreadParentMsg] = useState(null);
  const [infoTargetMsg, setInfoTargetMsg] = useState(null);
  const [showScheduleModal, setShowScheduleModal] = useState(false);
  const [showStarredModal, setShowStarredModal] = useState(false);
  const [showDisappearModal, setShowDisappearModal] = useState(false);
  const [isMultiSelectMode, setIsMultiSelectMode] = useState(false);
  const [selectedMsgIds, setSelectedMsgIds] = useState([]);
  // WhatsApp-parity states
  const [chatPrefs, setChatPrefs] = useState({ globalWallpaper: 'default', roomWallpapers: {}, privacy: { lastSeen: 'everyone', readReceipts: true, onlineVisible: true }, mediaAutoDownload: { photos: true, videos: false, documents: true, audio: true } });
  const [unlockedRoomIds, setUnlockedRoomIds] = useState([]);
  const [lockModalState, setLockModalState] = useState(null); // { mode: 'unlock'|'manage', room }
  const [showWallpaperModal, setShowWallpaperModal] = useState(false);
  const [showLocationModal, setShowLocationModal] = useState(false);
  const [showContactModal, setShowContactModal] = useState(false);
  const [showInviteModal, setShowInviteModal] = useState(false);
  const [showBroadcastModal, setShowBroadcastModal] = useState(false);
  const [showChatSettingsModal, setShowChatSettingsModal] = useState(false);
  const [viewOnceSend, setViewOnceSend] = useState(false);
  const [viewOnceViewerMsg, setViewOnceViewerMsg] = useState(null);
  const [showE2EEModal, setShowE2EEModal] = useState(false);
  const [showCommunityModal, setShowCommunityModal] = useState(false);
  const [showEventModal, setShowEventModal] = useState(false);
  const [showCallLinkModal, setShowCallLinkModal] = useState(false);
  const [showToneModal, setShowToneModal] = useState(false);
  const [markupImageFile, setMarkupImageFile] = useState(null);
  const [hdImageUpload, setHdImageUpload] = useState(false);
  const [decryptedMap, setDecryptedMap] = useState({});
  const [reminderTargetMsg, setReminderTargetMsg] = useState(null);
  const [myReminders, setMyReminders] = useState([]);
  const [dueReminderBanner, setDueReminderBanner] = useState(null);
  const [showRemindersModal, setShowRemindersModal] = useState(false);
  const [pendingScrollMsgId, setPendingScrollMsgId] = useState(null);
  const pendingScrollMsgIdRef = useRef(null);
  const [forwardGroupConfirmed, setForwardGroupConfirmed] = useState(false);
  const isSendingRef = useRef(false);
  const [isCallMinimized, setIsCallMinimized] = useState(false);
  // 9 WhatsApp Parity Modals & Runtime State
  const [showCameraModal, setShowCameraModal] = useState(false);
  const [showMediaGalleryModal, setShowMediaGalleryModal] = useState(false);
  const [showGroupPermissionsModal, setShowGroupPermissionsModal] = useState(false);
  const [showCustomListsModal, setShowCustomListsModal] = useState(false);
  const [showStickerMakerModal, setShowStickerMakerModal] = useState(false);
  const [liveLocationSessions, setLiveLocationSessions] = useState([]); // [{ messageId, roomId, label, expiresAt }]
  const liveWatchMapRef = useRef(new Map());
  const [callWaiting, setCallWaiting] = useState(null);
  const [groupCallParticipants, setGroupCallParticipants] = useState([]); // [{ userId, name, avatar, stream, muted }]
  const peerConnectionsMapRef = useRef(new Map());
  const iceCandidatesMapRef = useRef(new Map());

  // Initialize device ECDH P-256 identity keypair & publish public JWK silently
  useEffect(() => {
    const uid = currentUser?._id || currentUser?.id;
    if (!uid) return;
    ensureIdentityKeypair(uid).then((identity) => {
      if (identity?.publicJwk) {
        api.publishChatPublicKey(identity.publicJwk, identity.fingerprint).catch(() => {});
      }
    }).catch(() => {});
  }, [currentUser?._id, currentUser?.id]);

  // Exchange / unwrap real ECDH AES-256-GCM room session key when switching to an E2EE room
  useEffect(() => {
    const uid = currentUser?._id || currentUser?.id;
    const roomId = activeGroup?._id;
    if (!uid || !roomId || activeGroup?.e2eeEnabled === false) return;
    let cancelled = false;
    (async () => {
      try {
        const res = await api.getRoomE2EEBundle(roomId);
        if (!cancelled && res?.success && res.data?.e2eeEnabled) {
          await resolveRoomSessionKey(roomId, uid, res.data, async (wrappedKeys) => {
            await api.wrapRoomE2EEKeys(roomId, wrappedKeys).catch(() => {});
          });
        }
      } catch {}
    })();
    return () => { cancelled = true; };
  }, [activeGroup?._id, activeGroup?.e2eeEnabled, currentUser?._id, currentUser?.id]);

  // Clear any active GPS live-location watchers on unmount
  useEffect(() => {
    return () => {
      liveWatchMapRef.current.forEach((watchId) => {
        try { navigator.geolocation?.clearWatch(watchId); } catch {}
      });
      liveWatchMapRef.current.clear();
    };
  }, []);

  useEffect(() => {
    let cancelled = false;
    const loadReminders = async () => {
      try {
        const res = await api.getMyChatReminders();
        if (!cancelled && res?.success && Array.isArray(res.data)) {
          setMyReminders(res.data);
        }
      } catch {
        // Ignore silent reminder load failure
      }
    };
    loadReminders();
    return () => { cancelled = true; };
  }, []);

  const firedReminderIdsRef = useRef(new Set());
  const scheduledFetchReqIdRef = useRef(0);

  useEffect(() => {
    if (!myReminders.length) return;
    const checkDue = () => {
      const now = Date.now();
      const due = myReminders.find((r) => !firedReminderIdsRef.current.has(String(r._id)) && new Date(r.remindAt).getTime() <= now);
      if (due) {
        firedReminderIdsRef.current.add(String(due._id));
        playRoomNotificationTone('bell');
        soundEffects.playMilestone?.();
        setDueReminderBanner(due);
        const snippet = due.snippet || due.note || due.messageSnippet || due.messageId?.content || 'You have a scheduled message reminder.';
        showToast('⏰ Message Reminder', snippet, 'info');
        try {
          if (typeof Notification !== 'undefined' && Notification.permission === 'granted') {
            new Notification('⏰ Elite ERP Message Reminder', { body: snippet });
          }
        } catch (_) { }
        setMyReminders((prev) => prev.filter((item) => item._id !== due._id));
        api.deleteChatReminder(due._id).catch(() => { });
      }
    };
    checkDue();
    const timer = setInterval(checkDue, 15000);
    return () => clearInterval(timer);
  }, [myReminders]);

  const refreshRoomScheduledMsgs = useCallback(async (roomId) => {
    const reqId = ++scheduledFetchReqIdRef.current;
    if (!roomId) {
      setRoomScheduledMsgs([]);
      return;
    }
    try {
      const res = await api.getScheduledChatMessages(roomId);
      if (reqId !== scheduledFetchReqIdRef.current) return;
      setRoomScheduledMsgs(Array.isArray(res?.data) ? res.data : []);
    } catch (_) {
      if (reqId !== scheduledFetchReqIdRef.current) return;
      setRoomScheduledMsgs([]);
    }
  }, []);

  useEffect(() => {
    setShowScheduledBar(false);
    if (activeGroup?._id) {
      refreshRoomScheduledMsgs(activeGroup._id);
    } else {
      setRoomScheduledMsgs([]);
    }
  }, [activeGroup?._id, refreshRoomScheduledMsgs]);

  useEffect(() => {
    if (!activeGroup?._id || !Array.isArray(messages)) return;
    let cancelled = false;
    const encryptedMsgs = messages.filter((m) => m.isEncrypted && m.encryptedPayload && !decryptedMap[m._id]);
    if (encryptedMsgs.length === 0) return;
    (async () => {
      const updates = {};
      for (const m of encryptedMsgs) {
        const plain = await decryptRoomMessage(m.encryptedPayload, activeGroup._id);
        if (plain) updates[m._id] = plain;
      }
      if (!cancelled && Object.keys(updates).length > 0) {
        setDecryptedMap((prev) => ({ ...prev, ...updates }));
      }
    })();
    return () => { cancelled = true; };
  }, [activeGroup?._id, messages]);
  const [isRecordingVideoNote, setIsRecordingVideoNote] = useState(false);
  const videoNoteRecorderRef = useRef(null);
  const videoNoteChunksRef = useRef([]);
  const liveTranscriptRef = useRef('');
  const speechRecRef = useRef(null);

  useEffect(() => {
    api.getChatPreferences().then((res) => {
      if (res?.success && res.data) setChatPrefs(res.data);
    }).catch(() => { });
  }, []);
  useEffect(() => {
    setShowInRoomSearch(false);
    setInRoomQuery('');
    setShowPinnedOnly(false);
    setMsgFilter('all');
  }, [activeGroup?._id]);
  const [showPinnedOnly, setShowPinnedOnly] = useState(false);
  const [chatSoundMuted, setChatSoundMuted] = useState(() => typeof localStorage !== 'undefined' ? localStorage.getItem('elite_chat_sound_muted') === 'true' : false);
  const [playingAudioId, setPlayingAudioId] = useState(null);
  const [playbackSpeed, setPlaybackSpeed] = useState(() => {
    try {
      const saved = typeof localStorage !== 'undefined' ? Number(localStorage.getItem('elite_voice_playback_speed')) : 1;
      return [1, 1.5, 2].includes(saved) ? saved : 1;
    } catch (_) {
      return 1;
    }
  });
  const [audioProgress, setAudioProgress] = useState(0);
  const [audioCurrentTime, setAudioCurrentTime] = useState(0);
  const [isAudioPlaying, setIsAudioPlaying] = useState(false);
  const [onlineUserIds, setOnlineUserIds] = useState(new Set());
  const [typingUsers, setTypingUsers] = useState([]);
  const [isChatDragging, setIsChatDragging] = useState(false);
  const [isSocketConnected, setIsSocketConnected] = useState(() => {
    try {
      return socketManager.getStatus() === 'connected';
    } catch (e) {
      return true;
    }
  });

  useEffect(() => {
    const unsub = socketManager.onStatusChange((status) => {
      setIsSocketConnected(status === 'connected');
    });
    setIsSocketConnected(socketManager.getStatus() === 'connected');
    return () => unsub();
  }, []);

  const [editingMessage, setEditingMessage] = useState(null);
  const [editDraftText, setEditDraftText] = useState('');
  const [deleteTargetMsg, setDeleteTargetMsg] = useState(null);
  const deleteTargetMsgId = deleteTargetMsg?.id || null;
  const [showEmojiPicker, setShowEmojiPicker] = useState(false);
  const [mediaPickerTab, setMediaPickerTab] = useState('emoji'); // 'emoji' | 'sticker' | 'gif'
  const [msgMenuUpward, setMsgMenuUpward] = useState({});

  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setMessageSearchResults([]);
      setIsSearchingMessages(false);
      return;
    }

    // Instant local matches from loaded active room messages
    const lowerQ = q.toLowerCase();
    const localMatches = (messages || []).filter((m) => {
      if (m.isDeleted || m.content === 'This message was deleted') return false;
      const text = (m.isEncrypted && decryptedMap[m._id]) ? decryptedMap[m._id] : (m.content || '');
      const textMatch = text.toLowerCase().includes(lowerQ);
      const fileMatch = m.attachment && (
        (m.attachment.fileName || '').toLowerCase().includes(lowerQ) ||
        (m.attachment.originalName || '').toLowerCase().includes(lowerQ) ||
        (m.attachment.name || '').toLowerCase().includes(lowerQ)
      );
      return textMatch || fileMatch;
    }).map((m) => ({
      ...m,
      roomId: m.roomId || activeGroup
    }));

    if (localMatches.length > 0) {
      setMessageSearchResults(localMatches);
    } else {
      setMessageSearchResults([]);
    }

    const timer = setTimeout(async () => {
      try {
        setIsSearchingMessages(true);
        const res = await api.searchCommunicationMessages(q, 30);
        let serverMatches = [];
        if (res && res.success && Array.isArray(res.results)) {
          serverMatches = res.results;
        } else if (res && res.success && Array.isArray(res.data)) {
          serverMatches = res.data;
        }

        // Merge local and server matches, deduplicating by _id and skipping deleted messages
        const combinedMap = new Map();
        localMatches.forEach((m) => combinedMap.set(String(m._id), m));
        serverMatches.forEach((m) => {
          if (m.isDeleted || m.content === 'This message was deleted') return;
          const rawRoomId = typeof m.roomId === 'object' ? (m.roomId?._id || m.roomId?.id) : (m.roomId || m.conversationId);
          const hasRoomAccess = (groups || []).some((g) => String(g._id) === String(rawRoomId));
          if (hasRoomAccess) {
            combinedMap.set(String(m._id), m);
          }
        });
        setMessageSearchResults(Array.from(combinedMap.values()));
      } catch (err) {
        console.warn('Message search error:', err);
        if (localMatches.length > 0) {
          setMessageSearchResults(localMatches);
        } else {
          setMessageSearchResults([]);
        }
      } finally {
        setIsSearchingMessages(false);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [searchQuery, messages, activeGroup, groups, currentUser]);

  const audioElementRef = useRef(null);
  const typingTimeoutRef = useRef(null);
  const isTypingRef = useRef(false);
  const chatDragCounterRef = useRef(0);
  const touchStartXRef = useRef(null);

  const [activeMsgMenuId, setActiveMsgMenuId] = useState(null);
  const msgHoldTimerRef = useRef(null);

  const handleStartMsgHold = (msgId) => {
    if (msgHoldTimerRef.current) {
      clearTimeout(msgHoldTimerRef.current);
    }
    // "click 3 sec after that show this reaction" -> user requested 2.8 - 3s long press
    msgHoldTimerRef.current = setTimeout(() => {
      setActiveMsgMenuId((prev) => (prev === msgId ? null : msgId));
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate(60); } catch (e) { }
      }
    }, 2800);
  };

  const handleCancelMsgHold = () => {
    if (msgHoldTimerRef.current) {
      clearTimeout(msgHoldTimerRef.current);
      msgHoldTimerRef.current = null;
    }
  };

  const handleOpenMsgMenu = (e, msgId) => {
    handleCancelMsgHold();
    if (e) {
      if (typeof e.stopPropagation === 'function') e.stopPropagation();
      if (typeof e.preventDefault === 'function') e.preventDefault();
    }
    if (activeMsgMenuId === msgId) {
      setActiveMsgMenuId(null);
      return;
    }
    let upward = false;
    if (e && e.currentTarget && typeof e.currentTarget.getBoundingClientRect === 'function') {
      const rect = e.currentTarget.getBoundingClientRect();
      const spaceBelow = window.innerHeight - rect.bottom;
      upward = spaceBelow < 290;
    }
    setMsgMenuUpward((prev) => ({ ...prev, [msgId]: upward }));
    setActiveMsgMenuId(msgId);
  };
  const [isMobileScreen, setIsMobileScreen] = useState(() => typeof window !== 'undefined' && window.innerWidth < 768);
  const [viewportHeight, setViewportHeight] = useState(null);
  const [viewportTop, setViewportTop] = useState(0);
  const [isInputFocused, setIsInputFocused] = useState(false);
  const isKeyboardOpen = Boolean(
    isMobileScreen &&
    isInputFocused &&
    viewportHeight !== null &&
    typeof window !== 'undefined' &&
    viewportHeight < (window.innerHeight - 150)
  );

  useEffect(() => {
    if (typeof window === 'undefined') return;

    let rAFId = null;
    let lastHeight = null;

    const handleResize = () => {
      if (rAFId) cancelAnimationFrame(rAFId);
      rAFId = requestAnimationFrame(() => {
        const isMob = window.innerWidth < 768;
        setIsMobileScreen(isMob);
        if (isMob) {
          const vv = window.visualViewport;
          const newH = vv ? Math.round(vv.height) : window.innerHeight;
          const newTop = vv ? Math.round(vv.offsetTop) : 0;
          setViewportTop(newTop);
          if (window.scrollY > 0) {
            window.scrollTo(0, 0);
          }
          // Only trigger state re-render if height change is substantial (> 30px, e.g. software keyboard)
          if (lastHeight === null || Math.abs(newH - lastHeight) > 30) {
            lastHeight = newH;
            setViewportHeight(newH);
          }
        } else {
          if (lastHeight !== null) {
            lastHeight = null;
            setViewportHeight(null);
            setViewportTop(0);
          }
        }
      });
    };

    handleResize();
    window.addEventListener('resize', handleResize);
    if (window.visualViewport) {
      window.visualViewport.addEventListener('resize', handleResize);
      window.visualViewport.addEventListener('scroll', handleResize);
    }
    return () => {
      if (rAFId) cancelAnimationFrame(rAFId);
      window.removeEventListener('resize', handleResize);
      if (window.visualViewport) {
        window.visualViewport.removeEventListener('resize', handleResize);
        window.visualViewport.removeEventListener('scroll', handleResize);
      }
    };
  }, []);

  useEffect(() => {
    return () => {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
        audioElementRef.current = null;
      }
      if (typingTimeoutRef.current) {
        clearTimeout(typingTimeoutRef.current);
      }
    };
  }, []);

  const [showMobileActionMenu, setShowMobileActionMenu] = useState(false);
  const [showMobileHeaderMenu, setShowMobileHeaderMenu] = useState(false);
  const [showDesktopHeaderMenu, setShowDesktopHeaderMenu] = useState(false);
  const [showChatInfoDrawer, setShowChatInfoDrawer] = useState(false);
  const [dpViewerTarget, setDpViewerTarget] = useState(null);

  // ─── Real-Time Voice & Video Calling Suite State ───
  const [activeCall, setActiveCall] = useState(null); // { type: 'voice' | 'video', recipientName, recipientAvatar, status: 'calling' | 'connected' | 'ended', isMuted: false, isVideoOff: false, isSpeakerOn: true, isScreenSharing: false, error: null }

  useEffect(() => {
    if (!activeCall) setIsCallMinimized(false);
  }, [activeCall]);
  const [incomingCall, setIncomingCall] = useState(null);
  const [callDuration, setCallDuration] = useState(0);
  const [showDialpad, setShowDialpad] = useState(false);
  const [dialpadDigits, setDialpadDigits] = useState('');
  const [audioLevel, setAudioLevel] = useState(0);

  const localVideoRef = useRef(null);
  const localStreamRef = useRef(null);
  const screenStreamRef = useRef(null);
  const callTimerRef = useRef(null);
  const audioContextRef = useRef(null);
  const audioIntervalRef = useRef(null);
  const peerConnectionRef = useRef(null);
  const remoteAudioRef = useRef(null);
  const remoteVideoRef = useRef(null);
  const isNearBottomRef = useRef(true);
  const activeCallRef = useRef(null);
  const iceCandidatesQueue = useRef([]);
  const callTimeoutRef = useRef(null);

  // Job Card PDF preview modal state
  const [pdfPreviewCard, setPdfPreviewCard] = useState(null);
  const [pdfPreviewLoading, setPdfPreviewLoading] = useState(false);
  const [pdfPreviewError, setPdfPreviewError] = useState('');

  // New DM modal state
  const [showNewDmModal, setShowNewDmModal] = useState(false);
  const [allUsers, setAllUsers] = useState([]);
  const [loadingUsers, setLoadingUsers] = useState(false);
  const [userSearch, setUserSearch] = useState('');

  // Group creation & member selection state
  const [showCreateGroupModal, setShowCreateGroupModal] = useState(false);
  const [newGroupName, setNewGroupName] = useState('');
  const [newGroupDept, setNewGroupDept] = useState('Production');
  const [newGroupDesc, setNewGroupDesc] = useState('');
  const [selectedMemberIds, setSelectedMemberIds] = useState([]);
  const [staffSearch, setStaffSearch] = useState('');
  const [creatingGroup, setCreatingGroup] = useState(false);

  // User Profile / Settings Modal (WhatsApp Style)
  const [showUserSettingsModal, setShowUserSettingsModal] = useState(false);
  const [userProfileForm, setUserProfileForm] = useState({
    name: '',
    about: '',
    phone: '',
    avatarUrl: '',
    department: ''
  });
  const [savingProfile, setSavingProfile] = useState(false);
  const [activeSettingsTab, setActiveSettingsTab] = useState('profile');

  // Group Settings Modal (WhatsApp Style for Groups)
  const [showGroupSettingsModal, setShowGroupSettingsModal] = useState(false);
  const [groupSettingsForm, setGroupSettingsForm] = useState({
    name: '',
    description: '',
    department: '',
    avatarUrl: ''
  });
  const [savingGroupSettings, setSavingGroupSettings] = useState(false);

  const [loadingGroups, setLoadingGroups] = useState(() => {
    try {
      const cached = typeof localStorage !== 'undefined' ? localStorage.getItem('elite_cached_groups') : null;
      if (cached) {
        const parsed = JSON.parse(cached);
        if (Array.isArray(parsed) && parsed.length > 0) return false;
      }
    } catch (e) { }
    return true;
  });
  const [loadingMessages, setLoadingMessages] = useState(false);
  const [syncing, setSyncing] = useState(false);

  useEffect(() => {
    pendingScrollMsgIdRef.current = pendingScrollMsgId;
    if (!pendingScrollMsgId) return;
    let attempts = 0;
    let retryTimer = null;
    const tryScroll = () => {
      const el = document.getElementById(`msg_${pendingScrollMsgId}`) || document.querySelector(`[data-msg-id="${pendingScrollMsgId}"]`);
      if (el) {
        forceScrollBottomUntilRef.current = 0;
        isNearBottomRef.current = false;
        pendingScrollMsgIdRef.current = null;
        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
        el.classList.remove('reply-jump-pulse');
        void el.offsetWidth;
        el.classList.add('reply-jump-pulse');
        setTimeout(() => {
          el.classList.remove('reply-jump-pulse');
        }, 3000);
        setPendingScrollMsgId(null);
        return;
      }
      attempts += 1;
      const missingInLoaded = !loadingMessages && messages.length > 0 && !messages.some((m) => String(m._id) === String(pendingScrollMsgId));
      if (attempts < 20 && !missingInLoaded) {
        retryTimer = setTimeout(tryScroll, 150);
      } else {
        pendingScrollMsgIdRef.current = null;
        setPendingScrollMsgId(null);
      }
    };
    const timer = setTimeout(tryScroll, 120);
    return () => {
      clearTimeout(timer);
      if (retryTimer) clearTimeout(retryTimer);
    };
  }, [pendingScrollMsgId, messages, activeGroup?._id, loadingMessages]);

  // Group members view & edit state
  const [showMembersModal, setShowMembersModal] = useState(false);
  const [groupMembers, setGroupMembers] = useState([]);
  const [loadingMembers, setLoadingMembers] = useState(false);
  const [isEditingMembers, setIsEditingMembers] = useState(false);
  const [editMemberIds, setEditMemberIds] = useState([]);

  // ── NEW CHAT ENHANCEMENT STATES ──
  // Voice Recording
  const [isRecordingAudio, setIsRecordingAudio] = useState(false);
  const [recordingSeconds, setRecordingSeconds] = useState(0);
  const mediaRecorderRef = useRef(null);
  const audioChunksRef = useRef([]);
  const recordingTimerRef = useRef(null);
  const recordingSecondsRef = useRef(0);
  const autoSendRef = useRef(false);
  const isPushToTalkRef = useRef(false);
  const recordingStartTimeRef = useRef(0);
  const touchStartYRef = useRef(null);
  const isCancelGestureRef = useRef(false);
  const [slideCancelActive, setSlideCancelActive] = useState(false);
  const activeGroupRef = useRef(activeGroup);
  const currentUserRef = useRef(currentUser);

  useEffect(() => {
    activeGroupRef.current = activeGroup;
  }, [activeGroup]);

  useEffect(() => {
    currentUserRef.current = currentUser;
  }, [currentUser]);

  // Quick Share Record Cards Modal
  const [showShareModal, setShowShareModal] = useState(false);
  const [shareRecordCategory, setShareRecordCategory] = useState('jobcard'); // 'jobcard' | 'design' | 'invoice' | 'complaint'
  const [shareRecordCompany, setShareRecordCompany] = useState(''); // '' = All Companies
  const [shareTargetRoomId, setShareTargetRoomId] = useState(''); // Direct target room
  const [shareRecordSearch, setShareRecordSearch] = useState('');
  const [shareRecordItems, setShareRecordItems] = useState([]);
  const [loadingShareItems, setLoadingShareItems] = useState(false);

  // Shared Media & Document Gallery Modal
  const [showGalleryModal, setShowGalleryModal] = useState(false);
  const [galleryTab, setGalleryTab] = useState('all'); // 'all' | 'image' | 'document' | 'audio'

  // Quoted Inline Reply state
  const [replyToMessage, setReplyToMessage] = useState(null);

  // Interactive Poll Modal State
  const [showPollModal, setShowPollModal] = useState(false);
  const [pollQuestion, setPollQuestion] = useState('');
  const [pollOptions, setPollOptions] = useState(['', '']);
  const [pollMultiSelect, setPollMultiSelect] = useState(false);
  const [submittingPoll, setSubmittingPoll] = useState(false);

  // Cross-Room Message Forwarding Modal State
  const [showForwardModal, setShowForwardModal] = useState(false);
  const [forwardTargetMsg, setForwardTargetMsg] = useState(null);
  const [forwardTargetRoomId, setForwardTargetRoomId] = useState('');
  const [forwardingMsg, setForwardingMsg] = useState(false);

  // Infinite Scroll Pagination State
  const [page, setPage] = useState(1);
  const [hasMoreMessages, setHasMoreMessages] = useState(true);
  const [loadingMoreMessages, setLoadingMoreMessages] = useState(false);
  const [isSendingMessage, setIsSendingMessage] = useState(false);
  const loadingOlderRef = useRef(false);
  const hasMoreMessagesRef = useRef(true);
  const chatScrollRef = useRef(null);
  const fetchAbortControllerRef = useRef(null);
  const msgFetchSeqRef = useRef(0);
  const [showScrollBottom, setShowScrollBottom] = useState(false);
  const [unreadBelowCount, setUnreadBelowCount] = useState(0);

  // Admin Clear All Data Modal State
  const [showClearAllModal, setShowClearAllModal] = useState(false);
  const [clearingData, setClearingData] = useState(false);

  // Direct In-Chat Task Creation State
  const [showChatTaskModal, setShowChatTaskModal] = useState(false);
  const [chatTaskForm, setChatTaskForm] = useState({
    title: '',
    description: '',
    priority: 'medium',
    dueDate: '',
    assignees: [],
    projectRef: '',
    clientName: ''
  });
  const [staffUsers, setStaffUsers] = useState([]);
  const [isCreatingChatTask, setIsCreatingChatTask] = useState(false);

  // Group Chat @mention State
  const [mentionQuery, setMentionQuery] = useState(null);
  const [mentionIndex, setMentionIndex] = useState(0);
  const [mentionedUserIds, setMentionedUserIds] = useState([]);
  const chatTextareaRef = useRef(null);

  const getTomorrowLocalDate = () => {
    const d = new Date();
    d.setDate(d.getDate() + 1);
    const year = d.getFullYear();
    const month = String(d.getMonth() + 1).padStart(2, '0');
    const day = String(d.getDate()).padStart(2, '0');
    return `${year}-${month}-${day}`;
  };

  useEffect(() => {
    api.getCommunicationStaff(100)
      .then(res => {
        const uList = Array.isArray(res) ? res : (res?.data || res?.results || []);
        if (Array.isArray(uList)) setStaffUsers(uList);
      })
      .catch(err => console.warn('Could not load staff users for chat task creation:', err));
  }, []);

  // Universal File Upload Hook for R2
  const { uploadFile: uploadChatFileToR2, progress: uploadChatProgress } = useFileUpload();

  // Escape Key Modal Dismissal
  useEffect(() => {
    const handleEscapeDismiss = (e) => {
      if (e.key === 'Escape') {
        if (showCopilotModal) {
          e.preventDefault();
          setShowCopilotModal(false);
          return;
        }
        if (showEmojiPicker) {
          e.preventDefault();
          setShowEmojiPicker(false);
          return;
        }
        if (mentionQuery !== null) {
          e.preventDefault();
          setMentionQuery(null);
          return;
        }
        if (activeMsgMenuId !== null) {
          e.preventDefault();
          setActiveMsgMenuId(null);
          return;
        }
        if (deleteTargetMsg !== null) {
          e.preventDefault();
          setDeleteTargetMsg(null);
          return;
        }
        if (showMobileActionMenu) setShowMobileActionMenu(false);
        else if (showMobileHeaderMenu) setShowMobileHeaderMenu(false);
        else if (showDesktopHeaderMenu) setShowDesktopHeaderMenu(false);
        else if (showNewDmModal) setShowNewDmModal(false);
        else if (showCreateGroupModal) setShowCreateGroupModal(false);
        else if (showMembersModal) setShowMembersModal(false);
        else if (showShareModal) setShowShareModal(false);
        else if (showGalleryModal) setShowGalleryModal(false);
        else if (showPollModal) setShowPollModal(false);
        else if (showForwardModal) setShowForwardModal(false);
        else if (showClearAllModal) setShowClearAllModal(false);
        else if (showChatTaskModal) setShowChatTaskModal(false);
        else if (showUserSettingsModal) setShowUserSettingsModal(false);
        else if (showGroupSettingsModal) setShowGroupSettingsModal(false);
        else if (showDialpad) setShowDialpad(false);
        else if (attachmentViewer) setAttachmentViewer(null);
      }
    };
    window.addEventListener('keydown', handleEscapeDismiss);
    return () => window.removeEventListener('keydown', handleEscapeDismiss);
  }, [
    showCopilotModal, showEmojiPicker, mentionQuery, activeMsgMenuId, deleteTargetMsg,
    showMobileActionMenu, showMobileHeaderMenu, showDesktopHeaderMenu,
    showNewDmModal, showCreateGroupModal, showMembersModal, showShareModal,
    showGalleryModal, showPollModal, showForwardModal, showClearAllModal,
    showChatTaskModal, showUserSettingsModal, showGroupSettingsModal, showDialpad, attachmentViewer
  ]);

  // ─── Real-Time Voice & Video Calling Handlers (WebRTC) ───
  useEffect(() => {
    activeCallRef.current = activeCall;
  }, [activeCall]);

  const formatDuration = (secs) => {
    const m = Math.floor(secs / 60);
    const s = secs % 60;
    return `${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
  };

  const setupAudioVisualizer = (stream) => {
    if (audioIntervalRef.current) {
      clearInterval(audioIntervalRef.current);
      audioIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      try { audioContextRef.current.close(); } catch (e) { }
      audioContextRef.current = null;
    }
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (AudioCtx && stream) {
        const ctx = new AudioCtx();
        audioContextRef.current = ctx;
        const source = ctx.createMediaStreamSource(stream);
        const analyser = ctx.createAnalyser();
        analyser.fftSize = 64;
        source.connect(analyser);
        const dataArray = new Uint8Array(analyser.frequencyBinCount);

        audioIntervalRef.current = setInterval(() => {
          analyser.getByteFrequencyData(dataArray);
          let sum = 0;
          for (let i = 0; i < dataArray.length; i++) sum += dataArray[i];
          const avg = sum / (dataArray.length || 1);
          setAudioLevel(Math.min(100, Math.round((avg / 255) * 100)));
        }, 120);
      }
    } catch (visErr) {
      console.warn('Audio visualizer setup warning:', visErr);
    }
  };

  // ── Web Audio Ringtone & Ringback Synthesizer (Zero asset dependencies) ──
  const ringtoneIntervalRef = useRef(null);
  const ringtoneAudioCtxRef = useRef(null);

  const playTone = (freq1, freq2, durationMs) => {
    try {
      const AudioCtx = window.AudioContext || window.webkitAudioContext;
      if (!AudioCtx) return;
      if (!ringtoneAudioCtxRef.current || ringtoneAudioCtxRef.current.state === 'closed') {
        ringtoneAudioCtxRef.current = new AudioCtx();
      }
      if (ringtoneAudioCtxRef.current.state === 'suspended') {
        ringtoneAudioCtxRef.current.resume().catch(() => { });
      }
      const ctx = ringtoneAudioCtxRef.current;
      const osc1 = ctx.createOscillator();
      const osc2 = ctx.createOscillator();
      const gainNode = ctx.createGain();

      osc1.type = 'sine';
      osc2.type = 'sine';
      osc1.frequency.setValueAtTime(freq1, ctx.currentTime);
      osc2.frequency.setValueAtTime(freq2, ctx.currentTime);

      gainNode.gain.setValueAtTime(0.22, ctx.currentTime);
      gainNode.gain.exponentialRampToValueAtTime(0.001, ctx.currentTime + durationMs / 1000);

      osc1.connect(gainNode);
      osc2.connect(gainNode);
      gainNode.connect(ctx.destination);

      osc1.start();
      osc2.start();
      osc1.stop(ctx.currentTime + durationMs / 1000);
      osc2.stop(ctx.currentTime + durationMs / 1000);
    } catch (e) {
      console.warn('Audio ringtone error:', e);
    }
  };

  const startIncomingRingtone = () => {
    stopCallRingtones();
    playTone(587.33, 880, 450);
    setTimeout(() => playTone(659.25, 987.77, 650), 500);
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate([350, 150, 350, 150, 600]); } catch (e) { }
    }
    ringtoneIntervalRef.current = setInterval(() => {
      playTone(587.33, 880, 450);
      setTimeout(() => playTone(659.25, 987.77, 650), 500);
      if (typeof navigator !== 'undefined' && navigator.vibrate) {
        try { navigator.vibrate([350, 150, 350, 150, 600]); } catch (e) { }
      }
    }, 2400);
  };

  const startOutgoingRingback = () => {
    stopCallRingtones();
    playTone(440, 480, 1200);
    ringtoneIntervalRef.current = setInterval(() => {
      playTone(440, 480, 1200);
    }, 3500);
  };

  const stopCallRingtones = () => {
    if (ringtoneIntervalRef.current) {
      clearInterval(ringtoneIntervalRef.current);
      ringtoneIntervalRef.current = null;
    }
    if (typeof navigator !== 'undefined' && navigator.vibrate) {
      try { navigator.vibrate(0); } catch (e) { }
    }
  };

  const triggerCallPushNotification = (data) => {
    // 1. Browser OS Push Notification
    try {
      if ('Notification' in window) {
        if (Notification.permission === 'granted') {
          const notif = new Notification(`📞 Incoming ${data.callType === 'video' ? 'Video' : 'Voice'} Call`, {
            body: `${data.callerName || 'Team Member'} is calling you on Elite Edition... Click to answer!`,
            icon: '/Logo.png',
            badge: '/Logo.png',
            tag: `call-${data.roomId}`,
            requireInteraction: true,
            vibrate: [300, 150, 300, 150, 400]
          });
          notif.onclick = () => {
            window.focus();
            notif.close();
          };
        } else if (Notification.permission === 'default') {
          Notification.requestPermission();
        }
      }
    } catch (e) {
      console.warn('Call Notification error:', e);
    }

    // 2. ServiceWorker Notification
    try {
      if ('serviceWorker' in navigator && navigator.serviceWorker.ready) {
        navigator.serviceWorker.ready.then((reg) => {
          reg.showNotification(`📞 Incoming ${data.callType === 'video' ? 'Video' : 'Voice'} Call`, {
            body: `${data.callerName || 'Team Member'} is calling you... Click to answer!`,
            icon: '/Logo.png',
            badge: '/Logo.png',
            tag: `call-${data.roomId}`,
            requireInteraction: true,
            vibrate: [300, 150, 300, 150, 400]
          }).catch(() => { });
        });
      }
    } catch (e) { }

    // 3. In-App Toast
    try {
      window.dispatchEvent(new CustomEvent('elite-push-notification', {
        detail: {
          title: `📞 Incoming ${data.callType === 'video' ? 'Video' : 'Voice'} Call`,
          message: `${data.callerName || 'Team Member'} is calling you. Click to Answer!`,
          type: 'warning',
          timestamp: Date.now()
        }
      }));
    } catch (e) { }
  };

  const initLocalMedia = async (type) => {
    if (localStreamRef.current) {
      try { localStreamRef.current.getTracks().forEach((t) => t.stop()); } catch (e) { }
      localStreamRef.current = null;
    }

    const constraints = type === 'video'
      ? { audio: true, video: { width: { ideal: 1280 }, height: { ideal: 720 } } }
      : { audio: true, video: false };

    let stream = null;
    try {
      if (typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
        stream = await navigator.mediaDevices.getUserMedia(constraints);
      }
    } catch (err) {
      console.warn('Initial getUserMedia capture failed, trying audio fallback:', err);
      try {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getUserMedia) {
          stream = await navigator.mediaDevices.getUserMedia({ audio: true, video: false });
        }
      } catch (err2) {
        console.error('Microphone capture failed:', err2);
      }
    }

    if (stream) {
      localStreamRef.current = stream;
      if (localVideoRef.current && type === 'video') {
        localVideoRef.current.srcObject = stream;
      }
      setupAudioVisualizer(stream);
    }
    return stream;
  };

  const createPeerConnection = (roomId) => {
    if (peerConnectionRef.current) {
      try { peerConnectionRef.current.close(); } catch (e) { }
      peerConnectionRef.current = null;
    }

    // Reset ICE candidates queue for fresh call handshake
    iceCandidatesQueue.current = [];

    const pc = new RTCPeerConnection({
      iceServers: ICE_SERVERS,
      iceCandidatePoolSize: 10
    });
    peerConnectionRef.current = pc;

    pc.onicecandidate = (event) => {
      if (event.candidate && socket && roomId) {
        const otherId = activeCallRef.current?.recipientId || activeCallRef.current?.callerId;
        socket.emit('webrtc-ice-candidate', {
          roomId,
          candidate: event.candidate,
          targetUserId: otherId,
          caller: activeCallRef.current?.callerId,
          recipientId: activeCallRef.current?.recipientId
        });
      }
    };

    pc.ontrack = (event) => {
      console.log('WebRTC ontrack received:', event.track.kind);
      const remoteStream = event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]);
      if (remoteAudioRef.current) {
        remoteAudioRef.current.srcObject = remoteStream;
        remoteAudioRef.current.play().catch((e) => console.warn('Remote audio autoplay:', e));
      }
      if (remoteVideoRef.current) {
        remoteVideoRef.current.srcObject = remoteStream;
        remoteVideoRef.current.play().catch((e) => console.warn('Remote video autoplay:', e));
      }
    };

    pc.onconnectionstatechange = () => {
      console.log('WebRTC connectionState:', pc.connectionState);
      if (pc.connectionState === 'connected') {
        if (callTimeoutRef.current) {
          clearTimeout(callTimeoutRef.current);
          callTimeoutRef.current = null;
        }
        stopCallRingtones();
        setActiveCall((prev) => (prev ? { ...prev, status: 'connected', error: null } : null));
      } else if (pc.connectionState === 'failed') {
        if (pc.restartIce) {
          pc.restartIce();
        }
      }
    };

    pc.oniceconnectionstatechange = () => {
      console.log('WebRTC iceConnectionState:', pc.iceConnectionState);
      if (pc.iceConnectionState === 'connected' || pc.iceConnectionState === 'completed') {
        if (callTimeoutRef.current) {
          clearTimeout(callTimeoutRef.current);
          callTimeoutRef.current = null;
        }
        stopCallRingtones();
        setActiveCall((prev) => (prev ? { ...prev, status: 'connected', error: null } : null));
      }
    };

    return pc;
  };

  const startCall = async (type = 'voice') => {
    if (!activeGroup) return;
    const recipient = activeGroup.displayName || activeGroup.name || 'Team Member';
    const recipientAvatar = activeGroup.avatar || null;
    const roomId = activeGroup._id;

    // Direct Colleague ID for 1-on-1 calls
    let recipientId = null;
    if (activeGroup.type === 'direct' && Array.isArray(activeGroup.members)) {
      const myId = String(currentUser?._id || currentUser?.id || '');
      const other = activeGroup.members.find((m) => {
        const mId = String(typeof m === 'object' ? (m._id || m.id) : m);
        return mId !== myId;
      });
      if (other) recipientId = typeof other === 'object' ? (other._id || other.id) : other;
    }

    const myId = currentUser?._id || currentUser?.id;

    setActiveCall({
      type,
      recipientName: recipient,
      recipientAvatar,
      status: 'calling',
      isMuted: false,
      isVideoOff: false,
      isSpeakerOn: true,
      isScreenSharing: false,
      error: null,
      roomId,
      recipientId,
      callerId: myId
    });
    setCallDuration(0);
    setShowDialpad(false);
    setDialpadDigits('');

    // Play outgoing ringback tone
    startOutgoingRingback();

    // 32-second auto-timeout if user does not answer / network unreachable
    if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
    callTimeoutRef.current = setTimeout(() => {
      if (activeCallRef.current && activeCallRef.current.status === 'calling') {
        stopCallRingtones();
        setActiveCall((prev) => (prev ? {
          ...prev,
          status: 'ended',
          error: 'User did not answer (Unavailable)'
        } : null));
        if (socket && roomId) {
          socket.emit('call-timeout', {
            roomId,
            caller: myId,
            recipientId
          });
          socket.emit('send-message', {
            roomId,
            senderId: myId,
            content: `Missed ${type === 'video' ? 'video' : 'voice'} call`,
            type: 'call-log',
            activityMeta: {
              callType: type,
              status: 'missed',
              timestamp: new Date().toISOString()
            }
          });
        }
        setTimeout(() => endCall(true), 2500);
      }
    }, 32000);

    const stream = await initLocalMedia(type);
    if (!stream) {
      stopCallRingtones();
      if (callTimeoutRef.current) clearTimeout(callTimeoutRef.current);
      setActiveCall((prev) => (prev ? {
        ...prev,
        status: 'ended',
        error: 'Microphone/Camera access denied. Please allow permission in browser settings.'
      } : null));
      setTimeout(() => endCall(false), 3000);
      return;
    }

    const pc = createPeerConnection(roomId);
    if (stream && pc) {
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    }

    if (socket && roomId) {
      socket.emit('call-user', {
        roomId,
        recipientId,
        recipientName: recipient,
        callType: type,
        caller: myId,
        callerName: currentUser?.name || currentUser?.username || 'Team Member',
        callerAvatar: currentUser?.avatar || null,
        isGroupCall: activeGroup.type !== 'direct',
      });
      if (activeGroup.type !== 'direct') {
        socket.emit('group-call-join', {
          roomId,
          userId: myId,
          name: currentUser?.name || currentUser?.username || 'Team Member',
          avatar: currentUser?.avatarUrl || null,
          callType: type,
        });
      }
    }
  };

  const closeAllMeshPeers = () => {
    peerConnectionsMapRef.current.forEach((pc) => {
      try { pc.close(); } catch {}
    });
    peerConnectionsMapRef.current.clear();
    iceCandidatesMapRef.current.clear();
    setGroupCallParticipants([]);
  };

  const createMeshPeerConnection = (roomId, peerUserId, peerName = 'Participant', peerAvatar = null) => {
    const pKey = String(peerUserId);
    const existing = peerConnectionsMapRef.current.get(pKey);
    if (existing) {
      try { existing.close(); } catch {}
    }

    const pc = new RTCPeerConnection({ iceServers: ICE_SERVERS, iceCandidatePoolSize: 10 });
    peerConnectionsMapRef.current.set(pKey, pc);
    if (!iceCandidatesMapRef.current.has(pKey)) iceCandidatesMapRef.current.set(pKey, []);

    if (localStreamRef.current) {
      localStreamRef.current.getTracks().forEach((track) => {
        try { pc.addTrack(track, localStreamRef.current); } catch {}
      });
    }

    pc.onicecandidate = (event) => {
      if (event.candidate && socket && roomId) {
        socket.emit('webrtc-ice-candidate', {
          roomId,
          candidate: event.candidate,
          targetUserId: pKey,
          caller: currentUser?._id || currentUser?.id,
        });
      }
    };

    pc.ontrack = (event) => {
      const remoteStream = event.streams && event.streams[0] ? event.streams[0] : new MediaStream([event.track]);
      setGroupCallParticipants((prev) => {
        const exists = prev.some((p) => String(p.userId) === pKey);
        if (exists) {
          return prev.map((p) => (String(p.userId) === pKey ? { ...p, stream: remoteStream, name: peerName || p.name } : p));
        }
        return [...prev, { userId: pKey, name: peerName, avatar: peerAvatar, stream: remoteStream, muted: false }];
      });
    };

    return pc;
  };

  const handleInviteUserToActiveCall = (userObj) => {
    const roomId = activeCallRef.current?.roomId || activeGroup?._id;
    const myId = currentUser?._id || currentUser?.id;
    const targetId = userObj?._id || userObj?.id;
    if (!socket || !roomId || !targetId) return;
    socket.emit('group-call-invite', {
      roomId,
      targetUserId: targetId,
      callType: activeCallRef.current?.type || 'video',
      caller: myId,
      callerName: currentUser?.name || currentUser?.username || 'Team Member',
      callerAvatar: currentUser?.avatarUrl || null,
      roomName: activeGroup?.name || 'Group Call',
    });
    showToast('Ringing Colleague', `Inviting ${userObj.name || userObj.username} to the call...`, 'info');
  };

  const endCall = (shouldEmit = true) => {
    stopCallRingtones();
    if (callTimeoutRef.current) {
      clearTimeout(callTimeoutRef.current);
      callTimeoutRef.current = null;
    }
    iceCandidatesQueue.current = [];
    closeAllMeshPeers();

    const currentRoomId = activeCallRef.current?.roomId || activeGroup?._id;
    if (shouldEmit && socket && currentRoomId) {
      socket.emit('group-call-leave', {
        roomId: currentRoomId,
        userId: currentUser?._id || currentUser?.id,
      });
      socket.emit('end-call', {
        roomId: currentRoomId,
        from: currentUser?._id || currentUser?.id,
        recipientId: activeCallRef.current?.recipientId,
        caller: activeCallRef.current?.callerId
      });
    }

    if (peerConnectionRef.current) {
      try {
        peerConnectionRef.current.close();
      } catch (e) { }
      peerConnectionRef.current = null;
    }

    if (remoteAudioRef.current) {
      remoteAudioRef.current.srcObject = null;
    }
    if (remoteVideoRef.current) {
      remoteVideoRef.current.srcObject = null;
    }

    if (localStreamRef.current) {
      try {
        localStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch (e) { }
      localStreamRef.current = null;
    }
    if (screenStreamRef.current) {
      try {
        screenStreamRef.current.getTracks().forEach((t) => t.stop());
      } catch (e) { }
      screenStreamRef.current = null;
    }
    if (audioIntervalRef.current) {
      clearInterval(audioIntervalRef.current);
      audioIntervalRef.current = null;
    }
    if (audioContextRef.current) {
      try {
        audioContextRef.current.close();
      } catch (e) { }
      audioContextRef.current = null;
    }
    if (callTimerRef.current) {
      clearInterval(callTimerRef.current);
      callTimerRef.current = null;
    }

    setAudioLevel(0);
    setActiveCall((prev) => (prev ? { ...prev, status: 'ended' } : null));
    setTimeout(() => {
      setActiveCall(null);
      setCallDuration(0);
      setShowDialpad(false);
      setDialpadDigits('');
    }, 1200);
  };

  const toggleMute = () => {
    setActiveCall((prev) => {
      if (!prev) return null;
      const nextMuted = !prev.isMuted;
      if (localStreamRef.current) {
        localStreamRef.current.getAudioTracks().forEach((t) => {
          t.enabled = !nextMuted;
        });
      }
      return { ...prev, isMuted: nextMuted };
    });
  };

  const toggleVideo = () => {
    setActiveCall((prev) => {
      if (!prev) return null;
      const nextVideoOff = !prev.isVideoOff;
      if (localStreamRef.current) {
        localStreamRef.current.getVideoTracks().forEach((t) => {
          t.enabled = !nextVideoOff;
        });
      }
      return { ...prev, isVideoOff: nextVideoOff };
    });
  };

  const toggleScreenShare = async () => {
    if (!activeCall) return;
    if (activeCall.isScreenSharing) {
      if (screenStreamRef.current) {
        try {
          screenStreamRef.current.getTracks().forEach((t) => t.stop());
        } catch (e) { }
        screenStreamRef.current = null;
      }
      if (localVideoRef.current && localStreamRef.current) {
        localVideoRef.current.srcObject = localStreamRef.current;
      }
      setActiveCall((prev) => ({ ...prev, isScreenSharing: false }));
    } else {
      try {
        if (typeof navigator !== 'undefined' && navigator.mediaDevices && navigator.mediaDevices.getDisplayMedia) {
          const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
          screenStreamRef.current = screenStream;
          if (localVideoRef.current) {
            localVideoRef.current.srcObject = screenStream;
          }
          screenStream.getVideoTracks()[0].onended = () => {
            setActiveCall((prev) => (prev ? { ...prev, isScreenSharing: false } : null));
            if (localVideoRef.current && localStreamRef.current) {
              localVideoRef.current.srcObject = localStreamRef.current;
            }
          };
          setActiveCall((prev) => ({ ...prev, isScreenSharing: true }));
        }
      } catch (err) {
        console.warn('Screen share canceled or denied:', err);
      }
    }
  };

  const answerIncomingCall = async () => {
    if (!incomingCall) return;
    stopCallRingtones();
    const type = incomingCall.callType || 'voice';
    const roomId = incomingCall.roomId;
    const callerName = incomingCall.callerName || 'Team Member';
    const callerId = incomingCall.caller || null;
    const myId = currentUser?._id || currentUser?.id;
    setIncomingCall(null);

    // Make sure callee is actively joined to the socket room
    if (socket && roomId) {
      socket.emit('join-room', roomId);
    }

    setActiveCall({
      type,
      recipientName: callerName,
      recipientAvatar: null,
      status: 'connected',
      isMuted: false,
      isVideoOff: false,
      isSpeakerOn: true,
      isScreenSharing: false,
      error: null,
      roomId,
      callerId,
      recipientId: myId
    });
    setCallDuration(0);
    setShowDialpad(false);
    setDialpadDigits('');

    const stream = await initLocalMedia(type);
    if (!stream) {
      stopCallRingtones();
      setActiveCall((prev) => (prev ? {
        ...prev,
        status: 'ended',
        error: 'Microphone/Camera access denied. Please allow permission in browser settings.'
      } : null));
      setTimeout(() => endCall(false), 3000);
      return;
    }

    const pc = createPeerConnection(roomId);
    if (stream && pc) {
      stream.getTracks().forEach((track) => pc.addTrack(track, stream));
    }

    if (socket && roomId) {
      socket.emit('accept-call', {
        roomId,
        caller: callerId,
        accepter: myId
      });
      if (incomingCall?.isGroupCall) {
        socket.emit('group-call-join', {
          roomId,
          userId: myId,
          name: currentUser?.name || currentUser?.username || 'Team Member',
          avatar: currentUser?.avatarUrl || null,
          callType: type,
        });
      }
    }
  };

  const handleHoldAndAcceptCallWaiting = async () => {
    if (!callWaiting) return;
    const waiting = callWaiting;
    setCallWaiting(null);
    endCall(true);
    setTimeout(() => {
      setIncomingCall(waiting);
    }, 250);
  };

  const handleDeclineCallWaiting = () => {
    if (!callWaiting) return;
    if (socket) {
      socket.emit('call-busy', {
        roomId: callWaiting.roomId,
        caller: callWaiting.caller,
        recipientId: currentUser?._id || currentUser?.id,
      });
    }
    setCallWaiting(null);
  };

  const declineIncomingCall = () => {
    if (!incomingCall) return;
    stopCallRingtones();
    if (socket && incomingCall.roomId) {
      socket.emit('decline-call', {
        roomId: incomingCall.roomId,
        caller: incomingCall.caller || null,
        decliner: currentUser?._id || currentUser?.id
      });
    }
    setIncomingCall(null);
  };

  // Timer effect when connected
  useEffect(() => {
    if (activeCall && activeCall.status === 'connected') {
      callTimerRef.current = setInterval(() => {
        setCallDuration((prev) => prev + 1);
      }, 1000);
    } else {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
    }
    return () => {
      if (callTimerRef.current) {
        clearInterval(callTimerRef.current);
        callTimerRef.current = null;
      }
    };
  }, [activeCall?.status]);

  // Attach video stream whenever localVideoRef or activeCall changes
  useEffect(() => {
    if (activeCall && (activeCall.type === 'video' || activeCall.isScreenSharing)) {
      if (localVideoRef.current) {
        const target = screenStreamRef.current || localStreamRef.current;
        if (target && localVideoRef.current.srcObject !== target) {
          localVideoRef.current.srcObject = target;
        }
      }
    }
  }, [activeCall?.type, activeCall?.isVideoOff, activeCall?.isScreenSharing]);

  const handleOpenTaskModalFromChat = () => {
    const tomorrowStr = getTomorrowLocalDate();

    let defaultAssignees = [];
    if (activeGroup?.type === 'direct' && Array.isArray(activeGroup.members)) {
      const myId = currentUser?._id || currentUser?.id;
      const otherMember = activeGroup.members.find(m => {
        const mId = typeof m === 'object' ? (m._id || m.id) : m;
        return String(mId) !== String(myId);
      });
      if (otherMember) {
        defaultAssignees = [typeof otherMember === 'object' ? (otherMember._id || otherMember.id) : otherMember];
      }
    }

    setChatTaskForm({
      title: '',
      description: '',
      priority: 'medium',
      dueDate: tomorrowStr,
      assignees: defaultAssignees,
      projectRef: activeGroup?.name || '',
      clientName: ''
    });
    setShowChatTaskModal(true);
  };

  const handleOpenTaskModalFromMsg = (msg) => {
    const tomorrowStr = getTomorrowLocalDate();

    const senderName = typeof msg.senderId === 'object' ? (msg.senderId?.name || msg.senderId?.username) : (msg.senderName || 'Staff Member');
    const text = msg.content || msg.text || '';
    const firstLine = text.split('\n')[0].trim();
    const suggestedTitle = firstLine ? (firstLine.length > 70 ? firstLine.slice(0, 67) + '...' : firstLine) : 'Task from Chat';

    let defaultAssignees = [];
    if (activeGroup?.type === 'direct' && Array.isArray(activeGroup.members)) {
      const myId = currentUser?._id || currentUser?.id;
      const otherMember = activeGroup.members.find(m => {
        const mId = typeof m === 'object' ? (m._id || m.id) : m;
        return String(mId) !== String(myId);
      });
      if (otherMember) {
        defaultAssignees = [typeof otherMember === 'object' ? (otherMember._id || otherMember.id) : otherMember];
      }
    } else if (msg.senderId) {
      const sId = typeof msg.senderId === 'object' ? (msg.senderId._id || msg.senderId.id) : msg.senderId;
      if (sId) defaultAssignees = [sId];
    }

    const jobMatch = text.match(/#?(\d{3,6})/);
    const projectRef = jobMatch ? `Job #${jobMatch[1]}` : (activeGroup?.name || '');

    setChatTaskForm({
      title: suggestedTitle,
      description: `Reference: Message by ${senderName} in ${activeGroup?.name || 'Chat'}:\n"${text}"`,
      priority: msg.priority === 'urgent' ? 'urgent' : 'medium',
      dueDate: tomorrowStr,
      assignees: defaultAssignees,
      projectRef: projectRef,
      clientName: ''
    });
    setShowChatTaskModal(true);
  };

  const handleSubmitChatTask = async (e) => {
    e.preventDefault();
    if (!chatTaskForm.title.trim()) {
      alert('Please enter a task title.');
      return;
    }
    setIsCreatingChatTask(true);
    try {
      const myId = currentUser?._id || currentUser?.id;
      const myName = currentUser?.name || currentUser?.username || 'Staff User';

      const res = await api.createTask({
        title: chatTaskForm.title.trim(),
        description: chatTaskForm.description.trim(),
        priority: chatTaskForm.priority,
        status: 'To Do',
        projectRef: chatTaskForm.projectRef.trim(),
        clientName: chatTaskForm.clientName.trim(),
        dueDate: chatTaskForm.dueDate || undefined,
        assignees: chatTaskForm.assignees && chatTaskForm.assignees.length > 0 ? chatTaskForm.assignees : (myId ? [myId] : []),
        createdBy: myId,
        createdByName: myName
      });

      if (res.success && res.data) {
        const task = res.data;
        const assigneeNames = Array.isArray(chatTaskForm.assignees) && chatTaskForm.assignees.length > 0
          ? chatTaskForm.assignees.map(aId => {
            const matched = staffUsers.find(u => String(u._id || u.id) === String(aId));
            return matched?.name || matched?.username || 'Staff';
          }).join(', ')
          : myName;

        // Post chat confirmation
        if (activeGroup?._id) {
          const chatNotice = `📋 *Task Created:* "${task.title}"\n🎯 Assigned to: ${assigneeNames}\n⚡ Priority: ${task.priority.toUpperCase()} | Due: ${task.dueDate ? task.dueDate.split('T')[0] : 'N/A'}`;
          try {
            const clientMsgId = 'client_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
            await api.sendCommunicationMessage(activeGroup._id, {
              roomId: activeGroup._id,
              senderId: myId,
              clientMsgId,
              content: chatNotice,
              priority: task.priority === 'urgent' ? 'urgent' : 'normal'
            });
          } catch (mErr) {
            console.warn('Could not post chat notice for task creation:', mErr);
          }
        }

        window.dispatchEvent(new CustomEvent('elite-data-refresh', { detail: 'task' }));
        setShowChatTaskModal(false);
      }
    } catch (err) {
      alert('Failed to create task: ' + err.message);
    } finally {
      setIsCreatingChatTask(false);
    }
  };

  const handleDeleteMessage = (msgOrId, canDeleteForEveryoneOverride = null) => {
    if (!msgOrId) return;
    const myIdStr = String(currentUser?._id || currentUser?.id || '');
    const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin' || currentUser?.role === 'super_admin' || currentUser?.isAdmin || currentUser?.isMainAdmin;
    const found = typeof msgOrId === 'object' ? msgOrId : messages.find((m) => String(m._id) === String(msgOrId));
    if (found?.isDeleted) return;

    const targetId = typeof msgOrId === 'object' ? String(msgOrId._id || msgOrId.id) : String(msgOrId);
    const rawText = (found?.isEncrypted && decryptedMap[found?._id]) ? decryptedMap[found._id] : found?.content;
    const text = decodeHtmlEntities(rawText) || (found?.attachment?.fileName ? `Attachment: ${found.attachment.fileName}` : 'Message');
    const senderIdStr = String(typeof found?.senderId === 'object' ? (found.senderId?._id || found.senderId?.id) : (found?.senderId || ''));
    const isSender = Boolean(myIdStr && senderIdStr === myIdStr);
    const isWithin24h = (Date.now() - new Date(found?.createdAt || Date.now()).getTime()) < 24 * 60 * 60 * 1000;
    const canDeleteForEveryone = canDeleteForEveryoneOverride !== null
      ? Boolean(canDeleteForEveryoneOverride)
      : Boolean(isAdmin || (isSender && isWithin24h));

    setDeleteTargetMsg({
      id: targetId,
      text,
      senderName: found?.senderName || found?.senderId?.name || '',
      canDeleteForEveryone,
    });
  };

  const confirmDeleteMessage = async (messageId, scope = 'everyone') => {
    if (!messageId) return;
    setDeleteTargetMsg(null);

    if (String(messageId).startsWith('temp_')) {
      setMessages((prev) => prev.filter((m) => String(m._id) !== String(messageId) && m.clientMsgId !== messageId));
      return;
    }

    // Clear any cached plaintext for deleted message so search & quotes never leak old content
    setDecryptedMap((prev) => {
      if (!prev[messageId]) return prev;
      const next = { ...prev };
      delete next[messageId];
      return next;
    });

    const prevMessagesSnapshot = messages;
    const prevGroupsSnapshot = groups;

    // Optimistic UI update immediately on confirmation
    setMessages((prev) => {
      const next = scope === 'me'
        ? prev.filter((m) => String(m._id) !== String(messageId))
        : prev.map((m) =>
            String(m._id) === String(messageId)
              ? { ...m, content: 'This message was deleted', isDeleted: true, attachment: null }
              : m
          );
      if (activeGroup?._id) {
        messagesCacheRef.current[activeGroup._id] = next;
      }
      return next;
    });

    if (scope !== 'me') {
      setGroups((prevGroups) =>
        prevGroups.map((g) => {
          if (String(g._id) === String(activeGroup?._id)) {
            if (g.lastMessage && String(g.lastMessage._id || g.lastMessage) === String(messageId)) {
              return {
                ...g,
                lastMessage: {
                  ...(typeof g.lastMessage === 'object' ? g.lastMessage : {}),
                  content: 'This message was deleted',
                  isDeleted: true
                }
              };
            }
          }
          return g;
        })
      );
    }

    try {
      const res = await api.deleteCommunicationMessage(messageId, scope);
      if (res && res.success) {
        const myIdForDb = currentUser?._id || currentUser?.id;
        if (scope === 'me') {
          idbRemoveMessage(messageId).catch(() => { });
        } else {
          if (myIdForDb && activeGroup?._id) {
            const existing = (messagesCacheRef.current[activeGroup._id] || []).find((m) => String(m._id) === String(messageId));
            if (existing) {
              idbAppendMessage({ ...existing, content: 'This message was deleted', isDeleted: true, attachment: null }, `${myIdForDb}_${activeGroup._id}`).catch(() => { });
            }
          }
          if (socket) {
            socket.emit('delete-message', { messageId, roomId: activeGroup?._id });
          }
        }
      } else {
        setMessages(prevMessagesSnapshot);
        setGroups(prevGroupsSnapshot);
        if (activeGroup?._id) messagesCacheRef.current[activeGroup._id] = prevMessagesSnapshot;
        alert(res?.message || 'Failed to delete message');
      }
    } catch (err) {
      setMessages(prevMessagesSnapshot);
      setGroups(prevGroupsSnapshot);
      if (activeGroup?._id) messagesCacheRef.current[activeGroup._id] = prevMessagesSnapshot;
      alert(err.message || 'Failed to delete message');
    }
  };

  const socket = useSocket();
  const chatBottomRef = useRef(null);
  const fileInputRef = useRef(null);

  // Ref to track activeGroup._id without triggering re-render loops / closure bugs
  const activeGroupIdRef = useRef(null);
  const messagesCacheRef = useRef({});

  useEffect(() => {
    activeGroupIdRef.current = activeGroup?._id;
  }, [activeGroup?._id]);

  // Keep in-memory cache synchronized with current messages without cross-room pollution
  useEffect(() => {
    if (activeGroup?._id && Array.isArray(messages) && messages.length > 0) {
      const firstWithRoom = messages.find((m) => m && m.roomId);
      if (firstWithRoom && String(firstWithRoom.roomId) === String(activeGroup._id)) {
        messagesCacheRef.current[activeGroup._id] = messages;
      }
    }
  }, [activeGroup?._id, messages]);

  // Initialize Socket.io connection listeners & fetch groups & user directory
  useEffect(() => {
    fetchGroups(false);

    const uId = currentUser?._id || currentUser?.id;
    if (uId) {
      api.getCommunicationUsers(uId).then((res) => {
        if (res.success && res.data) {
          setAllUsers(res.data);
        }
      }).catch((e) => console.warn('Failed to fetch initial staff users:', e));
    }

    if (!socket) return;

    const handleConnect = () => {
      setIsSocketConnected(true);
      if (uId) {
        socket.emit('register-user', uId);
      }
      if (activeGroupIdRef.current) {
        socket.emit('join-room', activeGroupIdRef.current);
      }
    };

    const handleDisconnect = () => {
      setIsSocketConnected(false);
    };

    const handleConnectError = () => {
      setIsSocketConnected(false);
    };

    if (socket.connected) {
      handleConnect();
    } else {
      setIsSocketConnected(false);
    }

    const handleReceiveMessage = (msg) => {
      const currentActiveId = activeGroupIdRef.current;
      if (uId && msg?.roomId && msg?._id) {
        idbAppendMessage({ ...msg, isOptimistic: false }, `${uId}_${msg.roomId}`).catch(() => { });
        const existingRoomMsgs = messagesCacheRef.current[msg.roomId];
        if (Array.isArray(existingRoomMsgs)) {
          const cleaned = existingRoomMsgs.filter((m) => !(m.isOptimistic && ((m.clientMsgId && msg.clientMsgId && m.clientMsgId === msg.clientMsgId) || String(m._id) === String(msg._id))));
          messagesCacheRef.current[msg.roomId] = mergeMessages(cleaned, [{ ...msg, isOptimistic: false }]);
        }
      }
      if (currentActiveId && String(msg.roomId) === String(currentActiveId)) {
        if (!isNearBottomRef.current) {
          setShowScrollBottom(true);
          setUnreadBelowCount((c) => c + 1);
        }
        setMessages((prev) => {
          // Filter out matching optimistic placeholder if real message arrives
          const filtered = prev.filter((m) => !(m.isOptimistic && ((m.clientMsgId && msg.clientMsgId && m.clientMsgId === msg.clientMsgId) || m.content === msg.content || String(m._id) === String(msg._id))));
          return mergeMessages(filtered, [{ ...msg, isOptimistic: false }]);
        });
        if (socket && uId && canMarkChatAsRead()) {
          socket.emit('read-room-messages', { roomId: currentActiveId, userId: uId });
        }
      }

      if (socket && uId && msg && msg.roomId) {
        socket.emit('sync-delivered', { roomId: msg.roomId, userId: uId });
      }

      let roomKnownLocally = false;
      setGroups((prevGroups) => {
        return prevGroups.map((g) => {
          if (String(g._id) === String(msg.roomId)) {
            roomKnownLocally = true;
            const isCurrentActive = currentActiveId && String(g._id) === String(currentActiveId) && canMarkChatAsRead();
            const newUnread = isCurrentActive ? 0 : (g.unreadCount || 0) + 1;
            return {
              ...g,
              lastMessage: msg,
              unreadCount: newUnread,
              updatedAt: msg.createdAt || new Date().toISOString()
            };
          }
          return g;
        }).sort((a, b) => new Date(b.updatedAt || 0) - new Date(a.updatedAt || 0));
      });

      // Emergency SOS chime & vibration if message is urgent
      if (msg.priority === 'urgent') {
        const senderId = typeof msg.senderId === 'object' ? (msg.senderId._id || msg.senderId.id) : msg.senderId;
        if (String(senderId) !== String(uId)) {
          try {
            if (!chatSoundMuted) {
              const AudioCtx = window.AudioContext || window.webkitAudioContext;
              if (AudioCtx) {
                const ctx = new AudioCtx();
                const osc = ctx.createOscillator();
                const gain = ctx.createGain();
                osc.type = 'sawtooth';
                osc.frequency.setValueAtTime(880, ctx.currentTime);
                osc.frequency.setValueAtTime(440, ctx.currentTime + 0.12);
                osc.frequency.setValueAtTime(880, ctx.currentTime + 0.24);
                gain.gain.setValueAtTime(0.3, ctx.currentTime);
                gain.gain.exponentialRampToValueAtTime(0.01, ctx.currentTime + 0.38);
                osc.connect(gain);
                gain.connect(ctx.destination);
                osc.start();
                osc.stop(ctx.currentTime + 0.38);
              }
            }
            if (typeof navigator !== 'undefined' && navigator.vibrate) {
              navigator.vibrate([300, 100, 300]);
            }
          } catch (e) { }
        }
      } else if (!chatSoundMuted) {
        const senderId = typeof msg.senderId === 'object' ? (msg.senderId._id || msg.senderId.id) : msg.senderId;
        if (String(senderId) !== String(uId)) {
          const rTone = chatPrefs?.roomTones?.[String(msg.roomId)] || 'default';
          if (rTone !== 'silent') playRoomNotificationTone(rTone);
        }
      }

      if (!roomKnownLocally) {
        fetchGroups(false);
      }
    };

    const handleAck = (data) => {
      if (data && data.messageId) {
        setMessages((prev) =>
          prev.map((m) =>
            String(m._id) === String(data.messageId)
              ? { ...m, acknowledgments: data.acknowledgments }
              : m
          )
        );
      }
    };

    const handleActivity = () => {
      // Room lists stay synced via receive-message and socket events without redundant HTTP /groups polls
    };

    const handleReaction = (data) => {
      if (data && data.messageId) {
        setMessages((prev) =>
          prev.map((m) =>
            String(m._id) === String(data.messageId)
              ? { ...m, reactions: data.reactions }
              : m
          )
        );
      }
    };

    const handleEdited = (data) => {
      if (data && data.messageId) {
        setMessages((prev) =>
          prev.map((m) =>
            String(m._id) === String(data.messageId)
              ? { ...m, content: data.newContent, isEdited: true, isEncrypted: false }
              : m
          )
        );
        setDecryptedMap((prev) => ({ ...prev, [data.messageId]: data.newContent }));
      }
    };

    const handleDeleted = (data) => {
      if (data && data.messageId) {
        setDecryptedMap((prev) => {
          if (!prev[data.messageId]) return prev;
          const next = { ...prev };
          delete next[data.messageId];
          return next;
        });
        setMessages((prev) =>
          prev.map((m) =>
            String(m._id) === String(data.messageId)
              ? { ...m, content: 'This message was deleted', isDeleted: true, attachment: null }
              : m
          )
        );
        setGroups((prevGroups) =>
          prevGroups.map((g) => {
            if (!data.roomId || String(g._id) === String(data.roomId)) {
              if (g.lastMessage && String(g.lastMessage._id || g.lastMessage) === String(data.messageId)) {
                return {
                  ...g,
                  lastMessage: {
                    ...(typeof g.lastMessage === 'object' ? g.lastMessage : {}),
                    content: 'This message was deleted',
                    isDeleted: true
                  }
                };
              }
            }
            return g;
          })
        );
      }
    };

    const handlePinUpdated = (data) => {
      if (data && data.messageId) {
        setMessages((prev) =>
          prev.map((m) =>
            String(m._id) === String(data.messageId)
              ? { ...m, isPinned: data.isPinned }
              : m
          )
        );
      }
    };

    const handleRoomMessagesRead = (data) => {
      if (data && data.userId && data.roomId) {
        const currentActiveId = activeGroupIdRef.current;
        if (currentActiveId && String(data.roomId) === String(currentActiveId)) {
          setMessages((prev) =>
            prev.map((m) => {
              const myId = String(currentUser?._id || currentUser?.id || '');
              const readArr = m.readBy ? m.readBy.map((u) => String(typeof u === 'object' ? (u._id || u.id) : u)) : [];
              if (!readArr.includes(String(data.userId))) {
                return { ...m, readBy: [...(m.readBy || []), data.userId] };
              }
              return m;
            })
          );
        }
      }
    };

    const handleMessagesDelivered = (data) => {
      if (data && data.roomId) {
        const currentActiveId = activeGroupIdRef.current;
        if (currentActiveId && String(data.roomId) === String(currentActiveId)) {
          setMessages((prev) =>
            prev.map((m) => {
              const myId = String(currentUser?._id || currentUser?.id || '');
              const senderId = String(typeof m.senderId === 'object' ? (m.senderId?._id || m.senderId?.id) : m.senderId);
              if (senderId === myId) {
                const currentDelivered = Array.isArray(m.deliveredTo) ? m.deliveredTo.map(String) : [];
                if (!currentDelivered.includes(String(data.userId))) {
                  return {
                    ...m,
                    deliveredTo: [...(m.deliveredTo || []), data.userId],
                    status: m.status === 'read' ? 'read' : 'delivered'
                  };
                }
              }
              return m;
            })
          );
        }
      }
    };

    const handlePollUpdated = (data) => {
      if (data && data.messageId && data.pollMeta) {
        setMessages((prev) =>
          prev.map((m) =>
            String(m._id) === String(data.messageId)
              ? { ...m, pollMeta: data.pollMeta }
              : m
          )
        );
      }
    };

    const handleDataCleared = () => {
      setMessages([]);
      fetchGroups(true);
    };

    const handleIncomingCall = (data) => {
      if (data && data.roomId) {
        const myId = String(currentUser?._id || currentUser?.id || '');
        if (data.caller && String(data.caller) === myId) return; // Don't ring self
        if (activeCallRef.current) {
          setCallWaiting(data);
          return;
        }
        setIncomingCall(data);
        startIncomingRingtone();
        triggerCallPushNotification(data);
      }
    };

    const handleCallAccepted = async (data) => {
      if (callTimeoutRef.current) {
        clearTimeout(callTimeoutRef.current);
        callTimeoutRef.current = null;
      }
      stopCallRingtones();
      setActiveCall((prev) => (prev ? { ...prev, status: 'connected' } : null));
      const pc = peerConnectionRef.current;
      const rId = activeCallRef.current?.roomId || activeGroupIdRef.current;
      const myId = currentUser?._id || currentUser?.id;
      const otherId = data?.accepter || activeCallRef.current?.recipientId;

      if (pc && rId) {
        try {
          const offer = await pc.createOffer();
          await pc.setLocalDescription(offer);
          if (socket) {
            socket.emit('webrtc-offer', {
              roomId: rId,
              offer,
              caller: myId,
              recipientId: otherId
            });
          }
        } catch (err) {
          console.error('Failed to create WebRTC offer:', err);
        }
      }
    };

    const handleWebRtcOffer = async (data) => {
      if (!data || !data.offer) return;
      const myId = currentUser?._id || currentUser?.id;
      if (data.isMesh && data.fromUserId) {
        try {
          const pcMesh = createMeshPeerConnection(data.roomId, data.fromUserId, data.fromName || 'Participant');
          await pcMesh.setRemoteDescription(new RTCSessionDescription(data.offer));
          const buffered = iceCandidatesMapRef.current.get(String(data.fromUserId)) || [];
          while (buffered.length > 0) {
            const c = buffered.shift();
            try { await pcMesh.addIceCandidate(c); } catch {}
          }
          const answer = await pcMesh.createAnswer();
          await pcMesh.setLocalDescription(answer);
          socket?.emit('webrtc-answer', {
            roomId: data.roomId,
            answer,
            isMesh: true,
            fromUserId: myId,
            fromName: currentUser?.name || currentUser?.username || 'Participant',
            targetUserId: String(data.fromUserId),
          });
        } catch (err) {
          console.error('Mesh WebRTC offer failed:', err);
        }
        return;
      }
      const pc = peerConnectionRef.current;
      if (pc) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.offer));
          // Drain buffered candidates
          while (iceCandidatesQueue.current.length > 0) {
            const cand = iceCandidatesQueue.current.shift();
            try { await pc.addIceCandidate(cand); } catch (e) { }
          }
          const answer = await pc.createAnswer();
          await pc.setLocalDescription(answer);
          if (socket && data.roomId) {
            socket.emit('webrtc-answer', {
              roomId: data.roomId,
              answer,
              caller: data.caller,
              recipientId: myId
            });
          }
        } catch (err) {
          console.error('Failed to handle WebRTC offer:', err);
        }
      }
    };

    const handleWebRtcAnswer = async (data) => {
      if (!data || !data.answer) return;
      if (data.isMesh && data.fromUserId) {
        const pcMesh = peerConnectionsMapRef.current.get(String(data.fromUserId));
        if (pcMesh) {
          try {
            await pcMesh.setRemoteDescription(new RTCSessionDescription(data.answer));
            const buffered = iceCandidatesMapRef.current.get(String(data.fromUserId)) || [];
            while (buffered.length > 0) {
              const c = buffered.shift();
              try { await pcMesh.addIceCandidate(c); } catch {}
            }
          } catch {}
        }
        return;
      }
      const pc = peerConnectionRef.current;
      if (pc) {
        try {
          await pc.setRemoteDescription(new RTCSessionDescription(data.answer));
          // Drain buffered candidates
          while (iceCandidatesQueue.current.length > 0) {
            const cand = iceCandidatesQueue.current.shift();
            try { await pc.addIceCandidate(cand); } catch (e) { }
          }
        } catch (err) {
          console.error('Failed to handle WebRTC answer:', err);
        }
      }
    };

    const handleWebRtcIceCandidate = async (data) => {
      if (!data || !data.candidate) return;
      const candidate = new RTCIceCandidate(data.candidate);
      if (data.caller && peerConnectionsMapRef.current.has(String(data.caller))) {
        const pcMesh = peerConnectionsMapRef.current.get(String(data.caller));
        if (pcMesh.remoteDescription && pcMesh.remoteDescription.type) {
          try { await pcMesh.addIceCandidate(candidate); } catch {}
        } else {
          const list = iceCandidatesMapRef.current.get(String(data.caller)) || [];
          list.push(candidate);
          iceCandidatesMapRef.current.set(String(data.caller), list);
        }
        return;
      }
      const pc = peerConnectionRef.current;
      if (pc) {
        if (pc.remoteDescription && pc.remoteDescription.type) {
          try {
            await pc.addIceCandidate(candidate);
          } catch (err) {
            console.warn('Failed to add ICE candidate:', err);
          }
        } else {
          iceCandidatesQueue.current.push(candidate);
        }
      }
    };

    const handleCallFailed = (data) => {
      if (callTimeoutRef.current) {
        clearTimeout(callTimeoutRef.current);
        callTimeoutRef.current = null;
      }
      stopCallRingtones();
      const callSnapshot = activeCallRef.current;
      if (callSnapshot && callSnapshot.roomId && socket) {
        socket.emit('send-message', {
          roomId: callSnapshot.roomId,
          senderId: currentUser?._id || currentUser?.id,
          content: `Missed ${callSnapshot.type === 'video' ? 'video' : 'voice'} call (User unavailable)`,
          type: 'call-log',
          activityMeta: {
            callType: callSnapshot.type || 'voice',
            status: 'missed',
            timestamp: new Date().toISOString()
          }
        });
      }
      setActiveCall((prev) => (prev ? {
        ...prev,
        status: 'ended',
        error: data?.message || 'User is currently offline or unreachable'
      } : null));
      setTimeout(() => endCall(false), 3000);
    };

    const handleCallDeclined = () => {
      stopCallRingtones();
      setActiveCall((prev) => (prev ? { ...prev, status: 'ended', error: 'Call declined by user' } : null));
      setTimeout(() => setActiveCall(null), 1800);
    };

    const handleCallEnded = () => {
      stopCallRingtones();
      endCall(false);
    };

    const handlePresenceSync = (onlineIds) => {
      if (Array.isArray(onlineIds)) {
        setOnlineUserIds(new Set(onlineIds.map(String)));
      }
    };

    const handleUserTyping = (data) => {
      if (!data) return;
      const { roomId, username, isTyping } = data;
      if (activeGroupRef.current && String(activeGroupRef.current._id) === String(roomId)) {
        setTypingUsers((prev) => {
          const uName = username || 'Someone';
          if (isTyping) {
            if (!prev.includes(uName)) return [...prev, uName];
            return prev;
          } else {
            return prev.filter((u) => u !== uName);
          }
        });
      }
    };

    socket.on('connect', handleConnect);
    socket.on('disconnect', handleDisconnect);
    socket.on('connect_error', handleConnectError);
    socket.on('receive-message', handleReceiveMessage);
    socket.on('message-acknowledged', handleAck);
    socket.on('activity-notification', handleActivity);
    socket.on('message-reaction-updated', handleReaction);
    socket.on('message-edited', handleEdited);
    socket.on('message-deleted', handleDeleted);
    const handleTranscriptUpdated = (data) => {
      if (data && data.messageId && typeof data.transcript === 'string') {
        const currentActiveId = activeGroupIdRef.current;
        if (!currentActiveId || !data.roomId || String(data.roomId) === String(currentActiveId)) {
          setMessages((prev) =>
            prev.map((m) => (String(m._id) === String(data.messageId) ? { ...m, transcript: data.transcript } : m))
          );
        }
      }
    };

    socket.on('message-pin-updated', handlePinUpdated);
    socket.on('message-transcript-updated', handleTranscriptUpdated);
    socket.on('room-messages-read', handleRoomMessagesRead);
    socket.on('messages-delivered', handleMessagesDelivered);
    socket.on('poll-updated', handlePollUpdated);
    const handleChatCleared = (data) => {
      if (data?.roomId) {
        delete messagesCacheRef.current[data.roomId];
      }
      if (data && activeGroupRef.current && String(activeGroupRef.current._id) === String(data.roomId)) {
        setMessages([]);
      }
      fetchGroups(false);
    };
    const handleGroupUpdated = (data) => {
      if (!data || !data._id) return;
      setGroups((prev) => prev.map((g) => (String(g._id) === String(data._id) ? { ...g, ...data } : g)));
      if (activeGroupRef.current && String(activeGroupRef.current._id) === String(data._id)) {
        setActiveGroup((prev) => (prev ? { ...prev, ...data } : prev));
      }
    };
    const handleRoomDisappearUpdated = (data) => {
      if (!data || !data.groupId) return;
      setGroups((prev) => prev.map((g) => (String(g._id) === String(data.groupId) ? { ...g, disappearAfterSec: data.disappearAfterSec } : g)));
      if (activeGroupRef.current && String(activeGroupRef.current._id) === String(data.groupId)) {
        setActiveGroup((prev) => (prev ? { ...prev, disappearAfterSec: data.disappearAfterSec } : prev));
      }
    };
    const handleMessageUpdated = (data) => {
      if (!data || !data._id) return;
      setMessages((prev) => prev.map((m) => (String(m._id) === String(data._id) ? { ...m, ...data } : m)));
    };
    const handleMessageReminderDue = (rem) => {
      if (!rem) return;
      playRoomNotificationTone('bell');
      soundEffects.playMilestone?.();
      setDueReminderBanner(rem);
      showToast('⏰ Message Reminder', rem.snippet || 'You have a scheduled message reminder.', 'info');
      setMyReminders((prev) => prev.filter((item) => String(item._id) !== String(rem._id)));
    };
    const handleGroupCallParticipantJoined = async (data) => {
      const p = data?.participant;
      const myId = String(currentUser?._id || currentUser?.id || '');
      if (!p?.userId || String(p.userId) === myId || !activeCallRef.current) return;
      try {
        const pcMesh = createMeshPeerConnection(data.roomId, p.userId, p.name, p.avatar);
        const offer = await pcMesh.createOffer();
        await pcMesh.setLocalDescription(offer);
        socket?.emit('webrtc-offer', {
          roomId: data.roomId,
          offer,
          isMesh: true,
          fromUserId: myId,
          fromName: currentUser?.name || currentUser?.username || 'Participant',
          targetUserId: String(p.userId),
        });
      } catch {}
    };
    const handleGroupCallParticipantLeft = (data) => {
      const uid = String(data?.userId || '');
      if (!uid) return;
      const pc = peerConnectionsMapRef.current.get(uid);
      if (pc) {
        try { pc.close(); } catch {}
        peerConnectionsMapRef.current.delete(uid);
      }
      setGroupCallParticipants((prev) => prev.filter((p) => String(p.userId) !== uid));
    };
    const handleCallBusy = (data) => {
      showToast('On Another Call', data?.message || 'Colleague is busy on another call.', 'info');
    };
    const handleLiveLocationUpdate = (data) => {
      if (!data?.messageId || !data?.locationMeta) return;
      setMessages((prev) => prev.map((m) => (String(m._id) === String(data.messageId) ? { ...m, locationMeta: data.locationMeta } : m)));
    };

    socket.on('communication-data-cleared', handleDataCleared);
    socket.on('chat-cleared', handleChatCleared);
    socket.on('group-updated', handleGroupUpdated);
    socket.on('room-disappear-updated', handleRoomDisappearUpdated);
    socket.on('message-updated', handleMessageUpdated);
    socket.on('message-reminder-due', handleMessageReminderDue);
    socket.on('presence-sync', handlePresenceSync);
    socket.on('user-typing', handleUserTyping);
    socket.on('incoming-call', handleIncomingCall);
    socket.on('call-accepted', handleCallAccepted);
    socket.on('call-declined', handleCallDeclined);
    socket.on('call-ended', handleCallEnded);
    socket.on('call-failed', handleCallFailed);
    socket.on('webrtc-offer', handleWebRtcOffer);
    socket.on('webrtc-answer', handleWebRtcAnswer);
    socket.on('webrtc-ice-candidate', handleWebRtcIceCandidate);
    socket.on('group-call-participant-joined', handleGroupCallParticipantJoined);
    socket.on('group-call-participant-left', handleGroupCallParticipantLeft);
    socket.on('call-busy', handleCallBusy);
    socket.on('live-location-update', handleLiveLocationUpdate);

    return () => {
      socket.off('connect', handleConnect);
      socket.off('disconnect', handleDisconnect);
      socket.off('connect_error', handleConnectError);
      socket.off('receive-message', handleReceiveMessage);
      socket.off('message-acknowledged', handleAck);
      socket.off('activity-notification', handleActivity);
      socket.off('message-reaction-updated', handleReaction);
      socket.off('message-edited', handleEdited);
      socket.off('message-deleted', handleDeleted);
      socket.off('message-pin-updated', handlePinUpdated);
      socket.off('message-transcript-updated', handleTranscriptUpdated);
      socket.off('room-messages-read', handleRoomMessagesRead);
      socket.off('messages-delivered', handleMessagesDelivered);
      socket.off('poll-updated', handlePollUpdated);
      socket.off('communication-data-cleared', handleDataCleared);
      socket.off('chat-cleared', handleChatCleared);
      socket.off('group-updated', handleGroupUpdated);
      socket.off('room-disappear-updated', handleRoomDisappearUpdated);
      socket.off('message-updated', handleMessageUpdated);
      socket.off('message-reminder-due', handleMessageReminderDue);
      socket.off('presence-sync', handlePresenceSync);
      socket.off('user-typing', handleUserTyping);
      socket.off('incoming-call', handleIncomingCall);
      socket.off('call-accepted', handleCallAccepted);
      socket.off('call-declined', handleCallDeclined);
      socket.off('call-ended', handleCallEnded);
      socket.off('call-failed', handleCallFailed);
      socket.off('webrtc-offer', handleWebRtcOffer);
      socket.off('webrtc-answer', handleWebRtcAnswer);
      socket.off('webrtc-ice-candidate', handleWebRtcIceCandidate);
      socket.off('group-call-participant-joined', handleGroupCallParticipantJoined);
      socket.off('group-call-participant-left', handleGroupCallParticipantLeft);
      socket.off('call-busy', handleCallBusy);
      socket.off('live-location-update', handleLiveLocationUpdate);
    };
  }, [socket, currentUser]);

  // Fallback 10-second polling when WebSocket is disconnected/reconnecting so delivery ticks and messages update
  useEffect(() => {
    if (isSocketConnected || !activeGroup?._id) return;
    const fallbackPollInterval = setInterval(() => {
      // S3 FIX: Do not poll if user has scrolled up reading past history (>120px from bottom)
      if (!isNearBottomRef.current) return;
      if (activeGroupIdRef.current) {
        pollLatestGroupMessages(activeGroupIdRef.current, msgFilter);
      }
    }, 10000);
    return () => clearInterval(fallbackPollInterval);
  }, [isSocketConnected, activeGroup?._id, msgFilter]);

  // Mark active room messages as read ONLY when user actually returns to the visible chat screen/tab
  useEffect(() => {
    const syncReadIfVisible = () => {
      const roomId = activeGroupIdRef.current;
      const myId = currentUser?._id || currentUser?.id;
      if (!roomId || !myId || !canMarkChatAsRead()) return;
      if (socket && socket.connected) {
        socket.emit('read-room-messages', { roomId, userId: myId });
      }
      setGroups((prev) =>
        prev.map((g) => (String(g._id) === String(roomId) && (g.unreadCount || 0) > 0 ? { ...g, unreadCount: 0 } : g))
      );
    };

    syncReadIfVisible();
    const handleVisibilityOrFocus = () => {
      if (document.visibilityState === 'visible') {
        syncReadIfVisible();
      }
    };
    document.addEventListener('visibilitychange', handleVisibilityOrFocus);
    window.addEventListener('focus', handleVisibilityOrFocus);
    return () => {
      document.removeEventListener('visibilitychange', handleVisibilityOrFocus);
      window.removeEventListener('focus', handleVisibilityOrFocus);
    };
  }, [isChatVisible, activeGroup?._id, socket, currentUser, canMarkChatAsRead]);

  // Handle global answering from outside tabs (e.g. from App.jsx global call banner)
  useEffect(() => {
    const handleGlobalAnswer = (e) => {
      if (e.detail) {
        const callData = e.detail;
        setIncomingCall(callData);
        setTimeout(() => {
          answerIncomingCall();
        }, 150);
      }
    };
    window.addEventListener('elite-answer-call', handleGlobalAnswer);
    return () => window.removeEventListener('elite-answer-call', handleGlobalAnswer);
  }, []);

  // Listen for background sync messages on reconnection
  useEffect(() => {
    const handleSyncMessage = (e) => {
      if (!e.detail) return;
      const raw = e.detail;
      const incomingList = Array.isArray(raw.messages)
        ? raw.messages
        : Array.isArray(raw)
          ? raw
          : raw._id
            ? [raw]
            : [];
      if (incomingList.length === 0) return;

      const currentActiveId = activeGroupIdRef.current;
      const activeRoomMsgs = incomingList.filter(
        (m) => currentActiveId && String(m.roomId) === String(currentActiveId)
      );

      if (activeRoomMsgs.length > 0) {
        setMessages((prev) => mergeMessages(prev, activeRoomMsgs));
      }

      // Also update groups' lastMessage & updatedAt
      setGroups((prevGroups) => {
        const lastMsgByRoom = new Map();
        for (const m of incomingList) {
          if (m.roomId) {
            const rid = String(m.roomId);
            const prevCandidate = lastMsgByRoom.get(rid);
            if (!prevCandidate || new Date(m.createdAt || 0) > new Date(prevCandidate.createdAt || 0)) {
              lastMsgByRoom.set(rid, m);
            }
          }
        }
        if (lastMsgByRoom.size === 0) return prevGroups;

        return prevGroups.map((g) => {
          const latestForGroup = lastMsgByRoom.get(String(g._id));
          if (latestForGroup) {
            return {
              ...g,
              lastMessage: latestForGroup,
              updatedAt: latestForGroup.createdAt || g.updatedAt
            };
          }
          return g;
        });
      });
    };
    window.addEventListener('elite-chat-sync-message', handleSyncMessage);
    return () => window.removeEventListener('elite-chat-sync-message', handleSyncMessage);
  }, []);

  // Join socket room when active group changes & fetch messages with in-memory caching
  useEffect(() => {
    if (!activeGroup?._id) return;

    activeGroupIdRef.current = activeGroup._id;
    if (socket) {
      socket.emit('join-room', activeGroup._id);
    }

    const cached = messagesCacheRef.current[activeGroup._id];
    const hasSameRoomMessages = messages.some((m) => m && String(m.roomId) === String(activeGroup._id));
    if (cached && cached.length > 0) {
      if (!hasSameRoomMessages) {
        setMessages(cached);
      }
      setLoadingMessages(false);
      // Background sync without blocking user interaction
      fetchGroupMessages(activeGroup._id, msgFilter, false);
    } else if (hasSameRoomMessages) {
      setLoadingMessages(false);
      fetchGroupMessages(activeGroup._id, msgFilter, false);
    } else {
      // First time loading this conversation
      fetchGroupMessages(activeGroup._id, msgFilter, true);
    }
  }, [socket, activeGroup?._id, msgFilter]);

  const scrollToChatBottom = useCallback((smooth = false) => {
    setShowScrollBottom(false);
    setUnreadBelowCount(0);
    isNearBottomRef.current = true;
    if (chatScrollRef.current) {
      if (smooth) {
        chatScrollRef.current.scrollTo({
          top: chatScrollRef.current.scrollHeight,
          behavior: 'smooth'
        });
      } else {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    }
  }, []);

  useEffect(() => {
    const openTargetRoom = (detail) => {
      const targetRoomId = detail?.roomId ? String(detail.roomId) : '';
      if (!targetRoomId) return;
      const targetMsgId = detail?.messageId ? String(detail.messageId) : null;
      const found = (groups || []).find((g) => String(g._id) === targetRoomId);
      const targetObj = found || { _id: targetRoomId, name: 'Conversation', type: 'group' };

      if (window.__elitePendingChatJump?.roomId === targetRoomId && found) {
        window.__elitePendingChatJump = null;
      }
      if (targetMsgId) {
        pendingScrollMsgIdRef.current = targetMsgId;
        forceScrollBottomUntilRef.current = 0;
        isNearBottomRef.current = false;
      }
      setMainTab('chat');
      setPhoenixFilter('all');
      setRosterTab('all');
      if (!activeGroup || String(activeGroup._id || '') !== targetRoomId || String(activeGroupIdRef.current || '') !== targetRoomId) {
        handleSelectGroup(targetObj);
      }
      if (targetMsgId) {
        setPendingScrollMsgId(targetMsgId);
      }
    };

    if (window.__elitePendingChatJump?.roomId) {
      openTargetRoom(window.__elitePendingChatJump);
    }

    const handleOpenChatRoomEvent = (e) => {
      if (e?.detail?.roomId) {
        openTargetRoom(e.detail);
      }
    };
    window.addEventListener('elite-open-chat-room', handleOpenChatRoomEvent);
    return () => window.removeEventListener('elite-open-chat-room', handleOpenChatRoomEvent);
  }, [groups]);

  const handleSelectGroup = (targetGroup) => {
    if (!targetGroup) return;
    const myId = String(currentUser?._id || currentUser?.id || '');
    const isLockedForMe = Array.isArray(targetGroup.lockedBy) && targetGroup.lockedBy.some((l) => String(l.userId || l) === myId);
    if (isLockedForMe && !unlockedRoomIds.includes(String(targetGroup._id))) {
      setLockModalState({ mode: 'unlock', room: targetGroup });
      return;
    }
    if (myId && Array.isArray(targetGroup.unreadBy) && targetGroup.unreadBy.some((id) => String(id) === myId)) {
      setGroups((prev) => prev.map((g) => String(g._id) === String(targetGroup._id) ? { ...g, unreadBy: (g.unreadBy || []).filter((id) => String(id) !== myId) } : g));
    }
    setShowScrollBottom(false);
    setUnreadBelowCount(0);
    if (activeGroup?._id) {
      saveRoomDraft(activeGroup._id, inputMessage);
    }

    // Abort any ongoing stream history fetch from previous room
    if (fetchAbortControllerRef.current) {
      try { fetchAbortControllerRef.current.abort(); } catch (e) { }
    }
    fetchAbortControllerRef.current = new AbortController();

    // Reset pagination, error, and stream state on room switch
    activeGroupIdRef.current = targetGroup._id;
    setStreamHistoryError(null);
    setPage(1);
    setHasMoreMessages(true);
    hasMoreMessagesRef.current = true;
    setLoadingMoreMessages(false);

    // Instantly show cached messages from RAM or zero-latency IndexedDB (EtroByte WhatsApp cache)
    const cached = messagesCacheRef.current[targetGroup._id];
    if (cached && cached.length > 0) {
      setMessages(cached);
      setLoadingMessages(false);
    } else {
      setMessages([]);
      setLoadingMessages(true);
      if (myId) {
        idbLoadMessages(`${myId}_${targetGroup._id}`, 50).then((idbList) => {
          if (String(activeGroupIdRef.current) !== String(targetGroup._id)) return;
          if (Array.isArray(idbList) && idbList.length > 0) {
            setMessages((prev) => (prev.length === 0 ? idbList : prev));
            if (!(messagesCacheRef.current[targetGroup._id]?.length > 0)) {
              messagesCacheRef.current[targetGroup._id] = idbList;
            }
          }
        }).catch(() => { });
      }
    }

    if (targetGroup?._id) {
      clearRoomNotifications(targetGroup._id);
    }
    setActiveGroup(targetGroup);
    setShowInRoomSearch(false);
    setInRoomQuery('');
    setShowPinnedOnly(false);
    setMsgFilter('all');
    if (typeof localStorage !== 'undefined' && targetGroup._id) {
      localStorage.setItem('elite_active_chat_room_id', targetGroup._id);
    }
    setInputMessage(roomDraftsRef.current[targetGroup._id] || '');
    if (socket && targetGroup._id) {
      socket.emit('join-room', targetGroup._id);
    }

    // Support Android / mobile browser back gesture/button to return to chat list
    const isMobile = typeof window !== 'undefined' && (window.innerWidth < 768 || isMobileScreen);
    if (isMobile && typeof window !== 'undefined' && window.history?.pushState) {
      window.history.pushState({ eliteChatRoom: targetGroup._id }, '');
    }
  };

  // Keep global flag in sync so App-level back-gesture handler never exits Communication while a chat room is open
  useEffect(() => {
    if (typeof window === 'undefined') return;
    window.__eliteChatRoomOpen = Boolean(activeGroup);
    const isMobile = window.innerWidth < 768 || isMobileScreen;
    if (isMobile && activeGroup?._id && !window.history.state?.eliteChatRoom) {
      try {
        window.history.pushState({ eliteChatRoom: activeGroup._id }, '');
      } catch (_) {}
    }
    return () => {
      window.__eliteChatRoomOpen = false;
    };
  }, [activeGroup?._id, isMobileScreen]);

  // Mobile Back Button / Gesture support to return to Chats list screen
  useEffect(() => {
    const handlePopState = () => {
      const isMobile = typeof window !== 'undefined' && (window.innerWidth < 768 || isMobileScreen);
      if (isMobile && (activeGroupIdRef.current || window.__eliteChatRoomOpen)) {
        window.__eliteChatConsumedBackAt = Date.now();
        window.__eliteChatRoomOpen = false;
        activeGroupIdRef.current = null;
        setActiveGroup(null);
        setShowMobileActionMenu(false);
        setShowMobileHeaderMenu(false);
        try {
          window.history.pushState({ eliteAppGuard: true }, '');
        } catch (_) {}
      }
    };
    window.addEventListener('popstate', handlePopState);
    return () => window.removeEventListener('popstate', handlePopState);
  }, [isMobileScreen]);

  const forceScrollBottomUntilRef = useRef(0);

  const instantSnapBottom = useCallback(() => {
    const el = chatScrollRef.current;
    if (!el) return;
    const prevBehavior = el.style.scrollBehavior;
    el.style.scrollBehavior = 'auto';
    el.scrollTop = el.scrollHeight;
    el.style.scrollBehavior = prevBehavior;
  }, []);

  // Instantly position at latest message BEFORE paint on thread open (no visible scroll)
  useLayoutEffect(() => {
    if (!activeGroup?._id) return;
    if (pendingScrollMsgIdRef.current) return;
    isNearBottomRef.current = true;
    forceScrollBottomUntilRef.current = Date.now() + 1800;
    setShowScrollBottom(false);
    setUnreadBelowCount(0);

    const snapBottom = () => {
      if (chatScrollRef.current && Date.now() <= forceScrollBottomUntilRef.current) {
        instantSnapBottom();
      }
    };

    snapBottom();

    const cancelForceScroll = () => {
      forceScrollBottomUntilRef.current = 0;
    };

    const el = chatScrollRef.current;
    if (el) {
      el.addEventListener('wheel', cancelForceScroll, { passive: true });
      el.addEventListener('touchstart', cancelForceScroll, { passive: true });
    }

    const rafId = requestAnimationFrame(snapBottom);
    const timers = [60, 180, 420, 850].map((ms) => setTimeout(snapBottom, ms));

    return () => {
      cancelAnimationFrame(rafId);
      timers.forEach(clearTimeout);
      if (el) {
        el.removeEventListener('wheel', cancelForceScroll);
        el.removeEventListener('touchstart', cancelForceScroll);
      }
    };
  }, [activeGroup?._id, instantSnapBottom]);

  // Snap to latest message before paint whenever messages update while at bottom / opening chat
  useLayoutEffect(() => {
    if (pendingScrollMsgIdRef.current) return;
    if ((isNearBottomRef.current || Date.now() <= forceScrollBottomUntilRef.current) && chatScrollRef.current) {
      instantSnapBottom();
    }
  }, [messages, viewportHeight, instantSnapBottom]);

  const fetchGroupsInFlightRef = useRef(false);
  const fetchGroups = async (showLoader = false) => {
    if (fetchGroupsInFlightRef.current && !showLoader) return;
    fetchGroupsInFlightRef.current = true;
    if (showLoader) {
      setLoadingGroups((prev) => (groups && groups.length > 0 ? false : true));
    }
    const safetyTimer = setTimeout(() => {
      setLoadingGroups(false);
    }, 2000);
    try {
      const uId = currentUser?._id || currentUser?.id;
      const res = await api.getCommunicationGroups(uId);
      if (res.success && res.data) {
        setGroups((prev) => {
          const serverMap = new Map();
          res.data.forEach((g) => serverMap.set(String(g._id), g));

          // Retain local direct rooms if server hasn't returned them yet
          prev.forEach((g) => {
            if (g.type === 'direct' && !serverMap.has(String(g._id))) {
              serverMap.set(String(g._id), g);
            }
          });

          const merged = Array.from(serverMap.values());
          merged.sort((a, b) => {
            if (a.isPinned && !b.isPinned) return -1;
            if (!a.isPinned && b.isPinned) return 1;
            const timeA = new Date(a.lastMessage?.createdAt || a.updatedAt || a.createdAt || 0).getTime();
            const timeB = new Date(b.lastMessage?.createdAt || b.updatedAt || b.createdAt || 0).getTime();
            return timeB - timeA;
          });
          try {
            if (typeof localStorage !== 'undefined') {
              const lightweightCache = merged.map((g) => ({
                _id: g._id,
                name: g.name,
                type: g.type,
                department: g.department,
                companyEntity: g.companyEntity,
                avatarUrl: (g.avatarUrl && !g.avatarUrl.startsWith('data:')) ? g.avatarUrl : '',
                members: Array.isArray(g.members) ? g.members.map(m => ({
                  _id: m?._id || m,
                  name: m?.name || '',
                  username: m?.username || '',
                  email: m?.email || '',
                  avatarUrl: (m?.avatarUrl && !m?.avatarUrl.startsWith('data:')) ? m.avatarUrl : ''
                })) : [],
                lastMessage: g.lastMessage ? {
                  _id: g.lastMessage._id,
                  content: g.lastMessage.content,
                  type: g.lastMessage.type,
                  msgType: g.lastMessage.msgType,
                  createdAt: g.lastMessage.createdAt,
                  senderName: g.lastMessage.senderName,
                  senderId: typeof g.lastMessage.senderId === 'object' ? {
                    _id: g.lastMessage.senderId._id,
                    name: g.lastMessage.senderId.name
                  } : g.lastMessage.senderId
                } : null,
                unreadCount: g.unreadCount || 0,
                updatedAt: g.updatedAt || g.createdAt
              }));
              localStorage.setItem('elite_cached_groups', JSON.stringify(lightweightCache));
            }
          } catch (e) { }
          return merged;
        });

        const savedRoomId = typeof localStorage !== 'undefined' ? localStorage.getItem('elite_active_chat_room_id') : null;
        const persistentId = activeGroupIdRef.current || (activeGroupRef.current ? activeGroupRef.current._id : null) || savedRoomId;
        const isMobileView = typeof window !== 'undefined' && (window.innerWidth < 768 || isMobileScreen);
        if (!isMobileView && !activeGroupIdRef.current && persistentId) {
          const matchedPersistent = res.data.find((g) => String(g._id) === String(persistentId));
          if (matchedPersistent) {
            activeGroupIdRef.current = matchedPersistent._id;
            if (!(messagesCacheRef.current[matchedPersistent._id]?.length > 0)) {
              setLoadingMessages(true);
            }
          }
        }

        setActiveGroup((prev) => {
          const currentId = prev?._id || persistentId;
          if (currentId) {
            const matched = res.data.find((g) => String(g._id) === String(currentId));
            if (matched) return matched;
            if (prev) return prev;
          }

          // CRITICAL: On mobile screens, NEVER auto-select or open any room! Always show the Chats list inbox screen!
          if (isMobileView) {
            return null;
          }
          if (savedRoomId) {
            const matched = res.data.find((g) => String(g._id) === String(savedRoomId));
            if (matched) return matched;
          }
          // Do not auto-open any conversation on fresh load so unread badges are preserved
          return null;
        });
      }
    } catch (err) {
      console.error('Failed to fetch communication groups:', err);
    } finally {
      fetchGroupsInFlightRef.current = false;
      clearTimeout(safetyTimer);
      setLoadingGroups(false);
    }
  };

  useEffect(() => {
    const handleRefreshRooms = () => fetchGroups(false);
    window.addEventListener('elite-chat-rooms-refresh', handleRefreshRooms);
    return () => window.removeEventListener('elite-chat-rooms-refresh', handleRefreshRooms);
  }, []);

  const fetchGroupMessages = async (groupId, filter, showLoader = false) => {
    if (!groupId) return;
    const fetchSeq = ++msgFetchSeqRef.current;
    const myIdForCache = currentUser?._id || currentUser?.id;
    let hasCachedLocal = Boolean(messagesCacheRef.current[groupId]?.length);

    if (showLoader && !hasCachedLocal) {
      setLoadingMessages(true);
      setStreamHistoryError(null);
    }

    if (!hasCachedLocal && myIdForCache && (!filter || filter === 'all')) {
      try {
        const idbCached = await idbLoadMessages(`${myIdForCache}_${groupId}`, 50);
        if (
          Array.isArray(idbCached) &&
          idbCached.length > 0 &&
          (!activeGroupIdRef.current || String(activeGroupIdRef.current) === String(groupId))
        ) {
          if (!(messagesCacheRef.current[groupId]?.length > 0)) {
            messagesCacheRef.current[groupId] = idbCached;
          }
          setMessages((prev) => (prev.length === 0 ? idbCached : prev));
          hasCachedLocal = true;
        }
      } catch (_) { }
    }

    if (activeGroupIdRef.current && String(activeGroupIdRef.current) !== String(groupId)) {
      return;
    }

    try {
      const params = { limit: 50 };
      if (filter === 'human' || filter === 'system_activity') {
        params.msgType = filter;
      }

      // Safety timeout: generous 18s to prevent prematurely aborting on cellular/office latency
      const executeFetch = () => {
        const timeoutPromise = new Promise((_, reject) =>
          setTimeout(() => reject(new Error('Network timeout loading stream history')), 18000)
        );
        const signal = fetchAbortControllerRef.current?.signal;
        const fetchPromise = api.getCommunicationMessages(
          groupId,
          params,
          signal && !signal.aborted ? { signal } : {}
        );
        return Promise.race([fetchPromise, timeoutPromise]);
      };

      let res;
      try {
        res = await executeFetch();
      } catch (firstErr) {
        if (firstErr?.name === 'AbortError' || firstErr?.isCanceled) return;
        // Quick 600ms automatic retry before giving up
        console.warn('First attempt to load stream history timed out or failed, retrying once...', firstErr);
        await new Promise((r) => setTimeout(r, 600));
        if (activeGroupIdRef.current && String(activeGroupIdRef.current) !== String(groupId)) {
          return;
        }
        res = await executeFetch();
      }

      // If user navigated away to another room before response arrived, drop stale payload
      if (activeGroupIdRef.current && String(activeGroupIdRef.current) !== String(groupId)) {
        return;
      }

      if (res && res.success && Array.isArray(res.data)) {
        let list = res.data;
        if (filter === 'urgent') {
          list = list.filter((m) => m.priority === 'urgent');
        } else if (filter === 'media') {
          list = list.filter((m) => m.attachment && m.attachment.fileUrl);
        }
        setMessages((prev) => {
          const sameRoomOptimistic = (prev || []).filter(
            (m) => m && String(m.roomId || groupId) === String(groupId) && (m.isOptimistic || String(m._id || '').startsWith('temp_'))
          );
          if (sameRoomOptimistic.length > 0 && (!filter || filter === 'all')) {
            return mergeMessages(list, sameRoomOptimistic);
          }
          return list;
        });
        setPage(1);
        setHasMoreMessages(list.length >= 50);
        hasMoreMessagesRef.current = list.length >= 50;
        setStreamHistoryError(null);

        if (!filter || filter === 'all') {
          messagesCacheRef.current[groupId] = list;
          const myIdSave = currentUser?._id || currentUser?.id;
          if (myIdSave && list.length > 0) {
            idbSaveMessages(`${myIdSave}_${groupId}`, list).catch(() => { });
          }
        }

        const myId = currentUser?._id || currentUser?.id;
        if (socket && myId && groupId) {
          if (canMarkChatAsRead()) {
            socket.emit('read-room-messages', { roomId: groupId, userId: myId });
          }
          socket.emit('sync-delivered', { roomId: groupId, userId: myId });
        }
        if (canMarkChatAsRead()) {
          setGroups((prev) =>
            prev.map((g) => (String(g._id) === String(groupId) ? { ...g, unreadCount: 0 } : g))
          );
        }
      } else {
        if (!activeGroupIdRef.current || String(activeGroupIdRef.current) === String(groupId)) {
          const cached = messagesCacheRef.current[groupId];
          if (cached && cached.length > 0) {
            setMessages(cached);
          } else {
            setStreamHistoryError(res?.message || 'Failed to load stream history');
          }
        }
      }
    } catch (err) {
      if (err?.name === 'AbortError' || err?.isCanceled) return;
      console.error('Failed to fetch group messages:', err);
      if (!activeGroupIdRef.current || String(activeGroupIdRef.current) === String(groupId)) {
        const cached = messagesCacheRef.current[groupId];
        if (cached && cached.length > 0) {
          // Fall back gracefully to cached messages so user can continue viewing chat uninterrupted
          setMessages(cached);
        } else {
          setStreamHistoryError(err.message || 'Network timeout loading stream history');
        }
      }
    } finally {
      if (fetchSeq === msgFetchSeqRef.current && (!activeGroupIdRef.current || String(activeGroupIdRef.current) === String(groupId))) {
        setLoadingMessages(false);
      }
    }
  };

  const pollLatestGroupMessages = async (groupId, filter) => {
    if (!groupId) return;
    try {
      const params = { limit: 50 };
      if (filter === 'human' || filter === 'system_activity') {
        params.msgType = filter;
      }
      const res = await api.getCommunicationMessages(groupId, params);
      if (activeGroupIdRef.current && String(activeGroupIdRef.current) !== String(groupId)) {
        return;
      }
      if (res && res.success && res.data) {
        let incoming = res.data;
        if (filter === 'urgent') {
          incoming = incoming.filter((m) => m.priority === 'urgent');
        } else if (filter === 'media') {
          incoming = incoming.filter((m) => m.attachment && m.attachment.fileUrl);
        }
        // S3 FIX: Monotonically merge incoming messages without wiping loaded older history or resetting pagination
        setMessages((prev) => mergeMessages(prev, incoming));

        const myId = currentUser?._id || currentUser?.id;
        if (socket && socket.connected && myId && groupId) {
          if (canMarkChatAsRead()) {
            socket.emit('read-room-messages', { roomId: groupId, userId: myId });
          }
          socket.emit('sync-delivered', { roomId: groupId, userId: myId });
        }
      }
    } catch (err) {
      // Background poll failure is silent
    }
  };

  const handleDeleteGroup = async (groupToDelete) => {
    if (!groupToDelete) return;
    const confirmName = groupToDelete.type === 'direct' ? 'this private chat' : `group "${groupToDelete.name}"`;
    if (!window.confirm(`Are you sure you want to delete ${confirmName}? It will be removed permanently.`)) return;

    try {
      const res = await api.deleteCommunicationGroup(groupToDelete._id);
      if (res.success) {
        const remaining = groups.filter((g) => String(g._id) !== String(groupToDelete._id));
        setGroups(remaining);
        if (activeGroup && String(activeGroup._id) === String(groupToDelete._id)) {
          setActiveGroup(remaining.length > 0 ? remaining[0] : null);
        }
      }
    } catch (err) {
      alert('Failed to delete chat: ' + err.message);
    }
  };

  const handleClearChat = async (groupToClear) => {
    if (!groupToClear) return;
    const confirmName = groupToClear.type === 'direct' ? 'this private conversation' : `group "${groupToClear.name}"`;
    if (!window.confirm(`Are you sure you want to clear all messages in ${confirmName}? Message history will be permanently cleared.`)) return;

    try {
      const res = await api.clearCommunicationMessages(groupToClear._id);
      if (res.success) {
        delete messagesCacheRef.current[groupToClear._id];
        setMessages([]);
      }
    } catch (err) {
      alert('Failed to clear chat: ' + err.message);
    }
  };

  const handleOpenNewDmModal = async () => {
    setShowNewDmModal(true);
    setLoadingUsers(true);
    try {
      const uId = currentUser?._id || currentUser?.id;
      const res = await api.getCommunicationUsers(uId);
      if (res.success && res.data) {
        setAllUsers(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch users for DM:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const handleStartDirectChat = async (targetUser) => {
    try {
      const myId = currentUser?._id || currentUser?.id;
      const targetId = targetUser._id || targetUser.id;
      const res = await api.createOrGetDirectRoom(targetId, myId);
      if (res.success && res.data) {
        const dmRoom = res.data;
        setShowNewDmModal(false);
        setRosterTab('all');
        activeGroupIdRef.current = dmRoom._id;
        setActiveGroup(dmRoom);
        setGroups((prev) => {
          const exists = prev.some((g) => String(g._id) === String(dmRoom._id));
          return exists ? prev : [dmRoom, ...prev];
        });
        if (socket && dmRoom._id) {
          socket.emit('join-room', dmRoom._id);
        }
        fetchGroupMessages(dmRoom._id, msgFilter, true);
        await fetchGroups(false);
      }
    } catch (err) {
      alert('Failed to open direct message: ' + err.message);
    }
  };

  const handleReplyPrivately = async (msg) => {
    const rawSender = msg?.senderId ?? msg?.sender;
    const senderId =
      typeof rawSender === 'object' && rawSender !== null
        ? rawSender._id || rawSender.id
        : typeof rawSender === 'string'
          ? rawSender
          : null;
    const senderName =
      (typeof rawSender === 'object' && rawSender !== null ? rawSender.name || rawSender.username : null) ||
      msg?.senderName ||
      'Staff Member';
    const myId = currentUser?._id || currentUser?.id;
    if (!senderId || String(senderId) === String(myId)) {
      if (typeof window !== 'undefined' && window.showToast) {
        window.showToast('You can only reply privately to another member’s message.', 'info');
      }
      return;
    }
    const quotedPreview = {
      ...msg,
      _replyPrivatelyFromGroup: activeGroup?.name || 'Group Chat',
    };
    await handleStartDirectChat({ _id: senderId, name: senderName });
    setReplyToMessage(quotedPreview);
    if (typeof window !== 'undefined' && window.showToast) {
      window.showToast(`Replying privately to ${senderName}`, 'success');
    }
  };

  const handleOpenCreateGroupModal = async () => {
    setShowCreateGroupModal(true);
    setLoadingUsers(true);
    setStaffSearch('');
    try {
      const uId = currentUser?._id || currentUser?.id;
      const res = await api.getCommunicationUsers(uId);
      if (res.success && res.data) {
        setAllUsers(res.data);
        // Start with only the current user selected instead of all members
        const currentIdStr = uId ? String(uId) : null;
        setSelectedMemberIds(currentIdStr ? [currentIdStr] : []);
      }
    } catch (err) {
      console.error('Failed to fetch users for group creation:', err);
    } finally {
      setLoadingUsers(false);
    }
  };

  const toggleMemberSelection = (userId) => {
    setSelectedMemberIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSelectAllMembers = () => {
    setSelectedMemberIds(allUsers.map((u) => String(u._id)));
  };

  const handleDeselectAllMembers = () => {
    setSelectedMemberIds([]);
  };

  const handleCreateGroupSubmit = async (e) => {
    e.preventDefault();
    if (!newGroupName.trim()) {
      alert('Please enter a group name.');
      return;
    }

    setCreatingGroup(true);
    try {
      const myId = currentUser?.id || currentUser?._id;
      const res = await api.createCommunicationGroup({
        name: newGroupName.trim(),
        description: newGroupDesc.trim(),
        department: newGroupDept,
        memberIds: selectedMemberIds,
        members: selectedMemberIds,
        userId: myId
      });

      if (res.success && res.data) {
        const newGroup = res.data;
        setShowCreateGroupModal(false);
        setNewGroupName('');
        setNewGroupDesc('');
        setSelectedMemberIds([]);
        setRosterTab('groups');
        setActiveGroup(newGroup);
        setGroups((prev) => {
          const exists = prev.some((g) => String(g._id) === String(newGroup._id));
          return exists ? prev : [newGroup, ...prev];
        });
        await fetchGroups(false);
      }
    } catch (err) {
      alert('Failed to create group: ' + err.message);
    } finally {
      setCreatingGroup(false);
    }
  };

  const showAppToast = ({ title, message, type = 'info' }) => {
    try {
      window.dispatchEvent(new CustomEvent('elite-push-notification', {
        detail: {
          title,
          message,
          type,
          timestamp: Date.now()
        }
      }));
    } catch (e) { }
  };

  useEffect(() => {
    if (showUserSettingsModal && currentUser) {
      setUserProfileForm({
        name: currentUser.name || currentUser.username || '',
        about: currentUser.about || 'Hey there! I am using Elite Edition.',
        phone: currentUser.phone || '',
        avatarUrl: currentUser.avatarUrl || '',
        department: currentUser.department || 'General'
      });
    }
  }, [showUserSettingsModal, currentUser]);

  const handleSaveUserProfile = async (e) => {
    if (e) e.preventDefault();
    if (!userProfileForm.name.trim()) {
      showAppToast({ title: 'Validation Error', message: 'Name cannot be empty', type: 'error' });
      return;
    }
    setSavingProfile(true);
    try {
      const res = await api.updateCurrentUserProfile({
        name: userProfileForm.name.trim(),
        about: userProfileForm.about.trim(),
        phone: userProfileForm.phone.trim(),
        avatarUrl: userProfileForm.avatarUrl.trim()
      });
      if (res && res.success && res.user) {
        try {
          const stored = localStorage.getItem('user');
          if (stored) {
            const parsed = JSON.parse(stored);
            localStorage.setItem('user', JSON.stringify({ ...parsed, ...res.user }));
          }
        } catch (e) { }
        if (currentUser) {
          Object.assign(currentUser, res.user);
        }
        showAppToast({ title: 'Profile Updated', message: 'Your WhatsApp-style basic details have been saved!', type: 'success' });
        setShowUserSettingsModal(false);
      } else {
        throw new Error(res?.message || 'Failed to update profile');
      }
    } catch (err) {
      showAppToast({ title: 'Update Failed', message: err.message, type: 'error' });
    } finally {
      setSavingProfile(false);
    }
  };

  const handleOpenGroupSettings = () => {
    if (!activeGroup) return;
    setGroupSettingsForm({
      name: activeGroup.name || '',
      description: activeGroup.description || '',
      department: activeGroup.department || 'General',
      avatarUrl: activeGroup.avatarUrl || ''
    });
    setShowGroupSettingsModal(true);
  };

  const handleSaveGroupSettings = async (e) => {
    if (e) e.preventDefault();
    if (!groupSettingsForm.name.trim()) {
      showAppToast({ title: 'Validation Error', message: 'Group name is required', type: 'error' });
      return;
    }
    setSavingGroupSettings(true);
    try {
      const res = await api.updateCommunicationGroup(activeGroup._id, {
        name: groupSettingsForm.name.trim(),
        description: groupSettingsForm.description.trim(),
        department: groupSettingsForm.department.trim(),
        avatarUrl: groupSettingsForm.avatarUrl.trim()
      });
      if (res && res.success && res.data) {
        const updated = res.data;
        setActiveGroup((prev) => ({ ...prev, ...updated }));
        setGroups((prev) => prev.map((g) => (String(g._id) === String(updated._id) ? { ...g, ...updated } : g)));
        showAppToast({ title: 'Group Updated', message: 'Group details updated successfully!', type: 'success' });
        setShowGroupSettingsModal(false);
      } else {
        throw new Error(res?.message || 'Failed to update group');
      }
    } catch (err) {
      showAppToast({ title: 'Update Failed', message: err.message, type: 'error' });
    } finally {
      setSavingGroupSettings(false);
    }
  };

  const [uploadingFile, setUploadingFile] = useState(false);

  const uploadSingleChatFile = async (file) => {
    if (!file) return null;

    if (file.size === 0) {
      alert(`File "${file.name || 'file'}" is empty (0 bytes) and was skipped.`);
      return null;
    }
    const MAX_CHAT_SIZE = 10 * 1024 * 1024;
    if (file.size > MAX_CHAT_SIZE) {
      alert(`"${file.name || 'File'}" exceeds 10MB limit (${(file.size / (1024 * 1024)).toFixed(1)}MB).`);
      return null;
    }

    const FORBIDDEN_EXTS = [
      '.exe', '.bat', '.cmd', '.sh', '.bash', '.php', '.phtml',
      '.cgi', '.pl', '.py', '.vbs', '.msi', '.jar', '.scr', '.html', '.htm',
      '.svg', '.bin', '.dll', '.so', '.com'
    ];

    const ext = file.type ? file.type.split('/')[1] || 'png' : 'png';
    let rawFileName = file.name || '';
    if (!rawFileName || rawFileName.toLowerCase() === 'blob' || rawFileName === 'blob.blob') {
      rawFileName = `upload-${new Date().toISOString().replace(/[:.]/g, '-')}.${ext}`;
    }
    const lowerName = rawFileName.toLowerCase();
    const fileExt = '.' + (lowerName.split('.').pop() || '');

    if (FORBIDDEN_EXTS.includes(fileExt) || (file.type || '').toLowerCase().includes('svg')) {
      alert(`File type "${fileExt}" is blocked for security reasons.`);
      return null;
    }

    const isPdf = file.type === 'application/pdf' || lowerName.endsWith('.pdf');
    const roomName = activeGroup?.name || 'General';
    const cleanRoom = String(roomName || 'General').trim().replace(/[^a-zA-Z0-9_\-\s]/g, '').replace(/\s+/g, '_');
    const fileInfo = await uploadChatFileToR2(file, {
      folder: `Chat/${cleanRoom}`,
      useChatEndpoint: true
    });

    if (fileInfo && fileInfo.fileUrl) {
      let safeName = fileInfo.fileName || rawFileName || '';
      if (!safeName || safeName.toLowerCase() === 'blob' || safeName.toLowerCase() === 'blob.blob' || safeName.startsWith('blob:')) {
        safeName = rawFileName || `image-${Date.now()}.${ext}`;
      }
      return {
        fileName: safeName,
        fileType: fileInfo.fileType,
        fileUrl: fileInfo.fileUrl,
        fileSize: fileInfo.fileSize || file.size,
        mimeType: fileInfo.mimeType || (isPdf ? 'application/pdf' : 'application/octet-stream')
      };
    }
    return null;
  };

  const processFileUpload = async (file) => {
    if (!file) return;
    setUploadingFile(true);
    try {
      const attachmentObj = await uploadSingleChatFile(file);
      if (attachmentObj) {
        setAttachedFile(attachmentObj);
      } else {
        alert('Failed to upload attachment.');
      }
    } catch (err) {
      alert('File upload failed: ' + err.message);
    } finally {
      setUploadingFile(false);
    }
  };

  const processMultipleFilesUpload = async (files) => {
    const fileArray = Array.from(files || []).filter(Boolean);
    if (fileArray.length === 0 || !activeGroup?._id) return;
    if (fileArray.length === 1) {
      const single = fileArray[0];
      if (single.type && single.type.startsWith('image/') && !single.type.includes('gif')) {
        setMarkupImageFile(single);
        return;
      }
      await processFileUpload(single);
      return;
    }

    setUploadingFile(true);
    try {
      for (const file of fileArray) {
        try {
          const attachmentObj = await uploadSingleChatFile(file);
          if (!attachmentObj) continue;
          const clientMsgId = `msg_${Date.now()}_${Math.random().toString(36).slice(2, 9)}`;
          const messagePayload = {
            content: attachmentObj.fileName || 'Image',
            type: 'text',
            priority: 'normal',
            clientMsgId,
            attachment: attachmentObj
          };
          const res = activeGroup?.type === 'broadcast'
            ? await api.sendBroadcastMessage(activeGroup._id, messagePayload)
            : await api.sendCommunicationMessage(activeGroup._id, messagePayload);
          if (res && res.success && res.data) {
            const realMsg = { ...res.data, isOptimistic: false };
            setMessages((prev) => mergeMessages(prev, [realMsg]));
          }
        } catch (err) {
          console.warn('[MultiFileUpload] failed for', file?.name, err?.message);
        }
      }
    } finally {
      setUploadingFile(false);
    }
  };

  const handleFileUpload = async (e) => {
    const files = e.target.files ? Array.from(e.target.files) : [];
    if (files.length === 0) return;
    if (files.length > 1) {
      e.target.value = '';
      await processMultipleFilesUpload(files);
      return;
    }
    const file = files[0];
    if (file.type && file.type.startsWith('image/') && !file.type.includes('gif')) {
      setMarkupImageFile(file);
      e.target.value = '';
      return;
    }
    await processFileUpload(file);
    e.target.value = '';
  };

  const openFileDialog = (acceptType = 'image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip,audio/*') => {
    const el = fileInputRef.current || (typeof document !== 'undefined' ? document.getElementById('phoenix-chat-file-input') : null);
    if (el) {
      try {
        el.value = '';
      } catch (e) { }
      if (acceptType) el.accept = acceptType;
      el.click();
    }
  };

  const handleChatDragEnter = (e) => {
    e.preventDefault();
    e.stopPropagation();
    chatDragCounterRef.current += 1;
    if (e.dataTransfer?.items && e.dataTransfer.items.length > 0) {
      setIsChatDragging(true);
    }
  };

  const handleChatDragOver = (e) => {
    e.preventDefault();
    e.stopPropagation();
    if (e.dataTransfer) {
      e.dataTransfer.dropEffect = 'copy';
    }
    if (!isChatDragging) {
      setIsChatDragging(true);
    }
  };

  const handleChatDragLeave = (e) => {
    e.preventDefault();
    e.stopPropagation();
    chatDragCounterRef.current -= 1;
    if (chatDragCounterRef.current <= 0) {
      chatDragCounterRef.current = 0;
      setIsChatDragging(false);
    }
  };

  const handleChatDrop = async (e) => {
    e.preventDefault();
    e.stopPropagation();
    chatDragCounterRef.current = 0;
    setIsChatDragging(false);

    if (e.dataTransfer?.files && e.dataTransfer.files.length > 0) {
      if (e.dataTransfer.files.length > 1) {
        await processMultipleFilesUpload(e.dataTransfer.files);
      } else {
        await processFileUpload(e.dataTransfer.files[0]);
      }
    } else if (e.dataTransfer?.items) {
      for (let i = 0; i < e.dataTransfer.items.length; i++) {
        const item = e.dataTransfer.items[i];
        if (item.kind === 'file') {
          const file = item.getAsFile();
          if (file) {
            await processFileUpload(file);
            break;
          }
        }
      }
    }
  };

  const handlePlayVoiceNote = (msgId, audioUrl) => {
    if (playingAudioId === msgId) {
      if (audioElementRef.current) {
        if (audioElementRef.current.paused) {
          audioElementRef.current.play().then(() => setIsAudioPlaying(true)).catch(() => { });
        } else {
          audioElementRef.current.pause();
          setIsAudioPlaying(false);
        }
      }
    } else {
      if (audioElementRef.current) {
        audioElementRef.current.pause();
      }
      const audio = new Audio(audioUrl);
      audio.playbackRate = playbackSpeed;
      audioElementRef.current = audio;
      setPlayingAudioId(msgId);
      setIsAudioPlaying(true);
      setAudioProgress(0);
      setAudioCurrentTime(0);

      audio.ontimeupdate = () => {
        if (audio.duration) {
          setAudioProgress((audio.currentTime / audio.duration) * 100);
          setAudioCurrentTime(audio.currentTime);
        }
      };
      audio.onended = () => {
        setPlayingAudioId(null);
        setIsAudioPlaying(false);
        setAudioProgress(0);
        setAudioCurrentTime(0);
      };
      audio.onerror = () => {
        setPlayingAudioId(null);
        setIsAudioPlaying(false);
      };
      audio.play().catch((err) => console.warn('Audio play failed/blocked:', err));
    }
  };

  const handleAudioSeek = (e, msgId, defaultDuration) => {
    const rect = e.currentTarget.getBoundingClientRect();
    const clickX = e.clientX - rect.left;
    const newPct = Math.max(0, Math.min(1, clickX / rect.width));
    if (audioElementRef.current && playingAudioId === msgId) {
      const targetDuration = audioElementRef.current.duration || defaultDuration || 1;
      audioElementRef.current.currentTime = newPct * targetDuration;
      setAudioProgress(newPct * 100);
      setAudioCurrentTime(newPct * targetDuration);
    }
  };

  const handleToggleAudioSpeed = () => {
    const speeds = [1, 1.5, 2];
    const nextIdx = (speeds.indexOf(playbackSpeed) + 1) % speeds.length;
    const nextSpeed = speeds[nextIdx];
    setPlaybackSpeed(nextSpeed);
    try {
      if (typeof localStorage !== 'undefined') {
        localStorage.setItem('elite_voice_playback_speed', String(nextSpeed));
      }
    } catch (_) { }
    soundEffects.playScrollTick?.();
    if (audioElementRef.current) {
      audioElementRef.current.playbackRate = nextSpeed;
    }
  };

  // ── AUDIO VOICE NOTE RECORDING & PUSH-TO-TALK HANDLERS ──
  const sendVoiceNoteMessage = async (audioAttachment) => {
    const currentGroup = activeGroupRef.current;
    if (!audioAttachment || !currentGroup) return;
    const sender = currentUserRef.current;
    const senderId = sender?.id || sender?._id;
    if (!senderId) return;

    const clientMsgId = 'client_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
    const messageText = `Attached ${audioAttachment.fileName}`;
    const messagePayload = {
      roomId: currentGroup._id,
      senderId,
      clientMsgId,
      content: messageText,
      priority: isUrgent ? 'urgent' : 'normal',
      attachment: audioAttachment,
      transcript: audioAttachment.transcript || '',
    };

    const tempId = 'temp_' + Date.now();
    const tempMsg = {
      _id: tempId,
      clientMsgId,
      roomId: currentGroup._id,
      senderId: typeof sender === 'object' ? sender : { _id: senderId, name: 'You' },
      content: messageText,
      createdAt: new Date().toISOString(),
      type: 'text',
      msgType: 'human',
      priority: isUrgent ? 'urgent' : 'normal',
      attachment: audioAttachment,
      transcript: audioAttachment.transcript || '',
      readBy: [senderId],
      isOptimistic: true
    };

    setMessages((prev) => [...prev, tempMsg]);
    setGroups((prevGroups) => {
      return prevGroups.map((g) => {
        if (String(g._id) === String(currentGroup._id)) {
          return {
            ...g,
            lastMessage: tempMsg,
            updatedAt: tempMsg.createdAt || new Date().toISOString()
          };
        }
        return g;
      });
    });
    setIsUrgent(false);

    try {
      const res = await api.sendCommunicationMessage(currentGroup._id, messagePayload);
      if (res && res.success && res.data) {
        const realMsg = { ...res.data, isOptimistic: false };
        setMessages((prev) => {
          const filtered = prev.filter((m) => m._id !== tempId && m.clientMsgId !== clientMsgId && String(m._id) !== String(realMsg._id));
          return mergeMessages(filtered, [realMsg]);
        });
        setGroups((prevGroups) => {
          return prevGroups.map((g) => {
            if (String(g._id) === String(currentGroup._id)) {
              return {
                ...g,
                lastMessage: realMsg,
                updatedAt: realMsg.createdAt || new Date().toISOString()
              };
            }
            return g;
          });
        });
      }
    } catch (err) {
      console.warn('HTTP post message failed, falling back to socket emit:', err.message);
      if (socket && socket.connected) {
        socket.emit('send-message', messagePayload);
      }
    }
  };

  const startAudioRecording = async () => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      audioChunksRef.current = [];
      const mediaRecorder = new MediaRecorder(stream);
      mediaRecorderRef.current = mediaRecorder;

      mediaRecorder.ondataavailable = (e) => {
        if (e.data.size > 0) audioChunksRef.current.push(e.data);
      };

      mediaRecorder.onstop = async () => {
        stream.getTracks().forEach((track) => track.stop());
        const audioBlob = new Blob(audioChunksRef.current, { type: 'audio/webm' });
        if (audioBlob.size === 0) return;

        const duration = recordingSecondsRef.current || 1;
        const audioFile = new File([audioBlob], `voice_note_${Date.now()}.webm`, { type: 'audio/webm' });
        setUploadingFile(true);
        try {
          const currentGroup = activeGroupRef.current;
          const roomName = currentGroup?.name || 'General';
          const res = await api.uploadChatAttachment(audioFile, roomName);
          if (res && res.fileUrl) {
            const attachmentData = {
              fileName: `Voice Note (${duration}s)`,
              fileType: 'audio',
              fileUrl: res.fileUrl,
              fileSize: res.fileSize || audioBlob.size,
              durationSec: duration,
              transcript: liveTranscriptRef.current || '',
            };
            if (autoSendRef.current) {
              await sendVoiceNoteMessage(attachmentData);
            } else {
              setAttachedFile(attachmentData);
            }
          }
        } catch (err) {
          alert('Failed to upload voice note: ' + err.message);
        } finally {
          setUploadingFile(false);
          autoSendRef.current = false;
        }
      };

      mediaRecorder.start();
      setIsRecordingAudio(true);
      liveTranscriptRef.current = '';
      try {
        const SpeechRec = window.SpeechRecognition || window.webkitSpeechRecognition;
        if (SpeechRec) {
          const rec = new SpeechRec();
          rec.continuous = true;
          rec.interimResults = false;
          rec.lang = (typeof navigator !== 'undefined' && navigator.language) || 'en-IN';
          rec.onresult = (ev) => {
            const chunks = [];
            for (let i = 0; i < ev.results.length; i += 1) {
              chunks.push(ev.results[i][0].transcript);
            }
            liveTranscriptRef.current = chunks.join(' ').trim();
          };
          rec.start();
          speechRecRef.current = rec;
        }
      } catch (_) { }
      setRecordingSeconds(0);
      recordingSecondsRef.current = 0;
      if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
      recordingTimerRef.current = setInterval(() => {
        setRecordingSeconds((prev) => {
          recordingSecondsRef.current = prev + 1;
          return prev + 1;
        });
      }, 1000);
    } catch (err) {
      alert('Microphone access denied or not supported: ' + err.message);
      setIsRecordingAudio(false);
    }
  };

  const stopAudioRecording = (autoSend = false) => {
    autoSendRef.current = autoSend;
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    try {
      if (speechRecRef.current) {
        speechRecRef.current.stop();
        speechRecRef.current = null;
      }
    } catch (_) { }
    if (mediaRecorderRef.current && mediaRecorderRef.current.state !== 'inactive') {
      mediaRecorderRef.current.stop();
    }
    setIsRecordingAudio(false);
    setSlideCancelActive(false);
  };

  const cancelAudioRecording = () => {
    autoSendRef.current = false;
    isCancelGestureRef.current = false;
    setSlideCancelActive(false);
    if (recordingTimerRef.current) clearInterval(recordingTimerRef.current);
    if (mediaRecorderRef.current) {
      mediaRecorderRef.current.onstop = null;
      if (mediaRecorderRef.current.state !== 'inactive') {
        mediaRecorderRef.current.stop();
      }
    }
    setIsRecordingAudio(false);
    setRecordingSeconds(0);
  };

  // Push-to-Talk touch & mouse listeners
  const handlePushToTalkStart = (e) => {
    isCancelGestureRef.current = false;
    setSlideCancelActive(false);
    isPushToTalkRef.current = true;
    recordingStartTimeRef.current = Date.now();
    if (e.touches && e.touches[0]) {
      touchStartYRef.current = e.touches[0].clientY;
    } else {
      touchStartYRef.current = null;
    }
    startAudioRecording();
  };

  const handlePushToTalkMove = (e) => {
    if (!isRecordingAudio) return;
    if (e.touches && e.touches[0] && touchStartYRef.current !== null) {
      const currentY = e.touches[0].clientY;
      if (touchStartYRef.current - currentY > 40) {
        if (!isCancelGestureRef.current) {
          isCancelGestureRef.current = true;
          setSlideCancelActive(true);
        }
      } else {
        if (isCancelGestureRef.current) {
          isCancelGestureRef.current = false;
          setSlideCancelActive(false);
        }
      }
    }
  };

  const handlePushToTalkEnd = () => {
    if (!isRecordingAudio) return;
    const elapsed = Date.now() - recordingStartTimeRef.current;

    if (isCancelGestureRef.current) {
      cancelAudioRecording();
      isCancelGestureRef.current = false;
      setSlideCancelActive(false);
      isPushToTalkRef.current = false;
      return;
    }

    if (elapsed >= 650) {
      // Held and released -> auto-send voice note!
      stopAudioRecording(true);
    } else {
      // Short tap (< 650ms) -> keep recording open for hands-free mode
      isPushToTalkRef.current = false;
    }
  };

  // ── QUICK SHARE RECORD CARDS HANDLERS ──
  const handleOpenShareModal = async (cat = 'jobcard') => {
    setShareRecordCategory(cat);
    setShareRecordSearch('');
    setShareRecordCompany('');
    setShareTargetRoomId(activeGroup?._id || '');
    setShowShareModal(true);
    fetchShareRecordItems(cat, '', '');
  };

  const handleCompanyChangeInShareModal = (newCompany) => {
    setShareRecordCompany(newCompany);
    if (newCompany) {
      const cLow = newCompany.toLowerCase();
      const match = groups.find((g) => {
        if (g.type === 'direct') return false;
        const gName = (g.name || '').toLowerCase();
        const gComp = (g.companyEntity || '').toLowerCase();
        const gDept = (g.department || '').toLowerCase();
        if (cLow.includes('print')) {
          return gComp.includes('print') || gName.includes('print') || gDept.includes('production');
        }
        if (cLow.includes('online')) {
          return gComp.includes('online') || gName.includes('online') || gDept.includes('e-commerce') || gName.includes('sales');
        }
        if (cLow.includes('stitching')) {
          return gComp.includes('stitching') || gName.includes('stitching');
        }
        if (cLow.includes('fabtex')) {
          return gComp.includes('fabtex') || gName.includes('fabtex');
        }
        if (cLow.includes('edition')) {
          return gComp.includes('edition') || gName.includes('operations') || gName.includes('admin') || gDept.includes('admin');
        }
        return gComp.includes(cLow) || gName.includes(cLow);
      });
      if (match) {
        setShareTargetRoomId(match._id);
      }
    } else {
      setShareTargetRoomId(activeGroup?._id || '');
    }
  };

  const fetchShareRecordItems = async (cat, searchTerm = '', comp = shareRecordCompany) => {
    setLoadingShareItems(true);
    try {
      let items = [];
      const cleanSearch = (searchTerm || '').trim();
      if (cat === 'jobcard') {
        const params = { limit: 50, sortBy: 'jobNo', sortOrder: 'desc' };
        if (cleanSearch) params.search = cleanSearch;
        if (comp === 'Elite Digital Print') {
          params.department = 'digital_print';
        } else if (comp === 'Elite Stitching') {
          params.department = 'stitching';
        } else if (comp === 'Elite Fabtex') {
          params.party = 'FABTEX';
        } else if (comp === 'Elite Edition') {
          params.party = 'ELITE EDITION';
        }
        const res = await api.getJobCards(params);
        let list = Array.isArray(res) ? res : (res?.data || []);
        if (comp && !params.department && !params.party) {
          const cLow = comp.toLowerCase();
          list = list.filter((item) =>
            (item.party && item.party.toLowerCase().includes(cLow)) ||
            (item.department && item.department.toLowerCase().includes(cLow)) ||
            (item.companyEntity && item.companyEntity.toLowerCase().includes(cLow))
          );
        }
        items = list;
      } else if (cat === 'design') {
        const params = { limit: 50, sortBy: 'createdAt', sortOrder: 'desc' };
        if (cleanSearch) params.search = cleanSearch;
        const res = await (api.getDesigns ? api.getDesigns(params) : api.getDesignCatalogue(params));
        let list = Array.isArray(res) ? res : (res?.data || []);
        if (comp) {
          const cLow = comp.toLowerCase();
          list = list.filter((d) =>
            (d.companyEntity && d.companyEntity.toLowerCase().includes(cLow)) ||
            (d.party && d.party.toLowerCase().includes(cLow)) ||
            (d.category && d.category.toLowerCase().includes(cLow)) ||
            (d.department && d.department.toLowerCase().includes(cLow))
          );
        }
        items = list;
      } else if (cat === 'invoice') {
        const params = { limit: 50 };
        if (cleanSearch) params.search = cleanSearch;
        if (comp) params.companyEntity = comp;
        const res = await api.getBillingInvoices(params);
        let list = Array.isArray(res) ? res : (res?.data || []);
        if (comp && !params.companyEntity) {
          const cLow = comp.toLowerCase();
          list = list.filter((inv) =>
            (inv.companyEntity && inv.companyEntity.toLowerCase().includes(cLow)) ||
            (inv.partyName && inv.partyName.toLowerCase().includes(cLow))
          );
        }
        items = list;
      } else if (cat === 'complaint') {
        const params = { limit: 50 };
        if (cleanSearch) params.search = cleanSearch;
        if (comp) params.companyEntity = comp;
        const res = await api.getComplaints(params);
        let list = Array.isArray(res) ? res : (res?.data || []);
        if (comp) {
          const cLow = comp.toLowerCase();
          list = list.filter((cmp) =>
            (cmp.companyEntity && cmp.companyEntity.toLowerCase().includes(cLow)) ||
            (cmp.departmentName && cmp.departmentName.toLowerCase().includes(cLow))
          );
        }
        items = list;
      }
      setShareRecordItems(items);
    } catch (err) {
      console.error('Failed to fetch share items:', err);
      setShareRecordItems([]);
    } finally {
      setLoadingShareItems(false);
    }
  };

  // Debounced search for Quick Share Records
  useEffect(() => {
    if (!showShareModal) return;
    const timer = setTimeout(() => {
      fetchShareRecordItems(shareRecordCategory, shareRecordSearch, shareRecordCompany);
    }, 250);
    return () => clearTimeout(timer);
  }, [shareRecordSearch, shareRecordCategory, shareRecordCompany, showShareModal]);

  const handleShareRecordToChat = (item) => {
    const targetRoomId = shareTargetRoomId || activeGroup?._id;
    if (!targetRoomId) return;

    const targetRoom = groups.find((g) => String(g._id) === String(targetRoomId)) || activeGroup;
    const isCurrentRoom = activeGroup && String(activeGroup._id) === String(targetRoomId);

    const myId = currentUser?.id || currentUser?._id;
    let cardTitle = '';
    let refVal = '';
    let scopeVal = '';

    if (shareRecordCategory === 'jobcard') {
      refVal = `JC-${item.jobNo}`;
      cardTitle = `Job Card #${item.jobNo} — ${item.party || 'Client'}`;
      scopeVal = 'jobcards';
    } else if (shareRecordCategory === 'design') {
      refVal = `DES-${item.designNo || item.designName}`;
      cardTitle = `Design: ${item.designName || item.designNo}`;
      scopeVal = 'catalogue';
    } else if (shareRecordCategory === 'invoice') {
      refVal = `INV-${item.invoiceNo}`;
      cardTitle = `Invoice #${item.invoiceNo} — ₹${item.totalAmount || 0}`;
      scopeVal = 'billing';
    } else if (shareRecordCategory === 'complaint') {
      refVal = `CMP-${item.complaintNo || (item._id ? item._id.substring(0, 6) : 'REF')}`;
      cardTitle = `Complaint #${item.complaintNo || 'Ref'} — ${item.departmentName || 'General'}`;
      scopeVal = 'complain';
    }

    const actMeta = {
      action: 'SHARE_RECORD',
      module: shareRecordCategory === 'jobcard' ? 'Job Card' : shareRecordCategory === 'design' ? 'Design' : shareRecordCategory === 'invoice' ? 'Invoice' : 'Complaint',
      recordRef: refVal,
      recordId: item._id,
      permissionScope: scopeVal,
      recordData: item
    };

    const clientMsgId = 'client_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
    const tempMsg = {
      _id: 'temp_' + Date.now(),
      clientMsgId,
      roomId: targetRoomId,
      senderId: typeof currentUser === 'object' ? currentUser : { _id: myId, name: 'You' },
      content: cardTitle,
      createdAt: new Date().toISOString(),
      type: 'record-card',
      msgType: 'human',
      activityMeta: actMeta,
      recordMentions: [{ recordType: shareRecordCategory, recordRef: refVal }],
      readBy: [myId],
      isOptimistic: true
    };

    if (isCurrentRoom) {
      setMessages((prev) => [...prev, tempMsg]);
    }

    const messagePayload = {
      roomId: targetRoomId,
      senderId: myId,
      clientMsgId,
      content: cardTitle,
      type: 'record-card',
      activityMeta: actMeta,
      recordMentions: [{ recordType: shareRecordCategory, recordRef: refVal }]
    };

    api.sendCommunicationMessage(targetRoomId, messagePayload)
      .then((res) => {
        if (res && res.success && res.data) {
          if (isCurrentRoom) {
            const realMsg = { ...res.data, isOptimistic: false };
            setMessages((prev) => {
              const filtered = prev.filter((m) => m._id !== tempMsg._id && m.clientMsgId !== clientMsgId && String(m._id) !== String(realMsg._id));
              return mergeMessages(filtered, [realMsg]);
            });
          }
        }
        fetchGroups(false);
      })
      .catch((err) => {
        console.warn('HTTP share record card failed, falling back to socket emit:', err.message);
        if (socket && socket.connected) {
          socket.emit('send-message', messagePayload);
        }
        fetchGroups(false);
      });

    setShowShareModal(false);
  };

  // ── REACTION, PIN & EXPORT CHAT HANDLERS ──
  const handleToggleReaction = (messageId, emoji) => {
    const userId = currentUser?.id || currentUser?._id;
    setMessages((prev) =>
      prev.map((m) => {
        if (m._id !== messageId) return m;
        if (Array.isArray(m.reactions) || !m.reactions) {
          const list = Array.isArray(m.reactions) ? [...m.reactions] : [];
          const existingIdx = list.findIndex(
            (r) => r.emoji === emoji && String(r.user?._id || r.user || r.userId) === String(userId)
          );
          if (existingIdx > -1) {
            list.splice(existingIdx, 1);
          } else {
            list.push({ emoji, user: userId });
          }
          return { ...m, reactions: list };
        }
        const currentReactions = { ...(m.reactions || {}) };
        const userList = currentReactions[emoji] || [];
        const uName = currentUser?.name || 'Staff';
        if (userList.includes(uName)) {
          currentReactions[emoji] = userList.filter((u) => u !== uName);
          if (currentReactions[emoji].length === 0) delete currentReactions[emoji];
        } else {
          currentReactions[emoji] = [...userList, uName];
        }
        return { ...m, reactions: currentReactions };
      })
    );
    if (socket && activeGroup) {
      socket.emit('toggle-reaction', { messageId, emoji, userId, roomId: activeGroup._id });
    }
  };

  const handleTogglePin = (messageId) => {
    if (!messageId || !activeGroup) return;
    const targetMsg = messages.find((m) => String(m._id) === String(messageId));
    const nextPinned = !Boolean(targetMsg?.isPinned);
    setMessages((prev) =>
      prev.map((m) => (String(m._id) === String(messageId) ? { ...m, isPinned: nextPinned } : m))
    );
    if (socket && socket.connected) {
      socket.emit('toggle-pin-message', { messageId, roomId: activeGroup._id });
    }
    showToast(
      nextPinned ? 'Message Pinned' : 'Message Unpinned',
      nextPinned ? 'Pinned to room banner.' : 'Removed from pinned messages.',
      'info'
    );
  };

  const handleExportChatLog = () => {
    if (!messages || messages.length === 0) {
      alert('No messages in this channel to export.');
      return;
    }
    const channelName = activeGroup?.name || 'Chat_History';
    let textContent = `====================================================\n`;
    textContent += `ELITE EDITION — CHAT TRANSCRIPT FOR CHANNEL: ${channelName}\n`;
    textContent += `Exported At: ${new Date().toLocaleString()}\n`;
    textContent += `====================================================\n\n`;

    messages.forEach((m) => {
      const sender = typeof m.senderId === 'object' ? (m.senderId.name || m.senderId.username || 'User') : 'User';
      const timeStr = new Date(m.createdAt).toLocaleString();
      textContent += `[${timeStr}] ${sender}: ${m.content}\n`;
      if (m.attachment && m.attachment.fileUrl) {
        textContent += `   [Attachment: ${m.attachment.fileName} (${m.attachment.fileUrl})]\n`;
      }
    });

    const blob = new Blob([textContent], { type: 'text/plain;charset=utf-8' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `${channelName.replace(/[^a-zA-Z0-9_-]/g, '_')}_chat_history.txt`;
    link.click();
    setTimeout(() => {
      URL.revokeObjectURL(url);
    }, 2000);
  };

  // Universal Download Helper: Saves with exact original filename without opening new tabs
  const handleDownloadAttachment = async (url, name) => {
    if (!url) return;
    const cleanName = name || 'download';

    // Safe helper to trigger file save from blob
    const triggerBlobDownload = (blob) => {
      const blobUrl = window.URL.createObjectURL(blob);
      const link = document.createElement('a');
      link.href = blobUrl;
      link.download = cleanName;
      document.body.appendChild(link);
      link.click();
      setTimeout(() => {
        if (link.parentNode) link.parentNode.removeChild(link);
        window.URL.revokeObjectURL(blobUrl);
      }, 60000);
    };

    const isCrossOriginR2 = /^https?:\/\/[^/]*r2\.dev\//i.test(url) || (
      typeof window !== 'undefined' && /^https?:\/\//i.test(url) && !url.startsWith(window.location.origin)
    );

    // 1. Direct fetch only for same-origin / blob URLs; skip for R2 to avoid CORS console errors
    if (!isCrossOriginR2) {
      try {
        const response = await fetch(url);
        if (response.ok) {
          const blob = await response.blob();
          triggerBlobDownload(blob);
          return;
        }
      } catch (e) {
        // Fallback to backend download proxy
      }
    }

    // 2. Fetch via backend download proxy with auth
    try {
      const proxyUrl = `/v1/upload/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(cleanName)}`;
      const res = await authFetch(proxyUrl);
      if (res.ok) {
        const blob = await res.blob();
        triggerBlobDownload(blob);
        return;
      }
    } catch (err) {
      console.warn('[handleDownloadAttachment] Proxy fetch error:', err);
    }

    // 3. Fallback: Browser download navigation link
    const finalUrl = `/v1/upload/download?url=${encodeURIComponent(url)}&filename=${encodeURIComponent(cleanName)}`;
    const link = document.createElement('a');
    link.href = finalUrl;
    link.download = cleanName;
    link.target = '_blank';
    document.body.appendChild(link);
    link.click();
    setTimeout(() => {
      if (link.parentNode) link.parentNode.removeChild(link);
    }, 60000);
  };


  // Floating WhatsApp Sticky Date Divider Helper
  const formatMessageDateHeader = (dateString) => {
    if (!dateString) return '';
    const d = new Date(dateString);
    const now = new Date();
    const today = new Date(now.getFullYear(), now.getMonth(), now.getDate());
    const yesterday = new Date(today);
    yesterday.setDate(yesterday.getDate() - 1);
    const msgDate = new Date(d.getFullYear(), d.getMonth(), d.getDate());

    if (msgDate.getTime() === today.getTime()) {
      return 'Today';
    }
    if (msgDate.getTime() === yesterday.getTime()) {
      return 'Yesterday';
    }
    return d.toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', year: 'numeric' });
  };

  // Memoized day groups and filtered messages — Prevents re-filtering and re-sorting hundreds of messages on every keystroke!
  const { chatDayGroups, chatFilteredCount } = useMemo(() => {
    let filteredList = showPinnedOnly ? messages.filter((m) => m.isPinned) : messages;
    if (msgFilter === 'human') filteredList = filteredList.filter((m) => m.msgType !== 'system_activity');
    if (msgFilter === 'system_activity') filteredList = filteredList.filter((m) => m.msgType === 'system_activity');
    if (msgFilter === 'urgent') filteredList = filteredList.filter((m) => m.priority === 'urgent');
    if (msgFilter === 'media') filteredList = filteredList.filter((m) => m.attachment);

    if (inRoomQuery && inRoomQuery.trim()) {
      const q = inRoomQuery.toLowerCase();
      filteredList = filteredList.filter((m) => {
        if (m.isDeleted || m.content === 'This message was deleted') return false;
        const readableText = (m.isEncrypted && decryptedMap[m._id]) ? decryptedMap[m._id] : (m.content || '');
        return (
          readableText.toLowerCase().includes(q) ||
          (m.senderName || m.senderId?.name || '').toLowerCase().includes(q) ||
          (m.moduleName || '').toLowerCase().includes(q)
        );
      });
    }

    const sortedList = [...filteredList].sort((a, b) => new Date(a.createdAt || 0) - new Date(b.createdAt || 0));
    const groups = [];
    let curGroup = null;

    sortedList.forEach((msg) => {
      const dateHeader = formatMessageDateHeader(msg.createdAt);
      if (!curGroup || curGroup.dateHeader !== dateHeader) {
        curGroup = {
          dateHeader,
          key: `day_${dateHeader}_${msg._id}`,
          messages: []
        };
        groups.push(curGroup);
      }
      curGroup.messages.push(msg);
    });

    return { chatDayGroups: groups, chatFilteredCount: filteredList.length };
  }, [messages, showPinnedOnly, msgFilter, inRoomQuery, decryptedMap]);

  // Clipboard Paste Handler (Supports Ctrl+V / Cmd+V for PDFs, Documents, Screenshots & Images)
  const handlePasteClipboard = async (e) => {
    let file = null;

    // 1. Check e.clipboardData.files first (Finder / File Explorer copied files, PDFs, images)
    if (e.clipboardData?.files && e.clipboardData.files.length > 0) {
      file = e.clipboardData.files[0];
    }

    // 2. Fallback to e.clipboardData.items (Browser screenshots, canvas blobs)
    if (!file && e.clipboardData?.items) {
      for (let i = 0; i < e.clipboardData.items.length; i++) {
        const item = e.clipboardData.items[i];
        if (item.kind === 'file') {
          const f = item.getAsFile();
          if (f) {
            file = f;
            break;
          }
        }
      }
    }

    if (file) {
      e.preventDefault();
      await processFileUpload(file);
    }
  };

  const mentionCandidates = useMemo(() => {
    if (mentionQuery === null) return [];

    let storedUser = null;
    try {
      if (typeof localStorage !== 'undefined') {
        const raw = localStorage.getItem('user');
        if (raw) storedUser = JSON.parse(raw);
      }
    } catch (e) { }

    const myIds = new Set([
      String(currentUser?._id || ''),
      String(currentUser?.id || ''),
      String(storedUser?._id || ''),
      String(storedUser?.id || '')
    ].filter(Boolean));

    const myEmails = new Set([
      String(currentUser?.email || '').trim().toLowerCase(),
      String(storedUser?.email || '').trim().toLowerCase()
    ].filter(Boolean));

    const myUsernames = new Set([
      String(currentUser?.username || '').trim().toLowerCase(),
      String(storedUser?.username || '').trim().toLowerCase()
    ].filter(Boolean));

    const myNames = new Set([
      String(currentUser?.name || '').trim().toLowerCase(),
      String(storedUser?.name || '').trim().toLowerCase()
    ].filter(Boolean));

    let usersToSearch = allUsers || [];
    if (activeGroup?.type === 'group' && Array.isArray(activeGroup.members) && activeGroup.members.length > 0) {
      const memberIdSet = new Set(
        activeGroup.members.map((m) => String(typeof m === 'object' ? (m._id || m.id) : m))
      );
      const groupUsers = allUsers.filter((u) => memberIdSet.has(String(u._id || u.id)));
      if (groupUsers.length > 0) usersToSearch = groupUsers;
    }

    const q = mentionQuery.trim().toLowerCase();

    // Exclude logged in user ("me")
    const filteredUsers = usersToSearch
      .filter((u) => {
        const uid = String(u._id || u.id || '');
        if (uid && myIds.has(uid)) return false;
        const uEmail = String(u.email || '').trim().toLowerCase();
        if (uEmail && myEmails.has(uEmail)) return false;
        const uUsername = String(u.username || '').trim().toLowerCase();
        if (uUsername && myUsernames.has(uUsername)) return false;
        const uName = String(u.name || '').trim().toLowerCase();
        if (uName && myNames.has(uName)) return false;
        return true;
      })
      .filter((u) => {
        if (!q) return true;
        const name = (u.name || '').toLowerCase();
        const username = (u.username || '').toLowerCase();
        return name.includes(q) || username.includes(q);
      });

    const candidates = [];

    // Prepend @ERP-Core Orchestrator autonomous operational agent
    if (!q || 'erp-core orchestrator'.includes(q) || 'orchestrator'.includes(q) || 'bot'.includes(q) || 'ai'.includes(q) || 'agent'.includes(q)) {
      candidates.push({
        _id: 'ORCHESTRATOR_BOT',
        id: 'ORCHESTRATOR_BOT',
        name: 'ERP-Core Orchestrator',
        displayName: 'ERP-Core Orchestrator',
        title: '⚡ ERP-Core Orchestrator',
        role: 'Autonomous Operational Agent (Production, Stock, Billing)',
        isOrchestrator: true
      });
    }

    // Prepend @all / Everyone option for group or channel chats
    const canMentionAll = !activeGroup || activeGroup.type === 'group' || (activeGroup.members && activeGroup.members.length > 1);
    if (canMentionAll && (!q || 'all'.startsWith(q) || 'everyone'.startsWith(q))) {
      candidates.push({
        _id: 'ALL_MEMBERS',
        id: 'ALL_MEMBERS',
        name: 'all',
        displayName: 'all',
        title: 'All Members',
        role: 'Notify all members in this conversation',
        isSpecialAll: true
      });
    }

    candidates.push(...filteredUsers.slice(0, 6));
    return candidates;
  }, [mentionQuery, allUsers, activeGroup, currentUser]);

  const handleSelectMention = (user) => {
    const isAll = user.isSpecialAll || user._id === 'ALL_MEMBERS' || user.name === 'all';
    const isBot = user.isOrchestrator || user._id === 'ORCHESTRATOR_BOT';
    const textarea = chatTextareaRef.current;
    const cursorPos = textarea?.selectionStart ?? inputMessage.length;

    const textBeforeCursor = inputMessage.slice(0, cursorPos);
    const textAfterCursor = inputMessage.slice(cursorPos);
    const replacedBefore = textBeforeCursor.replace(/(?:^|\s)@([a-zA-Z0-9._-]*(?:\s[a-zA-Z0-9._-]+)?)$/, (match) => {
      const leadingSpace = match.startsWith(' ') ? ' ' : '';
      return `${leadingSpace}${isAll ? '@all ' : isBot ? '@ERP-Core Orchestrator ' : `@${user.name || user.username || 'User'} `}`;
    });

    const newMsg = replacedBefore + textAfterCursor;
    setInputMessage(newMsg);

    if (isAll) {
      const allMemberIds = (activeGroup?.members || []).map((m) =>
        String(typeof m === 'object' ? (m._id || m.id) : m)
      ).filter(Boolean);
      setMentionedUserIds((prev) => Array.from(new Set([...prev, 'ALL_MEMBERS', ...allMemberIds])));
    } else {
      const uId = String(user._id || user.id);
      setMentionedUserIds((prev) => Array.from(new Set([...prev, uId])));
    }
    setMentionQuery(null);

    setTimeout(() => {
      if (textarea) {
        textarea.focus();
        const newPos = replacedBefore.length;
        textarea.setSelectionRange(newPos, newPos);
      }
    }, 50);
  };

  const handleInputChange = (e) => {
    const val = e.target.value;
    setInputMessage(val);
    if (activeGroup?._id) {
      saveRoomDraft(activeGroup._id, val);
    }

    const cursorPos = e.target.selectionStart;
    const textBeforeCursor = val.slice(0, cursorPos);
    const atMatch = textBeforeCursor.match(/(?:^|\s)@([a-zA-Z0-9._-]*(?:\s[a-zA-Z0-9._-]+)?)$/);
    if (atMatch) {
      setMentionQuery(atMatch[1].toLowerCase());
      setMentionIndex(0);
    } else {
      setMentionQuery(null);
    }

    if (activeGroup?._id && socket) {
      const myName = currentUser?.name || currentUser?.username || 'Staff';
      if (!isTypingRef.current) {
        isTypingRef.current = true;
        socket.emit('typing', { roomId: activeGroup._id, username: myName, isTyping: true });
      }
      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      typingTimeoutRef.current = setTimeout(() => {
        isTypingRef.current = false;
        socket.emit('typing', { roomId: activeGroup._id, username: myName, isTyping: false });
      }, 2500);
    }
  };

  // Interactive Poll Voting Handler
  const handleVotePoll = async (messageId, optionId) => {
    const uId = currentUser?._id || currentUser?.id;
    if (!uId) return;

    try {
      const res = await api.votePollMessage(messageId, optionId);
      if (res.success && res.data) {
        setMessages((prev) =>
          prev.map((m) => (String(m._id) === String(messageId) ? res.data : m))
        );
      }
    } catch (err) {
      console.error('Failed to vote on poll:', err);
    }
  };

  // Submit New Interactive Poll
  const handleCreatePollSubmit = async (e) => {
    e.preventDefault();
    if (!pollQuestion.trim() || !activeGroup) return;
    const validOpts = pollOptions.filter((o) => o.trim().length > 0);
    if (validOpts.length < 2) {
      alert('Please enter at least 2 poll options.');
      return;
    }

    setSubmittingPoll(true);
    try {
      const formattedOptions = validOpts.map((opt, idx) => ({
        id: `opt_${idx + 1}_${Date.now()}`,
        text: opt.trim(),
        votes: []
      }));

      const pollMeta = {
        question: pollQuestion.trim(),
        options: formattedOptions,
        isMultiSelect: pollMultiSelect,
        isClosed: false
      };

      const clientMsgId = 'client_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
      const res = await api.sendCommunicationMessage(activeGroup._id, {
        clientMsgId,
        type: 'poll',
        content: `📊 Poll: ${pollQuestion.trim()}`,
        pollMeta
      });

      if (res.success && res.data) {
        setMessages((prev) => [...prev, res.data]);
        setShowPollModal(false);
        setPollQuestion('');
        setPollOptions(['', '']);
        setPollMultiSelect(false);
      }
    } catch (err) {
      alert('Failed to create poll: ' + err.message);
    } finally {
      setSubmittingPoll(false);
    }
  };

  // Cross-Room Message Forwarding Handlers
  const handleOpenForwardModal = (msg) => {
    setForwardTargetMsg(msg);
    setForwardTargetRoomId('');
    setForwardGroupConfirmed(false);
    setShowForwardModal(true);
  };

  const handleSubmitForward = async () => {
    if (!forwardTargetMsg || !forwardTargetRoomId) {
      triggerEliteAlert('Validation', 'Please select a target channel or DM.', 'warning');
      return;
    }
    const targetRoom = groups.find((g) => String(g._id) === String(forwardTargetRoomId));
    if (targetRoom && targetRoom.type !== 'direct' && !forwardGroupConfirmed) {
      triggerEliteAlert('Confirmation Required', 'Please confirm forwarding into a multi-member group channel.', 'warning');
      return;
    }
    setForwardingMsg(true);
    try {
      const res = await api.forwardMessage(forwardTargetMsg._id, forwardTargetRoomId);
      if (res.success) {
        setShowForwardModal(false);
        setForwardGroupConfirmed(false);
        triggerEliteAlert('Success', 'Message forwarded successfully!', 'success');
        if (String(activeGroup?._id) === String(forwardTargetRoomId)) {
          setMessages((prev) => [...prev, res.data]);
        }
      }
    } catch (err) {
      triggerEliteAlert('Forward Failed', 'Failed to forward message: ' + (err?.message || 'Unknown error'), 'error');
    } finally {
      setForwardingMsg(false);
    }
  };

  // Infinite Scroll Handler for Older Messages
  const handleChatScroll = async () => {
    const el = chatScrollRef.current;
    if (!el || !activeGroup) return;

    // Track user distance from bottom to preserve pinned status on incoming messages
    const distanceFromBottom = el.scrollHeight - el.scrollTop - el.clientHeight;
    const isAtBottom = distanceFromBottom <= 140;
    isNearBottomRef.current = isAtBottom;
    setShowScrollBottom((prev) => (prev === !isAtBottom ? prev : !isAtBottom));
    if (isAtBottom) {
      setUnreadBelowCount((prev) => (prev === 0 ? prev : 0));
    }

    // Only load older messages if container actually overflows and user deliberately scrolled to the top
    if (loadingOlderRef.current || !hasMoreMessagesRef.current) return;
    if (el.scrollHeight > el.clientHeight + 60 && el.scrollTop <= 120) {
      loadingOlderRef.current = true;
      setLoadingMoreMessages(true);
      const scrollHeightBefore = el.scrollHeight;
      const requestedGroupId = activeGroup._id;

      try {
        const oldestRealMsg = messages.find((m) => m && m._id && !m.isOptimistic && !String(m._id).startsWith('temp_'));
        const params = { limit: 50 };
        if (oldestRealMsg && oldestRealMsg._id) {
          params.before = String(oldestRealMsg._id);
        } else {
          params.page = page + 1;
        }
        if (msgFilter === 'human' || msgFilter === 'system_activity') params.msgType = msgFilter;

        const res = await api.getCommunicationMessages(requestedGroupId, params);
        // RC7 FIX: Drop response if user switched to another room while request was in-flight
        if (activeGroupIdRef.current && String(activeGroupIdRef.current) !== String(requestedGroupId)) {
          return;
        }

        if (res && res.success && res.data) {
          const incoming = res.data || [];
          if (incoming.length < 50) {
            setHasMoreMessages(false);
            hasMoreMessagesRef.current = false;
          }
          // Monotonically merge and deduplicate to eliminate duplicate pairs on prepend
          setMessages((prev) => mergeMessages(prev, incoming));
          setPage((p) => p + 1);

          requestAnimationFrame(() => {
            if (chatScrollRef.current) {
              chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight - scrollHeightBefore;
            }
          });
        } else {
          setHasMoreMessages(false);
          hasMoreMessagesRef.current = false;
        }
      } catch (err) {
        console.error('Failed to load older messages:', err);
      } finally {
        loadingOlderRef.current = false;
        setLoadingMoreMessages(false);
      }
    }
  };

  // Admin Clear All Data Handler
  const handleClearAllData = async () => {
    setClearingData(true);
    try {
      const res = await api.clearAllCommunicationData();
      if (res.success) {
        setMessages([]);
        setShowClearAllModal(false);
        alert('All communication messages and test rooms cleared cleanly!');
        await fetchGroups(true);
      }
    } catch (err) {
      alert('Failed to clear data: ' + err.message);
    } finally {
      setClearingData(false);
    }
  };

  const handleStopLiveLocation = async (messageId) => {
    const key = String(messageId);
    const watchId = liveWatchMapRef.current.get(key);
    if (watchId !== undefined) {
      try { navigator.geolocation?.clearWatch(watchId); } catch {}
      liveWatchMapRef.current.delete(key);
    }
    setLiveLocationSessions((prev) => prev.filter((s) => String(s.messageId) !== key));
    try {
      const res = await api.updateLiveLocation(key, { stop: true });
      if (res?.success && res.data) {
        setMessages((prev) => prev.map((m) => (String(m._id) === key ? { ...m, locationMeta: res.data } : m)));
        socket?.emit('live-location-update', {
          roomId: activeGroup?._id,
          messageId: key,
          locationMeta: res.data,
        });
      }
    } catch {}
  };

  const handleSendLocationMsg = async (locationMeta) => {
    if (!activeGroup?._id) return;
    setShowLocationModal(false);
    const roomId = activeGroup._id;
    const res = await api.sendCommunicationMessage(roomId, {
      content: `Location: ${locationMeta.label || 'Shared Location'}`,
      type: 'location',
      locationMeta: {
        ...locationMeta,
        lastUpdatedAt: new Date().toISOString(),
      },
    });
    if (res?.success && res.data) {
      const sentMsg = res.data;
      setMessages((prev) => mergeMessages(prev, [sentMsg]));
      if (locationMeta.isLive && navigator?.geolocation?.watchPosition) {
        const msgId = String(sentMsg._id);
        let lastSentAt = 0;
        const expiresMs = locationMeta.liveExpiresAt ? new Date(locationMeta.liveExpiresAt).getTime() : Date.now() + 3600000;
        const watchId = navigator.geolocation.watchPosition(
          async (pos) => {
            if (Date.now() > expiresMs) {
              handleStopLiveLocation(msgId);
              return;
            }
            if (Date.now() - lastSentAt < 10000) return;
            lastSentAt = Date.now();
            const lat = Number(pos.coords.latitude.toFixed(6));
            const lng = Number(pos.coords.longitude.toFixed(6));
            try {
              const upd = await api.updateLiveLocation(msgId, { lat, lng });
              if (upd?.success && upd.data) {
                setMessages((prev) => prev.map((m) => (String(m._id) === msgId ? { ...m, locationMeta: upd.data } : m)));
                socket?.emit('live-location-update', { roomId, messageId: msgId, locationMeta: upd.data });
              }
            } catch {}
          },
          () => {},
          { enableHighAccuracy: true, maximumAge: 5000, timeout: 10000 }
        );
        liveWatchMapRef.current.set(msgId, watchId);
        setLiveLocationSessions((prev) => [...prev, { messageId: msgId, roomId, label: locationMeta.label || 'Live Location', expiresAt: locationMeta.liveExpiresAt }]);
      }
    }
  };

  const handleCameraCaptureSend = async ({ file, caption = '', viewOnce = false }) => {
    if (!activeGroup?._id || !file) return;
    setShowCameraModal(false);
    setUploadingFile(true);
    try {
      const uploaded = await api.uploadChatAttachment(file, activeGroup.name || 'General');
      if (uploaded?.fileUrl) {
        const isImg = (file.type || '').startsWith('image/');
        const res = await api.sendCommunicationMessage(activeGroup._id, {
          content: caption || (isImg ? '📷 Photo' : '🎥 Video'),
          type: isImg ? 'image' : 'attachment',
          attachment: {
            ...uploaded,
            fileType: isImg ? 'image' : 'video',
          },
          viewOnce: Boolean(viewOnce),
        });
        if (res?.success && res.data) {
          setMessages((prev) => mergeMessages(prev, [res.data]));
        }
      }
    } catch (err) {
      showToast('Camera Upload Failed', err?.message || 'Could not send captured media.', 'error');
    } finally {
      setUploadingFile(false);
    }
  };

  const handleSendContactMsg = async (contactMeta) => {
    if (!activeGroup?._id) return;
    setShowContactModal(false);
    const res = await api.sendCommunicationMessage(activeGroup._id, {
      content: `Contact: ${contactMeta.name}`,
      type: 'contact',
      contactMeta,
    });
    if (res?.success && res.data) {
      setMessages((prev) => mergeMessages(prev, [res.data]));
    }
  };

  const handleToggleVideoNoteRecording = async () => {
    if (isRecordingVideoNote) {
      try {
        if (videoNoteRecorderRef.current && videoNoteRecorderRef.current.state !== 'inactive') {
          videoNoteRecorderRef.current.stop();
        }
      } catch (_) { }
      setIsRecordingVideoNote(false);
      return;
    }
    try {
      const stream = await navigator.mediaDevices.getUserMedia({ video: true, audio: true });
      videoNoteChunksRef.current = [];
      const rec = new MediaRecorder(stream);
      videoNoteRecorderRef.current = rec;
      rec.ondataavailable = (e) => {
        if (e.data.size > 0) videoNoteChunksRef.current.push(e.data);
      };
      rec.onstop = async () => {
        stream.getTracks().forEach((t) => t.stop());
        const blob = new Blob(videoNoteChunksRef.current, { type: 'video/webm' });
        if (blob.size === 0 || !activeGroup?._id) return;
        const file = new File([blob], `video_note_${Date.now()}.webm`, { type: 'video/webm' });
        setUploadingFile(true);
        try {
          const uploaded = await api.uploadChatAttachment(file, activeGroup.name || 'General');
          if (uploaded?.fileUrl) {
            const res = await api.sendCommunicationMessage(activeGroup._id, {
              content: 'Instant Video Note',
              type: 'video-note',
              attachment: {
                fileName: 'Video Note',
                fileType: 'video',
                fileUrl: uploaded.fileUrl,
                fileSize: uploaded.fileSize || blob.size,
              },
            });
            if (res?.success && res.data) setMessages((prev) => mergeMessages(prev, [res.data]));
          }
        } finally {
          setUploadingFile(false);
        }
      };
      rec.start();
      setIsRecordingVideoNote(true);
    } catch (err) {
      alert('Camera/microphone permission needed for Video Note: ' + err.message);
    }
  };

  const handleOpenViewOnce = async (msg) => {
    setViewOnceViewerMsg(msg);
    const res = await api.markViewOnceOpened(msg._id).catch(() => null);
    if (res?.success) {
      const myId = currentUser?._id || currentUser?.id;
      setMessages((prev) => prev.map((m) => (
        String(m._id) === String(msg._id)
          ? { ...m, viewedBy: [...(m.viewedBy || []), { userId: myId, viewedAt: new Date().toISOString() }] }
          : m
      )));
    }
  };

  const saveEditedMessage = () => {
    if (!editingMessage) return;
    const msgId = editingMessage._id;
    const editedContent = editDraftText.trim();
    if (!editedContent) return;

    setMessages((prev) =>
      prev.map((m) =>
        String(m._id) === String(msgId)
          ? { ...m, content: editedContent, isEdited: true, isEncrypted: false }
          : m
      )
    );
    setDecryptedMap((prev) => ({ ...prev, [msgId]: editedContent }));

    if (api.editCommunicationMessage) {
      api.editCommunicationMessage(msgId, editedContent).catch((err) => {
        console.warn('HTTP edit message error, socket fallback active:', err.message);
      });
    }

    if (socket && activeGroup?._id) {
      socket.emit('edit-message', {
        messageId: msgId,
        newContent: editedContent,
        roomId: activeGroup._id
      });
    }

    setEditingMessage(null);
    setEditDraftText('');
  };

  const handleSendMessage = async (e) => {
    if (e && e.preventDefault) e.preventDefault();
    if (isSendingRef.current) return;
    if (uploadingFile) {
      triggerEliteAlert('Upload in Progress', 'Please wait for the attachment to finish uploading before sending.', 'warning');
      return;
    }
    if ((!inputMessage.trim() && !attachedFile) || !activeGroup) return;

    const senderId = currentUser?.id || currentUser?._id;
    if (!senderId) {
      triggerEliteAlert('Session Required', 'User session not loaded. Please log in again.', 'warning');
      return;
    }

    isSendingRef.current = true;
    try {
      const messageText = inputMessage.trim();

      const finalMentionedUserIds = Array.from(
        new Set([
          ...mentionedUserIds,
          ...(allUsers || [])
            .filter((u) => {
              const name = u.name || u.username;
              return name && messageText.includes(`@${name}`);
            })
            .map((u) => String(u._id || u.id)),
        ])
      );

      const clientMsgId = 'client_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);

      let encryptedPayload = undefined;
      let isEncrypted = false;
      if (activeGroup?.e2eeEnabled !== false && messageText) {
        const enc = await encryptRoomMessage(messageText, activeGroup._id);
        if (enc) {
          isEncrypted = true;
          encryptedPayload = enc;
        }
      }

      const messagePayload = {
        roomId: activeGroup._id,
        senderId,
        clientMsgId,
        content: messageText,
        isEncrypted,
        encryptedPayload,
        priority: isUrgent ? 'urgent' : 'normal',
        replyTo: replyToMessage ? replyToMessage._id : undefined,
        attachment: attachedFile || undefined,
        viewOnce: Boolean(attachedFile && viewOnceSend),
        mentionedUserIds: finalMentionedUserIds.length > 0 ? finalMentionedUserIds : undefined,
      };

      const tempId = 'temp_' + Date.now();
      const tempMsg = {
        _id: tempId,
        clientMsgId,
        roomId: activeGroup._id,
        senderId: typeof currentUser === 'object' ? currentUser : { _id: senderId, name: 'You' },
        content: messageText,
        createdAt: new Date().toISOString(),
        type: 'text',
        msgType: 'human',
        priority: isUrgent ? 'urgent' : 'normal',
        replyTo: replyToMessage || undefined,
        attachment: attachedFile || undefined,
        readBy: [senderId],
        isOptimistic: true,
        sendFailed: false
      };

      setMessages((prev) => [...prev, tempMsg]);
      setGroups((prevGroups) => {
        return prevGroups.map((g) => {
          if (String(g._id) === String(activeGroup._id)) {
            return {
              ...g,
              lastMessage: tempMsg,
              updatedAt: tempMsg.createdAt || new Date().toISOString()
            };
          }
          return g;
        });
      });
      pendingScrollMsgIdRef.current = null;
      setPendingScrollMsgId(null);
      isNearBottomRef.current = true;
      setShowScrollBottom(false);
      setUnreadBelowCount(0);
      requestAnimationFrame(() => {
        if (chatScrollRef.current) {
          chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
        }
      });

      setInputMessage('');
      setAttachedFile(null);
      setViewOnceSend(false);
      setReplyToMessage(null);
      setIsUrgent(false);
      setMentionQuery(null);
      setMentionedUserIds([]);
      isSendingRef.current = false;

      if (typingTimeoutRef.current) clearTimeout(typingTimeoutRef.current);
      if (isTypingRef.current && socket && activeGroup?._id) {
        isTypingRef.current = false;
        socket.emit('typing', { roomId: activeGroup._id, username: currentUser?.name || 'Staff', isTyping: false });
      }

      if (activeGroup?._id) {
        saveRoomDraft(activeGroup._id, '');
      }

      const applyConfirmedMsg = (confirmedMsg) => {
        const realMsg = { ...confirmedMsg, isOptimistic: false };
        setMessages((prev) => {
          const filtered = prev.filter((m) => m._id !== tempId && m.clientMsgId !== clientMsgId && String(m._id) !== String(realMsg._id));
          return mergeMessages(filtered, [realMsg]);
        });
        if (senderId && activeGroup?._id) {
          idbAppendMessage(realMsg, `${senderId}_${activeGroup._id}`).catch(() => { });
        }
        setGroups((prevGroups) =>
          prevGroups.map((g) => {
            if (String(g._id) === String(activeGroup._id)) {
              return {
                ...g,
                lastMessage: realMsg,
                updatedAt: realMsg.createdAt || new Date().toISOString()
              };
            }
            return g;
          })
        );
      };

      const sendViaHttpFallback = async () => {
        try {
          const res = activeGroup?.type === 'broadcast'
            ? await api.sendBroadcastMessage(activeGroup._id, messagePayload)
            : await api.sendCommunicationMessage(activeGroup._id, messagePayload);
          if (res && res.success && res.data) {
            applyConfirmedMsg(res.data);
          } else {
            throw new Error(res?.message || 'Server did not acknowledge message saving');
          }
        } catch (err) {
          setMessages((prev) =>
            prev.map((m) =>
              m._id === tempId || m.clientMsgId === clientMsgId
                ? { ...m, isOptimistic: false, sendFailed: true, sendError: err.message || 'Send failed' }
                : m
            )
          );
        }
      };

      // EtroByte WhatsApp pipeline: emit over persistent WebSocket first (<10ms), fall back to HTTP if disconnected/timed out
      if (socket && socket.connected && activeGroup?.type !== 'broadcast') {
        let ackResolved = false;
        const wsTimeout = setTimeout(() => {
          if (!ackResolved) {
            ackResolved = true;
            sendViaHttpFallback();
          }
        }, 3500);

        socket.emit('send-message', messagePayload, (ack) => {
          if (ackResolved) return;
          ackResolved = true;
          clearTimeout(wsTimeout);
          const ackMsg = ack?.message || ack?.data;
          if (ack?.success && ackMsg) {
            applyConfirmedMsg(ackMsg);
          } else if (ack && !ack.success && (ack.code === 'ONLY_ADMINS_CAN_SEND' || ack.code === 'SLOW_MODE_ACTIVE')) {
            setMessages((prev) =>
              prev.map((m) =>
                m._id === tempId || m.clientMsgId === clientMsgId
                  ? { ...m, isOptimistic: false, sendFailed: true, sendError: ack.error || 'Message restricted' }
                  : m
              )
            );
            showToast('Group Restriction', ack.error || 'Message could not be sent.', 'warning');
          } else {
            sendViaHttpFallback();
          }
        });
      } else {
        await sendViaHttpFallback();
      }
    } finally {
      isSendingRef.current = false;
    }
  };

  const handleSendStickerOrGif = async (item, type = 'sticker') => {
    if (!activeGroup?._id) {
      alert('Please select a chat room first.');
      return;
    }
    const senderId = currentUser?.id || currentUser?._id;
    if (!senderId) {
      alert('User session not loaded. Please log in again.');
      return;
    }

    const url = typeof item === 'string' ? item : (item.url || item.previewUrl);
    if (!url) return;
    const title = typeof item === 'object' ? (item.title || item.name || type) : type;
    const isSticker = type === 'sticker';
    const label = isSticker ? `[Sticker: ${title}]` : `[GIF: ${title}]`;
    const fileExt = isSticker ? 'svg' : 'gif';
    const fileName = `${title.toLowerCase().replace(/[^a-z0-9_-]/g, '_')}.${fileExt}`;

    const clientMsgId = 'client_' + Date.now() + '_' + Math.random().toString(36).slice(2, 9);
    const attachmentPayload = {
      fileUrl: url,
      fileType: isSticker ? 'sticker' : 'gif',
      fileName: fileName,
      fileSize: 0
    };

    const messagePayload = {
      roomId: activeGroup._id,
      senderId,
      clientMsgId,
      content: label,
      priority: 'normal',
      replyTo: replyToMessage ? replyToMessage._id : undefined,
      attachment: attachmentPayload,
      type: isSticker ? 'sticker' : 'gif'
    };

    const tempId = 'temp_' + Date.now();
    const tempMsg = {
      _id: tempId,
      clientMsgId,
      roomId: activeGroup._id,
      senderId: typeof currentUser === 'object' ? currentUser : { _id: senderId, name: 'You' },
      content: label,
      createdAt: new Date().toISOString(),
      type: isSticker ? 'sticker' : 'gif',
      msgType: 'human',
      priority: 'normal',
      replyTo: replyToMessage || undefined,
      attachment: attachmentPayload,
      readBy: [senderId],
      isOptimistic: true,
      sendFailed: false
    };

    setMessages((prev) => [...prev, tempMsg]);
    setGroups((prevGroups) => {
      return prevGroups.map((g) => {
        if (String(g._id) === String(activeGroup._id)) {
          return {
            ...g,
            lastMessage: tempMsg,
            updatedAt: tempMsg.createdAt || new Date().toISOString()
          };
        }
        return g;
      });
    });

    isNearBottomRef.current = true;
    setShowScrollBottom(false);
    setUnreadBelowCount(0);
    requestAnimationFrame(() => {
      if (chatScrollRef.current) {
        chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
      }
    });

    setShowEmojiPicker(false);
    setReplyToMessage(null);

    try {
      let res;
      try {
        res = await api.sendCommunicationMessage(activeGroup._id, messagePayload);
      } catch (postErr) {
        // If server rejects custom type (e.g. strict enum), fall back to type: 'text' with attachment.fileType intact
        console.warn('Initial sticker/gif post failed, retrying with fallback type="text":', postErr.message);
        const fallbackPayload = { ...messagePayload, type: 'text' };
        res = await api.sendCommunicationMessage(activeGroup._id, fallbackPayload);
      }

      if (res && res.success && res.data) {
        const realMsg = { ...res.data, isOptimistic: false };
        setMessages((prev) => {
          const filtered = prev.filter((m) => m._id !== tempId && m.clientMsgId !== clientMsgId && String(m._id) !== String(realMsg._id));
          return mergeMessages(filtered, [realMsg]);
        });
        setGroups((prevGroups) => {
          return prevGroups.map((g) => {
            if (String(g._id) === String(activeGroup._id)) {
              return {
                ...g,
                lastMessage: realMsg,
                updatedAt: realMsg.createdAt || new Date().toISOString()
              };
            }
            return g;
          });
        });
      } else {
        throw new Error(res?.message || 'Server did not acknowledge media saving');
      }
    } catch (err) {
      console.warn('Send sticker/gif failed via HTTP, attempting socket fallback:', err.message);
      if (socket && socket.connected) {
        socket.emit('send-message', messagePayload, (ack) => {
          if (ack && ack.success && ack.message) {
            const realMsg = { ...ack.message, isOptimistic: false };
            setMessages((prev) => {
              const filtered = prev.filter((m) => m._id !== tempId && m.clientMsgId !== clientMsgId && String(m._id) !== String(realMsg._id));
              return mergeMessages(filtered, [realMsg]);
            });
          }
        });
        // Also emit with type: 'text' to ensure older socket listeners accept it
        socket.emit('send-message', { ...messagePayload, type: 'text' });
      } else {
        setMessages((prev) =>
          prev.map((m) =>
            m._id === tempId ? { ...m, isOptimistic: false, sendFailed: true, sendError: err.message } : m
          )
        );
      }
    }
  };

  const handleRetryFailedMessage = async (failedMsg) => {
    if (!failedMsg || !activeGroup?._id) return;
    const senderId = currentUser?.id || currentUser?._id;
    const clientMsgId = failedMsg.clientMsgId || failedMsg._id;
    const messagePayload = {
      roomId: activeGroup._id,
      senderId,
      clientMsgId,
      content: failedMsg.content || '',
      priority: failedMsg.priority || 'normal',
      replyTo: failedMsg.replyTo ? (failedMsg.replyTo._id || failedMsg.replyTo) : undefined,
      attachment: failedMsg.attachment || undefined,
    };
    setMessages((prev) =>
      prev.map((m) =>
        m._id === failedMsg._id
          ? { ...m, isOptimistic: true, sendFailed: false, sendError: null }
          : m
      )
    );
    try {
      const res = activeGroup?.type === 'broadcast'
        ? await api.sendBroadcastMessage(activeGroup._id, messagePayload)
        : await api.sendCommunicationMessage(activeGroup._id, messagePayload);
      if (res && res.success && res.data) {
        setMessages((prev) =>
          prev.map((m) => (m._id === failedMsg._id ? { ...res.data, isOptimistic: false, sendFailed: false } : m))
        );
      } else {
        throw new Error(res?.message || 'Server rejected retry');
      }
    } catch (err) {
      console.warn('Retry failed:', err.message);
      setMessages((prev) =>
        prev.map((m) =>
          m._id === failedMsg._id
            ? { ...m, isOptimistic: false, sendFailed: true, sendError: err.message || 'Retry failed' }
            : m
        )
      );
    }
  };

  const handleAcknowledge = async (messageId, action = 'acknowledged') => {
    const userId = currentUser?.id || currentUser?._id;
    const userName = currentUser?.name || currentUser?.username || 'User';

    try {
      const res = await api.acknowledgeCommunicationMessage(messageId, action, { userId, userName });
      if (res.success && res.data) {
        setMessages((prev) =>
          prev.map((m) =>
            String(m._id) === String(messageId)
              ? { ...m, acknowledgments: res.data.acknowledgments }
              : m
          )
        );
      }
    } catch (err) {
      console.error('Failed to acknowledge message:', err);
    }
  };

  const handleSyncGroups = async () => {
    setSyncing(true);
    try {
      const res = await api.syncCommunicationGroups();
      if (res.success) {
        triggerEliteAlert('Success', `Authority Groups synchronized successfully! (${res.count || 0} groups updated)`, 'success');
        await fetchGroups(true);
      }
    } catch (err) {
      alert('Failed to sync groups: ' + err.message);
    } finally {
      setSyncing(false);
    }
  };

  const handleOpenMembers = async () => {
    if (!activeGroup) return;
    setShowMembersModal(true);
    setIsEditingMembers(false);

    // Optimistically pre-populate members from activeGroup.members if available
    if (Array.isArray(activeGroup.members) && activeGroup.members.length > 0) {
      const immediateMembers = activeGroup.members.map((m) => {
        if (typeof m === 'object' && m !== null) return m;
        const matched = (allUsers || []).find((u) => String(u._id || u.id) === String(m));
        return matched || { _id: m, name: 'Staff Member', email: '' };
      });
      setGroupMembers(immediateMembers);
      setEditMemberIds(immediateMembers.map((m) => String(m._id || m.id || m)));
    }

    setLoadingMembers(true);
    try {
      const uId = currentUser?._id || currentUser?.id;
      const [membersRes, usersRes] = await Promise.all([
        api.getCommunicationMembers(activeGroup._id),
        api.getCommunicationUsers(uId)
      ]);
      if (membersRes.success && membersRes.data) {
        setGroupMembers(membersRes.data);
        setEditMemberIds(membersRes.data.map((m) => String(m._id || m)));
      }
      if (usersRes.success && usersRes.data) {
        setAllUsers(usersRes.data);
      }
    } catch (err) {
      console.error('Failed to fetch group members:', err);
    } finally {
      setLoadingMembers(false);
    }
  };

  const toggleEditMember = (userId) => {
    setEditMemberIds((prev) =>
      prev.includes(userId) ? prev.filter((id) => id !== userId) : [...prev, userId]
    );
  };

  const handleSaveMembers = async () => {
    if (!activeGroup) return;
    try {
      const res = await api.updateGroupMembers(activeGroup._id, editMemberIds);
      if (res.success && res.data) {
        setGroupMembers(res.data);
        setIsEditingMembers(false);
        triggerEliteAlert('Success', 'Group members updated successfully!', 'success');
        await fetchGroups(false);
      }
    } catch (err) {
      alert('Failed to update group members: ' + err.message);
    }
  };

  const lastLoadedCommUserRef = useRef(String(currentUser?._id || currentUser?.id || ''));
  useEffect(() => {
    const uid = String(currentUser?._id || currentUser?.id || '');
    if (!uid || lastLoadedCommUserRef.current === uid) return;
    lastLoadedCommUserRef.current = uid;
    fetchGroups(true);
    fetchUsersForDMList();
  }, [currentUser?._id, currentUser?.id]);

  const fetchUsersForDMList = async () => {
    try {
      const uId = currentUser?._id || currentUser?.id;
      const res = await api.getCommunicationUsers(uId);
      if (res.success && res.data) {
        setAllUsers(res.data);
      }
    } catch (err) {
      console.error('Failed to fetch users for DM list:', err);
    }
  };

  const getDMColleague = (group) => {
    if (!group || group.type !== 'direct' || !group.members || group.members.length === 0) return null;
    const myId = String(currentUser?._id || currentUser?.id || '');

    let otherMember = group.members.find((m) => {
      const memberId = String(typeof m === 'object' ? (m._id || m.id) : m);
      return memberId && memberId !== myId;
    });

    const otherId = String(typeof otherMember === 'object' ? (otherMember._id || otherMember.id) : (otherMember || ''));
    if (allUsers && allUsers.length > 0 && otherId && otherId !== myId) {
      const matched = allUsers.find((u) => String(u._id || u.id) === otherId);
      if (matched) return matched;
    }

    if (otherMember && typeof otherMember === 'object') {
      const oId = String(otherMember._id || otherMember.id || '');
      if (oId !== myId) return otherMember;
    }

    if (group.name && group.name.includes('&')) {
      const myName = currentUser?.name || currentUser?.username || '';
      const parts = group.name.split('&').map((s) => s.trim());
      const partnerName = parts.find((p) => !myName || !p.toLowerCase().includes(myName.toLowerCase()));
      if (partnerName) return { name: partnerName };
    }

    return null;
  };

  const handleRosterTabChange = (tab) => {
    setRosterTab(tab);
    // Never auto-select or force room switches upon changing filter/list views
  };

  const filteredGroups = useMemo(() => {
    const term = searchQuery.toLowerCase().trim();
    const myId = String(currentUser?._id || currentUser?.id || '');

    const activeDmRooms = groups.filter((g) => g.type === 'direct');
    const existingDmUserIds = new Set();
    activeDmRooms.forEach((room) => {
      const colleague = getDMColleague(room);
      if (colleague) {
        const cId = String(colleague._id || colleague.id || '');
        if (cId) existingDmUserIds.add(cId);
      }
    });

    let baseItems = [];
    if (phoenixFilter === 'groups') {
      baseItems = groups.filter((g) => g.type !== 'direct');
    } else if (phoenixFilter === 'direct' || phoenixFilter === 'personal') {
      baseItems = groups.filter((g) => g.type === 'direct');
    } else {
      // 'all': WhatsApp style: ALL active groups and active DMs merged together
      baseItems = [...groups];
    }

    // Hide archived chats from main view unless explicitly searching or viewing archived
    const isRoomArchivedForMe = (g) => Array.isArray(g.archivedBy) && g.archivedBy.some((id) => String(id?._id || id?.id || id) === myId);
    if (phoenixFilter === 'archived') {
      baseItems = baseItems.filter((g) => isRoomArchivedForMe(g));
    } else if (!term) {
      baseItems = baseItems.filter((g) => !isRoomArchivedForMe(g));
    }

    // Filter by Phoenix Segmented Tabs: All | Personal | Groups | Unread
    if (phoenixFilter === 'read') {
      baseItems = baseItems.filter((g) => (Number(g.unreadCount) || 0) === 0 && !(g.unreadBy || []).some((id) => String(id?._id || id?.id || id) === myId));
    } else if (phoenixFilter === 'unread') {
      baseItems = baseItems.filter((g) => (Number(g.unreadCount) || 0) > 0 || (g.unreadBy || []).some((id) => String(id?._id || id?.id || id) === myId));
    } else if (phoenixFilter === 'broadcast') {
      baseItems = baseItems.filter((g) => g.type === 'broadcast');
    } else if (phoenixFilter === 'favorites') {
      const favSet = new Set((chatPrefs?.favoriteRoomIds || []).map(String));
      baseItems = baseItems.filter((g) => favSet.has(String(g._id)));
    } else if (String(phoenixFilter).startsWith('list_')) {
      const targetList = (chatPrefs?.customLists || []).find((l) => String(l.id) === String(phoenixFilter));
      const roomSet = new Set((targetList?.roomIds || []).map(String));
      baseItems = baseItems.filter((g) => roomSet.has(String(g._id)));
    }

    // WhatsApp Recency Sorting Helper:
    // Determine the most recent activity timestamp for each chat room
    const getChatTimestamp = (g) => {
      const msgTime = g.lastMessage?.createdAt;
      const t = msgTime || g.updatedAt || g.createdAt || 0;
      const parsed = new Date(t).getTime();
      return isNaN(parsed) ? 0 : parsed;
    };

    const isRoomPinnedForMe = (g) => Boolean(g.isPinned || (Array.isArray(g.pinnedBy) && g.pinnedBy.some((id) => String(id?._id || id?.id || id) === myId)));

    // Sort WhatsApp-style: Pinned chats first, then most recent message!
    baseItems.sort((a, b) => {
      const aPin = isRoomPinnedForMe(a);
      const bPin = isRoomPinnedForMe(b);
      if (aPin && !bPin) return -1;
      if (!aPin && bPin) return 1;
      return getChatTimestamp(b) - getChatTimestamp(a);
    });

    // When NO search query is typed, show ONLY existing chats sorted WhatsApp style
    if (!term) return baseItems;

    // Filter existing chats matching the search term
    const matchedExisting = baseItems.filter((item) => {
      if (item.type === 'direct') {
        const colleague = getDMColleague(item);
        const cName = colleague ? (colleague.name || colleague.username || '').toLowerCase() : (item.name || '').toLowerCase();
        return cName.includes(term);
      }
      return (
        (item.name || '').toLowerCase().includes(term) ||
        (item.department || '').toLowerCase().includes(term) ||
        (item.permissionScope || '').toLowerCase().includes(term)
      );
    });

    // When searching, also search staff directory for new people to message
    const matchedStaff = (allUsers || []).filter((u) => {
      const uId = String(u._id || u.id || '');
      if (!uId || uId === myId || existingDmUserIds.has(uId)) return false;
      const uName = (u.name || u.username || u.email || '').toLowerCase();
      const uDept = (u.department || '').toLowerCase();
      const uRole = (u.role || '').toLowerCase();
      return uName.includes(term) || uDept.includes(term) || uRole.includes(term);
    }).map((u) => ({
      _id: `contact_${u._id || u.id}`,
      isVirtualContact: true,
      user: u,
      name: u.name || u.username || u.email || 'Colleague',
      type: 'direct',
      department: u.department || 'General',
      unreadCount: 0
    }));

    return [...matchedExisting, ...matchedStaff];
  }, [groups, allUsers, rosterTab, phoenixFilter, searchQuery, currentUser, chatPrefs]);

  const getDeptColor = (dept) => {
    switch ((dept || '').toLowerCase()) {
      case 'production': return '#2563eb';
      case 'fabric': return '#0284c7';
      case 'billing': return '#16a34a';
      case 'inventory': return '#0891b2';
      case 'quality': return '#dc2626';
      case 'stitching': return '#7c3aed';
      case 'finance': return '#d97706';
      case 'design': return '#db2777';
      default: return '#2563eb';
    }
  };

  const getActionBadgeStyle = (action) => {
    switch ((action || '').toUpperCase()) {
      case 'CREATE':
        return { bg: 'rgba(16, 185, 129, 0.16)', color: '#10b981', border: 'rgba(16, 185, 129, 0.35)' };
      case 'UPDATE':
        return { bg: 'rgba(59, 130, 246, 0.16)', color: '#3b82f6', border: 'rgba(59, 130, 246, 0.35)' };
      case 'DELETE':
        return { bg: 'rgba(239, 68, 68, 0.16)', color: '#ef4444', border: 'rgba(239, 68, 68, 0.35)' };
      case 'STAGE_CHANGE':
        return { bg: 'rgba(245, 158, 11, 0.16)', color: '#f59e0b', border: 'rgba(245, 158, 11, 0.35)' };
      default:
        return { bg: 'rgba(148, 163, 184, 0.18)', color: 'var(--text-primary, #94a3b8)', border: 'rgba(148, 163, 184, 0.35)' };
    }
  };

  const formatTime = (isoString) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return '';
      return date.toLocaleTimeString('en-IN', {
        hour: 'numeric',
        minute: '2-digit',
        hour12: true,
        timeZone: 'Asia/Kolkata'
      });
    } catch (e) {
      return '';
    }
  };

  const formatChatListTime = (isoString) => {
    if (!isoString) return '';
    try {
      const date = new Date(isoString);
      if (isNaN(date.getTime())) return '';
      const now = new Date();
      const isToday = date.toDateString() === now.toDateString();
      if (isToday) {
        return date.toLocaleTimeString('en-IN', {
          hour: 'numeric',
          minute: '2-digit',
          hour12: true,
          timeZone: 'Asia/Kolkata'
        });
      }
      const yesterday = new Date(now);
      yesterday.setDate(yesterday.getDate() - 1);
      if (date.toDateString() === yesterday.toDateString()) {
        return 'Yesterday';
      }
      return date.toLocaleDateString('en-GB', {
        day: '2-digit',
        month: 'short',
        timeZone: 'Asia/Kolkata'
      });
    } catch (e) {
      return '';
    }
  };

  const formatMessageTime = formatTime;

  const formatDateLabel = (dtStr) => {
    if (!dtStr) return '';
    try {
      const dt = new Date(dtStr);
      if (isNaN(dt.getTime())) return '';
      return dt.toLocaleDateString('en-IN', {
        day: '2-digit',
        month: 'short',
        year: 'numeric',
        timeZone: 'Asia/Kolkata'
      });
    } catch (e) {
      return '';
    }
  };

  const handleOpenJobCardPdf = async (meta, rawData = null) => {
    const initialCard = rawData || meta?.recordData;
    if (initialCard && (initialCard.jobNo || initialCard._id)) {
      setPdfPreviewCard(initialCard);
      setPdfPreviewLoading(false);
      setPdfPreviewError('');
      return;
    }

    const cleanJobNo = String(meta?.recordRef || meta?.content || '')
      .replace(/^(JC|Job\s*Card)[\s#-:]*/i, '')
      .replace(/[—–-].*$/, '')
      .trim();

    setPdfPreviewCard({ jobNo: cleanJobNo || '...' });
    setPdfPreviewLoading(true);
    setPdfPreviewError('');

    try {
      let card = null;
      const refOrId = meta?.recordId || cleanJobNo || meta?.recordRef;
      if (refOrId) {
        try {
          const res = await api.getJobCard(refOrId);
          if (res && (res._id || res.jobNo)) card = res;
        } catch (e) { }
      }

      if (!card && cleanJobNo) {
        const searchRes = await api.getJobCards({ search: cleanJobNo, limit: 1 });
        const list = Array.isArray(searchRes) ? searchRes : (searchRes?.data || []);
        if (list.length > 0) card = list[0];
      }

      if (card) {
        setPdfPreviewCard(card);
      } else {
        setPdfPreviewError(`Could not load details for Job Card ${cleanJobNo || ''}`);
      }
    } catch (err) {
      console.error('Failed to load job card for PDF view:', err);
      setPdfPreviewError('Failed to load Job Card');
    } finally {
      setPdfPreviewLoading(false);
    }
  };

  const handleRecordClick = async (meta, rawData = null) => {
    if (!meta) return;
    const scope = (meta.permissionScope || meta.module || '').toLowerCase();
    const recordId = meta.recordId || rawData?._id || rawData?.id || '';
    const recordRef = rawData?.docNumber || meta.recordRef || rawData?.docLabel || rawData?.designName || '';

    if (scope.includes('jobcard') || scope.includes('job card') || (recordRef && String(recordRef).toUpperCase().startsWith('JC-'))) {
      handleOpenJobCardPdf(meta, rawData);
      return;
    }
    if (!onNavigateTab) return;

    const isBillingOrPurchase =
      meta.action === 'SIGNED_COPY_UPLOADED' ||
      scope.includes('billing') ||
      scope.includes('invoice') ||
      scope.includes('purchase') ||
      Boolean(rawData?.docType);

    if (isBillingOrPurchase) {
      let docType = rawData?.docType || (scope.includes('purchase') ? 'purchase' : 'invoice');
      let docNumber = recordRef;
      let companyEntity = meta.department || rawData?.companyEntity || inferEntityFromDocRef(docNumber) || '';
      let resolvedDoc = null;

      if (recordId) {
        try {
          const res = await api.resolveSignedDocument(docType, recordId);
          if (res?.success && res?.doc) {
            resolvedDoc = res.doc;
            docType = res.docType || docType;
            companyEntity = res.companyEntity || companyEntity;
            docNumber = res.docNumber || docNumber;
          }
        } catch (err) {
          // Graceful fallback to inferred company/docNumber if lookup fails
        }
      }

      const target = resolveBillingRouteTarget({ companyEntity, docType, docNumber });
      dispatchErpDeepLink({
        ...target,
        docType,
        docId: recordId,
        recordId,
        docNumber,
        recordRef: docNumber,
        doc: resolvedDoc,
      });
      onNavigateTab(target.tab, target.department);
      return;
    }

    const companyEntity = meta.department || rawData?.companyEntity || inferEntityFromDocRef(recordRef) || '';
    const target = resolveModuleRouteTarget({
      module: meta.module,
      permissionScope: meta.permissionScope,
      action: meta.action,
      companyEntity,
      recordRef,
    });

    dispatchErpDeepLink({
      ...target,
      action: meta.action || '',
      docId: recordId,
      recordId,
      recordRef,
      docNumber: recordRef,
      doc: rawData && rawData._id ? rawData : null,
      rawData: rawData || null,
    });
    onNavigateTab(target.tab, target.department);
  };

  const renderTextSegmentWithUrls = (str, keyPrefix) => {
    if (!str) return null;
    const urlRegex = /(https?:\/\/[^\s]+)/gi;
    const parts = str.split(urlRegex);
    return parts.map((part, pIdx) => {
      if (urlRegex.test(part)) {
        return (
          <a
            key={`${keyPrefix}_url_${pIdx}`}
            href={part}
            target="_blank"
            rel="noopener noreferrer"
            style={{
              color: '#2563eb',
              textDecoration: 'underline',
              wordBreak: 'break-all',
              fontWeight: 600
            }}
            onClick={(e) => e.stopPropagation()}
          >
            {part}
          </a>
        );
      }
      const formatInlineMd = (txt, subKey) => {
        const mdRegex = /(\*\*[^*\n]+\*\*|\*[^*\n]+\*|_[^_\n]+_|~[^~\n]+~|`[^`\n]+`)/g;
        const segs = String(txt).split(mdRegex);
        return segs.map((s, sIdx) => {
          if (s.startsWith('**') && s.endsWith('**') && s.length > 4) return <strong key={`${subKey}_bb_${sIdx}`}>{s.slice(2, -2)}</strong>;
          if (s.startsWith('*') && s.endsWith('*') && s.length > 2) return <strong key={`${subKey}_b_${sIdx}`}>{s.slice(1, -1)}</strong>;
          if (s.startsWith('_') && s.endsWith('_') && s.length > 2) return <em key={`${subKey}_i_${sIdx}`}>{s.slice(1, -1)}</em>;
          if (s.startsWith('~') && s.endsWith('~') && s.length > 2) return <del key={`${subKey}_s_${sIdx}`}>{s.slice(1, -1)}</del>;
          if (s.startsWith('`') && s.endsWith('`') && s.length > 2) {
            return <code key={`${subKey}_c_${sIdx}`} style={{ background: 'rgba(148,163,184,0.2)', padding: '1px 5px', borderRadius: '4px', fontSize: '0.84em', fontFamily: 'monospace' }}>{s.slice(1, -1)}</code>;
          }
          return s;
        });
      };
      return formatInlineMd(part, `${keyPrefix}_md_${pIdx}`);
    });
  };

  const renderContentWithMentions = (text, msg = null) => {
    if (!text) return null;

    // Collect all candidate user mention names from msg.mentions, allUsers, activeGroup.members, and broadcast tags
    const candidateNames = new Set(['all', 'everyone', 'channel']);

    if (msg && Array.isArray(msg.mentions)) {
      msg.mentions.forEach((u) => {
        if (typeof u === 'object' && u) {
          if (u.name && u.name.trim()) candidateNames.add(u.name.trim());
          if (u.username && u.username.trim()) candidateNames.add(u.username.trim());
        }
      });
    }

    if (Array.isArray(allUsers)) {
      allUsers.forEach((u) => {
        if (u.name && u.name.trim()) candidateNames.add(u.name.trim());
        if (u.username && u.username.trim()) candidateNames.add(u.username.trim());
      });
    }

    if (activeGroup && Array.isArray(activeGroup.members)) {
      activeGroup.members.forEach((m) => {
        if (typeof m === 'object' && m) {
          if (m.name && m.name.trim()) candidateNames.add(m.name.trim());
          if (m.username && m.username.trim()) candidateNames.add(m.username.trim());
        }
      });
    }

    // Sort by length DESCENDING so longer multi-word names (e.g. "QA Automation Bot") match before subnames ("QA")
    const sortedNames = Array.from(candidateNames)
      .filter((n) => n && n.length > 0)
      .sort((a, b) => b.length - a.length);

    const escapedNames = sortedNames.map((n) => n.replace(/[.*+?^${}()|[\]\\]/g, '\\$&'));

    let combinedRegex;
    if (escapedNames.length > 0) {
      combinedRegex = new RegExp(
        `(@(?:JC|DES|INV)-[a-zA-Z0-9_-]+)|(@(?:${escapedNames.join('|')}))(?=[\\s,.:;!?)]|$)|(@[a-zA-Z0-9._-]+)`,
        'gi'
      );
    } else {
      combinedRegex = /(@(?:JC|DES|INV)-[a-zA-Z0-9_-]+)|(@[a-zA-Z0-9._-]+)/gi;
    }

    const elements = [];
    let lastIndex = 0;
    const matches = [...text.matchAll(combinedRegex)];

    if (matches.length === 0) return renderTextSegmentWithUrls(text, 'plain');

    matches.forEach((m, idx) => {
      const matchText = m[0];
      const matchIndex = m.index;
      if (matchIndex > lastIndex) {
        elements.push(renderTextSegmentWithUrls(text.substring(lastIndex, matchIndex), `seg_${idx}`));
      }

      if (m[1]) {
        // Record mention (@JC-..., @DES-..., @INV-...)
        const prefix = matchText.substring(1, matchText.indexOf('-')).toUpperCase();
        elements.push(
          <button
            key={`rec_${idx}`}
            onClick={() =>
              handleRecordClick({
                module: prefix === 'JC' ? 'Job Card' : prefix === 'DES' ? 'Design' : 'Invoice',
                permissionScope: prefix === 'JC' ? 'jobcards' : prefix === 'DES' ? 'catalogue' : 'billing',
              })
            }
            style={{
              display: 'inline-flex',
              alignItems: 'center',
              gap: '3px',
              background: 'rgba(37,99,235,0.14)',
              color: '#1d4ed8',
              border: '1px solid #bfdbfe',
              borderRadius: '4px',
              padding: '1px 6px',
              fontSize: '0.78rem',
              fontWeight: 800,
              cursor: 'pointer',
              margin: '0 2px',
            }}
          >
            <ExternalLink size={11} />
            <span>{matchText}</span>
          </button>
        );
      } else {
        // User mention (@Full Name, @Username, or @all / @everyone)
        const isAllTag = matchText.toLowerCase() === '@all' || matchText.toLowerCase() === '@everyone';
        elements.push(
          <span
            key={`usr_${idx}`}
            style={{
              display: 'inline-block',
              background: isAllTag ? 'rgba(245, 158, 11, 0.18)' : 'rgba(59, 130, 246, 0.16)',
              color: isAllTag ? '#b45309' : '#1d4ed8',
              fontWeight: 800,
              borderRadius: '4px',
              padding: '0 6px',
              margin: '0 2px',
              fontSize: '0.86rem',
              border: isAllTag ? '1px solid rgba(245, 158, 11, 0.35)' : 'none'
            }}
          >
            {matchText}
          </span>
        );
      }

      lastIndex = matchIndex + matchText.length;
    });

    if (lastIndex < text.length) {
      elements.push(renderTextSegmentWithUrls(text.substring(lastIndex), 'tail'));
    }

    return elements;
  };

  return (
    <div
      style={{
        display: 'flex',
        flexDirection: 'column',
        width: '100%',
        flex: 1,
        minHeight: 0,
        height: (isMobileScreen && isKeyboardOpen && viewportHeight) ? `${viewportHeight}px` : '100%',
        maxHeight: (isMobileScreen && isKeyboardOpen && viewportHeight) ? `${viewportHeight}px` : '100%',
        ...(isMobileScreen && isKeyboardOpen && viewportHeight ? {
          position: 'fixed',
          top: 0,
          left: 0,
          right: 0,
          zIndex: 1000,
        } : {}),
        padding: isMobileScreen ? 0 : '0.85rem',
        boxSizing: 'border-box',
        overflow: 'hidden',
        background: isMobileScreen ? 'var(--bg-card, #ffffff)' : 'var(--bg-main, #f5f7fa)'
      }}
    >
      {/* ── MAIN CONTENT VIEW (IF TASK MODE: FULL TASK PANEL | IF CHAT MODE: PHOENIX CHAT LAYOUT) ── */}
      {mainTab === 'task' ? (
        <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.6rem 1rem', background: 'var(--bg-card)', borderBottom: '1px solid var(--border-light)', flexShrink: 0 }}>
            <button
              type="button"
              onClick={() => setMainTab('chat')}
              className="phoenix-action-btn-neutral"
              style={{ gap: '6px', width: 'auto', padding: '0 12px', fontSize: '0.82rem', fontWeight: 700 }}
            >
              <ChevronLeft size={16} />
              <span>Back to Chats</span>
            </button>
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>Task Management Board</h3>
            <div />
          </div>
          <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
            <React.Suspense fallback={<ChatStreamSkeleton />}>
              <TaskManagerPanel
                currentUser={currentUser}
                onNavigateTab={onNavigateTab}
                groupFilter={taskGroupFilter}
                onClearGroupFilter={() => setTaskGroupFilter(null)}
              />
            </React.Suspense>
          </div>
        </div>
      ) : (
        <div className="phoenix-chat-layout" style={{ display: 'flex', flexDirection: 'row', width: '100%', height: '100%', flex: 1, minHeight: 0, overflow: 'hidden' }}>

          {/* ════ LEFT COLUMN: PHOENIX CONVERSATIONS SIDEBAR ════ */}
          <div className={`phoenix-chat-sidebar ${(isMobileScreen && activeGroup) ? 'is-mobile-hidden is-hidden' : ''}`} style={{ display: (isMobileScreen && activeGroup) ? 'none' : 'flex', flexDirection: 'column' }}>

            {/* Phoenix Sidebar Top Bar: Chats title + Presence + Task toggle + Add Chat button */}
            <div style={{ padding: '0.85rem 1rem 0.65rem', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0, borderBottom: '1px solid var(--border-light, #e3e6ed)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                <h2 style={{ margin: 0, fontSize: '1.18rem', fontWeight: 800, color: 'var(--text-primary, #141824)', letterSpacing: '-0.02em' }}>
                  Chats
                </h2>
                <span
                  style={{
                    width: 8,
                    height: 8,
                    borderRadius: '50%',
                    background: isSocketConnected ? '#25b865' : '#94a3b8',
                    display: 'inline-block'
                  }}
                  title={isSocketConnected ? "Live Presence Active" : "Connecting..."}
                />
              </div>

              <div style={{ display: 'flex', alignItems: 'center', gap: '6px' }}>
                {/* Saved Messages ("Chat with Yourself") */}
                <button
                  type="button"
                  onClick={async () => {
                    try {
                      const res = await api.getSavedMessagesRoom();
                      if (res?.success && res.data) {
                        setGroups((prev) => prev.some((g) => String(g._id) === String(res.data._id)) ? prev : [res.data, ...prev]);
                        handleSelectGroup(res.data);
                      }
                    } catch (e) {
                      alert(e.message || 'Failed to open Saved Messages');
                    }
                  }}
                  className="phoenix-action-btn-neutral"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0
                  }}
                  title="Saved Messages (Chat with Yourself)"
                  aria-label="Saved Messages"
                >
                  <Bookmark size={16} color="#38bdf8" />
                </button>

                {/* WhatsApp-Style User Settings Button */}
                <button
                  type="button"
                  onClick={() => setShowUserSettingsModal(true)}
                  className="phoenix-action-btn-neutral"
                  style={{
                    width: '32px',
                    height: '32px',
                    borderRadius: '8px',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    padding: 0
                  }}
                  title="Settings & Profile"
                  aria-label="Settings & Profile"
                >
                  <Settings size={16} color="var(--text-primary, #0f172a)" />
                </button>

                {/* + Button for New Chat / Group */}
                <button
                  type="button"
                  onClick={currentUser?.role === 'admin' ? handleOpenCreateGroupModal : handleOpenNewDmModal}
                  className="phoenix-action-btn-blue"
                  style={{ width: '32px', height: '32px', borderRadius: '8px' }}
                  title={currentUser?.role === 'admin' ? "Create Group Channel" : "New Direct Message"}
                >
                  <Plus size={16} />
                </button>
              </div>
            </div>

            {/* Phoenix Search Box */}
            <div style={{ padding: '0.75rem 0.85rem 0.45rem', flexShrink: 0 }}>
              <div className="phoenix-search-box">
                <User size={15} color="var(--text-muted, #9aa5b8)" style={{ flexShrink: 0 }} />
                <input
                  type="text"
                  className="phoenix-search-input"
                  placeholder="People, Groups and Messages"
                  value={searchQuery}
                  onChange={(e) => setSearchQuery(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === 'Escape') {
                      setSearchQuery('');
                      e.currentTarget.blur();
                    }
                  }}
                />
                {searchQuery && (
                  <button
                    type="button"
                    onClick={() => setSearchQuery('')}
                    style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', padding: '2px', display: 'flex', alignItems: 'center' }}
                  >
                    <X size={13} />
                  </button>
                )}
              </div>
            </div>

            {/* Phoenix Filter Segmented Tabs (All | Personal | Groups | Unread) */}
            <div style={{ padding: '0 0.85rem 0.65rem', flexShrink: 0 }}>
              <div className="phoenix-tab-segmented">
                <button
                  type="button"
                  className={`phoenix-tab-pill ${phoenixFilter === 'all' ? 'active' : ''}`}
                  onClick={() => setPhoenixFilter('all')}
                >
                  <span>All</span>
                </button>
                <button
                  type="button"
                  className={`phoenix-tab-pill ${phoenixFilter === 'direct' ? 'active' : ''}`}
                  onClick={() => setPhoenixFilter('direct')}
                >
                  <span>Personal</span>
                </button>
                <button
                  type="button"
                  className={`phoenix-tab-pill ${phoenixFilter === 'groups' ? 'active' : ''}`}
                  onClick={() => setPhoenixFilter('groups')}
                >
                  <span>Groups</span>
                </button>
                <button
                  type="button"
                  className={`phoenix-tab-pill ${phoenixFilter === 'broadcast' ? 'active' : ''}`}
                  onClick={() => setPhoenixFilter('broadcast')}
                >
                  <span>Broadcast</span>
                </button>
                <button
                  type="button"
                  className={`phoenix-tab-pill ${phoenixFilter === 'favorites' ? 'active' : ''}`}
                  onClick={() => setPhoenixFilter('favorites')}
                >
                  <span>Favorites</span>
                </button>
                {(chatPrefs?.customLists || []).map((cl) => (
                  <button
                    key={cl.id}
                    type="button"
                    className={`phoenix-tab-pill ${phoenixFilter === cl.id ? 'active' : ''}`}
                    onClick={() => setPhoenixFilter(cl.id)}
                  >
                    <span>{cl.name}</span>
                  </button>
                ))}
                <button
                  type="button"
                  className="phoenix-tab-pill"
                  onClick={() => setShowCustomListsModal(true)}
                  title="Manage Custom Filter Lists"
                >
                  <ListFilter size={11} style={{ marginRight: 3 }} />
                  <span>Lists</span>
                </button>
                <button
                  type="button"
                  className={`phoenix-tab-pill ${phoenixFilter === 'unread' ? 'active' : ''}`}
                  onClick={() => setPhoenixFilter('unread')}
                >
                  <span>Unread</span>
                  {totalChatUnreadCount > 0 && (
                    <span style={{
                      background: phoenixFilter === 'unread' ? '#3874ff' : '#ef4444',
                      color: '#ffffff',
                      fontSize: '0.62rem',
                      fontWeight: 800,
                      padding: '1px 5px',
                      borderRadius: '10px',
                      marginLeft: '2px'
                    }}>
                      {totalChatUnreadCount > 99 ? '99+' : totalChatUnreadCount}
                    </span>
                  )}
                </button>
                {(() => {
                  const myUidStr = String(currentUser?._id || currentUser?.id || '');
                  const archCount = groups.filter((g) => Array.isArray(g.archivedBy) && g.archivedBy.some((id) => String(id?._id || id?.id || id) === myUidStr)).length;
                  if (archCount === 0 && phoenixFilter !== 'archived') return null;
                  return (
                    <button
                      type="button"
                      className={`phoenix-tab-pill ${phoenixFilter === 'archived' ? 'active' : ''}`}
                      onClick={() => setPhoenixFilter('archived')}
                    >
                      <Archive size={11} style={{ marginRight: '2px' }} />
                      <span>Archived</span>
                      {archCount > 0 && (
                        <span style={{
                          background: phoenixFilter === 'archived' ? '#3874ff' : 'rgba(148,163,184,0.35)',
                          color: '#ffffff',
                          fontSize: '0.6rem',
                          fontWeight: 800,
                          padding: '1px 5px',
                          borderRadius: '10px',
                          marginLeft: '2px'
                        }}>
                          {archCount}
                        </span>
                      )}
                    </button>
                  );
                })()}
              </div>
            </div>

            {/* Phoenix Conversation Items List */}
            <div style={{ flex: 1, overflowY: 'auto', overflowX: 'hidden', padding: '0.2rem 0.75rem 0.75rem' }}>
              {loadingGroups ? (
                <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  <RefreshCw size={20} className="spin-loader" style={{ marginBottom: '0.5rem' }} />
                  <div>Loading conversations...</div>
                </div>
              ) : filteredGroups.length === 0 ? (
                searchQuery.trim().length >= 2 && (messageSearchResults.length > 0 || isSearchingMessages) ? null : (
                  <div style={{ padding: '2.5rem 1rem', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.82rem' }}>
                    <div>No conversations found in {phoenixFilter}.</div>
                    <button
                      type="button"
                      onClick={handleOpenNewDmModal}
                      style={{ marginTop: '0.75rem', background: 'none', border: 'none', color: '#3874ff', fontSize: '0.8rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      + Start a new direct conversation
                    </button>
                  </div>
                )
              ) : (
                <>
                  {searchQuery.trim().length >= 2 && filteredGroups.length > 0 && (
                    <div style={{ padding: '6px 8px 4px', display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
                      <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                        Contacts &amp; Channels ({filteredGroups.length})
                      </span>
                    </div>
                  )}
                  <MemoizedRender
                    deps={[filteredGroups, activeGroup?._id, onlineUserIds, roomDraftsMap]}
                    renderFn={() => filteredGroups.map((group) => {
                      const isVirtual = group.isVirtualContact;
                      const isActive = !isVirtual && activeGroup && String(activeGroup._id) === String(group._id);
                      const isDirect = group.type === 'direct';
                      const colleague = isDirect ? (isVirtual ? group.user : getDMColleague(group)) : null;
                      const colleagueName = colleague ? (typeof colleague === 'object' ? (colleague.name || colleague.username || colleague.email) : group.name) : group.name;
                      const displayName = isDirect ? (colleagueName || group.name || 'Private DM') : group.name;
                      const deptCol = isDirect ? '#3874ff' : getDeptColor(group.department);

                      return (
                        <div
                          key={group._id}
                          className={`phoenix-chat-item ${isActive ? 'active' : ''}`}
                          onTouchStart={(e) => {
                            if (isVirtual || !e.touches?.[0]) return;
                            e.currentTarget.dataset.swipeX = String(e.touches[0].clientX);
                            e.currentTarget.dataset.swipeY = String(e.touches[0].clientY);
                          }}
                          onTouchEnd={async (e) => {
                            if (isVirtual || !e.changedTouches?.[0]) return;
                            const sx = Number(e.currentTarget.dataset.swipeX || 0);
                            const sy = Number(e.currentTarget.dataset.swipeY || 0);
                            if (!sx) return;
                            e.currentTarget.dataset.swipeX = '';
                            const dx = e.changedTouches[0].clientX - sx;
                            const dy = e.changedTouches[0].clientY - sy;
                            if (Math.abs(dx) < 68 || Math.abs(dx) < Math.abs(dy) * 1.5) return;
                            e.stopPropagation();
                            const myUid = String(currentUser?._id || currentUser?.id || '');
                            if (dx > 68) {
                              const wasPinned = Boolean(group.isPinned || (Array.isArray(group.pinnedBy) && group.pinnedBy.some((id) => String(id) === myUid)));
                              const nextPin = !wasPinned;
                              try {
                                await api.togglePinChatRoom(group._id, nextPin);
                                setGroups((prev) => prev.map((g) => {
                                  if (String(g._id) !== String(group._id)) return g;
                                  const curr = Array.isArray(g.pinnedBy) ? g.pinnedBy.filter((id) => String(id) !== myUid) : [];
                                  return { ...g, isPinned: nextPin, pinnedBy: nextPin ? [...curr, myUid] : curr };
                                }));
                                soundEffects.playMilestone?.();
                                try { navigator.vibrate?.(12); } catch (_) {}
                                showToast(nextPin ? 'Chat Pinned' : 'Chat Unpinned', displayName, 'info');
                              } catch (_) {}
                            } else if (dx < -68) {
                              const wasMuted = Boolean(Array.isArray(group.mutedBy) && group.mutedBy.some((m) => String(m?.userId?._id || m?.userId || m) === myUid));
                              const nextMute = !wasMuted;
                              try {
                                await api.toggleMuteChatRoom(group._id, nextMute);
                                setGroups((prev) => prev.map((g) => {
                                  if (String(g._id) !== String(group._id)) return g;
                                  const curr = Array.isArray(g.mutedBy) ? g.mutedBy.filter((m) => String(m?.userId?._id || m?.userId || m) !== myUid) : [];
                                  return { ...g, mutedBy: nextMute ? [...curr, { userId: myUid }] : curr };
                                }));
                                soundEffects.playGlassWhoosh?.();
                                try { navigator.vibrate?.(12); } catch (_) {}
                                showToast(nextMute ? 'Chat Muted' : 'Chat Unmuted', displayName, 'info');
                              } catch (_) {}
                            }
                          }}
                          onClick={() => {
                            if (isVirtual && group.user) {
                              handleStartDirectChat(group.user);
                            } else {
                              handleSelectGroup(group);
                            }
                          }}
                        >
                          {/* Left: Avatar with green active presence dot */}
                          <div
                            className="phoenix-avatar-wrap"
                            style={{
                              width: 40,
                              height: 40,
                              minWidth: 40,
                              minHeight: 40,
                              maxWidth: 40,
                              maxHeight: 40,
                              borderRadius: '50%',
                              flexShrink: 0,
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              background: isDirect
                                ? 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)'
                                : `${deptCol}18`,
                              color: isDirect ? '#ffffff' : deptCol,
                              border: isDirect ? 'none' : `1.5px solid ${deptCol}35`
                            }}
                          >
                            {isDirect ? (
                              colleague?.avatarUrl ? (
                                <img src={colleague.avatarUrl} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                (displayName || 'D').charAt(0).toUpperCase()
                              )
                            ) : (
                              group.avatarUrl ? (
                                <img src={group.avatarUrl} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                <Building2 size={18} color={deptCol} />
                              )
                            )}
                            {isDirect && (() => {
                              const colleagueId = colleague?._id || colleague?.id;
                              const isOnline = colleagueId ? onlineUserIds.has(String(colleagueId)) : false;
                              return (
                                <span
                                  className={`phoenix-online-dot ${isOnline ? 'is-online' : 'is-offline'}`}
                                  style={{
                                    background: isOnline ? '#22c55e' : '#94a3b8',
                                    borderColor: 'var(--bg-card, #ffffff)'
                                  }}
                                  title={isOnline ? 'Online' : 'Offline'}
                                />
                              );
                            })()}
                          </div>

                          {/* Center & Right: Name, preview snippet, time, unread badge */}
                          <div style={{ flex: 1, minWidth: 0 }}>
                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px' }}>
                              <span style={{
                                fontSize: '0.86rem',
                                fontWeight: isActive ? 800 : 700,
                                color: 'var(--text-primary)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '4px'
                              }}>
                                {group.type === 'broadcast' && <Radio size={12} color="#f59e0b" title="Broadcast List" />}
                                {group.e2eeEnabled !== false && <Shield size={12} color="#22c55e" title="End-to-End Encrypted" />}
                                {Array.isArray(group.lockedBy) && group.lockedBy.some((l) => String(l.userId || l) === String(currentUser?._id || currentUser?.id || '')) && (
                                  <Lock size={11} color="#fbbf24" title="PIN Locked Chat" />
                                )}
                                {(group.isPinned || (Array.isArray(group.pinnedBy) && group.pinnedBy.some((id) => String(id) === String(currentUser?._id || currentUser?.id || '')))) && (
                                  <Pin size={11} color="#38bdf8" title="Pinned to Top" />
                                )}
                                {Array.isArray(group.mutedBy) && group.mutedBy.some((m) => String(m?.userId?._id || m?.userId || m) === String(currentUser?._id || currentUser?.id || '')) && (
                                  <VolumeX size={11} color="#94a3b8" title="Muted Chat" />
                                )}
                                {displayName}
                              </span>
                              <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)', whiteSpace: 'nowrap', flexShrink: 0 }}>
                                {group.lastMessage ? formatChatListTime(group.lastMessage.createdAt) : ''}
                              </span>
                            </div>

                            <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginTop: '3px' }}>
                              <p style={{
                                margin: 0,
                                fontSize: '0.74rem',
                                color: 'var(--text-muted)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                fontWeight: group.unreadCount > 0 ? 600 : 400
                              }}>
                                {!isActive && roomDraftsMap[String(group._id)] && roomDraftsMap[String(group._id)].trim() ? (
                                  <>
                                    <span style={{ color: '#10b981', fontWeight: 800 }}>Draft: </span>
                                    <span>{roomDraftsMap[String(group._id)].trim()}</span>
                                  </>
                                ) : group.lastMessage
                                  ? ((group.lastMessage.isDeleted || group.lastMessage.content === 'This message was deleted')
                                    ? '🚫 This message was deleted'
                                    : group.lastMessage.msgType === 'system_activity' ? '🤖 Activity Logged'
                                      : group.lastMessage.attachment
                                        ? (group.lastMessage.attachment.fileType === 'image' || /\.(jpg|jpeg|png|webp|gif|svg)$/i.test(group.lastMessage.attachment.fileName || group.lastMessage.attachment.fileUrl || '')
                                          ? (group.lastMessage.content && !group.lastMessage.content.startsWith('Attached ') && group.lastMessage.content.toLowerCase() !== 'attached blob' ? `📷 ${formatChatPreviewSnippet(group.lastMessage.content)}` : '📷 Photo')
                                          : (group.lastMessage.content && !group.lastMessage.content.startsWith('Attached ') ? `📎 ${formatChatPreviewSnippet(group.lastMessage.content)}` : `📎 ${group.lastMessage.attachment.fileName || 'Attachment'}`))
                                        : formatChatPreviewSnippet(group.lastMessage.content))
                                  : (isVirtual ? 'Tap to start a new chat' : (isDirect ? 'Direct conversation' : (group.description || 'Channel conversation')))}
                              </p>

                              <div style={{ display: 'flex', alignItems: 'center', gap: '4px', flexShrink: 0 }}>
                                {group.unreadCount > 0 && (
                                  <span className="phoenix-unread-pill">
                                    {group.unreadCount > 99 ? '99+' : `${group.unreadCount}+`}
                                  </span>
                                )}
                              </div>
                            </div>
                          </div>
                        </div>
                      );
                    })}
                  />
                </>
              )}

              {searchQuery.trim().length >= 2 && (
                <div style={{ marginTop: '0.85rem', borderTop: '1px solid var(--border-light, #e2e8f0)', paddingTop: '0.65rem' }}>
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 4px 6px' }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-muted, #64748b)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
                      Matching Messages ({messageSearchResults.length})
                    </span>
                    {isSearchingMessages && <RefreshCw size={12} className="spin-loader" color="#3874ff" />}
                  </div>

                  {messageSearchResults.length === 0 && !isSearchingMessages ? (
                    <div style={{ padding: '0.5rem', textAlign: 'center', fontSize: '0.76rem', color: 'var(--text-muted)' }}>
                      No messages matched "{searchQuery}"
                    </div>
                  ) : (
                    messageSearchResults.map((m) => {
                      const rawRoomId = typeof m.roomId === 'object' ? (m.roomId?._id || m.roomId?.id) : (m.roomId || m.conversationId);
                      const roomName = typeof m.roomId === 'object' ? (m.roomId?.name || m.roomId?.title) : null;
                      const targetRoom = groups.find((g) => String(g._id) === String(rawRoomId));
                      return (
                        <div
                          key={m._id}
                          onClick={() => {
                            if (targetRoom) {
                              handleSelectGroup(targetRoom);
                            } else if (rawRoomId) {
                              handleSelectGroup({ _id: rawRoomId, name: roomName || 'Conversation', type: m.roomId?.type || 'group' });
                            }
                            if (m?._id) {
                              setPendingScrollMsgId(m._id);
                            }
                          }}
                          style={{
                            padding: '7px 10px',
                            borderRadius: '8px',
                            cursor: 'pointer',
                            background: 'var(--bg-card, #ffffff)',
                            marginBottom: '6px',
                            border: '1px solid var(--border-light, #e2e8f0)',
                            transition: 'background 0.15s ease'
                          }}
                          onMouseEnter={(e) => { e.currentTarget.style.background = '#f1f5f9'; }}
                          onMouseLeave={(e) => { e.currentTarget.style.background = 'var(--bg-card, #ffffff)'; }}
                        >
                          <div style={{ display: 'flex', justifyContent: 'space-between', fontSize: '0.75rem', fontWeight: 700, color: '#2563eb' }}>
                            <span>{targetRoom?.name || roomName || 'Conversation'}</span>
                            <span style={{ color: 'var(--text-muted, #94a3b8)', fontWeight: 400, fontSize: '0.7rem' }}>
                              {formatTime(m.createdAt)}
                            </span>
                          </div>
                          <div style={{
                            fontSize: '0.78rem',
                            color: 'var(--text-primary, #1e293b)',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            marginTop: '2px'
                          }}>
                            {m.content || m.text}
                          </div>
                        </div>
                      );
                    })
                  )}
                </div>
              )}
            </div>
          </div>

          {/* ════ RIGHT COLUMN: PHOENIX ACTIVE CHAT STREAM ════ */}
          <div
            className={`phoenix-chat-main ${(isMobileScreen && !activeGroup) ? 'is-mobile-hidden is-hidden' : ''}`}
            style={{ display: (isMobileScreen && !activeGroup) ? 'none' : 'flex', flexDirection: 'column', position: 'relative' }}
            onDragEnter={handleChatDragEnter}
            onDragOver={handleChatDragOver}
            onDragLeave={handleChatDragLeave}
            onDrop={handleChatDrop}
            onPaste={handlePasteClipboard}
          >

            {rosterTab === 'tasks' ? (
              <div style={{ flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column', height: '100%', overflow: 'hidden' }}>
                <React.Suspense fallback={<ChatStreamSkeleton />}>
                  <TaskManagerPanel
                    currentUser={currentUser}
                    onNavigateTab={onNavigateTab}
                    groupFilter={taskGroupFilter}
                    onClearGroupFilter={() => setTaskGroupFilter(null)}
                  />
                </React.Suspense>
              </div>
            ) : activeGroup ? (
              <>
                {/* Group / Direct Top Header */}
                {(() => {
                  const isDirect = activeGroup.type === 'direct';
                  const colleague = isDirect ? getDMColleague(activeGroup) : null;
                  const colleagueName = colleague ? (typeof colleague === 'object' ? (colleague.name || colleague.username || colleague.email) : activeGroup.name) : activeGroup.name;
                  const displayName = isDirect ? (colleagueName || activeGroup.name || 'Private DM') : activeGroup.name;
                  const deptCol = isDirect ? '#3874ff' : getDeptColor(activeGroup.department);

                  return (
                    <>
                      <div style={{
                        padding: isMobileScreen ? '0.65rem 0.85rem' : '0.85rem 1.25rem',
                        borderBottom: '1px solid var(--border-light, #e2e8f0)',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        background: 'var(--bg-card)',
                        flexShrink: 0,
                        position: 'relative',
                        gap: '0.75rem'
                      }}>
                        {/* Left: Back Button (Mobile) + Avatar + Display Name with Chevron Dropdown + Active now indicator */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: isMobileScreen ? '0.5rem' : '0.75rem', minWidth: 0 }}>
                          {isMobileScreen && activeGroup && (
                            <button
                              type="button"
                              onClick={() => {
                                window.__eliteChatConsumedBackAt = Date.now();
                                window.__eliteChatRoomOpen = false;
                                activeGroupIdRef.current = null;
                                setActiveGroup(null);
                                setShowMobileActionMenu(false);
                                setShowMobileHeaderMenu(false);
                                if (typeof window !== 'undefined' && window.history?.replaceState) {
                                  try {
                                    window.history.replaceState({ eliteAppGuard: true }, '');
                                  } catch (_) {}
                                }
                              }}
                              className="phoenix-action-btn-neutral"
                              style={{
                                width: '44px',
                                height: '44px',
                                minWidth: '44px',
                                minHeight: '44px',
                                padding: 0,
                                marginRight: '2px',
                                flexShrink: 0
                              }}
                              title="Back to conversation list"
                            >
                              <ChevronLeft size={18} color="var(--text-primary)" />
                            </button>
                          )}

                          {/* Avatar with Online Dot (Click to view DP like WhatsApp) */}
                          <div
                            className="phoenix-avatar-wrap"
                            role="button"
                            tabIndex={0}
                            title="Click to view profile photo (DP)"
                            onClick={(e) => {
                              e.stopPropagation();
                              const cId = colleague?._id || colleague?.id;
                              const isOn = isDirect && cId ? onlineUserIds.has(String(cId)) : false;
                              setDpViewerTarget({
                                name: displayName,
                                avatarUrl: isDirect ? (colleague?.avatarUrl || '') : (activeGroup?.avatarUrl || ''),
                                subtitle: isDirect
                                  ? (colleague?.role || colleague?.department || colleague?.email || 'Team Member')
                                  : `Group • ${activeGroup?.members?.length || 0} ${(activeGroup?.members?.length || 0) === 1 ? 'member' : 'members'}`,
                                isOnline: isOn,
                                isDirect,
                              });
                            }}
                            style={{
                              width: isMobileScreen ? 36 : 40,
                              height: isMobileScreen ? 36 : 40,
                              minWidth: isMobileScreen ? 36 : 40,
                              minHeight: isMobileScreen ? 36 : 40,
                              borderRadius: '50%',
                              display: 'inline-flex',
                              alignItems: 'center',
                              justifyContent: 'center',
                              flexShrink: 0,
                              position: 'relative',
                              cursor: 'pointer',
                              background: isDirect
                                ? 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)'
                                : `${deptCol}22`,
                              color: isDirect ? '#ffffff' : deptCol,
                              border: isDirect ? 'none' : `1.5px solid ${deptCol}55`
                            }}
                          >
                            {isDirect ? (
                              colleague?.avatarUrl ? (
                                <img src={colleague.avatarUrl} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                (displayName || 'D').charAt(0).toUpperCase()
                              )
                            ) : (
                              activeGroup?.avatarUrl ? (
                                <img src={activeGroup.avatarUrl} alt="" style={{ width: '100%', height: '100%', borderRadius: '50%', objectFit: 'cover' }} />
                              ) : (
                                <Building2 size={18} color={deptCol} />
                              )
                            )}
                            {isDirect && (() => {
                              const colleagueId = colleague?._id || colleague?.id;
                              const isOnline = colleagueId ? onlineUserIds.has(String(colleagueId)) : false;
                              return (
                                <span
                                  className={`phoenix-online-dot ${isOnline ? 'is-online' : 'is-offline'}`}
                                  style={{
                                    background: isOnline ? '#22c55e' : '#94a3b8',
                                    borderColor: 'var(--bg-card, #ffffff)'
                                  }}
                                  title={isOnline ? 'Online' : 'Offline'}
                                />
                              );
                            })()}
                          </div>

                          {/* Name + Dropdown Chevron + Active Now Status */}
                          <div style={{ minWidth: 0, flex: '1 1 auto', overflow: 'hidden' }}>
                            <button
                              type="button"
                              onClick={() => setShowChatInfoDrawer(true)}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                cursor: 'pointer',
                                display: 'inline-flex',
                                alignItems: 'center',
                                gap: '5px',
                                textAlign: 'left',
                                width: '100%',
                                maxWidth: isMobileScreen ? '100%' : '380px',
                                minWidth: 0,
                                overflow: 'hidden'
                              }}
                              title="Tap for Contact / Group Info & Settings"
                            >
                              <h3 style={{
                                margin: 0,
                                fontSize: isMobileScreen ? 'clamp(0.92rem, 3.8vw, 1.05rem)' : '1.05rem',
                                fontWeight: 800,
                                color: 'var(--text-primary)',
                                whiteSpace: 'nowrap',
                                overflow: 'hidden',
                                textOverflow: 'ellipsis',
                                flex: '1 1 auto',
                                minWidth: 0
                              }}>
                                {displayName}
                              </h3>
                              <ChevronDown size={15} color="var(--text-muted)" style={{ flexShrink: 0 }} />
                            </button>

                            {(() => {
                              const colleagueId = colleague?._id || colleague?.id;
                              const isOnline = isDirect && colleagueId ? onlineUserIds.has(String(colleagueId)) : false;
                              if (isDirect) {
                                return (
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '5px', marginTop: '2px', maxWidth: isMobileScreen ? '100%' : '380px', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    <span style={{ width: 7, height: 7, borderRadius: '50%', background: isOnline ? '#22c55e' : '#94a3b8', display: 'inline-block', flexShrink: 0 }} />
                                    <span style={{ fontSize: '0.72rem', color: isOnline ? '#10b981' : 'var(--text-muted, #64748b)', fontWeight: 600 }}>
                                      {isOnline ? 'Online' : 'Offline'}
                                    </span>
                                  </div>
                                );
                              }
                              return (
                                <button
                                  type="button"
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    handleOpenMembers();
                                  }}
                                  style={{
                                    background: 'none',
                                    border: 'none',
                                    padding: 0,
                                    cursor: 'pointer',
                                    display: 'flex',
                                    alignItems: 'center',
                                    gap: '5px',
                                    marginTop: '2px',
                                    maxWidth: isMobileScreen ? '100%' : '380px',
                                    overflow: 'hidden',
                                    textOverflow: 'ellipsis',
                                    whiteSpace: 'nowrap'
                                  }}
                                  title="Click to view group members"
                                >
                                  <Users size={12} color="#2563eb" style={{ flexShrink: 0 }} />
                                  <span style={{ fontSize: '0.72rem', color: '#2563eb', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                    Group • {activeGroup?.members?.length || 0} {(activeGroup?.members?.length || 0) === 1 ? 'member' : 'members'}
                                  </span>
                                </button>
                              );
                            })()}
                          </div>
                        </div>

                        {/* Right: Media Folder, Phone, Video, and More Options Buttons (Phoenix 1:1) */}
                        <div style={{ display: 'flex', alignItems: 'center', gap: isMobileScreen ? '6px' : '8px', flexShrink: 0 }}>
                          {!isMobileScreen && (
                            <>
                              {/* Shared Media & Docs Drawer Button */}
                              <button
                                type="button"
                                className="phoenix-action-btn-neutral"
                                style={{ width: 36, height: 36 }}
                                onClick={() => setShowGalleryModal(true)}
                                title="Shared Media, Docs & Files"
                              >
                                <Folder size={16} color="var(--text-primary)" />
                              </button>
                              {/* Phone Call Button */}
                              <button
                                type="button"
                                className="phoenix-action-btn-blue"
                                style={{ width: 36, height: 36 }}
                                onClick={() => startCall('voice')}
                                title="Start HD Voice Call"
                              >
                                <Phone size={16} />
                              </button>

                              {/* Video Call Button */}
                              <button
                                type="button"
                                className="phoenix-action-btn-blue"
                                style={{ width: 36, height: 36 }}
                                onClick={() => startCall('video')}
                                title="Start HD Video Call"
                              >
                                <Video size={16} />
                              </button>
                            </>
                          )}

                          {/* Reminders List Quick Trigger */}
                          <button
                            type="button"
                            className="phoenix-action-btn-neutral"
                            style={{
                              position: 'relative',
                              width: isMobileScreen ? 44 : 38,
                              height: isMobileScreen ? 44 : 38,
                              minWidth: isMobileScreen ? 44 : 38,
                              minHeight: isMobileScreen ? 44 : 38,
                              color: '#f59e0b',
                              background: 'rgba(245,158,11,0.1)',
                              border: '1px solid rgba(245,158,11,0.25)'
                            }}
                            onClick={() => setShowRemindersModal(true)}
                            title={`Scheduled Reminders (${myReminders.length})`}
                          >
                            <Bell size={isMobileScreen ? 16 : 16} />
                            {myReminders.length > 0 && (
                              <span style={{
                                position: 'absolute',
                                top: -2,
                                right: -2,
                                minWidth: 16,
                                height: 16,
                                borderRadius: 999,
                                background: '#f59e0b',
                                color: '#0f172a',
                                fontSize: '0.62rem',
                                fontWeight: 800,
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                padding: '0 4px'
                              }}>
                                {myReminders.length}
                              </span>
                            )}
                          </button>

                          {/* ERP Operations Copilot Quick Trigger (desktop/tablet; on mobile inside More menu to give header title room) */}
                          {!isMobileScreen && (
                            <button
                              type="button"
                              className="phoenix-action-btn-neutral"
                              style={{
                                width: 38,
                                height: 38,
                                minWidth: 38,
                                minHeight: 38,
                                color: '#2563eb',
                                background: 'rgba(37,99,235,0.08)',
                                border: '1px solid rgba(37,99,235,0.2)'
                              }}
                              onClick={() => setShowCopilotModal(true)}
                              title="Open ERP Operations Copilot"
                            >
                              <Zap size={16} />
                            </button>
                          )}

                          {/* Three Dots More Options Menu */}
                          <div style={{ position: 'relative' }}>
                            <button
                              type="button"
                              className="phoenix-action-btn-neutral"
                              style={{
                                width: isMobileScreen ? 44 : 38,
                                height: isMobileScreen ? 44 : 38,
                                minWidth: isMobileScreen ? 44 : 38,
                                minHeight: isMobileScreen ? 44 : 38
                              }}
                              onClick={(e) => {
                                e.stopPropagation();
                                setShowDesktopHeaderMenu(!showDesktopHeaderMenu);
                              }}
                              title="More Conversation Options"
                            >
                              <MoreVertical size={16} />
                            </button>

                            {/* Compact WhatsApp-Style Dropdown Menu (6 Quick Actions + Info Drawer) */}
                            {showDesktopHeaderMenu && (
                              <>
                                <div
                                  onClick={() => setShowDesktopHeaderMenu(false)}
                                  style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'transparent' }}
                                />
                                <div style={{
                                  position: 'absolute',
                                  top: 'calc(100% + 6px)',
                                  right: 0,
                                  background: 'rgba(11, 17, 32, 0.97)',
                                  backdropFilter: 'blur(20px)',
                                  WebkitBackdropFilter: 'blur(20px)',
                                  border: '1px solid rgba(148, 163, 184, 0.25)',
                                  borderRadius: '14px',
                                  boxShadow: '0 16px 38px rgba(0, 0, 0, 0.55)',
                                  zIndex: 9999,
                                  padding: '6px',
                                  minWidth: '220px',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '2px'
                                }}>
                                  <button
                                    type="button"
                                    onClick={() => { setShowDesktopHeaderMenu(false); setShowChatInfoDrawer(true); }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px', minHeight: '44px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <Info size={14} color="#38bdf8" />
                                    <span>{isDirect ? 'Contact Info & Settings' : 'Group Info & Settings'}</span>
                                  </button>

                                  {isMobileScreen && (
                                    <button
                                      type="button"
                                      onClick={() => { setShowDesktopHeaderMenu(false); setShowCopilotModal(true); }}
                                      style={{
                                        display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px', minHeight: '44px',
                                        background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                        fontSize: '0.82rem', color: '#38bdf8', cursor: 'pointer', fontWeight: 600
                                      }}
                                    >
                                      <Zap size={14} color="#38bdf8" />
                                      <span>ERP Operations Copilot</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => { setShowDesktopHeaderMenu(false); setShowInRoomSearch(!showInRoomSearch); }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <Search size={14} color="#38bdf8" />
                                    <span>Search in Chat</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => { setShowDesktopHeaderMenu(false); setIsMultiSelectMode((v) => !v); setSelectedMsgIds([]); }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <CheckSquare size={14} color="#38bdf8" />
                                    <span>{isMultiSelectMode ? 'Exit Select Mode' : 'Select Messages'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setShowDesktopHeaderMenu(false);
                                      if (!activeGroup?._id) return;
                                      const uid = String(currentUser?._id || currentUser?.id || '');
                                      const isMuted = Array.isArray(activeGroup.mutedBy) && activeGroup.mutedBy.some(m => String(m.userId) === uid);
                                      await api.toggleMuteChatRoom(activeGroup._id, !isMuted).catch(() => { });
                                      fetchGroups(true);
                                    }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <VolumeX size={14} color="#f59e0b" />
                                    <span>Mute / Unmute Notifications</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => { setShowDesktopHeaderMenu(false); setShowDisappearModal(true); }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <Timer size={14} color="#a78bfa" />
                                    <span>Disappearing Messages</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => { setShowDesktopHeaderMenu(false); setShowWallpaperModal(true); }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <ImageIcon size={14} color="#38bdf8" />
                                    <span>Chat Wallpaper</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={async () => {
                                      setShowDesktopHeaderMenu(false);
                                      if (!activeGroup?._id) return;
                                      const res = await api.updateChatPreferences({ toggleFavoriteRoomId: activeGroup._id }).catch(() => null);
                                      if (res?.success && res.data) {
                                        setChatPrefs(res.data);
                                        const isFavNow = (res.data.favoriteRoomIds || []).map(String).includes(String(activeGroup._id));
                                        showToast(isFavNow ? 'Added to Favorites' : 'Removed from Favorites', activeGroup.name, 'info');
                                      }
                                    }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <Star size={14} color="#fbbf24" />
                                    <span>{(chatPrefs?.favoriteRoomIds || []).map(String).includes(String(activeGroup?._id)) ? 'Unfavorite Chat' : 'Add to Favorites'}</span>
                                  </button>

                                  <button
                                    type="button"
                                    onClick={() => { setShowDesktopHeaderMenu(false); setShowMediaGalleryModal(true); }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <HardDrive size={14} color="#38bdf8" />
                                    <span>Media, Docs & Links</span>
                                  </button>

                                  {!isDirect && (
                                    <button
                                      type="button"
                                      onClick={() => { setShowDesktopHeaderMenu(false); setShowGroupPermissionsModal(true); }}
                                      style={{
                                        display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                        background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                        fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                      }}
                                    >
                                      <Shield size={14} color="#22c55e" />
                                      <span>Group Permissions</span>
                                    </button>
                                  )}

                                  <button
                                    type="button"
                                    onClick={() => { setShowDesktopHeaderMenu(false); setShowCustomListsModal(true); }}
                                    style={{
                                      display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                      background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                      fontSize: '0.82rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                    }}
                                  >
                                    <ListFilter size={14} color="#a78bfa" />
                                    <span>Manage Filter Lists</span>
                                  </button>

                                  {(isDirect || currentUser?.role === 'admin') && (
                                    <>
                                      <div style={{ height: '1px', background: 'rgba(148, 163, 184, 0.2)', margin: '4px 0' }} />
                                      <button
                                        type="button"
                                        onClick={() => { setShowDesktopHeaderMenu(false); handleClearChat(activeGroup); }}
                                        style={{
                                          display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                          background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                          fontSize: '0.82rem', color: '#fbbf24', cursor: 'pointer', fontWeight: 600
                                        }}
                                      >
                                        <Eraser size={14} color="#fbbf24" />
                                        <span>Clear Chat</span>
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => { setShowDesktopHeaderMenu(false); handleDeleteGroup(activeGroup); }}
                                        style={{
                                          display: 'flex', alignItems: 'center', gap: '8px', padding: '9px 12px',
                                          background: 'rgba(239, 68, 68, 0.16)', border: 'none', borderRadius: '8px', textAlign: 'left',
                                          fontSize: '0.82rem', color: '#fca5a5', cursor: 'pointer', fontWeight: 700
                                        }}
                                      >
                                        <Trash2 size={14} color="#f87171" />
                                        <span>{isDirect ? 'Delete Chat' : 'Delete Group'}</span>
                                      </button>
                                    </>
                                  )}
                                </div>
                              </>
                            )}
                          </div>
                        </div>
                      </div>

                    </>
                  );
                })()}

                {/* In-Room Live Search Input Banner */}
                {showInRoomSearch && (
                  <div style={{ padding: '0.5rem 1rem', background: 'var(--bg-card)', borderBottom: '1px solid var(--border-light)', display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                    <Search size={14} color="var(--primary)" />
                    <input
                      type="text"
                      placeholder="Search keywords, record references, or staff names in this chat..."
                      value={inRoomQuery}
                      onChange={(e) => setInRoomQuery(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === 'Escape') {
                          e.preventDefault();
                          e.stopPropagation();
                          setInRoomQuery('');
                          setShowInRoomSearch(false);
                        }
                      }}
                      style={{ flex: 1, border: '1px solid var(--border-light)', borderRadius: '6px', padding: '0.4rem 0.75rem', fontSize: '0.8rem', background: 'var(--bg-input)', color: 'var(--text-primary)', outline: 'none' }}
                      autoFocus
                    />
                    {inRoomQuery && (
                      <>
                        <span style={{ fontSize: '0.72rem', color: 'var(--text-muted)', fontWeight: 700, whiteSpace: 'nowrap' }}>
                          {chatFilteredCount} {chatFilteredCount === 1 ? 'match' : 'matches'}
                        </span>
                        <button
                          type="button"
                          onClick={() => setInRoomQuery('')}
                          style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', fontSize: '0.72rem', fontWeight: 600 }}
                          title="Clear search text"
                        >
                          Clear
                        </button>
                      </>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        setInRoomQuery('');
                        setShowInRoomSearch(false);
                      }}
                      style={{ background: 'none', border: 'none', color: 'var(--text-muted)', cursor: 'pointer', display: 'flex', alignItems: 'center', padding: '2px' }}
                      title="Close search (Esc)"
                      aria-label="Close in-room search"
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}

                {/* Pinned Messages Banner */}
                {messages.some((m) => m.isPinned) && (() => {
                  const pinnedList = messages.filter((m) => m.isPinned);
                  const rawPinContent = pinnedList[0]?.content || '';
                  const cleanPinSnippet = rawPinContent
                    .replace(/\*\*|__|~~|`/g, '')
                    .replace(/^#+\s*/gm, '')
                    .replace(/\s+/g, ' ')
                    .trim();
                  return (
                    <div
                      style={{
                        background: '#fef3c7',
                        borderBottom: '1px solid #fde68a',
                        padding: '0.5rem 0.75rem',
                        display: 'flex',
                        flexWrap: 'wrap',
                        alignItems: 'center',
                        justifyContent: 'space-between',
                        gap: '6px 10px',
                        fontSize: '0.78rem',
                        color: '#92400e',
                        fontWeight: 700,
                        flexShrink: 0,
                        maxWidth: '100%',
                        boxSizing: 'border-box',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', flex: '1 1 180px', minWidth: 0, overflow: 'hidden' }}>
                        <Pin size={14} color="#d97706" style={{ flexShrink: 0 }} />
                        <span style={{ flexShrink: 0 }}>Pinned ({pinnedList.length}):</span>
                        <span
                          style={{
                            fontWeight: 600,
                            color: '#78350f',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis',
                            whiteSpace: 'nowrap',
                            minWidth: 0,
                          }}
                          title={cleanPinSnippet}
                        >
                          {cleanPinSnippet.length > 75 ? `${cleanPinSnippet.substring(0, 75)}…` : cleanPinSnippet}
                        </span>
                      </div>
                      <button
                        type="button"
                        onClick={() => setShowPinnedOnly(!showPinnedOnly)}
                        style={{
                          background: 'rgba(217, 119, 6, 0.14)',
                          border: '1px solid rgba(180, 83, 9, 0.25)',
                          borderRadius: '6px',
                          padding: '6px 12px',
                          minHeight: '44px',
                          color: '#92400e',
                          fontWeight: 800,
                          cursor: 'pointer',
                          fontSize: '0.74rem',
                          whiteSpace: 'nowrap',
                          flexShrink: 0,
                        }}
                      >
                        {showPinnedOnly ? 'Show All Messages' : 'View Pinned Only →'}
                      </button>
                    </div>
                  );
                })()}

                {/* Messages & Activity Stream Container Wrapper */}
                <div style={{ position: 'relative', flex: 1, minHeight: 0, display: 'flex', flexDirection: 'column' }}>
                  {/* Floating Loading Indicator Outside List Content Flow (Prevents 36px jump) */}
                  {loadingMoreMessages && (
                    <div
                      style={{
                        position: 'absolute',
                        top: 10,
                        left: '50%',
                        transform: 'translateX(-50%)',
                        zIndex: 35,
                        pointerEvents: 'none',
                        background: 'rgba(255, 255, 255, 0.96)',
                        backdropFilter: 'blur(8px)',
                        border: '1px solid var(--border-light, #cbd5e1)',
                        borderRadius: '20px',
                        padding: '5px 16px',
                        boxShadow: '0 4px 16px rgba(0,0,0,0.12)',
                        color: 'var(--text-primary, #0f172a)',
                        fontSize: '0.75rem',
                        fontWeight: 700,
                        display: 'flex',
                        alignItems: 'center',
                        gap: '8px',
                        animation: 'fadeIn 0.15s ease'
                      }}
                    >
                      <RefreshCw size={13} className="spin-loader" color="#2563eb" />
                      <span>Loading older messages...</span>
                    </div>
                  )}

                  {/* Messages & Activity Stream Container */}
                  <div
                    ref={chatScrollRef}
                    onScroll={handleChatScroll}
                    onClick={() => setActiveMsgMenuId(null)}
                    onDragEnter={handleChatDragEnter}
                    onDragOver={handleChatDragOver}
                    onDragLeave={handleChatDragLeave}
                    onDrop={handleChatDrop}
                    onPaste={handlePasteClipboard}
                    className="phoenix-chat-stream"
                    style={{
                      flex: 1, minHeight: 0, overflowY: 'auto', overflowX: 'hidden', padding: '0.75rem 1rem', display: 'flex', flexDirection: 'column', gap: '4px', position: 'relative',
                      ...getWallpaperStyle((activeGroup?._id && chatPrefs?.roomWallpapers?.[String(activeGroup._id)]) || chatPrefs?.globalWallpaper || 'default'),
                    }}
                  >
                    {/* Drag and Drop Visual Dropzone Overlay */}
                    {isChatDragging && (
                      <div style={{
                        position: 'absolute',
                        inset: '8px',
                        background: 'rgba(37, 99, 235, 0.12)',
                        border: '2px dashed #2563eb',
                        borderRadius: '12px',
                        backdropFilter: 'blur(3px)',
                        zIndex: 50,
                        display: 'flex',
                        flexDirection: 'column',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '10px',
                        pointerEvents: 'none'
                      }}>
                        <div style={{ width: 48, height: 48, borderRadius: '50%', background: '#2563eb', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff', boxShadow: '0 4px 12px rgba(37,99,235,0.3)' }}>
                          <Paperclip size={24} />
                        </div>
                        <div style={{ fontSize: '0.95rem', fontWeight: 800, color: '#1e40af' }}>Drop file here to attach</div>
                        <div style={{ fontSize: '0.75rem', color: '#3b82f6', fontWeight: 600 }}>PDFs, Screenshots, Images, Excel, Word & Audio files supported</div>
                      </div>
                    )}

                    {!hasMoreMessages && messages.length > 0 && !loadingMessages && (
                      <div style={{
                        textAlign: 'center',
                        padding: '1.25rem 0.5rem 0.65rem',
                        color: 'var(--text-muted, #94a3b8)',
                        fontSize: '0.72rem',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center',
                        gap: '8px'
                      }}>
                        <span style={{ height: '1px', background: 'var(--border-light, #e2e8f0)', width: '40px' }} />
                        <span style={{ fontWeight: 600 }}>Start of conversation</span>
                        <span style={{ height: '1px', background: 'var(--border-light, #e2e8f0)', width: '40px' }} />
                      </div>
                    )}

                    <ErrorBoundary fallback={<div style={{ padding: '1rem', color: '#dc2626', textAlign: 'center' }}>Unable to display messages. Please refresh.</div>}>
                      {(() => {
                        if (loadingMessages && (!messages || messages.length === 0)) {
                          return <ChatStreamSkeleton count={5} />;
                        }

                        if (streamHistoryError && (!messages || messages.length === 0)) {
                          return (
                            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1.5rem' }}>
                              <AlertCircle size={28} color="#ef4444" style={{ marginBottom: '0.5rem' }} />
                              <div style={{ fontWeight: 600, color: '#ef4444', marginBottom: '0.6rem' }}>{streamHistoryError}</div>
                              <button
                                type="button"
                                onClick={() => {
                                  setStreamHistoryError(null);
                                  if (activeGroup?._id) fetchGroupMessages(activeGroup._id, msgFilter, true);
                                }}
                                style={{
                                  padding: '6px 14px',
                                  background: '#2563eb',
                                  color: '#fff',
                                  border: 'none',
                                  borderRadius: '6px',
                                  fontSize: '0.8rem',
                                  fontWeight: 600,
                                  cursor: 'pointer'
                                }}
                              >
                                Retry
                              </button>
                            </div>
                          );
                        }

                        if (chatFilteredCount === 0) {
                          const hasActiveFilter = showPinnedOnly || msgFilter !== 'all' || Boolean(inRoomQuery?.trim());
                          return (
                            <div style={{ margin: 'auto', textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.85rem', padding: '1rem' }}>
                              <MessageSquare size={32} style={{ marginBottom: '0.5rem', opacity: 0.4 }} />
                              <div>
                                {inRoomQuery
                                  ? `No messages found matching "${inRoomQuery}"`
                                  : hasActiveFilter
                                    ? 'No messages match the active filter.'
                                    : 'No messages in this stream yet. Start the conversation below!'}
                              </div>
                              <div style={{ marginTop: '0.65rem', display: 'flex', justifyContent: 'center', gap: '0.5rem' }}>
                                {hasActiveFilter && (
                                  <button
                                    type="button"
                                    onClick={() => {
                                      setInRoomQuery('');
                                      setShowPinnedOnly(false);
                                      setMsgFilter('all');
                                    }}
                                    style={{
                                      padding: '5px 12px',
                                      background: '#2563eb',
                                      color: '#fff',
                                      border: 'none',
                                      borderRadius: '6px',
                                      fontSize: '0.75rem',
                                      fontWeight: 600,
                                      cursor: 'pointer'
                                    }}
                                  >
                                    Show All Messages
                                  </button>
                                )}
                                {activeGroup?._id && (
                                  <button
                                    type="button"
                                    onClick={() => fetchGroupMessages(activeGroup._id, msgFilter, true)}
                                    style={{
                                      padding: '5px 12px',
                                      background: 'rgba(148, 163, 184, 0.15)',
                                      color: 'inherit',
                                      border: '1px solid rgba(148, 163, 184, 0.35)',
                                      borderRadius: '6px',
                                      fontSize: '0.75rem',
                                      fontWeight: 600,
                                      cursor: 'pointer'
                                    }}
                                  >
                                    Refresh
                                  </button>
                                )}
                              </div>
                            </div>
                          );
                        }

                        return (
                          <MemoizedRender
                            deps={[chatDayGroups, activeGroup?._id, activeMsgMenuId, decryptedMap, translatedMap, translatingMsgId, preferredTranslateLang, playingAudioId, isMobileScreen, currentUser?._id, inRoomQuery]}
                            renderFn={() => chatDayGroups.map((group) => (
                              <div
                                key={group.key}
                                className="phoenix-day-group"
                                style={{
                                  position: 'relative',
                                  width: '100%',
                                  display: 'flex',
                                  flexDirection: 'column',
                                  gap: '4px'
                                }}
                              >
                                {/* Day Divider Pill (non-sticky so it never obscures scrolled bot headers/replies) */}
                                <div
                                  className="phoenix-sticky-date-wrapper"
                                  style={{
                                    position: 'relative',
                                    zIndex: 2,
                                    display: 'flex',
                                    alignItems: 'center',
                                    justifyContent: 'center',
                                    alignSelf: 'center',
                                    textAlign: 'center',
                                    padding: '10px 0 8px',
                                    pointerEvents: 'none',
                                    width: '100%',
                                    maxWidth: '100%',
                                    margin: '0 auto'
                                  }}
                                >
                                  <span className="phoenix-date-badge" style={{ margin: '0 auto', textAlign: 'center' }}>
                                    {group.dateHeader}
                                  </span>
                                </div>

                                {group.messages.map((msg, msgIndex) => {
                                  const isBotSender = Boolean(
                                    msg.senderId?.isBot ||
                                    msg.msgType === 'bot' ||
                                    (typeof msg.senderName === 'string' && /(bot|copilot|ai)$/i.test(msg.senderName.trim()))
                                  );
                                  const displaySenderName = isBotSender
                                    ? (msg.senderName || msg.senderId?.name || 'System Bot')
                                    : (msg.senderId?.name || msg.senderName || 'Staff Member');
                                  const isMe = !isBotSender && String(msg.senderId?._id || msg.senderId) === String(currentUser?.id || currentUser?._id);
                                  const isSystemActivity = msg.msgType === 'system_activity';

                                  if (isSystemActivity) {
                                    const actBadge = getActionBadgeStyle(msg.actionType);
                                    return (
                                      <div
                                        key={msg._id}
                                        style={{
                                          alignSelf: 'center',
                                          width: '100%',
                                          maxWidth: '720px',
                                          background: 'var(--bg-card)',
                                          border: `1px solid ${actBadge.border}`,
                                          borderLeft: `4px solid ${actBadge.color}`,
                                          borderRadius: '10px',
                                          padding: '0.75rem 1rem',
                                          boxShadow: '0 2px 6px rgba(0,0,0,0.04)',
                                          margin: '0.2rem 0'
                                        }}
                                      >
                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem' }}>
                                            <span style={{ fontSize: '0.65rem', fontWeight: 800, padding: '2px 6px', borderRadius: '4px', background: actBadge.bg, color: actBadge.color, border: `1px solid ${actBadge.border}` }}>
                                              {msg.actionType || 'ACTIVITY'}
                                            </span>
                                            <span style={{ fontSize: '0.75rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                                              {msg.moduleName} — {msg.screenName}
                                            </span>
                                          </div>
                                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>
                                            {formatTime(msg.createdAt)}
                                          </span>
                                        </div>

                                        <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', lineHeight: 1.4, marginBottom: '0.4rem' }}>
                                          {msg.content}
                                        </div>

                                        {msg.recordReference && (
                                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.4rem', fontSize: '0.72rem', color: '#2563eb', fontWeight: 700 }}>
                                            <ExternalLink size={12} />
                                            <span>Ref: {msg.recordReference.recordCode || msg.recordReference.recordId}</span>
                                          </div>
                                        )}

                                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginTop: '0.5rem', paddingTop: '0.4rem', borderTop: '1px solid var(--border-light)' }}>
                                          <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                                            Actor: <strong>{msg.senderName || msg.senderId?.name || 'System Bot'}</strong>
                                          </span>

                                          <div style={{ display: 'flex', gap: '0.4rem' }}>
                                            {(msg.acknowledgments || []).some((a) => String(a.user) === String(currentUser?.id || currentUser?._id)) ? (
                                              <span style={{ fontSize: '0.7rem', color: '#16a34a', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '3px' }}>
                                                <CheckCircle size={13} /> Acknowledged
                                              </span>
                                            ) : (
                                              <button
                                                onClick={() => handleAcknowledge(msg._id, 'acknowledged')}
                                                style={{ background: 'rgba(37,99,235,0.08)', border: '1px solid rgba(37,99,235,0.2)', color: '#2563eb', fontSize: '0.7rem', fontWeight: 700, padding: '2px 8px', borderRadius: '4px', cursor: 'pointer' }}
                                              >
                                                Acknowledge
                                              </button>
                                            )}
                                          </div>
                                        </div>
                                      </div>
                                    );
                                  }

                                  const isAudioMsg = msg.type === 'audio-voice' || (msg.attachment && msg.attachment.fileType === 'audio');
                                  const isStickerMsg = msg.type === 'sticker' || (msg.attachment && msg.attachment.fileType === 'sticker');
                                  const isGifMsg = msg.type === 'gif' || (msg.attachment && msg.attachment.fileType === 'gif');
                                  const isRecordCard = msg.type === 'record-card' || Boolean(msg.activityMeta && msg.activityMeta.module);
                                  const isPollMsg = msg.type === 'poll' || Boolean(msg.pollMeta && msg.pollMeta.question);
                                  const isCallLog = msg.type === 'call-log' || Boolean(msg.activityMeta && msg.activityMeta.callType);

                                  const rawAttName = msg.attachment?.fileName || (typeof msg.attachment?.fileUrl === 'string' ? msg.attachment.fileUrl.split('/').pop().split('?')[0] : '');
                                  const isImageAttachment = Boolean(msg.attachment && msg.attachment.fileUrl && !isAudioMsg && (
                                    msg.attachment.fileType === 'image' || isStickerMsg || isGifMsg || /\.(jpg|jpeg|png|webp|gif|svg|bmp)$/i.test(rawAttName.toLowerCase())
                                  ));
                                  const isAutoAttachmentText = Boolean(
                                    msg.attachment &&
                                    typeof msg.content === 'string' &&
                                    (!msg.content.trim() ||
                                      /^Attached\s+/i.test(msg.content.trim()) ||
                                      /^\[(Sticker|GIF):/i.test(msg.content.trim()) ||
                                      msg.content.trim().toLowerCase() === 'attached blob' ||
                                      msg.content.trim().toLowerCase() === 'attached image' ||
                                      msg.content.trim().toLowerCase() === 'attached file' ||
                                      (msg.attachment.fileName && msg.content.trim() === msg.attachment.fileName))
                                  );
                                  const hasVisibleContent = Boolean(
                                    typeof msg.content === 'string' && msg.content.trim() && (!msg.attachment || !isAutoAttachmentText)
                                  );
                                  const isStickerOnly = isStickerMsg && !hasVisibleContent && !msg.replyTo && !isRecordCard && !isPollMsg && !isCallLog;
                                  const isImageOnly = (isImageAttachment || isGifMsg) && !hasVisibleContent && !msg.replyTo && !isRecordCard && !isPollMsg && !isCallLog && !isStickerOnly;

                                  const isAdmin = currentUser?.role === 'admin' || currentUser?.role === 'superadmin' || currentUser?.isAdmin;
                                  const senderIdStr = String(typeof msg.senderId === 'object' ? (msg.senderId?._id || msg.senderId?.id) : (msg.senderId || ''));
                                  const myIdStr = String(currentUser?._id || currentUser?.id || '');
                                  const isSender = senderIdStr === myIdStr;
                                  const isWithin24h = (Date.now() - new Date(msg.createdAt || Date.now()).getTime()) < 24 * 60 * 60 * 1000;
                                  const canDelete = !msg.isDeleted && (isAdmin || (isSender && isWithin24h));

                                  return (
                                    <React.Fragment key={msg._id}>
                                      {(() => {
                                        const myId = String(currentUser?._id || currentUser?.id || '');
                                        const isUnreadForMe = !isMe && myId && !(Array.isArray(msg.readBy) && msg.readBy.some((r) => String(r?._id || r) === myId));
                                        const prevMsg = msgIndex > 0 ? group.messages[msgIndex - 1] : null;
                                        const prevUnread = prevMsg && String(prevMsg.senderId?._id || prevMsg.senderId) !== myId && !(Array.isArray(prevMsg.readBy) && prevMsg.readBy.some((r) => String(r?._id || r) === myId));
                                        if (isUnreadForMe && !prevUnread) {
                                          return (
                                            <div style={{ alignSelf: 'center', margin: '0.45rem 0', padding: '3px 14px', borderRadius: '999px', background: 'rgba(56,189,248,0.16)', border: '1px solid rgba(56,189,248,0.35)', color: '#38bdf8', fontSize: '0.72rem', fontWeight: 700 }}>
                                              Unread Messages
                                            </div>
                                          );
                                        }
                                        return null;
                                      })()}
                                      <div
                                        id={`msg_${msg._id}`}
                                        data-msg-id={msg._id}
                                        onDoubleClick={() => {
                                          if (!msg.isDeleted) handleToggleReaction(msg._id, '❤️');
                                        }}
                                        onTouchStart={(e) => {
                                          if (isMobileScreen) {
                                            touchStartXRef.current = e.touches[0].clientX;
                                          }
                                        }}
                                        onTouchEnd={(e) => {
                                          if (isMobileScreen && touchStartXRef.current !== null) {
                                            const diff = e.changedTouches[0].clientX - touchStartXRef.current;
                                            touchStartXRef.current = null;
                                            if (diff > 60) {
                                              setReplyToMessage(msg);
                                              if (navigator.vibrate) navigator.vibrate(30);
                                            }
                                          }
                                        }}
                                        style={{
                                          display: 'flex',
                                          alignItems: 'flex-end',
                                          gap: '8px',
                                          alignSelf: isMe ? 'flex-end' : 'flex-start',
                                          maxWidth: isMobileScreen ? '88%' : '75%',
                                          minWidth: 0,
                                          boxSizing: 'border-box',
                                          marginBottom: '6px',
                                          position: 'relative',
                                          zIndex: activeMsgMenuId === msg._id ? 100 : 1
                                        }}
                                      >
                                        {!isMe && activeGroup?.type !== 'direct' && (
                                          <div
                                            className="phoenix-avatar-wrap"
                                            style={{
                                              width: 34,
                                              height: 34,
                                              fontSize: '0.75rem',
                                              flexShrink: 0,
                                              marginBottom: '2px',
                                              background: 'linear-gradient(135deg, #93c5fd 0%, #3b82f6 100%)',
                                              color: '#ffffff',
                                              border: 'none'
                                            }}
                                            title={displaySenderName}
                                          >
                                            {isBotSender ? '🤖' : displaySenderName.charAt(0).toUpperCase()}
                                          </div>
                                        )}

                                        <div
                                          className={activeMsgMenuId === msg._id ? 'wa-msg-row menu-open' : 'wa-msg-row'}
                                          style={{
                                            position: 'relative',
                                            display: 'flex',
                                            flexDirection: 'column',
                                            alignItems: isMe ? 'flex-end' : 'flex-start',
                                            minWidth: 0,
                                            maxWidth: '100%',
                                            boxSizing: 'border-box',
                                            flex: 1
                                          }}
                                        >
                                          <div
                                            className={isMe ? 'phoenix-bubble-sent' : 'phoenix-bubble-received'}
                                            onMouseDown={() => handleStartMsgHold(msg._id)}
                                            onMouseUp={handleCancelMsgHold}
                                            onMouseLeave={handleCancelMsgHold}
                                            onTouchStart={(e) => {
                                              handleStartMsgHold(msg._id);
                                              const t = e.touches && e.touches[0];
                                              if (t && !msg.isDeleted) {
                                                swipeTouchRef.current = { startX: t.clientX, startY: t.clientY, msgId: msg._id, axis: null };
                                              }
                                            }}
                                            onTouchMove={(e) => {
                                              const ref = swipeTouchRef.current;
                                              const t = e.touches && e.touches[0];
                                              if (!t || ref.msgId !== msg._id) return;
                                              const dx = t.clientX - ref.startX;
                                              const dy = t.clientY - ref.startY;
                                              if (Math.abs(dx) > 10 || Math.abs(dy) > 10) {
                                                handleCancelMsgHold();
                                              }
                                              if (!ref.axis && (Math.abs(dx) > 10 || Math.abs(dy) > 10)) {
                                                ref.axis = Math.abs(dx) > Math.abs(dy) * 1.25 ? 'x' : 'y';
                                              }
                                              if (ref.axis === 'x' && dx > 0) {
                                                const clamped = Math.min(62, Math.round(dx * 0.72));
                                                setSwipeState({ msgId: msg._id, offsetX: clamped });
                                              }
                                            }}
                                            onTouchEnd={() => {
                                              handleCancelMsgHold();
                                              if (swipeState.msgId === msg._id && swipeState.offsetX >= 42 && !msg.isDeleted) {
                                                setReplyToMessage(msg);
                                                soundEffects.playChatSend?.();
                                                try { navigator.vibrate?.(12); } catch (_) { }
                                                setTimeout(() => {
                                                  const el = document.querySelector('.phoenix-composer-textarea, .phoenix-whatsapp-input, textarea[placeholder*="message" i]');
                                                  if (el) el.focus();
                                                }, 40);
                                              }
                                              swipeTouchRef.current = { startX: 0, startY: 0, msgId: null, axis: null };
                                              if (swipeState.msgId === msg._id) {
                                                setSwipeState({ msgId: null, offsetX: 0 });
                                              }
                                            }}
                                            onTouchCancel={() => {
                                              handleCancelMsgHold();
                                              swipeTouchRef.current = { startX: 0, startY: 0, msgId: null, axis: null };
                                              if (swipeState.msgId === msg._id) {
                                                setSwipeState({ msgId: null, offsetX: 0 });
                                              }
                                            }}
                                            onContextMenu={(e) => handleOpenMsgMenu(e, msg._id)}
                                            style={{
                                              transform: swipeState.msgId === msg._id && swipeState.offsetX > 0 ? `translateX(${swipeState.offsetX}px)` : 'translateX(0px)',
                                              transition: swipeState.msgId === msg._id ? 'none' : 'transform 0.22s cubic-bezier(0.22, 1, 0.36, 1)',
                                              background: isStickerOnly
                                                ? 'transparent'
                                                : (msg.priority === 'urgent'
                                                  ? (isMe ? 'linear-gradient(135deg, #ef4444 0%, #b91c1c 100%)' : '#fee2e2')
                                                  : (isMe ? '#3874ff' : 'var(--bg-card, #ffffff)')),
                                              color: msg.priority === 'urgent'
                                                ? (isMe ? '#ffffff' : '#991b1b')
                                                : (isMe ? '#ffffff' : 'var(--text-primary, #141824)'),
                                              padding: isStickerOnly ? '2px' : (isImageOnly ? '4px' : (isImageAttachment ? '4px 4px 8px 4px' : (isMobileScreen ? '10px 46px 10px 14px' : '10px 38px 10px 14px'))),
                                              borderRadius: isStickerOnly ? '0' : (isImageOnly ? '10px' : '12px'),
                                              border: isStickerOnly
                                                ? 'none'
                                                : (msg.priority === 'urgent'
                                                  ? (isMe ? '1.5px solid #fca5a5' : '1.5px solid #ef4444')
                                                  : (isMe ? 'none' : '1px solid var(--border-light, #e3e6ed)')),
                                              boxShadow: isStickerOnly
                                                ? 'none'
                                                : (msg.priority === 'urgent'
                                                  ? '0 3px 12px rgba(239,68,68,0.25)'
                                                  : (isMe ? '0 2px 8px rgba(56, 116, 255, 0.2)' : '0 1px 2px rgba(0,0,0,0.03)')),
                                              fontSize: '0.88rem',
                                              lineHeight: 1.5,
                                              wordBreak: 'break-word',
                                              overflowWrap: 'anywhere',
                                              whiteSpace: 'pre-wrap',
                                              maxWidth: '100%',
                                              boxSizing: 'border-box',
                                              position: 'relative',
                                              minWidth: isStickerOnly ? '120px' : (isImageOnly ? '160px' : '75px')
                                            }}
                                          >
                                            {/* WhatsApp Swipe-Right to Reply Indicator */}
                                            {swipeState.msgId === msg._id && swipeState.offsetX > 10 && (
                                              <div
                                                style={{
                                                  position: 'absolute',
                                                  left: '-38px',
                                                  top: '50%',
                                                  transform: `translateY(-50%) scale(${Math.min(1, swipeState.offsetX / 42)})`,
                                                  width: '28px',
                                                  height: '28px',
                                                  borderRadius: '50%',
                                                  background: swipeState.offsetX >= 42 ? '#10b981' : 'rgba(56, 116, 255, 0.2)',
                                                  color: swipeState.offsetX >= 42 ? '#ffffff' : '#38bdf8',
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  justifyContent: 'center',
                                                  pointerEvents: 'none',
                                                  boxShadow: swipeState.offsetX >= 42 ? '0 4px 12px rgba(16, 185, 129, 0.45)' : 'none',
                                                  transition: 'background 0.15s ease, color 0.15s ease'
                                                }}
                                              >
                                                <Reply size={14} />
                                              </div>
                                            )}

                                            {/* WhatsApp Down-Chevron Trigger */}
                                            {!msg.isDeleted && (
                                              <button
                                                type="button"
                                                className="wa-bubble-trigger"
                                                onClick={(e) => handleOpenMsgMenu(e, msg._id)}
                                                style={{
                                                  position: 'absolute',
                                                  top: isImageOnly ? '8px' : '4px',
                                                  right: isImageOnly ? '8px' : '4px',
                                                  zIndex: 4
                                                }}
                                                title="Message options"
                                              >
                                                <ChevronDown size={12} />
                                              </button>
                                            )}

                                            {/* 3-Second Hold / Options Popup Menu */}
                                            {!msg.isDeleted && activeMsgMenuId === msg._id && (() => {
                                              const isUpward = msgMenuUpward[msg._id] !== undefined
                                                ? msgMenuUpward[msg._id]
                                                : (msgIndex >= Math.max(0, (group?.messages?.length || 0) - 6));
                                              return (
                                                <>
                                                  <div
                                                    style={{ position: 'fixed', inset: 0, zIndex: 9998 }}
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      setActiveMsgMenuId(null);
                                                    }}
                                                  />
                                                  <div
                                                    style={{
                                                      position: 'absolute',
                                                      top: isUpward ? 'auto' : '24px',
                                                      bottom: isUpward ? 'calc(100% + 4px)' : 'auto',
                                                      marginBottom: isUpward ? '4px' : 0,
                                                      right: isMe ? 0 : 'auto',
                                                      left: isMe ? 'auto' : 0,
                                                      background: 'rgba(15, 23, 42, 0.96)',
                                                      backdropFilter: 'blur(20px)',
                                                      borderRadius: '12px',
                                                      boxShadow: '0 16px 40px rgba(2, 6, 23, 0.65)',
                                                      zIndex: 99999,
                                                      minWidth: '196px',
                                                      maxHeight: 'min(380px, 85vh)',
                                                      overflowY: 'auto',
                                                      padding: '6px 0',
                                                      border: '1px solid rgba(148, 163, 184, 0.25)',
                                                      animation: 'fadeIn 0.15s ease'
                                                    }}
                                                    onClick={(e) => e.stopPropagation()}
                                                  >

                                                    {(msg.isOptimistic || String(msg._id).startsWith('temp_') || msg.sendFailed) ? (
                                                      <div style={{ display: 'flex', flexDirection: 'column', gap: '2px', padding: '4px' }}>
                                                        {msg.sendFailed && (
                                                          <button
                                                            type="button"
                                                            onClick={() => {
                                                              setActiveMsgMenuId(null);
                                                              handleRetryFailedMessage(msg);
                                                            }}
                                                            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#38bdf8', cursor: 'pointer', textAlign: 'left', fontWeight: 600 }}
                                                          >
                                                            <RefreshCw size={14} color="#38bdf8" />
                                                            <span>Retry Send</span>
                                                          </button>
                                                        )}
                                                        <button
                                                          type="button"
                                                          onClick={(e) => {
                                                            if (e) e.stopPropagation();
                                                            handleCancelMsgHold();
                                                            setActiveMsgMenuId(null);
                                                            setMessages((prev) => prev.filter((m) => m._id !== msg._id && m.clientMsgId !== msg.clientMsgId));
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f87171', cursor: 'pointer', textAlign: 'left', fontWeight: 600 }}
                                                        >
                                                          <Trash2 size={14} color="#f87171" />
                                                          <span>Remove Unsent Message</span>
                                                        </button>
                                                      </div>
                                                    ) : (
                                                      <>
                                                        {/* Quick Reactions Bar */}
                                                        <div style={{ display: 'flex', justifyContent: 'space-around', padding: '6px 8px', borderBottom: '1px solid rgba(148, 163, 184, 0.16)' }}>
                                                          {['👍', '❤️', '😂', '😮', '😢', '🙏', '👏', '🔥'].map((emo) => (
                                                            <button
                                                              key={emo}
                                                              type="button"
                                                              onClick={() => {
                                                                handleToggleReaction(msg._id, emo);
                                                                setActiveMsgMenuId(null);
                                                              }}
                                                              style={{ background: 'none', border: 'none', fontSize: '1.15rem', cursor: 'pointer', padding: '2px', transition: 'transform 0.1s' }}
                                                              title={`React ${emo}`}
                                                            >
                                                              {emo}
                                                            </button>
                                                          ))}
                                                        </div>

                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setReplyToMessage(msg);
                                                            setActiveMsgMenuId(null);
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          <Reply size={14} color="#38bdf8" />
                                                          <span>Reply</span>
                                                        </button>

                                                        {((msg.transcript && msg.transcript.trim()) || (msg.content && !msg.content.startsWith('Attached '))) && (
                                                          <button
                                                            type="button"
                                                            onClick={() => {
                                                              setActiveMsgMenuId(null);
                                                              handleTranslateMessage(msg);
                                                            }}
                                                            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                          >
                                                            <Globe size={14} color="#34d399" />
                                                            <span>Translate ({preferredTranslateLang})</span>
                                                          </button>
                                                        )}

                                                        <button
                                                          type="button"
                                                          onClick={async () => {
                                                            setActiveMsgMenuId(null);
                                                            const nextKeep = !msg.isKept;
                                                            setMessages((prev) =>
                                                              prev.map((m) => (String(m._id) === String(msg._id) ? { ...m, isKept: nextKeep, expiresAt: nextKeep ? null : m.expiresAt } : m))
                                                            );
                                                            try {
                                                              await api.toggleKeepMessage(msg._id, nextKeep);
                                                              showToast(
                                                                nextKeep ? 'Kept in Chat' : 'Unkept Message',
                                                                nextKeep ? 'Protected from disappearing message cleanup.' : 'Normal disappearing rules restored.',
                                                                'info'
                                                              );
                                                            } catch {
                                                              showToast('Keep Failed', 'Could not update Keep status.', 'error');
                                                            }
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          <Bookmark size={14} color="#38bdf8" fill={msg.isKept ? '#38bdf8' : 'none'} />
                                                          <span>{msg.isKept ? 'Unkeep Message' : 'Keep in Chat'}</span>
                                                        </button>

                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            handleOpenForwardModal(msg);
                                                            setActiveMsgMenuId(null);
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          <CornerUpRight size={14} color="#a78bfa" />
                                                          <span>Forward</span>
                                                        </button>

                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            handleTogglePin(msg._id);
                                                            setActiveMsgMenuId(null);
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          {msg.isPinned ? <PinOff size={14} color="#fbbf24" /> : <Pin size={14} color="#94a3b8" />}
                                                          <span>{msg.isPinned ? 'Unpin message' : 'Pin message'}</span>
                                                        </button>

                                                        <button
                                                          type="button"
                                                          onClick={async () => {
                                                            setActiveMsgMenuId(null);
                                                            const myUid = String(currentUser?._id || currentUser?.id || '');
                                                            const wasStarred = Boolean(
                                                              msg.isStarred ||
                                                              (Array.isArray(msg.starredBy) && msg.starredBy.some((id) => String(id?._id || id) === myUid))
                                                            );
                                                            setMessages((prev) =>
                                                              prev.map((m) => {
                                                                if (String(m._id) !== String(msg._id)) return m;
                                                                const curStars = Array.isArray(m.starredBy) ? m.starredBy : [];
                                                                const nextStars = wasStarred
                                                                  ? curStars.filter((id) => String(id?._id || id) !== myUid)
                                                                  : [...curStars, myUid];
                                                                return { ...m, isStarred: !wasStarred, starredBy: nextStars };
                                                              })
                                                            );
                                                            try {
                                                              await api.toggleStarChatMessage(msg._id);
                                                              showToast(
                                                                wasStarred ? 'Unstarred' : 'Message Starred',
                                                                wasStarred ? 'Removed from Starred Messages.' : 'Saved to Starred Messages.',
                                                                'info'
                                                              );
                                                            } catch {
                                                              showToast('Star Failed', 'Could not update star status.', 'error');
                                                            }
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          <Star size={14} color="#fbbf24" />
                                                          <span>Star / Unstar</span>
                                                        </button>

                                                        {(() => {
                                                          const sRaw = msg?.senderId ?? msg?.sender;
                                                          const sId = typeof sRaw === 'object' && sRaw !== null ? (sRaw._id || sRaw.id) : sRaw;
                                                          const mId = currentUser?._id || currentUser?.id;
                                                          return Boolean(sId) && String(sId) !== String(mId || '');
                                                        })() && (
                                                            <button
                                                              type="button"
                                                              onClick={() => {
                                                                setActiveMsgMenuId(null);
                                                                handleReplyPrivately(msg);
                                                              }}
                                                              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                            >
                                                              <Lock size={14} color="#38bdf8" />
                                                              <span>Reply Privately</span>
                                                            </button>
                                                          )}

                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setInfoTargetMsg(msg);
                                                            setActiveMsgMenuId(null);
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          <Info size={14} color="#94a3b8" />
                                                          <span>Message Info</span>
                                                        </button>

                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setActiveMsgMenuId(null);
                                                            handleOpenTaskModalFromMsg(msg);
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#34d399', cursor: 'pointer', textAlign: 'left', fontWeight: 700 }}
                                                        >
                                                          <CheckSquare size={14} color="#34d399" />
                                                          <span>Convert to Task</span>
                                                        </button>

                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setReminderTargetMsg(msg);
                                                            setActiveMsgMenuId(null);
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          <Bell size={14} color="#f59e0b" />
                                                          <span>Remind Me</span>
                                                        </button>

                                                        <button
                                                          type="button"
                                                          onClick={() => {
                                                            setIsMultiSelectMode(true);
                                                            setSelectedMsgIds((prev) => prev.includes(msg._id) ? prev : [...prev, msg._id]);
                                                            setActiveMsgMenuId(null);
                                                          }}
                                                          style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                        >
                                                          <CheckSquare size={14} color="#38bdf8" />
                                                          <span>Select Message</span>
                                                        </button>

                                                        {(() => {
                                                          const msgCreatedMs = new Date(msg.createdAt || msg.timestamp || 0).getTime();
                                                          const within45Min = msgCreatedMs > 0 && (Date.now() - msgCreatedMs <= 45 * 60 * 1000);
                                                          if (!isSender || msg.isDeleted || isPollMsg || isCallLog || !msg.content || !within45Min) return null;
                                                          return (
                                                            <button
                                                              type="button"
                                                              onClick={() => {
                                                                setActiveMsgMenuId(null);
                                                                setEditingMessage(msg);
                                                                const readable = (msg.isEncrypted && decryptedMap[msg._id]) ? decryptedMap[msg._id] : (msg.content || '');
                                                                setEditDraftText(decodeHtmlEntities(readable));
                                                              }}
                                                              style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                            >
                                                              <Edit3 size={14} color="#38bdf8" />
                                                              <span>Edit Message</span>
                                                            </button>
                                                          );
                                                        })()}

                                                        {msg.content && (
                                                          <button
                                                            type="button"
                                                            onClick={() => {
                                                              const textToCopy = (msg.isEncrypted && decryptedMap[msg._id]) ? decryptedMap[msg._id] : (msg.content || '');
                                                              if (navigator.clipboard && textToCopy) {
                                                                navigator.clipboard.writeText(textToCopy)
                                                                  .then(() => showToast('Copied', 'Message copied to clipboard.', 'success'))
                                                                  .catch(() => showToast('Copy Failed', 'Clipboard access denied.', 'warning'));
                                                              }
                                                              setActiveMsgMenuId(null);
                                                            }}
                                                            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', fontSize: '0.8rem', color: '#f8fafc', cursor: 'pointer', textAlign: 'left' }}
                                                          >
                                                            <span>📋</span>
                                                            <span>Copy Text</span>
                                                          </button>
                                                        )}

                                                        {!msg.isDeleted && (
                                                          <button
                                                            type="button"
                                                            onClick={(e) => {
                                                              if (e) e.stopPropagation();
                                                              handleCancelMsgHold();
                                                              setActiveMsgMenuId(null);
                                                              handleDeleteMessage(msg, canDelete);
                                                            }}
                                                            style={{ width: '100%', display: 'flex', alignItems: 'center', gap: '8px', padding: '7px 12px', background: 'none', border: 'none', borderTop: '1px solid rgba(239, 68, 68, 0.2)', fontSize: '0.8rem', color: '#f87171', cursor: 'pointer', textAlign: 'left', fontWeight: 600 }}
                                                          >
                                                            <Trash2 size={14} color="#f87171" />
                                                            <span>Delete Message</span>
                                                          </button>
                                                        )}
                                                      </>
                                                    )}
                                                  </div>
                                                </>
                                              );
                                            })()}

                                            {/* Bubble Content */}
                                            {msg.isDeleted ? (
                                              <div
                                                style={{
                                                  display: 'flex',
                                                  alignItems: 'center',
                                                  gap: '6px',
                                                  fontStyle: 'italic',
                                                  color: isMe ? 'rgba(255,255,255,0.8)' : '#64748b',
                                                  fontSize: '0.84rem',
                                                  padding: '2px 0',
                                                  userSelect: 'none'
                                                }}
                                              >
                                                <span style={{ fontSize: '0.9rem' }}>🚫</span>
                                                <span>This message was deleted</span>
                                                <button
                                                  type="button"
                                                  title="Remove from view"
                                                  aria-label="Remove deleted message from view"
                                                  onClick={() => {
                                                    setMessages((prev) => {
                                                      const next = prev.filter((m) => String(m._id) !== String(msg._id));
                                                      if (activeGroup?._id) {
                                                        messagesCacheRef.current[activeGroup._id] = next;
                                                      }
                                                      return next;
                                                    });
                                                  }}
                                                  style={{
                                                    marginLeft: '4px',
                                                    background: 'none',
                                                    border: 'none',
                                                    color: 'inherit',
                                                    opacity: 0.7,
                                                    cursor: 'pointer',
                                                    fontSize: '0.78rem',
                                                    padding: '0 4px',
                                                    lineHeight: 1
                                                  }}
                                                >
                                                  ✕
                                                </button>
                                              </div>
                                            ) : (
                                              <>
                                                {/* Sender Name (only shown for others in group chats) */}
                                                {!isMe && activeGroup?.type !== 'direct' && (
                                                  <div style={{ fontSize: '0.74rem', fontWeight: 700, color: isBotSender ? '#38bdf8' : '#2563eb', marginBottom: '3px', lineHeight: 1.2, display: 'flex', alignItems: 'center', gap: '5px' }}>
                                                    <span>{displaySenderName}</span>
                                                    {isBotSender && (
                                                      <span style={{ fontSize: '0.6rem', fontWeight: 800, padding: '1px 5px', borderRadius: '4px', background: 'rgba(56, 189, 248, 0.16)', color: '#38bdf8', border: '1px solid rgba(56, 189, 248, 0.35)', letterSpacing: '0.03em' }}>
                                                        BOT
                                                      </span>
                                                    )}
                                                  </div>
                                                )}

                                                {/* Urgent SOS Alert Badge */}
                                                {msg.priority === 'urgent' && (
                                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '4px', background: '#ef4444', color: '#ffffff', fontWeight: 800, fontSize: '0.62rem', padding: '1px 6px', borderRadius: '4px', marginBottom: '4px', animation: 'pulse 1.5s infinite' }}>
                                                    🚨 URGENT SOS
                                                  </div>
                                                )}

                                                {/* Forwarded Header (ONLY shown if legitimately forwarded, NOT for direct messages) */}
                                                {msg.forwardedFrom && Boolean(msg.forwardedFrom.senderName && msg.forwardedFrom.senderName.trim()) && (
                                                  <div style={{ fontSize: '0.7rem', fontStyle: 'italic', color: isMe ? 'rgba(255,255,255,0.85)' : '#64748b', display: 'flex', alignItems: 'center', gap: '4px', marginBottom: '3px' }}>
                                                    <CornerUpRight size={12} style={{ transform: 'scaleX(-1)' }} />
                                                    <span>{(Number(msg.forwardCount) || 0) >= 5 ? 'Forwarded many times' : 'Forwarded'}</span>
                                                  </div>
                                                )}
                                                {msg.isKept && (
                                                  <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px', fontSize: '0.66rem', fontWeight: 700, color: '#38bdf8', background: 'rgba(56,189,248,0.14)', padding: '1px 6px', borderRadius: '4px', marginBottom: '3px' }}>
                                                    <Bookmark size={10} fill="#38bdf8" /> Kept
                                                  </div>
                                                )}

                                                {/* Quoted Reply Card (Click to jump — supports both same-room and cross-room Reply Privately) */}
                                                {msg.replyTo && (
                                                  <div
                                                    onClick={async () => {
                                                      const targetId = msg.replyTo?._id || msg.replyTo?.id || (typeof msg.replyTo === 'string' ? msg.replyTo : null);
                                                      if (!targetId) return;
                                                      const highlightEl = (el) => {
                                                        el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                                                        el.classList.remove('reply-jump-pulse');
                                                        void el.offsetWidth;
                                                        el.classList.add('reply-jump-pulse');
                                                        setTimeout(() => {
                                                          el.classList.remove('reply-jump-pulse');
                                                        }, 2400);
                                                      };
                                                      const replyRoomId = msg.replyTo?.roomId?._id || msg.replyTo?.roomId;
                                                      if (replyRoomId && String(replyRoomId) !== String(activeGroup?._id || '')) {
                                                        const targetRoom = groups.find((g) => String(g._id) === String(replyRoomId));
                                                        if (targetRoom) {
                                                          setPhoenixFilter('all');
                                                          setRosterTab('all');
                                                          setActiveGroup(targetRoom);
                                                          if (socket && targetRoom._id) {
                                                            socket.emit('join-room', targetRoom._id);
                                                          }
                                                          await fetchGroupMessages(targetRoom._id, msgFilter, true);
                                                          let tries = 0;
                                                          const waitAndJump = () => {
                                                            const el = document.getElementById(`msg_${targetId}`);
                                                            if (el) {
                                                              highlightEl(el);
                                                            } else if (tries < 20) {
                                                              tries += 1;
                                                              setTimeout(waitAndJump, 100);
                                                            }
                                                          };
                                                          setTimeout(waitAndJump, 120);
                                                          return;
                                                        }
                                                      }
                                                      const el = document.getElementById(`msg_${targetId}`);
                                                      if (el) highlightEl(el);
                                                    }}
                                                    style={{
                                                      cursor: 'pointer',
                                                      background: isMe ? 'rgba(255,255,255,0.15)' : 'rgba(37,99,235,0.06)',
                                                      borderRadius: '5px',
                                                      borderLeft: isMe ? '3.5px solid #ffffff' : '3.5px solid #2563eb',
                                                      padding: '4px 8px',
                                                      marginBottom: '6px',
                                                      fontSize: '0.74rem',
                                                      maxWidth: '100%',
                                                      width: '100%',
                                                      minWidth: 0,
                                                      boxSizing: 'border-box',
                                                      overflow: 'hidden'
                                                    }}
                                                    title="Click to jump to replied message"
                                                  >
                                                    <div style={{ fontWeight: 700, color: isMe ? '#ffffff' : '#2563eb', fontSize: '0.7rem', marginBottom: '2px', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis', maxWidth: '100%' }}>
                                                      {typeof msg.replyTo.senderId === 'object' ? (msg.replyTo.senderId.name || msg.replyTo.senderId.username) : 'Staff Member'}
                                                      {(() => {
                                                        const rRoomId = msg.replyTo?.roomId?._id || msg.replyTo?.roomId;
                                                        if (!rRoomId || String(rRoomId) === String(activeGroup?._id || '')) return null;
                                                        const srcGrp = groups.find((g) => String(g._id) === String(rRoomId));
                                                        return srcGrp?.name ? ` • ${srcGrp.name}` : ' • Group';
                                                      })()}
                                                    </div>
                                                    <div style={{
                                                      color: isMe ? 'rgba(255,255,255,0.92)' : '#475569',
                                                      fontSize: '0.72rem',
                                                      lineHeight: '1.35',
                                                      maxWidth: '100%',
                                                      minWidth: 0,
                                                      wordBreak: 'break-word',
                                                      overflowWrap: 'anywhere',
                                                      whiteSpace: 'pre-wrap',
                                                      display: '-webkit-box',
                                                      WebkitLineClamp: 2,
                                                      WebkitBoxOrient: 'vertical',
                                                      overflow: 'hidden',
                                                      textOverflow: 'ellipsis'
                                                    }}>
                                                      {typeof msg.replyTo === 'object' ? (
                                                        (() => {
                                                          const rContent = msg.replyTo.content?.trim();
                                                          const rAtt = msg.replyTo.attachment;
                                                          if (rContent && !rContent.toLowerCase().includes('blob') && !rContent.toLowerCase().startsWith('attached blob')) {
                                                            return rContent;
                                                          }
                                                          if (rAtt) {
                                                            if (rAtt.fileType === 'image' || (rAtt.fileName && /\.(jpg|jpeg|png|gif|webp)$/i.test(rAtt.fileName))) return '📷 Photo';
                                                            if (rAtt.fileType === 'audio') return '🎙️ Voice Note';
                                                            const cleanName = rAtt.fileName && !rAtt.fileName.toLowerCase().includes('blob') ? rAtt.fileName : 'Attachment';
                                                            return `📎 ${cleanName}`;
                                                          }
                                                          return rContent || 'Message';
                                                        })()
                                                      ) : ''}
                                                    </div>
                                                  </div>
                                                )}

                                                {/* Interactive Poll Card */}
                                                {isPollMsg && msg.pollMeta && (
                                                  <div style={{ minWidth: 240, maxWidth: 360, background: isMe ? 'rgba(255,255,255,0.15)' : '#f8fafc', borderRadius: '8px', padding: '0.6rem 0.75rem', border: isMe ? '1px solid rgba(255,255,255,0.25)' : '1px solid rgba(0,0,0,0.08)', marginBottom: '0.35rem' }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '6px', marginBottom: '6px' }}>
                                                      <BarChart2 size={16} color={isMe ? '#ffffff' : '#2563eb'} />
                                                      <span style={{ fontSize: '0.85rem', fontWeight: 800, color: isMe ? '#ffffff' : '#1e293b' }}>{msg.pollMeta.question}</span>
                                                    </div>

                                                    {(() => {
                                                      const totalVotes = msg.pollMeta.options.reduce((sum, o) => sum + (o.votes?.length || 0), 0);
                                                      const uIdStr = String(currentUser?._id || currentUser?.id || '');

                                                      return (
                                                        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem', marginTop: '0.5rem' }}>
                                                          {msg.pollMeta.options.map((opt) => {
                                                            const voteCount = opt.votes ? opt.votes.length : 0;
                                                            const pct = totalVotes > 0 ? Math.round((voteCount / totalVotes) * 100) : 0;
                                                            const hasVoted = opt.votes && opt.votes.some((v) => String(typeof v === 'object' ? (v._id || v.id) : v) === uIdStr);

                                                            return (
                                                              <div
                                                                key={opt.id}
                                                                onClick={() => handleVotePoll(msg._id, opt.id)}
                                                                style={{
                                                                  position: 'relative',
                                                                  padding: '0.45rem 0.65rem',
                                                                  borderRadius: '7px',
                                                                  background: isMe ? 'rgba(255,255,255,0.2)' : '#ffffff',
                                                                  border: hasVoted ? (isMe ? '1.5px solid #ffffff' : '1.5px solid #2563eb') : (isMe ? '1px solid rgba(255,255,255,0.3)' : '1px solid #e2e8f0'),
                                                                  cursor: 'pointer',
                                                                  overflow: 'hidden',
                                                                  transition: 'all 0.15s ease'
                                                                }}
                                                              >
                                                                <div
                                                                  style={{
                                                                    position: 'absolute',
                                                                    left: 0,
                                                                    top: 0,
                                                                    bottom: 0,
                                                                    width: `${pct}%`,
                                                                    background: isMe ? 'rgba(255,255,255,0.3)' : 'rgba(37,99,235,0.15)',
                                                                    transition: 'width 0.3s ease'
                                                                  }}
                                                                />

                                                                <div style={{ position: 'relative', zIndex: 1, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                                                                  <span style={{ fontSize: '0.78rem', fontWeight: hasVoted ? 800 : 600, color: isMe ? '#ffffff' : '#1e293b' }}>
                                                                    {hasVoted ? '✓ ' : ''}{opt.text}
                                                                  </span>
                                                                  <span style={{ fontSize: '0.7rem', fontWeight: 800, opacity: 0.9, color: isMe ? '#ffffff' : '#1e293b' }}>
                                                                    {pct}% ({voteCount})
                                                                  </span>
                                                                </div>
                                                              </div>
                                                            );
                                                          })}

                                                          <div style={{ fontSize: '0.64rem', opacity: 0.85, marginTop: '2px', textAlign: 'right', color: isMe ? '#ffffff' : '#64748b' }}>
                                                            {totalVotes} total votes · {msg.pollMeta.isMultiSelect ? 'Multiple choice' : 'Single vote'}
                                                          </div>
                                                        </div>
                                                      );
                                                    })()}
                                                  </div>
                                                )}

                                                {/* Missed Call Log Card */}
                                                {isCallLog && (
                                                  <div style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    justifyContent: 'space-between',
                                                    gap: '12px',
                                                    padding: '0.55rem 0.85rem',
                                                    background: isMe ? 'rgba(255,255,255,0.18)' : '#fff1f2',
                                                    border: isMe ? '1px solid rgba(255,255,255,0.25)' : '1px solid #fecdd3',
                                                    borderRadius: '10px',
                                                    marginBottom: '0.35rem',
                                                    minWidth: 210
                                                  }}>
                                                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                                                      <div style={{
                                                        width: 32,
                                                        height: 32,
                                                        borderRadius: '50%',
                                                        background: isMe ? 'rgba(255,255,255,0.2)' : '#fee2e2',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        color: isMe ? '#ffffff' : '#e11d48'
                                                      }}>
                                                        {msg.activityMeta?.callType === 'video' ? <Video size={16} /> : <PhoneMissed size={16} />}
                                                      </div>
                                                      <div>
                                                        <div style={{ fontSize: '0.82rem', fontWeight: 800, color: isMe ? '#ffffff' : '#9f1239' }}>
                                                          {msg.content || `Missed ${msg.activityMeta?.callType || 'voice'} call`}
                                                        </div>
                                                        <div style={{ fontSize: '0.68rem', color: isMe ? 'rgba(255,255,255,0.85)' : '#be123c' }}>
                                                          {formatTime(msg.createdAt)}
                                                        </div>
                                                      </div>
                                                    </div>

                                                    {!isMe && (
                                                      <button
                                                        type="button"
                                                        onClick={() => startCall(msg.activityMeta?.callType || 'voice')}
                                                        style={{
                                                          display: 'flex',
                                                          alignItems: 'center',
                                                          gap: '4px',
                                                          background: '#e11d48',
                                                          color: '#ffffff',
                                                          border: 'none',
                                                          padding: '4px 10px',
                                                          borderRadius: '6px',
                                                          fontSize: '0.72rem',
                                                          fontWeight: 800,
                                                          cursor: 'pointer',
                                                          boxShadow: '0 2px 5px rgba(225,29,72,0.25)'
                                                        }}
                                                        title="Call back immediately"
                                                      >
                                                        <PhoneCall size={12} />
                                                        <span>Call Back</span>
                                                      </button>
                                                    )}
                                                  </div>
                                                )}

                                                {/* Audio Voice Player Card (With Scrubber & Speed Control) */}
                                                {isAudioMsg && msg.attachment && msg.attachment.fileUrl && (
                                                  <div style={{
                                                    display: 'flex',
                                                    alignItems: 'center',
                                                    gap: '0.75rem',
                                                    padding: '0.5rem 0.75rem',
                                                    background: isMe ? 'rgba(255,255,255,0.18)' : 'rgba(37,99,235,0.06)',
                                                    borderRadius: '12px',
                                                    marginBottom: '0.35rem',
                                                    minWidth: 220,
                                                    maxWidth: 290
                                                  }}>
                                                    <button
                                                      type="button"
                                                      onClick={() => handlePlayVoiceNote(msg._id, msg.attachment.fileUrl)}
                                                      style={{
                                                        background: isMe ? '#ffffff' : '#2563eb',
                                                        color: isMe ? '#2563eb' : '#ffffff',
                                                        border: 'none',
                                                        width: 34,
                                                        height: 34,
                                                        borderRadius: '50%',
                                                        display: 'flex',
                                                        alignItems: 'center',
                                                        justifyContent: 'center',
                                                        cursor: 'pointer',
                                                        flexShrink: 0,
                                                        boxShadow: '0 2px 6px rgba(0,0,0,0.15)'
                                                      }}
                                                      title={playingAudioId === msg._id && isAudioPlaying ? 'Pause' : 'Play'}
                                                    >
                                                      {playingAudioId === msg._id && isAudioPlaying ? <Pause size={16} /> : <Play size={16} />}
                                                    </button>

                                                    <div style={{ flex: 1, minWidth: 0, display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                                      <div
                                                        onClick={(e) => handleAudioSeek(e, msg._id, msg.attachment.durationSec)}
                                                        style={{
                                                          width: '100%',
                                                          height: 6,
                                                          background: isMe ? 'rgba(255,255,255,0.3)' : 'rgba(37,99,235,0.2)',
                                                          borderRadius: 3,
                                                          cursor: 'pointer',
                                                          position: 'relative',
                                                          overflow: 'hidden'
                                                        }}
                                                        title="Seek audio position"
                                                      >
                                                        <div
                                                          style={{
                                                            height: '100%',
                                                            width: `${playingAudioId === msg._id ? audioProgress : 0}%`,
                                                            background: isMe ? '#ffffff' : '#2563eb',
                                                            borderRadius: 3,
                                                            transition: 'width 0.1s linear'
                                                          }}
                                                        />
                                                      </div>

                                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.68rem', color: isMe ? 'rgba(255,255,255,0.9)' : '#64748b' }}>
                                                        <span>
                                                          {playingAudioId === msg._id
                                                            ? `${Math.floor(audioCurrentTime / 60)}:${String(Math.floor(audioCurrentTime % 60)).padStart(2, '0')}`
                                                            : (msg.attachment.durationSec ? `${Math.floor(msg.attachment.durationSec / 60)}:${String(Math.floor(msg.attachment.durationSec % 60)).padStart(2, '0')}` : 'Voice Note')}
                                                        </span>
                                                        <button
                                                          type="button"
                                                          onClick={handleToggleAudioSpeed}
                                                          style={{
                                                            background: playbackSpeed > 1
                                                              ? (isMe ? 'rgba(251,191,36,0.32)' : 'rgba(37,99,235,0.22)')
                                                              : (isMe ? 'rgba(255,255,255,0.22)' : 'rgba(37,99,235,0.12)'),
                                                            color: isMe ? '#ffffff' : '#2563eb',
                                                            border: playbackSpeed > 1 ? '1px solid rgba(251,191,36,0.65)' : '1px solid transparent',
                                                            borderRadius: '999px',
                                                            fontSize: '0.67rem',
                                                            fontWeight: 800,
                                                            padding: '2px 7px',
                                                            cursor: 'pointer',
                                                            transition: 'all 0.15s ease'
                                                          }}
                                                          title="Tap to cycle voice playback speed (1x / 1.5x / 2x)"
                                                        >
                                                          {playbackSpeed}x
                                                        </button>
                                                      </div>
                                                      {msg.transcript && (
                                                        <div style={{ fontSize: '0.73rem', opacity: 0.9, marginTop: '4px', fontStyle: 'italic', display: 'flex', flexDirection: 'column', gap: '3px' }}>
                                                          <span>“{msg.transcript}”</span>
                                                          <button
                                                            type="button"
                                                            onClick={() => handleTranslateMessage(msg)}
                                                            disabled={translatingMsgId === msg._id}
                                                            style={{
                                                              alignSelf: 'flex-start',
                                                              fontSize: '0.64rem',
                                                              fontWeight: 700,
                                                              fontStyle: 'normal',
                                                              padding: '1px 7px',
                                                              borderRadius: '999px',
                                                              border: '1px solid rgba(56,189,248,0.35)',
                                                              background: 'rgba(56,189,248,0.12)',
                                                              color: isMe ? '#e0f2fe' : '#2563eb',
                                                              cursor: 'pointer'
                                                            }}
                                                          >
                                                            {translatingMsgId === msg._id ? 'Translating...' : `🌐 Translate (${preferredTranslateLang})`}
                                                          </button>
                                                        </div>
                                                      )}
                                                    </div>
                                                  </div>
                                                )}

                                                {/* WhatsApp Message Types: View-Once, Location, Contact Card & Video Note */}
                                                {msg.viewOnce && msg.attachment?.fileUrl && (
                                                  <div style={{ marginBottom: '0.35rem' }}>
                                                    <ViewOnceBubbleCard message={msg} currentUserId={currentUser?._id || currentUser?.id} onOpen={handleOpenViewOnce} />
                                                  </div>
                                                )}
                                                {msg.type === 'location' && msg.locationMeta && (
                                                  <div style={{ marginBottom: '0.35rem' }}>
                                                    <LocationBubbleCard
                                                      locationMeta={msg.locationMeta}
                                                      isSender={isMe}
                                                      onStopLive={() => handleStopLiveLocation(msg._id)}
                                                    />
                                                  </div>
                                                )}
                                                {msg.type === 'contact' && msg.contactMeta && (
                                                  <div style={{ marginBottom: '0.35rem' }}>
                                                    <ContactBubbleCard contactMeta={msg.contactMeta} onStartDM={(uId) => handleStartDirectChat({ _id: uId })} />
                                                  </div>
                                                )}
                                                {msg.type === 'video-note' && msg.attachment?.fileUrl && (
                                                  <div style={{ marginBottom: '0.35rem' }}>
                                                    <VideoNoteBubble fileUrl={msg.attachment.fileUrl} />
                                                  </div>
                                                )}
                                                {msg.type === 'event' && msg.eventMeta && (
                                                  <div style={{ marginBottom: '0.35rem' }}>
                                                    <EventBubbleCard
                                                      message={msg}
                                                      currentUserId={currentUser?._id || currentUser?.id}
                                                      onRsvp={async (mId, status) => {
                                                        const res = await api.rsvpChatEvent(mId, status);
                                                        if (res?.success && res.data) {
                                                          setMessages((prev) => prev.map((m) => String(m._id) === String(mId) ? { ...m, eventMeta: res.data } : m));
                                                        }
                                                      }}
                                                    />
                                                  </div>
                                                )}
                                                {msg.type === 'call-link' && msg.callLinkMeta && (
                                                  <div style={{ marginBottom: '0.35rem' }}>
                                                    <CallLinkBubbleCard
                                                      callLinkMeta={msg.callLinkMeta}
                                                      onJoin={(meta) => {
                                                        if (typeof startCall === 'function') {
                                                          startCall(meta.callType === 'voice' ? 'voice' : 'video');
                                                        }
                                                      }}
                                                    />
                                                  </div>
                                                )}

                                                {/* Quick Share Record Card */}
                                                {isRecordCard && msg.activityMeta && msg.activityMeta.module && (() => {
                                                  const isJobCard = (msg.activityMeta.module || '').toLowerCase().includes('job') ||
                                                    (msg.activityMeta.recordRef || '').toUpperCase().startsWith('JC-');
                                                  const cardData = msg.activityMeta.recordData;
                                                  const moduleLabel = msg.activityMeta.module === 'DesignerScreen'
                                                    ? '🎨 Designer Screen'
                                                    : (msg.activityMeta.module === 'Printing' || msg.activityMeta.action === 'EDP_EXEC_SUMMARY_REPORT')
                                                      ? '🖨️ Printing'
                                                      : (isJobCard ? '📄 JOB CARD PDF' : `🃏 ${msg.activityMeta.module}`);
                                                  const refTitle = msg.activityMeta.recordRef
                                                    || (cardData?.pendingCount != null ? `${cardData.pendingCount} Open Sample Design(s)` : '');

                                                  return (
                                                    <div
                                                      className={`phoenix-record-card${isMe ? ' no-glass-override is-outgoing' : ''}`}
                                                      onClick={() => handleRecordClick(msg.activityMeta, cardData)}
                                                      style={{
                                                        background: isMe ? 'rgba(255,255,255,0.95)' : '#f8fafc',
                                                        color: '#0f172a',
                                                        padding: '0.5rem 0.7rem',
                                                        borderRadius: '8px',
                                                        border: '1px solid rgba(148,163,184,0.28)',
                                                        boxShadow: '0 1px 4px rgba(0,0,0,0.06)',
                                                        marginBottom: '0.45rem',
                                                        cursor: 'pointer',
                                                        transition: 'all 0.18s ease',
                                                      }}
                                                    >
                                                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', marginBottom: refTitle || (cardData && (cardData.party || cardData.totalMtr || cardData.machineName)) ? '4px' : 0 }}>
                                                        <span
                                                          style={{
                                                            fontSize: '0.68rem',
                                                            fontWeight: 800,
                                                            color: '#1d4ed8',
                                                            background: '#eff6ff',
                                                            padding: '2px 7px',
                                                            borderRadius: '4px',
                                                            textTransform: 'uppercase',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '4px',
                                                          }}
                                                        >
                                                          {moduleLabel}
                                                        </span>
                                                        <button
                                                          type="button"
                                                          onClick={(e) => {
                                                            e.stopPropagation();
                                                            handleRecordClick(msg.activityMeta, cardData);
                                                          }}
                                                          style={{
                                                            background: '#2563eb',
                                                            color: '#ffffff',
                                                            border: 'none',
                                                            padding: '3px 9px',
                                                            borderRadius: '5px',
                                                            fontSize: '0.7rem',
                                                            fontWeight: 800,
                                                            cursor: 'pointer',
                                                            display: 'inline-flex',
                                                            alignItems: 'center',
                                                            gap: '4px',
                                                            boxShadow: '0 1px 4px rgba(0,0,0,0.12)',
                                                          }}
                                                        >
                                                          {isJobCard ? <FileText size={11} /> : null}
                                                          <span>{isJobCard ? 'View PDF' : 'Open →'}</span>
                                                        </button>
                                                      </div>

                                                      {refTitle && (
                                                        <div style={{ fontSize: '0.84rem', fontWeight: 800, color: '#0f172a' }}>
                                                          {refTitle}
                                                        </div>
                                                      )}

                                                      {cardData && (
                                                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '5px', fontSize: '0.7rem', opacity: 0.9, marginTop: '4px' }}>
                                                          {cardData.party && (
                                                            <span style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>
                                                              👤 {cardData.party}
                                                            </span>
                                                          )}
                                                          {cardData.totalMtr && (
                                                            <span style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>
                                                              📏 {cardData.totalMtr} Mtr
                                                            </span>
                                                          )}
                                                          {cardData.machineName && (
                                                            <span style={{ background: '#f1f5f9', padding: '1px 6px', borderRadius: '4px' }}>
                                                              ⚙️ {cardData.machineName}
                                                            </span>
                                                          )}
                                                        </div>
                                                      )}

                                                      {isJobCard && (
                                                        <div
                                                          style={{
                                                            fontSize: '0.68rem',
                                                            color: '#64748b',
                                                            marginTop: '5px',
                                                            paddingTop: '4px',
                                                            borderTop: '1px solid #f1f5f9',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            gap: '4px',
                                                          }}
                                                        >
                                                          <span>Tap to preview printable sheet & design</span>
                                                        </div>
                                                      )}
                                                    </div>
                                                  );
                                                })()}

                                                {/* Attachment: Image, PDF, Spreadsheet or Document */}
                                                {msg.attachment && msg.attachment.fileUrl && !isAudioMsg && !msg.viewOnce && msg.type !== 'video-note' && (
                                                  <div style={{ marginBottom: hasVisibleContent ? '0.4rem' : 0 }}>
                                                    {(() => {
                                                      const rawName = msg.attachment.fileName || msg.attachment.originalName || (typeof msg.attachment.fileUrl === 'string' ? decodeURIComponent(msg.attachment.fileUrl.split('/').pop().split('?')[0]) : 'Attachment');
                                                      let fileNameDisplay = rawName;
                                                      if (!fileNameDisplay || fileNameDisplay.toLowerCase() === 'blob' || fileNameDisplay.toLowerCase() === 'blob.blob' || fileNameDisplay.startsWith('blob:') || fileNameDisplay.toLowerCase() === 'image') {
                                                        const fromUrl = typeof msg.attachment.fileUrl === 'string' ? decodeURIComponent(msg.attachment.fileUrl.split('/').pop().split('?')[0]) : '';
                                                        fileNameDisplay = (fromUrl && !fromUrl.startsWith('blob')) ? fromUrl : 'Attachment';
                                                      }
                                                      const lowerName = fileNameDisplay.toLowerCase();
                                                      const isSticker = msg.type === 'sticker' || msg.attachment.fileType === 'sticker';
                                                      const isGif = msg.type === 'gif' || msg.attachment.fileType === 'gif' || lowerName.endsWith('.gif');
                                                      const isImg = !isSticker && !isGif && (msg.attachment.fileType === 'image' || /\.(jpg|jpeg|png|webp|svg|bmp)$/i.test(lowerName));
                                                      const isPdf = msg.attachment.fileType === 'pdf' || lowerName.endsWith('.pdf') || msg.attachment.mimeType === 'application/pdf';
                                                      const isSheet = msg.attachment.fileType === 'spreadsheet' || /\.(xls|xlsx|csv)$/i.test(lowerName);

                                                      if (isSticker) {
                                                        const stickerUrl = msg.attachment.fileUrl;
                                                        return (
                                                          <div
                                                            style={{
                                                              position: 'relative',
                                                              display: 'inline-flex',
                                                              alignItems: 'center',
                                                              justifyContent: 'center',
                                                              cursor: 'zoom-in',
                                                              padding: '2px',
                                                              lineHeight: 0
                                                            }}
                                                            onClick={() => {
                                                              setViewerZoom(1);
                                                              setViewerRotation(0);
                                                              setAttachmentViewer({
                                                                url: stickerUrl,
                                                                fileName: fileNameDisplay || 'Sticker',
                                                                fileType: 'image',
                                                                senderName: msg.senderId?.name || msg.senderName,
                                                                createdAt: msg.createdAt
                                                              });
                                                            }}
                                                            title="Click to zoom sticker"
                                                          >
                                                            <img
                                                              src={stickerUrl}
                                                              alt={fileNameDisplay || 'Sticker'}
                                                              loading="lazy"
                                                              className="phoenix-chat-sticker-img"
                                                              style={{
                                                                width: '135px',
                                                                height: '135px',
                                                                maxWidth: '150px',
                                                                maxHeight: '150px',
                                                                objectFit: 'contain',
                                                                display: 'block',
                                                                filter: 'drop-shadow(0 3px 8px rgba(0,0,0,0.14))'
                                                              }}
                                                              onError={(e) => {
                                                                console.warn('Sticker failed to load:', stickerUrl);
                                                              }}
                                                            />
                                                          </div>
                                                        );
                                                      }

                                                      if (isGif) {
                                                        const gifUrl = msg.attachment.fileUrl;
                                                        return (
                                                          <div
                                                            style={{
                                                              position: 'relative',
                                                              borderRadius: '10px',
                                                              overflow: 'hidden',
                                                              cursor: 'zoom-in',
                                                              lineHeight: 0,
                                                              maxWidth: '300px',
                                                              maxHeight: '280px',
                                                              background: 'rgba(0,0,0,0.04)',
                                                              display: 'flex',
                                                              alignItems: 'center',
                                                              justifyContent: 'center'
                                                            }}
                                                            onClick={() => {
                                                              setViewerZoom(1);
                                                              setViewerRotation(0);
                                                              setAttachmentViewer({
                                                                url: gifUrl,
                                                                fileName: fileNameDisplay || 'GIF',
                                                                fileType: 'image',
                                                                senderName: msg.senderId?.name || msg.senderName,
                                                                createdAt: msg.createdAt
                                                              });
                                                            }}
                                                            title="Click to view GIF"
                                                          >
                                                            <img
                                                              src={gifUrl}
                                                              alt={fileNameDisplay || 'GIF'}
                                                              loading="lazy"
                                                              onError={(e) => {
                                                                // Fallback to backend download proxy if direct third-party CDN fails
                                                                if (!e.currentTarget.dataset.retried) {
                                                                  e.currentTarget.dataset.retried = 'true';
                                                                  e.currentTarget.src = `/v1/upload/download?url=${encodeURIComponent(gifUrl)}&filename=${encodeURIComponent(fileNameDisplay || 'animation.gif')}`;
                                                                }
                                                              }}
                                                              style={{
                                                                width: '100%',
                                                                maxWidth: '300px',
                                                                maxHeight: '280px',
                                                                borderRadius: '10px',
                                                                objectFit: 'cover',
                                                                display: 'block'
                                                              }}
                                                            />
                                                            <div
                                                              style={{
                                                                position: 'absolute',
                                                                bottom: '8px',
                                                                left: '8px',
                                                                background: 'rgba(15, 23, 42, 0.78)',
                                                                backdropFilter: 'blur(4px)',
                                                                color: '#ffffff',
                                                                fontSize: '0.66rem',
                                                                fontWeight: 800,
                                                                padding: '2px 6px',
                                                                borderRadius: '4px',
                                                                letterSpacing: '0.06em',
                                                                pointerEvents: 'none',
                                                                boxShadow: '0 2px 4px rgba(0,0,0,0.2)'
                                                              }}
                                                            >
                                                              GIF
                                                            </div>
                                                          </div>
                                                        );
                                                      }

                                                      if (isImg) {
                                                        const rawImgUrl = msg.attachment.fileUrl || '';
                                                        const resolvedImgUrl = (rawImgUrl.startsWith('/uploads/') || rawImgUrl.startsWith('uploads/'))
                                                          ? `${getBaseUrl()}/${rawImgUrl.replace(/^\/+/, '')}`
                                                          : rawImgUrl;
                                                        return (
                                                          <div
                                                            style={{
                                                              position: 'relative',
                                                              borderRadius: '8px',
                                                              overflow: 'hidden',
                                                              cursor: 'zoom-in',
                                                              lineHeight: 0,
                                                              minWidth: '200px',
                                                              minHeight: '140px',
                                                              background: 'var(--bg-th, rgba(0,0,0,0.04))',
                                                              display: 'flex',
                                                              alignItems: 'center',
                                                              justifyContent: 'center'
                                                            }}
                                                            onClick={() => {
                                                              setViewerZoom(1);
                                                              setViewerRotation(0);
                                                              setAttachmentViewer({
                                                                url: resolvedImgUrl,
                                                                fileName: fileNameDisplay,
                                                                fileType: 'image',
                                                                fileSize: msg.attachment.fileSize,
                                                                senderName: msg.senderId?.name || msg.senderName,
                                                                createdAt: msg.createdAt
                                                              });
                                                            }}
                                                            title="Click to view full image"
                                                          >
                                                            <img
                                                              src={resolvedImgUrl}
                                                              alt={fileNameDisplay}
                                                              loading="lazy"
                                                              onError={(e) => {
                                                                if (!e.currentTarget.dataset.retried && resolvedImgUrl.startsWith('http')) {
                                                                  e.currentTarget.dataset.retried = 'true';
                                                                  e.currentTarget.src = `${getBaseUrl()}/v1/upload/download?url=${encodeURIComponent(resolvedImgUrl)}&filename=${encodeURIComponent(fileNameDisplay || 'image.png')}`;
                                                                  return;
                                                                }
                                                                console.warn('Image failed to load:', resolvedImgUrl);
                                                                e.currentTarget.style.display = 'none';
                                                                if (e.currentTarget.nextElementSibling) {
                                                                  e.currentTarget.nextElementSibling.style.display = 'flex';
                                                                }
                                                              }}
                                                              style={{
                                                                width: '100%',
                                                                minWidth: '200px',
                                                                minHeight: '140px',
                                                                maxWidth: '380px',
                                                                maxHeight: '340px',
                                                                borderRadius: '8px',
                                                                cursor: 'zoom-in',
                                                                objectFit: 'cover',
                                                                display: 'block'
                                                              }}
                                                            />
                                                            <div style={{ display: 'none', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', padding: '16px', gap: '6px', color: 'var(--text-muted)' }}>
                                                              <ImageIcon size={28} />
                                                              <span style={{ fontSize: '0.74rem' }}>{fileNameDisplay || 'Photo'}</span>
                                                            </div>
                                                          </div>
                                                        );
                                                      }

                                                      // Dedicated PDF, Spreadsheet, or Document Card (WhatsApp style)
                                                      return (
                                                        <div
                                                          onClick={() => setAttachmentViewer({
                                                            url: msg.attachment.fileUrl,
                                                            fileName: fileNameDisplay,
                                                            fileType: isPdf ? 'pdf' : (isSheet ? 'spreadsheet' : 'document'),
                                                            fileSize: msg.attachment.fileSize,
                                                            senderName: msg.senderId?.name || msg.senderName,
                                                            createdAt: msg.createdAt
                                                          })}
                                                          style={{
                                                            background: isMe ? 'rgba(255, 255, 255, 0.18)' : 'var(--bg-card, #ffffff)',
                                                            border: isMe ? '1px solid rgba(255, 255, 255, 0.3)' : '1px solid var(--border-light, #cbd5e1)',
                                                            borderRadius: '10px',
                                                            padding: '0.65rem 0.85rem',
                                                            display: 'flex',
                                                            alignItems: 'center',
                                                            gap: '10px',
                                                            minWidth: '220px',
                                                            maxWidth: '340px',
                                                            cursor: 'pointer',
                                                            boxShadow: '0 1px 4px rgba(0,0,0,0.04)',
                                                            transition: 'all 0.15s ease'
                                                          }}
                                                          title="Click to open preview"
                                                        >
                                                          <div
                                                            style={{
                                                              width: 38,
                                                              height: 38,
                                                              borderRadius: '8px',
                                                              background: isPdf ? '#ef4444' : isSheet ? '#10b981' : '#3b82f6',
                                                              color: '#ffffff',
                                                              display: 'flex',
                                                              flexDirection: 'column',
                                                              alignItems: 'center',
                                                              justifyContent: 'center',
                                                              fontWeight: 900,
                                                              fontSize: '0.62rem',
                                                              flexShrink: 0
                                                            }}
                                                          >
                                                            {isPdf ? (
                                                              <>
                                                                <FileText size={16} />
                                                                <span style={{ fontSize: '0.55rem', lineHeight: 1 }}>PDF</span>
                                                              </>
                                                            ) : isSheet ? (
                                                              <>
                                                                <FileSpreadsheet size={16} />
                                                                <span style={{ fontSize: '0.55rem', lineHeight: 1 }}>XLS</span>
                                                              </>
                                                            ) : (
                                                              <>
                                                                <Paperclip size={16} />
                                                                <span style={{ fontSize: '0.55rem', lineHeight: 1 }}>DOC</span>
                                                              </>
                                                            )}
                                                          </div>

                                                          <div style={{ minWidth: 0, flex: 1 }}>
                                                            <div
                                                              style={{
                                                                fontWeight: 700,
                                                                fontSize: '0.84rem',
                                                                lineHeight: 1.3,
                                                                color: 'inherit',
                                                                whiteSpace: 'normal',
                                                                wordBreak: 'break-word',
                                                                overflowWrap: 'anywhere'
                                                              }}
                                                              title={fileNameDisplay}
                                                            >
                                                              {fileNameDisplay}
                                                            </div>
                                                            <div style={{ fontSize: '0.7rem', opacity: 0.8, marginTop: '2px' }}>
                                                              {isPdf ? 'PDF' : isSheet ? 'Spreadsheet' : 'Document'}{msg.attachment.fileSize ? ` • ${formatFileSize(msg.attachment.fileSize)}` : ''}
                                                            </div>
                                                          </div>

                                                          <button
                                                            type="button"
                                                            onClick={(e) => {
                                                              e.stopPropagation();
                                                              handleDownloadAttachment(msg.attachment.fileUrl, fileNameDisplay);
                                                            }}
                                                            style={{
                                                              width: 44,
                                                              height: 44,
                                                              minWidth: 44,
                                                              minHeight: 44,
                                                              borderRadius: '50%',
                                                              background: isMe ? 'rgba(255,255,255,0.2)' : 'rgba(37,99,235,0.1)',
                                                              color: isMe ? '#ffffff' : '#2563eb',
                                                              display: 'flex',
                                                              alignItems: 'center',
                                                              justifyContent: 'center',
                                                              textDecoration: 'none',
                                                              flexShrink: 0,
                                                              border: 'none',
                                                              cursor: 'pointer'
                                                            }}
                                                            title={`Download ${fileNameDisplay}`}
                                                          >
                                                            <Download size={15} />
                                                          </button>
                                                        </div>
                                                      );
                                                    })()}
                                                  </div>
                                                )}

                                                {/* Translated Text / Transcript Block */}
                                                {translatedMap[msg._id] && (
                                                  <div
                                                    style={{
                                                      marginTop: '4px',
                                                      marginBottom: '6px',
                                                      padding: '6px 9px',
                                                      borderRadius: '8px',
                                                      background: isMe ? 'rgba(255,255,255,0.14)' : 'rgba(16,185,129,0.10)',
                                                      borderLeft: isMe ? '2.5px solid #e0f2fe' : '2.5px solid #10b981',
                                                      fontSize: '0.78rem',
                                                      lineHeight: 1.4
                                                    }}
                                                  >
                                                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '6px', marginBottom: '3px', fontSize: '0.66rem', fontWeight: 700, opacity: 0.85 }}>
                                                      <span>🌐 Translated to</span>
                                                      <div style={{ display: 'flex', alignItems: 'center', gap: '4px' }}>
                                                        <select
                                                          value={translatedMap[msg._id].lang}
                                                          onChange={(e) => handleTranslateMessage(msg, e.target.value)}
                                                          style={{
                                                            fontSize: '0.65rem',
                                                            fontWeight: 700,
                                                            background: 'transparent',
                                                            color: 'inherit',
                                                            border: '1px solid currentColor',
                                                            borderRadius: '4px',
                                                            padding: '0 3px',
                                                            cursor: 'pointer'
                                                          }}
                                                        >
                                                          {['English', 'Gujarati', 'Hindi', 'Marathi', 'Tamil', 'Telugu', 'Punjabi', 'Bengali', 'Kannada', 'Malayalam', 'Urdu', 'Arabic', 'Spanish'].map((l) => (
                                                            <option key={l} value={l} style={{ color: '#0f172a', background: '#ffffff' }}>{l}</option>
                                                          ))}
                                                        </select>
                                                        <button
                                                          type="button"
                                                          onClick={() => setTranslatedMap((prev) => {
                                                            const copy = { ...prev };
                                                            delete copy[msg._id];
                                                            return copy;
                                                          })}
                                                          style={{ background: 'none', border: 'none', color: 'inherit', cursor: 'pointer', fontSize: '0.75rem', lineHeight: 1, padding: '0 2px' }}
                                                          title="Hide translation"
                                                        >
                                                          ×
                                                        </button>
                                                      </div>
                                                    </div>
                                                    <div>{translatedMap[msg._id].text}</div>
                                                  </div>
                                                )}

                                                {/* Text Content / Caption (only if legitimate text exists) */}
                                                {hasVisibleContent && (
                                                  <div style={{
                                                    fontSize: '0.88rem',
                                                    lineHeight: '1.42',
                                                    color: 'inherit',
                                                    whiteSpace: 'pre-wrap',
                                                    wordBreak: 'break-word',
                                                    overflowWrap: 'anywhere',
                                                    maxWidth: '100%',
                                                    minWidth: 0,
                                                    padding: isImageAttachment ? '4px 6px 2px 6px' : 0,
                                                    boxSizing: 'border-box'
                                                  }}>
                                                    {!isPollMsg && renderContentWithMentions((msg.isEncrypted && decryptedMap[msg._id]) ? decryptedMap[msg._id] : msg.content, msg)}
                                                    {msg.isEdited && (
                                                      <span style={{ fontSize: '0.68rem', opacity: 0.7, marginLeft: '6px', fontStyle: 'italic' }}>
                                                        (edited)
                                                      </span>
                                                    )}
                                                  </div>
                                                )}

                                                {/* Embedded interactive tool widgets for ERP Copilot / Orchestrator */}
                                                {Array.isArray(msg.toolEvents) && msg.toolEvents.map((evt, tIdx) => (
                                                  <ToolResultDispatcher
                                                    key={`copilot_tool_${tIdx}`}
                                                    toolName={evt.tool}
                                                    result={evt.result}
                                                    onCardAction={handleCopilotCardAction}
                                                  />
                                                ))}
                                              </>
                                            )}
                                          </div>

                                          {/* Phoenix Timestamp & Status below bubble */}
                                          <div
                                            style={{
                                              display: 'flex',
                                              alignItems: 'center',
                                              justifyContent: isMe ? 'flex-end' : 'flex-start',
                                              gap: '4px',
                                              marginTop: '3px',
                                              fontSize: '0.72rem',
                                              color: 'var(--text-muted, #9aa5b8)',
                                              fontWeight: 600,
                                              userSelect: 'none',
                                              width: '100%',
                                              paddingLeft: isMe ? 0 : '4px',
                                              paddingRight: isMe ? '4px' : 0
                                            }}
                                          >
                                            {msg.isPinned && <Pin size={10} color="#d97706" style={{ transform: 'rotate(45deg)' }} title="Pinned" />}
                                            {(msg.isStarred || (Array.isArray(msg.starredBy) && msg.starredBy.some((id) => String(id?._id || id) === String(currentUser?._id || currentUser?.id || '')))) && (
                                              <Star size={10} color="#fbbf24" fill="#fbbf24" title="Starred" />
                                            )}
                                            <span>{formatTime(msg.createdAt)}</span>
                                            {isMe && (() => {
                                              if (msg.sendFailed) {
                                                return (
                                                  <button
                                                    type="button"
                                                    onClick={(e) => {
                                                      e.stopPropagation();
                                                      handleRetryFailedMessage(msg);
                                                    }}
                                                    style={{
                                                      background: 'none',
                                                      border: 'none',
                                                      padding: 0,
                                                      cursor: 'pointer',
                                                      color: '#ef4444',
                                                      display: 'inline-flex',
                                                      alignItems: 'center',
                                                      gap: '2px',
                                                      fontWeight: 700,
                                                      fontSize: '0.66rem'
                                                    }}
                                                    title={msg.sendError || 'Failed to send. Click to retry.'}
                                                  >
                                                    <AlertCircle size={11} color="#ef4444" />
                                                    <span>Failed (Retry)</span>
                                                  </button>
                                                );
                                              }

                                              if (msg.isOptimistic) {
                                                return (
                                                  <Clock
                                                    size={11}
                                                    color="var(--text-muted, #94a3b8)"
                                                    style={{ marginLeft: '2px' }}
                                                    title="Sending..."
                                                  />
                                                );
                                              }

                                              const myIdStr = String(currentUser?._id || currentUser?.id || '');
                                              const isRead = Boolean(
                                                msg.status === 'read' ||
                                                (msg.readBy &&
                                                  msg.readBy.some((u) => {
                                                    const uId = String(typeof u === 'object' ? (u._id || u.id) : u);
                                                    return uId && uId !== myIdStr;
                                                  }))
                                              );

                                              const isDelivered = Boolean(
                                                isRead ||
                                                msg.status === 'delivered' ||
                                                (msg.deliveredTo &&
                                                  msg.deliveredTo.some((u) => {
                                                    const uId = String(typeof u === 'object' ? (u._id || u.id) : u);
                                                    return uId && uId !== myIdStr;
                                                  }))
                                              );

                                              if (isRead) {
                                                return (
                                                  <CheckCheck
                                                    size={13}
                                                    color="#2563eb"
                                                    style={{ strokeWidth: 2.4, marginLeft: '2px' }}
                                                    title="Read"
                                                  />
                                                );
                                              }

                                              if (isDelivered) {
                                                return (
                                                  <CheckCheck
                                                    size={13}
                                                    color="#94a3b8"
                                                    style={{ strokeWidth: 2, marginLeft: '2px' }}
                                                    title="Delivered to device"
                                                  />
                                                );
                                              }

                                              return (
                                                <Check
                                                  size={12}
                                                  color="#94a3b8"
                                                  style={{ strokeWidth: 2, marginLeft: '2px' }}
                                                  title="Sent"
                                                />
                                              );
                                            })()}
                                          </div>

                                          {/* Existing Reaction Badges (WhatsApp Style Overlapping Pill) */}
                                          {!msg.isDeleted && msg.reactions && (
                                            <div style={{
                                              display: 'flex',
                                              flexWrap: 'wrap',
                                              gap: '3px',
                                              marginTop: '2px',
                                              marginBottom: '-2px',
                                              alignSelf: isMe ? 'flex-end' : 'flex-start'
                                            }}>
                                              {Object.entries(
                                                Array.isArray(msg.reactions)
                                                  ? msg.reactions.reduce((acc, r) => {
                                                    acc[r.emoji] = (acc[r.emoji] || 0) + 1;
                                                    return acc;
                                                  }, {})
                                                  : Object.fromEntries(Object.entries(msg.reactions).map(([e, users]) => [e, users.length]))
                                              ).map(([emoji, count]) => (
                                                <span
                                                  key={emoji}
                                                  onClick={() => handleToggleReaction(msg._id, emoji)}
                                                  style={{
                                                    fontSize: '0.72rem',
                                                    background: '#ffffff',
                                                    border: '1px solid #e2e8f0',
                                                    borderRadius: '10px',
                                                    padding: '1px 5px',
                                                    cursor: 'pointer',
                                                    display: 'inline-flex',
                                                    alignItems: 'center',
                                                    gap: '3px',
                                                    boxShadow: '0 1px 3px rgba(0,0,0,0.08)'
                                                  }}
                                                >
                                                  <span>{emoji}</span>
                                                  {count > 1 && <span style={{ fontWeight: 800, fontSize: '0.64rem', color: '#64748b' }}>{count}</span>}
                                                </span>
                                              ))}
                                            </div>
                                          )}

                                        </div>
                                      </div>
                                    </React.Fragment>
                                  );
                                })}
                              </div>
                            ))}
                          />
                        );
                      })()}
                    </ErrorBoundary>
                    <div ref={chatBottomRef} />
                  </div>

                  {/* Floating Scroll-to-Bottom Down Button */}
                  {showScrollBottom && (
                    <button
                      type="button"
                      onClick={() => scrollToChatBottom(true)}
                      className="phoenix-scroll-bottom-btn"
                      title="Scroll to bottom"
                      aria-label="Scroll to bottom"
                    >
                      <ChevronDown size={20} strokeWidth={2.5} />
                      {unreadBelowCount > 0 && (
                        <span className="phoenix-scroll-bottom-badge">
                          {unreadBelowCount > 99 ? '99+' : unreadBelowCount}
                        </span>
                      )}
                    </button>
                  )}
                </div>

                {/* Real-time Typing Indicator Wave */}
                {typingUsers.length > 0 && (
                  <div style={{
                    padding: '4px 1rem',
                    fontSize: '0.74rem',
                    color: '#2563eb',
                    fontWeight: 600,
                    display: 'flex',
                    alignItems: 'center',
                    gap: '6px',
                    background: 'var(--bg-card, #ffffff)',
                    borderTop: '1px solid var(--border-light, #e3e6ed)'
                  }}>
                    <div style={{ display: 'inline-flex', alignItems: 'center', gap: '3px' }}>
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#2563eb', display: 'inline-block', animation: 'typingBounce 1.4s infinite ease-in-out both' }} />
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#2563eb', display: 'inline-block', animation: 'typingBounce 1.4s infinite ease-in-out both', animationDelay: '0.2s' }} />
                      <span style={{ width: 5, height: 5, borderRadius: '50%', background: '#2563eb', display: 'inline-block', animation: 'typingBounce 1.4s infinite ease-in-out both', animationDelay: '0.4s' }} />
                    </div>
                    <span>{typingUsers.join(', ')} {typingUsers.length === 1 ? 'is typing...' : 'are typing...'}</span>
                  </div>
                )}

                {/* Quoted Inline Reply Banner */}
                {replyToMessage && (
                  <div style={{ padding: '0.45rem 0.85rem', background: 'rgba(37,99,235,0.08)', borderTop: '1px solid #bfdbfe', borderLeft: '4px solid #2563eb', display: 'flex', alignItems: 'center', justifyContent: 'space-between', fontSize: '0.76rem', color: '#1d4ed8', fontWeight: 600, gap: '8px' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', overflow: 'hidden', minWidth: 0, flex: 1 }}>
                      <Reply size={14} color="#2563eb" style={{ flexShrink: 0 }} />
                      <div style={{ minWidth: 0, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        <span style={{ fontWeight: 800 }}>Replying to {typeof replyToMessage.senderId === 'object' ? (replyToMessage.senderId.name || replyToMessage.senderId.username) : 'Staff'}: </span>
                        <span style={{ opacity: 0.9 }}>{(() => {
                          const rContent = replyToMessage.content?.trim();
                          const rAtt = replyToMessage.attachment;
                          if (rContent && !rContent.toLowerCase().includes('blob') && !rContent.toLowerCase().startsWith('attached blob')) {
                            return rContent.substring(0, 80);
                          }
                          if (rAtt) {
                            if (rAtt.fileType === 'image' || (rAtt.fileName && /\.(jpg|jpeg|png|gif|webp)$/i.test(rAtt.fileName))) return '📷 Photo';
                            if (rAtt.fileType === 'audio') return '🎙️ Voice Note';
                            const cleanName = rAtt.fileName && !rAtt.fileName.toLowerCase().includes('blob') ? rAtt.fileName : 'Attachment';
                            return `📎 ${cleanName}`;
                          }
                          return (rContent || 'Message').substring(0, 80);
                        })()}</span>
                      </div>
                    </div>
                    <button onClick={() => setReplyToMessage(null)} aria-label="Cancel reply" style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '4px', borderRadius: '4px', flexShrink: 0 }}>
                      <X size={15} />
                    </button>
                  </div>
                )}

                {/* Uploading Status Indicator */}
                {uploadingFile && (
                  <div
                    style={{
                      padding: '0.55rem 1rem',
                      background: 'linear-gradient(90deg, #eff6ff 0%, #dbeafe 100%)',
                      borderTop: '1px solid #93c5fd',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px',
                      fontSize: '0.8rem',
                      fontWeight: 700,
                      color: '#1d4ed8'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', minWidth: 0 }}>
                      <RefreshCw size={15} className="spin-loader" style={{ flexShrink: 0 }} />
                      <span style={{ overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                        Uploading attachment to Cloudflare R2...
                      </span>
                    </div>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '8px', flexShrink: 0 }}>
                      <div style={{ width: '70px', height: '6px', background: '#bfdbfe', borderRadius: '3px', overflow: 'hidden' }}>
                        <div style={{ width: `${uploadChatProgress || 40}%`, height: '100%', background: '#2563eb', transition: 'width 0.3s ease' }} />
                      </div>
                      <span style={{ fontSize: '0.75rem', fontWeight: 800 }}>{uploadChatProgress || 40}%</span>
                    </div>
                  </div>
                )}

                {/* Enhanced Attachment Preview Banner */}
                {attachedFile && !uploadingFile && (
                  <div
                    style={{
                      padding: '0.55rem 1rem',
                      background: 'var(--bg-card, #ffffff)',
                      borderTop: '1px solid var(--border-light, #e2e8f0)',
                      boxShadow: '0 -2px 10px rgba(0,0,0,0.03)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      gap: '12px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0, flex: 1 }}>
                      {/* Thumbnail or Badge */}
                      {attachedFile.fileType === 'image' && attachedFile.fileUrl ? (
                        <img
                          src={attachedFile.fileUrl}
                          alt="Preview"
                          onClick={() => {
                            setViewerZoom(1);
                            setViewerRotation(0);
                            setAttachmentViewer({
                              url: attachedFile.fileUrl,
                              fileName: attachedFile.fileName || 'Preview',
                              fileType: 'image',
                              fileSize: attachedFile.fileSize,
                              senderName: 'Draft Attachment'
                            });
                          }}
                          style={{ width: 38, height: 38, borderRadius: 6, objectFit: 'cover', border: '1px solid var(--border-light)', cursor: 'zoom-in' }}
                        />
                      ) : (
                        <div
                          onClick={() => {
                            if (attachedFile.fileUrl) {
                              setViewerZoom(1);
                              setViewerRotation(0);
                              setAttachmentViewer({
                                url: attachedFile.fileUrl,
                                fileName: attachedFile.fileName || 'Attachment',
                                fileType: attachedFile.fileType,
                                fileSize: attachedFile.fileSize,
                                senderName: 'Draft Attachment'
                              });
                            }
                          }}
                          style={{
                            width: 38,
                            height: 38,
                            borderRadius: 6,
                            background: attachedFile.fileType === 'pdf' ? '#fee2e2' : attachedFile.fileType === 'spreadsheet' ? '#d1fae5' : '#dbeafe',
                            color: attachedFile.fileType === 'pdf' ? '#dc2626' : attachedFile.fileType === 'spreadsheet' ? '#059669' : '#2563eb',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            fontWeight: 900,
                            fontSize: '0.62rem',
                            flexShrink: 0,
                            cursor: attachedFile.fileUrl ? 'pointer' : 'default'
                          }}
                        >
                          {attachedFile.fileType === 'pdf' ? (
                            <>
                              <FileText size={16} />
                              <span>PDF</span>
                            </>
                          ) : attachedFile.fileType === 'spreadsheet' ? (
                            <>
                              <FileSpreadsheet size={16} />
                              <span>XLS</span>
                            </>
                          ) : (
                            <>
                              <Paperclip size={16} />
                              <span>DOC</span>
                            </>
                          )}
                        </div>
                      )}

                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div
                          style={{
                            fontWeight: 700,
                            fontSize: '0.82rem',
                            color: 'var(--text-primary)',
                            whiteSpace: 'nowrap',
                            overflow: 'hidden',
                            textOverflow: 'ellipsis'
                          }}
                          title={attachedFile.fileName}
                        >
                          {attachedFile.fileName}
                        </div>
                        <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', display: 'flex', alignItems: 'center', gap: '8px' }}>
                          <span>{attachedFile.fileType === 'pdf' ? 'PDF Document' : attachedFile.fileType === 'image' ? 'Image' : attachedFile.fileType === 'spreadsheet' ? 'Spreadsheet' : 'File'}</span>
                          {attachedFile.fileSize && <span>• {formatFileSize(attachedFile.fileSize)}</span>}
                          {attachedFile.fileUrl && (
                            <button
                              type="button"
                              onClick={() => {
                                setViewerZoom(1);
                                setViewerRotation(0);
                                setAttachmentViewer({
                                  url: attachedFile.fileUrl,
                                  fileName: attachedFile.fileName || 'Attachment',
                                  fileType: attachedFile.fileType,
                                  fileSize: attachedFile.fileSize,
                                  senderName: 'Draft Attachment'
                                });
                              }}
                              style={{
                                background: 'none',
                                border: 'none',
                                padding: 0,
                                color: '#2563eb',
                                fontWeight: 700,
                                textDecoration: 'underline',
                                cursor: 'pointer',
                                fontSize: 'inherit'
                              }}
                            >
                              Preview
                            </button>
                          )}
                        </div>
                      </div>
                    </div>

                    <button
                      type="button"
                      onClick={() => setAttachedFile(null)}
                      style={{
                        padding: '4px',
                        background: 'rgba(239,68,68,0.1)',
                        border: '1px solid rgba(239,68,68,0.2)',
                        borderRadius: '50%',
                        color: '#ef4444',
                        cursor: 'pointer',
                        display: 'flex',
                        alignItems: 'center',
                        justifyContent: 'center'
                      }}
                      title="Remove attachment"
                    >
                      <X size={15} />
                    </button>
                  </div>
                )}

                {/* Collapsible Scheduled Messages Bar for Active Room */}
                {roomScheduledMsgs.length > 0 && (
                  <div
                    style={{
                      marginBottom: '6px',
                      borderRadius: '12px',
                      border: '1px solid rgba(56, 189, 248, 0.3)',
                      background: 'rgba(56, 189, 248, 0.08)',
                      padding: '6px 10px',
                      display: 'flex',
                      flexDirection: 'column',
                      gap: '6px'
                    }}
                  >
                    <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px' }}>
                      <button
                        type="button"
                        onClick={() => setShowScheduledBar((v) => !v)}
                        style={{
                          background: 'none',
                          border: 'none',
                          padding: 0,
                          display: 'inline-flex',
                          alignItems: 'center',
                          gap: '6px',
                          color: '#38bdf8',
                          fontSize: '0.75rem',
                          fontWeight: 800,
                          cursor: 'pointer'
                        }}
                      >
                        <Clock size={13} />
                        <span>Scheduled Messages ({roomScheduledMsgs.length})</span>
                        <ChevronDown size={13} style={{ transform: showScheduledBar ? 'rotate(180deg)' : 'none', transition: 'transform 0.15s ease' }} />
                      </button>
                      <button
                        type="button"
                        onClick={() => setShowScheduleModal(true)}
                        style={{
                          background: 'rgba(56, 189, 248, 0.16)',
                          border: '1px solid rgba(56, 189, 248, 0.35)',
                          borderRadius: '999px',
                          color: '#38bdf8',
                          fontSize: '0.68rem',
                          fontWeight: 700,
                          padding: '2px 8px',
                          cursor: 'pointer'
                        }}
                      >
                        + Schedule
                      </button>
                    </div>
                    {showScheduledBar && (
                      <div style={{ display: 'flex', flexDirection: 'column', gap: '4px', maxHeight: '130px', overflowY: 'auto' }}>
                        {roomScheduledMsgs.map((sm) => (
                          <div
                            key={sm._id}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              gap: '8px',
                              padding: '5px 8px',
                              borderRadius: '8px',
                              background: 'var(--bg-card, rgba(15, 23, 42, 0.6))',
                              border: '1px solid var(--border-light, rgba(148, 163, 184, 0.2))'
                            }}
                          >
                            <div style={{ minWidth: 0, flex: 1 }}>
                              <div style={{ fontSize: '0.74rem', color: 'var(--text-primary)', fontWeight: 600, overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                                {sm.content}
                              </div>
                              <div style={{ fontSize: '0.66rem', color: '#38bdf8', fontWeight: 700 }}>
                                ⏰ {sm.scheduledAt ? new Date(sm.scheduledAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' }) : 'Scheduled'}
                              </div>
                            </div>
                            <button
                              type="button"
                              onClick={async () => {
                                try {
                                  await api.cancelScheduledChatMessage(sm._id);
                                  setRoomScheduledMsgs((prev) => prev.filter((item) => String(item._id) !== String(sm._id)));
                                  showToast('Cancelled', 'Scheduled message removed.', 'info');
                                } catch (_) {
                                  showToast('Error', 'Could not cancel scheduled message.', 'error');
                                }
                              }}
                              style={{
                                background: 'rgba(239, 68, 68, 0.14)',
                                border: '1px solid rgba(239, 68, 68, 0.35)',
                                borderRadius: '6px',
                                color: '#f87171',
                                fontSize: '0.68rem',
                                fontWeight: 700,
                                padding: '3px 7px',
                                cursor: 'pointer',
                                flexShrink: 0
                              }}
                            >
                              Cancel
                            </button>
                          </div>
                        ))}
                      </div>
                    )}
                  </div>
                )}

                {/* WhatsApp-Style Edit Message Modal (supports long multi-line messages) */}
                {editingMessage && (
                  <div
                    onClick={() => {
                      setEditingMessage(null);
                      setEditDraftText('');
                    }}
                    style={{
                      position: 'fixed',
                      inset: 0,
                      zIndex: 99995,
                      background: 'rgba(2, 6, 23, 0.55)',
                      backdropFilter: 'blur(8px)',
                      WebkitBackdropFilter: 'blur(8px)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      padding: '1rem',
                    }}
                  >
                    <div
                      role="dialog"
                      aria-modal="true"
                      aria-label="Edit Message"
                      onClick={(e) => e.stopPropagation()}
                      style={{
                        width: 'min(560px, 95vw)',
                        background: 'rgba(15, 23, 42, 0.96)',
                        border: '1px solid rgba(148, 163, 184, 0.28)',
                        borderRadius: '18px',
                        boxShadow: '0 24px 64px rgba(0, 0, 0, 0.55)',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column',
                      }}
                    >
                      <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0.85rem 1.1rem', borderBottom: '1px solid rgba(148, 163, 184, 0.20)' }}>
                        <div style={{ display: 'flex', alignItems: 'center', gap: '8px', fontWeight: 800, fontSize: '0.96rem', color: '#f8fafc' }}>
                          <Edit3 size={16} color="#38bdf8" />
                          <span>Edit Message</span>
                        </div>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingMessage(null);
                            setEditDraftText('');
                          }}
                          style={{ background: 'none', border: 'none', cursor: 'pointer', color: '#94a3b8', display: 'flex', alignItems: 'center', padding: '4px', borderRadius: '6px' }}
                          title="Cancel editing"
                        >
                          <X size={16} />
                        </button>
                      </div>

                      {/* WhatsApp-style live bubble preview */}
                      <div style={{ padding: '1rem 1.1rem', background: 'rgba(2, 6, 23, 0.28)', maxHeight: '190px', overflowY: 'auto', display: 'flex', justifyContent: 'flex-end' }}>
                        <div style={{
                          maxWidth: '88%',
                          background: '#2563eb',
                          color: '#ffffff',
                          padding: '0.6rem 0.85rem',
                          borderRadius: '12px 12px 2px 12px',
                          fontSize: '0.88rem',
                          lineHeight: 1.45,
                          whiteSpace: 'pre-wrap',
                          wordBreak: 'break-word',
                          boxShadow: '0 2px 8px rgba(37, 99, 235, 0.28)',
                        }}>
                          {editDraftText || ' '}
                        </div>
                      </div>

                      {/* Multi-line editor */}
                      <div style={{ padding: '0.95rem 1.1rem', display: 'flex', flexDirection: 'column', gap: '0.55rem' }}>
                        <textarea
                          autoFocus
                          value={editDraftText}
                          onChange={(e) => setEditDraftText(e.target.value)}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              e.preventDefault();
                              setEditingMessage(null);
                              setEditDraftText('');
                            } else if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              saveEditedMessage();
                            }
                          }}
                          rows={5}
                          placeholder="Edit your message..."
                          style={{
                            width: '100%',
                            minHeight: '110px',
                            maxHeight: '260px',
                            resize: 'vertical',
                            padding: '0.7rem 0.85rem',
                            borderRadius: '10px',
                            border: '1px solid rgba(148, 163, 184, 0.35)',
                            background: 'rgba(15, 23, 42, 0.72)',
                            color: '#f8fafc',
                            fontSize: '0.92rem',
                            lineHeight: 1.5,
                            fontFamily: 'inherit',
                            outline: 'none',
                            boxSizing: 'border-box',
                          }}
                        />
                        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexWrap: 'wrap', gap: '0.5rem' }}>
                          <span style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                            Enter to save • Shift+Enter for new line • Esc to cancel
                          </span>
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.55rem' }}>
                            <button
                              type="button"
                              className="btn-secondary"
                              onClick={() => {
                                setEditingMessage(null);
                                setEditDraftText('');
                              }}
                              style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', fontSize: '0.84rem', fontWeight: 600, cursor: 'pointer' }}
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              className="btn-primary"
                              disabled={!editDraftText.trim()}
                              onClick={saveEditedMessage}
                              style={{ padding: '0.45rem 1.15rem', borderRadius: '8px', fontSize: '0.84rem', fontWeight: 700, cursor: editDraftText.trim() ? 'pointer' : 'not-allowed', opacity: editDraftText.trim() ? 1 : 0.55 }}
                            >
                              ✓ Save
                            </button>
                          </div>
                        </div>
                      </div>
                    </div>
                  </div>
                )}

                {/* Active Live Location Sharing Strip */}
                {liveLocationSessions.filter((s) => String(s.roomId) === String(activeGroup?._id)).map((sess) => (
                  <div
                    key={sess.messageId}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      padding: '0.45rem 0.9rem',
                      background: 'rgba(22, 163, 74, 0.14)',
                      borderTop: '1px solid rgba(34, 197, 94, 0.35)',
                      fontSize: '0.78rem',
                      color: '#22c55e',
                      fontWeight: 600,
                    }}
                  >
                    <span style={{ display: 'inline-flex', alignItems: 'center', gap: 6 }}>
                      <MapPin size={14} /> Sharing Live Location ({sess.label})...
                    </span>
                    <button
                      type="button"
                      onClick={() => handleStopLiveLocation(sess.messageId)}
                      style={{ border: 'none', background: '#dc2626', color: '#fff', borderRadius: '6px', padding: '2px 8px', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Stop
                    </button>
                  </div>
                ))}

                {/* Chat Input Form or Only-Admins Restriction Banner */}
                {(() => {
                  const myUid = String(currentUser?._id || currentUser?.id || '');
                  const isGlobalAdmin = Boolean(currentUser?.role === 'admin' || currentUser?.role === 'super_admin' || currentUser?.isAdmin || currentUser?.isMainAdmin);
                  const isCreator = activeGroup?.createdBy && String(activeGroup.createdBy?._id || activeGroup.createdBy) === myUid;
                  const isGrpAdmin = Array.isArray(activeGroup?.groupAdmins) && activeGroup.groupAdmins.some((id) => String(id?._id || id) === myUid);
                  const canBypassLocks = isGlobalAdmin || isCreator || isGrpAdmin;
                  if (activeGroup?.onlyAdminsCanSend && !canBypassLocks && activeGroup?.type !== 'direct') {
                    return (
                      <div style={{ padding: '0.85rem 1rem', textAlign: 'center', background: 'rgba(15, 23, 42, 0.72)', borderTop: '1px solid var(--border-light)', color: '#94a3b8', fontSize: '0.84rem', fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6 }}>
                        <Lock size={14} color="#f59e0b" /> Only Group Admins can send messages in this group.
                      </div>
                    );
                  }
                  return null;
                })()}

                <form
                  onSubmit={handleSendMessage}
                  className={`phoenix-chat-input-bar ${isKeyboardOpen ? 'is-keyboard-open' : ''}`}
                  style={{
                    position: 'relative',
                    ...(activeGroup?.onlyAdminsCanSend &&
                      activeGroup?.type !== 'direct' &&
                      !(
                        currentUser?.role === 'admin' ||
                        currentUser?.role === 'super_admin' ||
                        currentUser?.isAdmin ||
                        currentUser?.isMainAdmin ||
                        (activeGroup?.createdBy && String(activeGroup.createdBy?._id || activeGroup.createdBy) === String(currentUser?._id || currentUser?.id || '')) ||
                        (Array.isArray(activeGroup?.groupAdmins) && activeGroup.groupAdmins.some((id) => String(id?._id || id) === String(currentUser?._id || currentUser?.id || '')))
                      )
                      ? { display: 'none' }
                      : {}),
                  }}
                  onDragEnter={handleChatDragEnter}
                  onDragOver={handleChatDragOver}
                  onDragLeave={handleChatDragLeave}
                  onDrop={handleChatDrop}
                  onPaste={handlePasteClipboard}
                >
                  {/* Hidden File Input for Attachments and Photos */}
                  <input
                    type="file"
                    id="phoenix-chat-file-input"
                    ref={fileInputRef}
                    style={{ display: 'none' }}
                    onChange={handleFileUpload}
                    accept="image/*,.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip,.md,.markdown,.json,audio/*"
                    multiple
                  />

                  {/* @mention Suggestion Dropdown */}
                  {mentionQuery !== null && mentionCandidates.length > 0 && (
                    <div
                      style={{
                        position: 'absolute',
                        bottom: 'calc(100% + 8px)',
                        left: '12px',
                        right: '12px',
                        background: 'rgba(15, 23, 42, 0.96)',
                        backdropFilter: 'blur(20px)',
                        border: '1.5px solid rgba(56, 189, 248, 0.35)',
                        borderRadius: '12px',
                        boxShadow: '0 16px 36px rgba(2, 6, 23, 0.65)',
                        overflow: 'hidden',
                        zIndex: 60,
                        maxHeight: '210px',
                        overflowY: 'auto'
                      }}
                    >
                      <div style={{ padding: '6px 12px', background: 'rgba(11, 17, 32, 0.9)', borderBottom: '1px solid rgba(148, 163, 184, 0.2)', fontSize: '0.72rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.5px' }}>
                        Mention team member (Use ↑↓ and Enter)
                      </div>
                      {mentionCandidates.map((u, idx) => {
                        const isSelected = idx === mentionIndex;
                        const isAll = u.isSpecialAll || u._id === 'ALL_MEMBERS' || u.name === 'all';
                        const uName = isAll ? 'all' : (u.name || u.username || 'Staff');
                        const uRole = isAll ? 'EVERYONE' : (u.department || u.role || 'Member');
                        return (
                          <div
                            key={u._id || u.id}
                            onClick={() => handleSelectMention(u)}
                            onMouseEnter={() => setMentionIndex(idx)}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '8px 12px',
                              background: isSelected ? (isAll ? 'rgba(245, 158, 11, 0.2)' : 'rgba(37, 99, 235, 0.25)') : 'transparent',
                              cursor: 'pointer',
                              transition: 'background 0.1s ease',
                              borderBottom: idx < mentionCandidates.length - 1 ? '1px solid rgba(148, 163, 184, 0.14)' : 'none'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                              <div style={{
                                width: 26,
                                height: 26,
                                borderRadius: '50%',
                                background: isAll ? 'linear-gradient(135deg, #f59e0b 0%, #d97706 100%)' : '#2563eb',
                                color: '#ffffff',
                                display: 'flex',
                                alignItems: 'center',
                                justifyContent: 'center',
                                fontWeight: 800,
                                fontSize: '0.75rem'
                              }}>
                                {isAll ? <Users size={13} color="#ffffff" /> : uName.charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div style={{ fontSize: '0.82rem', fontWeight: 700, color: isAll ? '#fbbf24' : '#f8fafc' }}>
                                  {isAll ? '@all (All Members)' : uName}
                                </div>
                                <div style={{ fontSize: '0.7rem', color: '#94a3b8' }}>
                                  {isAll ? 'Notify everyone in this conversation' : `@${u.username || uName.toLowerCase().replace(/\s+/g, '')}`}
                                </div>
                              </div>
                            </div>
                            <span style={{
                              fontSize: '0.68rem',
                              padding: '2px 6px',
                              background: isAll ? 'rgba(245, 158, 11, 0.2)' : 'rgba(30, 41, 59, 0.9)',
                              borderRadius: '4px',
                              color: isAll ? '#fde68a' : '#cbd5e1',
                              fontWeight: 700
                            }}>
                              {uRole}
                            </span>
                          </div>
                        );
                      })}
                    </div>
                  )}

                  {isRecordingAudio ? (
                    <div style={{
                      width: '100%',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'space-between',
                      background: slideCancelActive ? '#fef2f2' : '#fee2e2',
                      border: slideCancelActive ? '1.5px dashed #ef4444' : '1px solid #fca5a5',
                      padding: '0.35rem 0.75rem',
                      borderRadius: '20px',
                      color: '#b91c1c',
                      fontWeight: 700,
                      fontSize: '0.8rem',
                      transition: 'all 0.15s ease'
                    }}>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#ef4444' }} />
                        <span>{slideCancelActive ? 'Release to Cancel ✕' : `Recording... ${String(Math.floor(recordingSeconds / 60)).padStart(2, '0')}:${String(recordingSeconds % 60).padStart(2, '0')}`}</span>
                      </div>
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
                        <button type="button" onClick={cancelAudioRecording} style={{ background: 'none', border: 'none', color: '#dc2626', fontWeight: 700, cursor: 'pointer', fontSize: '0.78rem' }}>Cancel</button>
                        <button
                          type="button"
                          onClick={() => stopAudioRecording(true)}
                          className="phoenix-send-btn-compact"
                          style={{ width: '30px', height: '30px', minWidth: '30px', minHeight: '30px' }}
                        >
                          <Send size={12} color="#ffffff" strokeWidth={2.5} />
                        </button>
                      </div>
                    </div>
                  ) : (
                    <>
                      {/* WhatsApp-Style Unified Ergonomic Input Capsule (Elite ERP Theme) */}
                      <div className="phoenix-chat-input-pill">
                        {/* 1. Emoji / Stickers / GIF Picker (Smile icon) */}
                        <button
                          type="button"
                          className={`phoenix-pill-btn ${showEmojiPicker ? 'is-active' : ''}`}
                          title="Emojis, Stickers & GIFs"
                          onClick={() => {
                            setShowEmojiPicker(!showEmojiPicker);
                          }}
                        >
                          <Smile size={20} />
                        </button>

                        <EmojiPickerPopover
                          isOpen={showEmojiPicker}
                          initialTab={mediaPickerTab}
                          onClose={() => setShowEmojiPicker(false)}
                          extraCustomStickers={chatPrefs?.customStickers || []}
                          onOpenStickerMaker={() => setShowStickerMakerModal(true)}
                          onSelectEmoji={(emo) => {
                            setInputMessage((prev) => prev + emo);
                            if (chatTextareaRef.current) chatTextareaRef.current.focus();
                          }}
                          onSelectSticker={(sticker) => {
                            setShowEmojiPicker(false);
                            handleSendStickerOrGif(sticker, 'sticker');
                          }}
                          onSelectGif={(gif) => {
                            setShowEmojiPicker(false);
                            handleSendStickerOrGif(gif, 'gif');
                          }}
                        />

                        {isUrgent && (
                          <span style={{ fontSize: '0.65rem', fontWeight: 900, background: '#ef4444', color: '#fff', padding: '1px 5px', borderRadius: '4px', marginRight: '4px', flexShrink: 0 }}>
                            SOS
                          </span>
                        )}

                        {/* 2. Textarea: Expands to fill the entire remaining horizontal width */}
                        <textarea
                          ref={chatTextareaRef}
                          rows={1}
                          placeholder={isUrgent ? "🚨 Urgent SOS Message..." : "Type a message..."}
                          value={inputMessage}
                          onPaste={handlePasteClipboard}
                          onKeyDown={(e) => {
                            if (e.key === 'Escape') {
                              if (showEmojiPicker) {
                                e.preventDefault();
                                e.stopPropagation();
                                setShowEmojiPicker(false);
                                return;
                              }
                              if (mentionQuery !== null) {
                                e.preventDefault();
                                e.stopPropagation();
                                setMentionQuery(null);
                                return;
                              }
                            }
                            if (mentionQuery !== null) {
                              if (mentionCandidates.length > 0) {
                                if (e.key === 'ArrowDown') {
                                  e.preventDefault();
                                  setMentionIndex((prev) => (prev + 1) % mentionCandidates.length);
                                  return;
                                }
                                if (e.key === 'ArrowUp') {
                                  e.preventDefault();
                                  setMentionIndex((prev) => (prev - 1 + mentionCandidates.length) % mentionCandidates.length);
                                  return;
                                }
                                if (e.key === 'Enter' || e.key === 'Tab') {
                                  e.preventDefault();
                                  if (mentionCandidates[mentionIndex]) {
                                    handleSelectMention(mentionCandidates[mentionIndex]);
                                    return;
                                  }
                                }
                              }
                            }
                            if (e.key === 'Enter' && !e.shiftKey) {
                              e.preventDefault();
                              if (mentionQuery !== null) setMentionQuery(null);
                              handleSendMessage(e);
                            }
                          }}
                          onFocus={() => {
                            setIsInputFocused(true);
                            if (isMobileScreen && typeof window !== 'undefined') {
                              window.scrollTo(0, 0);
                              if (document.body) document.body.scrollTop = 0;
                              if (document.documentElement) document.documentElement.scrollTop = 0;
                            }
                            setTimeout(() => {
                              if (chatScrollRef.current) {
                                chatScrollRef.current.scrollTop = chatScrollRef.current.scrollHeight;
                              }
                              if (typeof window !== 'undefined') {
                                window.scrollTo(0, 0);
                              }
                            }, 150);
                          }}
                          onBlur={() => {
                            setIsInputFocused(false);
                            if (typeof window !== 'undefined') {
                              window.scrollTo(0, 0);
                            }
                          }}
                          onChange={handleInputChange}
                          className="phoenix-chat-textarea"
                        />

                        {/* 3. Paperclip / Attachment Menu Button (Right inside the capsule) */}
                        <div style={{ position: 'relative', display: 'flex', alignItems: 'center' }}>
                          <button
                            type="button"
                            className={`phoenix-pill-btn ${showDesktopAttachMenu ? 'is-active' : ''}`}
                            onClick={(e) => {
                              e.preventDefault();
                              setShowDesktopAttachMenu(!showDesktopAttachMenu);
                            }}
                            title="Attach Photos, Documents or Records"
                          >
                            <Paperclip size={19} />
                          </button>

                          {showDesktopAttachMenu && (
                            <>
                              <div
                                onClick={() => setShowDesktopAttachMenu(false)}
                                style={{ position: 'fixed', inset: 0, zIndex: 9998, background: 'transparent' }}
                              />
                              <div
                                className="phoenix-attach-menu"
                                style={{
                                  background: 'rgba(15, 23, 42, 0.96)',
                                  backdropFilter: 'blur(20px)',
                                  border: '1px solid rgba(148, 163, 184, 0.25)',
                                  borderRadius: '16px',
                                  boxShadow: '0 16px 40px rgba(2, 6, 23, 0.65)',
                                  zIndex: 9999,
                                  padding: '10px',
                                  maxHeight: '64vh',
                                  overflowY: 'auto',
                                  display: 'grid',
                                  gridTemplateColumns: 'repeat(2, minmax(0, 1fr))',
                                  gap: '6px',
                                  animation: 'fadeIn 0.15s ease'
                                }}
                              >
                                <button
                                  type="button"
                                  onClick={() => { setShowDesktopAttachMenu(false); setShowPollModal(true); }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                                    background: 'rgba(16, 185, 129, 0.08)', border: '1px solid rgba(16, 185, 129, 0.2)', borderRadius: '10px', textAlign: 'left',
                                    fontSize: '0.78rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(16, 185, 129, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <BarChart2 size={14} color="#34d399" />
                                  </div>
                                  <span>Create Poll</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => { setShowDesktopAttachMenu(false); handleOpenTaskModalFromChat(); }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                                    background: 'rgba(56, 189, 248, 0.08)', border: '1px solid rgba(56, 189, 248, 0.2)', borderRadius: '10px', textAlign: 'left',
                                    fontSize: '0.78rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(56, 189, 248, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <CheckSquare size={14} color="#38bdf8" />
                                  </div>
                                  <span>Create Task</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => { setShowDesktopAttachMenu(false); handleOpenShareModal('jobcard'); }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                                    background: 'rgba(168, 85, 247, 0.08)', border: '1px solid rgba(168, 85, 247, 0.2)', borderRadius: '10px', textAlign: 'left',
                                    fontSize: '0.78rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(168, 85, 247, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <Share2 size={14} color="#c084fc" />
                                  </div>
                                  <span>Share Record</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    openFileDialog('image/*');
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 10px',
                                    background: 'rgba(30, 41, 59, 0.6)', border: '1px solid rgba(148, 163, 184, 0.16)', borderRadius: '10px', textAlign: 'left',
                                    fontSize: '0.78rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 28, height: 28, borderRadius: '50%', background: 'rgba(37, 99, 235, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
                                    <ImageIcon size={14} color="#38bdf8" />
                                  </div>
                                  <span>Photos & Media</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    openFileDialog('.pdf,.doc,.docx,.xls,.xlsx,.csv,.txt,.zip');
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(139, 92, 246, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <FileText size={16} color="#a78bfa" />
                                  </div>
                                  <span>Document / PDF</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    setShowScheduleModal(true);
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(56, 189, 248, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Clock size={16} color="#38bdf8" />
                                  </div>
                                  <span>Schedule Message</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    setShowLocationModal(true);
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(34, 197, 94, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <MapPin size={16} color="#4ade80" />
                                  </div>
                                  <span>Share Location</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    setShowContactModal(true);
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(167, 139, 250, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <UserPlus size={16} color="#c4b5fd" />
                                  </div>
                                  <span>Share Contact Card</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    handleToggleVideoNoteRecording();
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(56, 189, 248, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Video size={16} color="#38bdf8" />
                                  </div>
                                  <span>{isRecordingVideoNote ? 'Stop & Send Video Note' : 'Record Video Note'}</span>
                                </button>

                                <div
                                  onClick={() => setViewOnceSend((v) => !v)}
                                  style={{
                                    display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '8px', padding: '9px 12px',
                                    background: viewOnceSend ? 'rgba(56, 189, 248, 0.16)' : 'transparent', borderRadius: '8px',
                                    fontSize: '0.84rem', color: viewOnceSend ? '#38bdf8' : '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
                                    <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(56, 189, 248, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                      <Eye size={16} color="#38bdf8" />
                                    </div>
                                    <span>View-Once</span>
                                  </div>
                                  <ToggleSwitch
                                    checked={Boolean(viewOnceSend)}
                                    onChange={(next) => setViewOnceSend(next)}
                                    size="sm"
                                    accent="sky"
                                    showLabel={false}
                                    ariaLabel="Toggle View-Once Media"
                                  />
                                </div>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    setShowEventModal(true);
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(245, 158, 11, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <Calendar size={16} color="#fbbf24" />
                                  </div>
                                  <span>Create Group Event</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    setShowCallLinkModal(true);
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, flexShrink: 0, borderRadius: '50%', background: 'rgba(34, 197, 94, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <PhoneCall size={16} color="#4ade80" />
                                  </div>
                                  <span>Shareable Call Link</span>
                                </button>

                                <button
                                  type="button"
                                  onClick={() => {
                                    setShowDesktopAttachMenu(false);
                                    setIsUrgent(!isUrgent);
                                  }}
                                  style={{
                                    display: 'flex', alignItems: 'center', gap: '10px', padding: '9px 12px',
                                    background: isUrgent ? 'rgba(239, 68, 68, 0.2)' : 'transparent', border: 'none', borderRadius: '8px', textAlign: 'left',
                                    fontSize: '0.84rem', color: isUrgent ? '#f87171' : '#f8fafc', cursor: 'pointer', fontWeight: 600
                                  }}
                                >
                                  <div style={{ width: 30, height: 30, borderRadius: '50%', background: 'rgba(239, 68, 68, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                    <AlertTriangle size={16} color="#f87171" />
                                  </div>
                                  <span>{isUrgent ? 'Disable Urgent Alert' : 'Mark as Urgent (SOS)'}</span>
                                </button>
                              </div>
                            </>
                          )}
                        </div>

                        {/* 3b. Direct Live Camera Button (Photo / Video + HD / View-Once / Markup) */}
                        <button
                          type="button"
                          className="phoenix-pill-btn"
                          title="Open In-Chat Camera (Photo / Video)"
                          onClick={() => setShowCameraModal(true)}
                        >
                          <Camera size={19} />
                        </button>

                        {/* 4. GIF Shortcut Button inside pill (desktop/tablet; mobile accesses GIF inside Emoji picker to keep Type a message wide) */}
                        {!isMobileScreen && (
                          <button
                            type="button"
                            className={`phoenix-pill-btn ${showEmojiPicker && mediaPickerTab === 'gif' ? 'is-active' : ''}`}
                            title="Send Animated GIF"
                            onClick={() => {
                              if (showEmojiPicker && mediaPickerTab === 'gif') {
                                setShowEmojiPicker(false);
                              } else {
                                setMediaPickerTab('gif');
                                setShowEmojiPicker(true);
                              }
                            }}
                          >
                            <Film size={19} />
                          </button>
                        )}

                        {/* 5. Quick Schedule Message Button (1-tap when typing) */}
                        {inputMessage.trim().length > 0 && (
                          <button
                            type="button"
                            className="phoenix-pill-btn"
                            title="Schedule this message for later"
                            onClick={() => setShowScheduleModal(true)}
                            style={{ color: '#38bdf8' }}
                          >
                            <Clock size={18} />
                          </button>
                        )}
                      </div>

                      {/* Right: WhatsApp Dynamic Action Button (Voice Note ➔ Send) */}
                      <div style={{ display: 'flex', alignItems: 'center', flexShrink: 0 }}>
                        {(!inputMessage.trim() && !attachedFile) ? (
                          <button
                            type="button"
                            className="phoenix-whatsapp-mic-btn"
                            onMouseDown={handlePushToTalkStart}
                            onMouseUp={handlePushToTalkEnd}
                            onTouchStart={handlePushToTalkStart}
                            onTouchEnd={handlePushToTalkEnd}
                            onClick={(e) => {
                              e.preventDefault();
                              if (!isRecordingAudio && !isPushToTalkRef.current) {
                                startAudioRecording();
                              }
                            }}
                            title="Record Voice Note (Click or hold)"
                          >
                            <Mic size={20} />
                          </button>
                        ) : (
                          <button
                            type="submit"
                            disabled={uploadingFile}
                            className="phoenix-whatsapp-send-btn"
                            title={uploadingFile ? "Uploading attachment..." : "Send Message"}
                            style={uploadingFile ? { opacity: 0.7, cursor: 'not-allowed' } : {}}
                            onMouseDown={() => {
                              if (mentionQuery !== null) setMentionQuery(null);
                            }}
                            onClick={() => {
                              if (mentionQuery !== null) setMentionQuery(null);
                            }}
                          >
                            {uploadingFile ? (
                              <RefreshCw size={16} className="spin-loader" color="#ffffff" />
                            ) : (
                              <Send size={18} style={{ marginLeft: '2px' }} />
                            )}
                          </button>
                        )}
                      </div>
                    </>
                  )}
                </form>
              </>
            ) : (
              <div style={{ flex: 1, display: 'flex', flexDirection: 'column', alignItems: 'center', justifyContent: 'center', color: 'var(--text-muted)', padding: '2rem', textAlign: 'center' }}>
                <div style={{ width: 54, height: 54, borderRadius: '50%', background: 'rgba(37,99,235,0.1)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#2563eb', marginBottom: '1rem' }}>
                  <User size={28} />
                </div>
                <h3 style={{ margin: '0 0 0.4rem', fontSize: '1rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  {rosterTab === 'direct' ? 'Personal 1-on-1 Messages' : 'Communication Stream'}
                </h3>
                <p style={{ margin: '0 0 1.2rem', fontSize: '0.8rem', color: 'var(--text-muted)', maxWidth: 360, lineHeight: 1.4 }}>
                  {rosterTab === 'direct'
                    ? "You don't have any active direct conversations selected yet. Click below to start a private chat with a staff member."
                    : 'Select a group from the left side panel to view messages.'}
                </p>
                {rosterTab === 'direct' && (
                  <button
                    onClick={handleOpenNewDmModal}
                    className="btn-primary"
                    style={{ fontSize: '0.82rem', padding: '0.5rem 1.2rem', gap: '0.4rem', borderRadius: '8px' }}
                  >
                    <Plus size={16} />
                    <span>+ Start Private Chat</span>
                  </button>
                )}
              </div>
            )}
          </div>
        </div>
      )}

      {/* ── CREATE GROUP & SELECT MEMBERS MODAL ── */}
      {showCreateGroupModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: 580, maxHeight: '90vh', borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out', boxShadow: '0 20px 40px rgba(0,0,0,0.3)' }}>

            {/* Modal Header */}
            <div style={{ padding: '1.1rem 1.4rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)', color: '#fff' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                <div style={{ width: 36, height: 36, borderRadius: '10px', background: 'rgba(255,255,255,0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#fff' }}>
                  <Users size={20} />
                </div>
                <div>
                  <h3 style={{ margin: 0, fontSize: '1.05rem', fontWeight: 800, letterSpacing: '-0.01em', color: '#fff' }}>
                    Create New Group & Assign Members
                  </h3>
                  <p style={{ margin: 0, fontSize: '0.72rem', color: '#94a3b8', fontWeight: 500 }}>
                    Enter group details and select staff members to include in this group
                  </p>
                </div>
              </div>

              <button
                onClick={() => setShowCreateGroupModal(false)}
                style={{ background: 'rgba(255,255,255,0.1)', border: 'none', color: '#fff', width: 28, height: 28, borderRadius: '50%', display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
              >
                <X size={16} />
              </button>
            </div>

            {/* Modal Form */}
            <form onSubmit={handleCreateGroupSubmit} style={{ padding: '1.2rem 1.4rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1rem' }}>

              {/* Group Name & Department */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.85rem' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                    Group Name *
                  </label>
                  <input
                    type="text"
                    placeholder="e.g. Stitching & Production Team"
                    value={newGroupName}
                    onChange={(e) => setNewGroupName(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.82rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-input)', color: 'var(--text-primary)', boxSizing: 'border-box' }}
                    required
                  />
                </div>

                <div>
                  <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                    Department Category
                  </label>
                  <select
                    value={newGroupDept}
                    onChange={(e) => setNewGroupDept(e.target.value)}
                    style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.82rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-input)', color: 'var(--text-primary)' }}
                  >
                    <option value="Production">Production</option>
                    <option value="Stitching">Stitching</option>
                    <option value="Billing">Billing</option>
                    <option value="Fabric">Fabric</option>
                    <option value="E-Commerce">E-Commerce</option>
                    <option value="Design">Design</option>
                    <option value="Inventory">Inventory</option>
                    <option value="Quality">Quality</option>
                    <option value="Finance">Finance</option>
                    <option value="General">General</option>
                  </select>
                </div>
              </div>

              {/* Group Description */}
              <div>
                <label style={{ display: 'block', fontSize: '0.76rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
                  Group Description (Optional)
                </label>
                <input
                  type="text"
                  placeholder="e.g. Group for garment production tracking and team coordination"
                  value={newGroupDesc}
                  onChange={(e) => setNewGroupDesc(e.target.value)}
                  style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.82rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-input)', color: 'var(--text-primary)', boxSizing: 'border-box' }}
                />
              </div>

              {/* Staff Member Selection Section */}
              <div style={{ background: 'var(--bg-main)', padding: '0.9rem', borderRadius: '10px', border: '1px solid var(--border-light)' }}>
                <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.6rem' }}>
                  <div>
                    <h4 style={{ margin: 0, fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '6px' }}>
                      <Users size={14} color="var(--primary)" />
                      <span>Select Group Members ({selectedMemberIds.length} / {allUsers.length})</span>
                    </h4>
                  </div>

                  <div style={{ display: 'flex', gap: '0.4rem' }}>
                    <button
                      type="button"
                      onClick={handleSelectAllMembers}
                      style={{ background: 'none', border: 'none', color: '#2563eb', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Select All
                    </button>
                    <span style={{ color: 'var(--text-muted)', fontSize: '0.7rem' }}>·</span>
                    <button
                      type="button"
                      onClick={handleDeselectAllMembers}
                      style={{ background: 'none', border: 'none', color: '#ef4444', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Deselect All
                    </button>
                  </div>
                </div>

                {/* Staff Search */}
                <div style={{ position: 'relative', marginBottom: '0.6rem' }}>
                  <Search size={13} style={{ position: 'absolute', left: '9px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                  <input
                    type="text"
                    placeholder="Filter staff by name or department..."
                    value={staffSearch}
                    onChange={(e) => setStaffSearch(e.target.value)}
                    style={{ width: '100%', paddingLeft: '28px', fontSize: '0.78rem', height: '32px', background: 'var(--bg-card)', border: '1px solid var(--border-light)', borderRadius: '6px', boxSizing: 'border-box' }}
                  />
                </div>

                {/* Staff Checkboxes List */}
                <div style={{ maxHeight: '220px', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.35rem' }}>
                  {loadingUsers ? (
                    <div style={{ textAlign: 'center', padding: '1rem', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
                      <RefreshCw size={16} className="spin-loader" />
                      <div>Loading staff list...</div>
                    </div>
                  ) : (
                    allUsers
                      .filter((u) => {
                        const term = staffSearch.toLowerCase().trim();
                        if (!term) return true;
                        return (
                          (u.name || '').toLowerCase().includes(term) ||
                          (u.username || '').toLowerCase().includes(term) ||
                          (u.email || '').toLowerCase().includes(term) ||
                          (u.department || '').toLowerCase().includes(term)
                        );
                      })
                      .map((u) => {
                        const isChecked = selectedMemberIds.includes(String(u._id));
                        return (
                          <div
                            key={u._id}
                            onClick={() => toggleMemberSelection(String(u._id))}
                            style={{
                              display: 'flex',
                              alignItems: 'center',
                              justifyContent: 'space-between',
                              padding: '0.45rem 0.65rem',
                              borderRadius: '6px',
                              background: isChecked ? 'rgba(37, 99, 235, 0.08)' : 'var(--bg-card)',
                              border: isChecked ? '1px solid #2563eb' : '1px solid var(--border-light)',
                              cursor: 'pointer',
                              transition: 'all 0.15s ease'
                            }}
                          >
                            <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                              <input
                                type="checkbox"
                                checked={isChecked}
                                onChange={() => { }}
                                style={{ cursor: 'pointer' }}
                              />
                              <div style={{ width: 26, height: 26, borderRadius: '50%', background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)', color: '#fff', fontSize: '0.72rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                                {(u.name || u.username || 'U').charAt(0).toUpperCase()}
                              </div>
                              <div>
                                <div style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>{u.name || u.username}</div>
                                <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{u.email}</div>
                              </div>
                            </div>

                            <span style={{ fontSize: '0.65rem', fontWeight: 700, color: 'var(--text-muted)', background: 'var(--bg-main)', padding: '1px 6px', borderRadius: '4px' }}>
                              {u.department || 'General'}
                            </span>
                          </div>
                        );
                      })
                  )}
                </div>
              </div>

              {/* Submit Buttons */}
              <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.6rem', marginTop: '0.4rem' }}>
                <button
                  type="button"
                  onClick={() => setShowCreateGroupModal(false)}
                  className="btn-secondary"
                  style={{ fontSize: '0.82rem', padding: '0.45rem 0.95rem', borderRadius: '8px' }}
                >
                  Cancel
                </button>
                <button
                  type="submit"
                  disabled={creatingGroup}
                  className="btn-primary"
                  style={{ fontSize: '0.82rem', padding: '0.45rem 1.2rem', borderRadius: '8px', background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)' }}
                >
                  {creatingGroup ? 'Creating Group...' : 'Create Group'}
                </button>
              </div>
            </form>

          </div>
        </div>
      )}

      {/* ── NEW PRIVATE DM MODAL ── */}
      {showNewDmModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: 460, borderRadius: '14px', overflow: 'hidden', animation: 'slideUp 0.2s ease-out' }}>
            <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <User size={18} color="var(--primary)" />
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Start 1-on-1 Private Chat
                </h3>
              </div>
              <button onClick={() => setShowNewDmModal(false)} className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', borderRadius: '6px' }}>
                Cancel
              </button>
            </div>

            <div style={{ padding: '0.75rem 1rem' }}>
              <div style={{ position: 'relative', marginBottom: '0.75rem' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder="Search staff by name, email, or department..."
                  value={userSearch}
                  onChange={(e) => setUserSearch(e.target.value)}
                  style={{ width: '100%', paddingLeft: '32px', fontSize: '0.82rem', height: '36px', background: 'var(--bg-input)', border: '1px solid var(--border-light)', borderRadius: '8px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ maxHeight: '50vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {loadingUsers ? (
                  <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                    <RefreshCw size={18} className="spin-loader" />
                    <div style={{ fontSize: '0.8rem', marginTop: '0.4rem' }}>Loading staff members...</div>
                  </div>
                ) : (
                  allUsers
                    .filter((u) => {
                      const myId = String(currentUser?._id || currentUser?.id || '');
                      const uId = String(u._id || u.id || '');
                      if (myId && uId === myId) return false;

                      const term = userSearch.toLowerCase().trim();
                      if (!term) return true;
                      return (
                        (u.name || '').toLowerCase().includes(term) ||
                        (u.email || '').toLowerCase().includes(term) ||
                        (u.department || '').toLowerCase().includes(term)
                      );
                    })
                    .map((u) => (
                      <div
                        key={u._id}
                        onClick={() => handleStartDirectChat(u)}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.6rem 0.85rem',
                          borderRadius: '8px',
                          background: 'var(--bg-card)',
                          border: '1px solid var(--border-light)',
                          cursor: 'pointer',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                          <div style={{ width: 32, height: 32, borderRadius: '50%', background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)', color: '#fff', fontSize: '0.85rem', fontWeight: 800, display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                            {(u.name || u.username || 'U').charAt(0).toUpperCase()}
                          </div>
                          <div>
                            <div style={{ fontSize: '0.85rem', fontWeight: 700, color: 'var(--text-primary)' }}>{u.name || u.username}</div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{u.email} · {u.department || 'General'}</div>
                          </div>
                        </div>
                        <span style={{ fontSize: '0.7rem', fontWeight: 800, color: '#2563eb', background: '#eff6ff', padding: '2px 8px', borderRadius: '6px' }}>
                          Chat →
                        </span>
                      </div>
                    ))
                )}
              </div>
            </div>
          </div>
        </div>
      )}

      {/* ── MEMBERS AUTHORITIES MODAL ── */}
      {showMembersModal && activeGroup && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.6)', backdropFilter: 'blur(4px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: 540, borderRadius: '14px', overflow: 'hidden', animation: 'slideUp 0.2s ease-out' }}>
            <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Users size={18} color="var(--primary)" />
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Members — {activeGroup.name}
                </h3>
              </div>

              <div style={{ display: 'flex', gap: '0.4rem' }}>
                {currentUser?.role === 'admin' && (
                  <button
                    onClick={() => setIsEditingMembers(!isEditingMembers)}
                    className="btn-secondary"
                    style={{ padding: '0.25rem 0.6rem', fontSize: '0.74rem', borderRadius: '6px', color: '#2563eb', borderColor: '#2563eb40' }}
                  >
                    {isEditingMembers ? 'View Members' : 'Edit Members'}
                  </button>
                )}
                <button onClick={() => setShowMembersModal(false)} className="btn-secondary" style={{ padding: '0.25rem 0.5rem', fontSize: '0.74rem', borderRadius: '6px' }}>
                  Close
                </button>
              </div>
            </div>

            <div style={{ padding: '1rem', maxHeight: '60vh', overflowY: 'auto' }}>
              {loadingMembers ? (
                <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                  <RefreshCw size={18} className="spin-loader" />
                  <div style={{ fontSize: '0.8rem', marginTop: '0.4rem' }}>Loading group members...</div>
                </div>
              ) : isEditingMembers ? (
                <div>
                  <div style={{ fontSize: '0.75rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '0.6rem' }}>
                    Select / Unselect staff members to update group membership ({editMemberIds.length} selected):
                  </div>
                  <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', maxHeight: '240px', overflowY: 'auto' }}>
                    {allUsers.map((u) => {
                      const isChecked = editMemberIds.includes(String(u._id));
                      return (
                        <div
                          key={u._id}
                          onClick={() => toggleEditMember(String(u._id))}
                          style={{
                            display: 'flex',
                            alignItems: 'center',
                            justifyContent: 'space-between',
                            padding: '0.45rem 0.65rem',
                            borderRadius: '6px',
                            background: isChecked ? 'rgba(37, 99, 235, 0.08)' : 'var(--bg-main)',
                            border: isChecked ? '1px solid #2563eb' : '1px solid var(--border-light)',
                            cursor: 'pointer'
                          }}
                        >
                          <div style={{ display: 'flex', alignItems: 'center', gap: '0.6rem' }}>
                            <input type="checkbox" checked={isChecked} onChange={() => { }} style={{ cursor: 'pointer' }} />
                            <span
                              style={{
                                width: 7,
                                height: 7,
                                borderRadius: '50%',
                                background: onlineUserIds.has(String(u._id)) ? '#22c55e' : '#94a3b8',
                                display: 'inline-block',
                                flexShrink: 0
                              }}
                              title={onlineUserIds.has(String(u._id)) ? 'Online' : 'Offline'}
                            />
                            <div style={{ fontSize: '0.8rem', fontWeight: 700 }}>{u.name || u.username}</div>
                          </div>
                          <span style={{ fontSize: '0.68rem', color: 'var(--text-muted)' }}>{u.email}</span>
                        </div>
                      );
                    })}
                  </div>
                  <button
                    onClick={handleSaveMembers}
                    className="btn-primary"
                    style={{ marginTop: '0.8rem', width: '100%', padding: '0.5rem', fontSize: '0.8rem', borderRadius: '6px' }}
                  >
                    Save Group Members
                  </button>
                </div>
              ) : groupMembers.length === 0 ? (
                <div style={{ textAlign: 'center', color: 'var(--text-muted)', fontSize: '0.8rem', padding: '1rem' }}>
                  No members assigned yet. Click "Edit Members" to add staff members to this group.
                </div>
              ) : (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.5rem' }}>
                  {groupMembers.map((m) => {
                    const mId = String(m._id || m.id || m);
                    const isOnline = onlineUserIds.has(mId);
                    return (
                      <div
                        key={mId}
                        style={{
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'space-between',
                          padding: '0.5rem 0.75rem',
                          borderRadius: '8px',
                          background: 'var(--bg-main)',
                          border: '1px solid var(--border-light)'
                        }}
                      >
                        <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
                          <span
                            style={{
                              width: 8,
                              height: 8,
                              borderRadius: '50%',
                              background: isOnline ? '#22c55e' : '#94a3b8',
                              display: 'inline-block',
                              flexShrink: 0,
                              boxShadow: isOnline ? '0 0 0 2px rgba(34, 197, 94, 0.25)' : 'none'
                            }}
                            title={isOnline ? 'Online now' : 'Offline'}
                          />
                          <div>
                            <div style={{ fontSize: '0.82rem', fontWeight: 700, color: 'var(--text-primary)', display: 'flex', alignItems: 'center', gap: '5px' }}>
                              <span>{m.name || m.username || 'Staff'}</span>
                              <span style={{ fontSize: '0.66rem', fontWeight: 600, color: isOnline ? '#16a34a' : '#94a3b8' }}>
                                • {isOnline ? 'Online' : 'Offline'}
                              </span>
                            </div>
                            <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>{m.email}</div>
                          </div>
                        </div>
                        <span
                          style={{
                            fontSize: '0.65rem',
                            fontWeight: 800,
                            textTransform: 'uppercase',
                            padding: '2px 8px',
                            borderRadius: '10px',
                            background: m.role === 'admin' ? 'rgba(37,99,235,0.12)' : 'rgba(100,116,139,0.12)',
                            color: m.role === 'admin' ? 'var(--primary)' : 'var(--text-muted)'
                          }}
                        >
                          {m.role || 'user'}
                        </span>
                      </div>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      )}

      {/* ── WHATSAPP-STYLE UNIVERSAL ATTACHMENT VIEWER ── */}
      {attachmentViewer && (() => {
        const fileUrl = attachmentViewer.url;
        let fileName = attachmentViewer.fileName || '';
        if (!fileName || fileName.toLowerCase() === 'blob' || fileName.startsWith('blob:') || fileName.toLowerCase() === 'image' || fileName === 'Attachment') {
          const fromUrl = typeof fileUrl === 'string' ? decodeURIComponent(fileUrl.split('/').pop().split('?')[0]) : '';
          fileName = fromUrl || 'Attachment';
        }
        const lowerName = fileName.toLowerCase();
        const isImg = attachmentViewer.fileType === 'image' || /\.(jpg|jpeg|png|webp|gif|svg|bmp)$/i.test(lowerName);
        const isPdf = attachmentViewer.fileType === 'pdf' || lowerName.endsWith('.pdf');
        const isCsv = /\.(csv|tsv)$/i.test(lowerName) || attachmentViewer.fileType === 'csv';
        const isText = /\.(txt|log|json|md|xml|yml|yaml|ini|env)$/i.test(lowerName) || attachmentViewer.fileType === 'text';
        const isSpreadsheet = attachmentViewer.fileType === 'spreadsheet' || /\.(xls|xlsx)$/i.test(lowerName);
        const isDoc = /\.(doc|docx|rtf)$/i.test(lowerName);

        const vBtnStyle = {
          background: 'rgba(255, 255, 255, 0.12)',
          color: '#ffffff',
          border: 'none',
          borderRadius: '6px',
          height: '34px',
          minWidth: '34px',
          padding: '0 8px',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          cursor: 'pointer',
          textDecoration: 'none',
          transition: 'background 0.15s ease'
        };

        return (
          <div
            tabIndex={-1}
            onKeyDown={(e) => {
              if (e.key === 'Escape') setAttachmentViewer(null);
            }}
            style={{
              position: 'fixed',
              inset: 0,
              zIndex: 999999,
              background: 'rgba(11, 15, 25, 0.96)',
              backdropFilter: 'blur(10px)',
              display: 'flex',
              flexDirection: 'column',
              outline: 'none',
              userSelect: 'none'
            }}
          >
            {/* Top Toolbar */}
            <div
              style={{
                height: '60px',
                padding: '0 1rem',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'space-between',
                borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
                background: 'rgba(17, 24, 39, 0.88)',
                color: '#ffffff',
                flexShrink: 0
              }}
            >
              {/* Left: Back/Close & Metadata */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '12px', minWidth: 0 }}>
                <button
                  type="button"
                  onClick={() => setAttachmentViewer(null)}
                  style={{
                    background: 'rgba(255, 255, 255, 0.12)',
                    border: 'none',
                    borderRadius: '50%',
                    width: 36,
                    height: 36,
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#ffffff',
                    cursor: 'pointer'
                  }}
                  title="Close (Esc)"
                >
                  <ArrowLeft size={18} />
                </button>
                <div style={{ minWidth: 0 }}>
                  <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                    <span
                      style={{
                        fontWeight: 700,
                        fontSize: '0.92rem',
                        overflow: 'hidden',
                        textOverflow: 'ellipsis',
                        whiteSpace: 'nowrap',
                        maxWidth: '45vw'
                      }}
                      title={fileName}
                    >
                      {fileName}
                    </span>
                    {attachmentViewer.fileSize ? (
                      <span style={{ fontSize: '0.68rem', padding: '1px 6px', borderRadius: '4px', background: 'rgba(255, 255, 255, 0.15)', opacity: 0.85 }}>
                        {formatFileSize(attachmentViewer.fileSize)}
                      </span>
                    ) : null}
                  </div>
                  {attachmentViewer.senderName && (
                    <div style={{ fontSize: '0.72rem', color: '#94a3b8', marginTop: '1px' }}>
                      {attachmentViewer.senderName}{attachmentViewer.createdAt ? ` • ${formatTime(attachmentViewer.createdAt)}` : ''}
                    </div>
                  )}
                </div>
              </div>

              {/* Right: Controls */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
                {isImg && (
                  <>
                    <button
                      type="button"
                      onClick={() => setViewerZoom((prev) => Math.max(0.4, Number((prev - 0.25).toFixed(2))))}
                      style={vBtnStyle}
                      title="Zoom Out (-)"
                    >
                      <ZoomOut size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewerZoom(1)}
                      style={{ ...vBtnStyle, fontSize: '0.72rem', fontWeight: 700, minWidth: '46px' }}
                      title="Reset Zoom (100%)"
                    >
                      {Math.round(viewerZoom * 100)}%
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewerZoom((prev) => Math.min(4, Number((prev + 0.25).toFixed(2))))}
                      style={vBtnStyle}
                      title="Zoom In (+)"
                    >
                      <ZoomIn size={16} />
                    </button>
                    <button
                      type="button"
                      onClick={() => setViewerRotation((prev) => (prev + 90) % 360)}
                      style={vBtnStyle}
                      title="Rotate 90°"
                    >
                      <RotateCw size={16} />
                    </button>
                  </>
                )}

                <a
                  href={fileUrl}
                  target="_blank"
                  rel="noopener noreferrer"
                  style={vBtnStyle}
                  title="Open in new window"
                >
                  <ExternalLink size={16} />
                </a>

                <button
                  type="button"
                  onClick={() => handleDownloadAttachment(fileUrl, fileName)}
                  style={{
                    background: '#2563eb',
                    color: '#ffffff',
                    border: 'none',
                    padding: '6px 14px',
                    borderRadius: '6px',
                    fontSize: '0.8rem',
                    fontWeight: 700,
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: '6px',
                    cursor: 'pointer',
                    transition: 'background 0.15s ease'
                  }}
                  title="Download file"
                >
                  <Download size={15} />
                  <span>Download</span>
                </button>

                <button
                  type="button"
                  onClick={() => setAttachmentViewer(null)}
                  style={{ ...vBtnStyle, marginLeft: '4px' }}
                  title="Close viewer"
                >
                  <X size={18} />
                </button>
              </div>
            </div>

            {/* Viewer Body */}
            <div
              style={{
                flex: 1,
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                padding: isPdf || isSpreadsheet || isDoc ? '0.75rem 1rem 1rem' : '1rem',
                overflow: 'hidden',
                position: 'relative'
              }}
              onClick={(e) => {
                if (e.target === e.currentTarget && isImg) setAttachmentViewer(null);
              }}
            >
              {isImg ? (
                <div
                  style={{
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    width: '100%',
                    height: '100%',
                    overflow: viewerZoom > 1 ? 'auto' : 'hidden'
                  }}
                >
                  <img
                    src={fileUrl}
                    alt={fileName}
                    style={{
                      maxWidth: viewerZoom === 1 ? '92vw' : 'none',
                      maxHeight: viewerZoom === 1 ? '82vh' : 'none',
                      transform: `scale(${viewerZoom}) rotate(${viewerRotation}deg)`,
                      transformOrigin: 'center center',
                      transition: 'transform 0.15s ease-out',
                      borderRadius: '6px',
                      boxShadow: '0 10px 40px rgba(0,0,0,0.7)',
                      objectFit: 'contain'
                    }}
                  />
                </div>
              ) : isPdf ? (
                <div style={{ width: '100%', height: '100%', maxWidth: '1100px', borderRadius: '8px', overflow: 'hidden', background: '#525659', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
                  <PdfViewer
                    fileUrl={fileUrl}
                    fileName={fileName}
                    onDownload={() => handleDownloadAttachment(fileUrl, fileName)}
                  />
                </div>
              ) : isText ? (
                <div style={{ width: '100%', height: '100%', maxWidth: '1100px', borderRadius: '8px', overflow: 'hidden', background: '#0f172a', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
                  <TextFileViewer fileUrl={fileUrl} fileName={fileName} />
                </div>
              ) : isCsv ? (
                <div style={{ width: '100%', height: '100%', maxWidth: '1100px', borderRadius: '8px', overflow: 'hidden', background: '#ffffff', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
                  <CsvDataViewer fileUrl={fileUrl} fileName={fileName} />
                </div>
              ) : (
                <div style={{ width: '100%', height: '100%', maxWidth: '1100px', borderRadius: '8px', overflow: 'hidden', background: '#ffffff', boxShadow: '0 8px 32px rgba(0,0,0,0.5)' }}>
                  <iframe
                    src={`https://docs.google.com/viewer?url=${encodeURIComponent(fileUrl)}&embedded=true`}
                    title={fileName}
                    style={{ width: '100%', height: '100%', border: 'none' }}
                  />
                </div>
              )}
            </div>
          </div>
        );
      })()}

      {/* ── JOB CARD PDF VIEW MODAL ── */}
      {pdfPreviewCard && (
        <React.Suspense fallback={null}>
          <JobCardPdfModal
            card={pdfPreviewCard}
            loading={pdfPreviewLoading}
            error={pdfPreviewError}
            onClose={() => setPdfPreviewCard(null)}
            onNavigateToJobCards={onNavigateTab ? () => {
              setPdfPreviewCard(null);
              onNavigateTab('jobcards');
            } : null}
          />
        </React.Suspense>
      )}

      {/* ── QUICK SHARE RECORD CARDS MODAL ── */}
      {showShareModal && (
        <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
          <div className="glass-panel" style={{ width: '100%', maxWidth: 540, borderRadius: '14px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out' }}>
            <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th)' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <Share2 size={18} color="#8b5cf6" />
                <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
                  Quick Share Record to Chat Stream
                </h3>
              </div>
              <button onClick={() => setShowShareModal(false)} className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', borderRadius: '6px' }}>
                Cancel
              </button>
            </div>

            {/* Category Switcher Pills */}
            <div style={{ padding: '0.6rem 1rem', borderBottom: '1px solid var(--border-light)', display: 'flex', gap: '0.4rem', background: 'var(--bg-main)' }}>
              {[
                { id: 'jobcard', label: '📋 Job Cards' },
                { id: 'design', label: '🎨 Designs' },
                { id: 'invoice', label: '🧾 Invoices' },
                { id: 'complaint', label: '⚠️ Complaints' },
              ].map((tab) => (
                <button
                  key={tab.id}
                  onClick={() => {
                    setShareRecordCategory(tab.id);
                    fetchShareRecordItems(tab.id);
                  }}
                  style={{
                    flex: 1,
                    padding: '0.35rem 0.5rem',
                    fontSize: '0.75rem',
                    fontWeight: 800,
                    borderRadius: '6px',
                    border: shareRecordCategory === tab.id ? '1px solid #8b5cf6' : '1px solid var(--border-light)',
                    background: shareRecordCategory === tab.id ? '#8b5cf6' : 'var(--bg-card)',
                    color: shareRecordCategory === tab.id ? '#ffffff' : 'var(--text-primary)',
                    cursor: 'pointer',
                    transition: 'all 0.15s ease'
                  }}
                >
                  {tab.label}
                </button>
              ))}
            </div>

            {/* 🏢 COMPANY SELECTION & 🚀 DIRECT SEND DESTINATION SELECTOR */}
            <div style={{
              padding: '0.65rem 1rem',
              background: 'rgba(139, 92, 246, 0.05)',
              borderBottom: '1px solid var(--border-light)',
              display: 'grid',
              gridTemplateColumns: isMobileScreen ? '1fr' : '1fr 1fr',
              gap: '0.65rem'
            }}>
              {/* Company Filter Dropdown */}
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: 'var(--text-secondary)', marginBottom: '3px' }}>
                  🏢 Select Company:
                </label>
                <select
                  value={shareRecordCompany}
                  onChange={(e) => handleCompanyChangeInShareModal(e.target.value)}
                  style={{
                    width: '100%',
                    height: '32px',
                    padding: '0 0.5rem',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    background: 'var(--bg-card)',
                    border: '1px solid var(--border-light)',
                    color: 'var(--text-primary)',
                    cursor: 'pointer'
                  }}
                >
                  <option value="">🏢 All Companies &amp; Depts</option>
                  <option value="Elite Digital Print">🖨️ Elite Digital Print (EDP)</option>
                  <option value="Elite Online">🛍️ Elite Online (EON)</option>
                  <option value="Elite Edition">🏢 Elite Edition (EE)</option>
                  <option value="Elite Fabtex">🧵 Elite Fabtex (EF)</option>
                  <option value="Elite Stitching">✂️ Elite Stitching (ES)</option>
                </select>
              </div>

              {/* Direct Send Target Channel Dropdown */}
              <div>
                <label style={{ display: 'block', fontSize: '0.72rem', fontWeight: 800, color: '#8b5cf6', marginBottom: '3px' }}>
                  🚀 Send Directly To:
                </label>
                <select
                  value={shareTargetRoomId}
                  onChange={(e) => setShareTargetRoomId(e.target.value)}
                  style={{
                    width: '100%',
                    height: '32px',
                    padding: '0 0.5rem',
                    fontSize: '0.76rem',
                    fontWeight: 700,
                    borderRadius: '6px',
                    background: 'var(--bg-card)',
                    border: '1.5px solid #8b5cf6',
                    color: 'var(--text-primary)',
                    cursor: 'pointer'
                  }}
                >
                  <option value={activeGroup?._id || ''}>📍 Current Chat ({activeGroup?.name || 'Active Room'})</option>
                  <optgroup label="🏢 Company Channels &amp; Groups">
                    {groups.filter((g) => g.type !== 'direct').map((g) => (
                      <option key={g._id} value={g._id}>
                        {g.name}
                      </option>
                    ))}
                  </optgroup>
                  {groups.some((g) => g.type === 'direct') && (
                    <optgroup label="💬 Direct Messages">
                      {groups.filter((g) => g.type === 'direct').map((g) => (
                        <option key={g._id} value={g._id}>
                          👤 {g.name}
                        </option>
                      ))}
                    </optgroup>
                  )}
                </select>
              </div>
            </div>

            <div style={{ padding: '0.75rem 1rem' }}>
              <div style={{ position: 'relative', marginBottom: '0.65rem' }}>
                <Search size={14} style={{ position: 'absolute', left: '10px', top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
                <input
                  type="text"
                  placeholder={`Search ${shareRecordCompany ? shareRecordCompany + ' ' : ''}${shareRecordCategory} records...`}
                  value={shareRecordSearch}
                  onChange={(e) => setShareRecordSearch(e.target.value)}
                  style={{ width: '100%', paddingLeft: '32px', fontSize: '0.8rem', height: '34px', background: 'var(--bg-input)', border: '1px solid var(--border-light)', borderRadius: '6px', boxSizing: 'border-box' }}
                />
              </div>

              <div style={{ maxHeight: '42vh', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
                {loadingShareItems ? (
                  <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)' }}>
                    <RefreshCw size={18} className="spin-loader" />
                    <div style={{ fontSize: '0.78rem', marginTop: '0.4rem' }}>Loading records...</div>
                  </div >
                ) : shareRecordItems.length === 0 ? (
    <div style={{ textAlign: 'center', padding: '1.5rem', color: 'var(--text-muted)', fontSize: '0.78rem' }}>
      No records found for {shareRecordCategory}{shareRecordCompany ? ` (${shareRecordCompany})` : ''}{shareRecordSearch ? ` matching "${shareRecordSearch}"` : ''}.
    </div>
  ) : (
    shareRecordItems.map((item) => (
      <div
        key={item._id}
        onClick={() => handleShareRecordToChat(item)}
        style={{
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          padding: '0.55rem 0.8rem',
          borderRadius: '8px',
          background: 'var(--bg-card)',
          border: '1px solid var(--border-light)',
          cursor: 'pointer',
          transition: 'all 0.15s ease'
        }}
      >
        <div style={{ flex: 1, minWidth: 0, paddingRight: '0.5rem' }}>
          <div style={{ fontSize: '0.82rem', fontWeight: 800, color: 'var(--text-primary)', whiteSpace: 'nowrap', overflow: 'hidden', textOverflow: 'ellipsis' }}>
            {shareRecordCategory === 'jobcard' && `Job Card #${item.jobNo} — ${item.party || 'Client'}`}
            {shareRecordCategory === 'design' && `Design: ${item.designName || item.designNo}`}
            {shareRecordCategory === 'invoice' && `Invoice #${item.invoiceNo} — ₹${item.totalAmount || 0}`}
            {shareRecordCategory === 'complaint' && `Complaint #${item.complaintNo || 'Ref'} — ${item.departmentName || 'General'}`}
          </div>
          <div style={{ fontSize: '0.7rem', color: 'var(--text-muted)', marginTop: '2px' }}>
            {shareRecordCategory === 'jobcard' && `Design: ${item.designName || item.designNo || 'N/A'} · Fabric: ${item.fabric || 'N/A'} · Stage: ${item.productionStage || 'Order Received'}${item.totalMtr ? ' · ' + item.totalMtr + 'm' : ''}`}
            {shareRecordCategory === 'design' && `Category: ${item.category || 'General'} · Fabric: ${item.fabricName || 'N/A'}`}
            {shareRecordCategory === 'invoice' && `Party: ${item.customer?.name || item.partyName || 'Client'} · Date: ${item.invoiceDate || item.date || 'Recent'}`}
            {shareRecordCategory === 'complaint' && `Status: ${item.status || 'Pending'} · Issue: ${item.issueType || item.category || 'General'}`}
          </div>
        </div>

        <button
          type="button"
          className="btn-primary"
          style={{ padding: '0.3rem 0.65rem', fontSize: '0.72rem', borderRadius: '6px', background: 'linear-gradient(135deg, #a855f7 0%, #7c3aed 100%)', flexShrink: 0 }}
        >
          {shareTargetRoomId && activeGroup && String(shareTargetRoomId) !== String(activeGroup._id) ? 'Send Direct →' : 'Share Card →'}
        </button>
      </div>
    ))
  )
}
              </div >
            </div >
          </div >
        </div >
      )}

{/* ── SHARED MEDIA & DOCUMENT GALLERY MODAL ── */ }
{
  showGalleryModal && activeGroup && (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: 720, maxHeight: '85vh', borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out' }}>
        <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Folder size={18} color="#2563eb" />
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Shared Media & Documents — {activeGroup.name}
            </h3>
          </div>
          <button onClick={() => setShowGalleryModal(false)} className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', borderRadius: '6px' }}>
            Close
          </button>
        </div>

        {/* Gallery Tabs */}
        <div style={{ padding: '0.5rem 1rem', borderBottom: '1px solid var(--border-light)', display: 'flex', gap: '0.4rem', background: 'var(--bg-main)', flexWrap: 'wrap' }}>
          {[
            { id: 'all', label: 'All Shared Files' },
            { id: 'starred', label: '⭐ Starred' },
            { id: 'image', label: '🖼️ Images' },
            { id: 'document', label: '📄 Documents / PDFs' },
            { id: 'links', label: '🔗 Links' },
            { id: 'audio', label: '🎙️ Voice Notes' },
          ].map((tab) => (
            <button
              key={tab.id}
              onClick={() => setGalleryTab(tab.id)}
              style={{
                padding: '0.35rem 0.65rem',
                fontSize: '0.75rem',
                fontWeight: 800,
                borderRadius: '6px',
                border: galleryTab === tab.id ? '1px solid #2563eb' : '1px solid var(--border-light)',
                background: galleryTab === tab.id ? '#2563eb' : 'var(--bg-card)',
                color: galleryTab === tab.id ? '#ffffff' : 'var(--text-primary)',
                cursor: 'pointer'
              }}
            >
              {tab.label}
            </button>
          ))}
        </div>

        {/* Gallery Grid */}
        <div style={{ padding: '1rem', overflowY: 'auto', flex: 1 }}>
          {(() => {
            const myUidStr = String(currentUser?._id || currentUser?.id || '');
            if (galleryTab === 'starred') {
              const starredMsgs = messages.filter((m) =>
                !m.isDeleted && (
                  m.isStarred ||
                  (Array.isArray(m.starredBy) && m.starredBy.some((id) => String(id?._id || id) === myUidStr))
                )
              );
              if (starredMsgs.length === 0) {
                return (
                  <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    <Star size={36} style={{ marginBottom: '0.5rem', opacity: 0.4, color: '#fbbf24' }} />
                    <div>No starred messages in this room yet.</div>
                  </div>
                );
              }
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {starredMsgs.map((m) => (
                    <div key={m._id} style={{ padding: '0.75rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border-light)', background: 'var(--bg-card)', display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', gap: '0.75rem' }}>
                      <div style={{ minWidth: 0, flex: 1 }}>
                        <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#fbbf24', marginBottom: '3px', display: 'flex', alignItems: 'center', gap: '5px' }}>
                          <Star size={11} fill="#fbbf24" color="#fbbf24" />
                          <span>{m.senderId?.name || 'Staff'} · {formatDateLabel(m.createdAt)}</span>
                        </div>
                        <div style={{ fontSize: '0.82rem', color: 'var(--text-primary)', whiteSpace: 'pre-wrap', wordBreak: 'break-word' }}>
                          {(m.isEncrypted && decryptedMap[m._id]) ? decryptedMap[m._id] : (m.content || (m.attachment?.fileName ? `📎 ${m.attachment.fileName}` : 'Starred Message'))}
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          setShowGalleryModal(false);
                          const el = document.getElementById(`msg-${m._id}`);
                          if (el) el.scrollIntoView({ behavior: 'smooth', block: 'center' });
                        }}
                        style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid rgba(56,189,248,0.4)', background: 'rgba(56,189,248,0.12)', color: '#38bdf8', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                      >
                        Jump
                      </button>
                    </div>
                  ))}
                </div>
              );
            }

            if (galleryTab === 'links') {
              const urlRegex = /https?:\/\/[^\s<>"']+/gi;
              const linkMsgs = messages.filter((m) => {
                if (m.isDeleted) return false;
                const txt = (m.isEncrypted && decryptedMap[m._id]) ? decryptedMap[m._id] : (m.content || '');
                return urlRegex.test(txt);
              });
              if (linkMsgs.length === 0) {
                return (
                  <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                    <Globe size={36} style={{ marginBottom: '0.5rem', opacity: 0.4 }} />
                    <div>No shared links found in this room.</div>
                  </div>
                );
              }
              return (
                <div style={{ display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
                  {linkMsgs.map((m) => {
                    const txt = (m.isEncrypted && decryptedMap[m._id]) ? decryptedMap[m._id] : (m.content || '');
                    const urls = txt.match(/https?:\/\/[^\s<>"']+/gi) || [];
                    return (
                      <div key={m._id} style={{ padding: '0.75rem 0.9rem', borderRadius: '10px', border: '1px solid var(--border-light)', background: 'var(--bg-card)', display: 'flex', flexDirection: 'column', gap: '4px' }}>
                        <div style={{ fontSize: '0.68rem', color: 'var(--text-muted)', fontWeight: 700 }}>
                          {m.senderId?.name || 'Staff'} · {formatDateLabel(m.createdAt)}
                        </div>
                        {urls.map((u, idx) => (
                          <a key={idx} href={u} target="_blank" rel="noopener noreferrer" style={{ fontSize: '0.8rem', color: '#38bdf8', fontWeight: 700, wordBreak: 'break-all', textDecoration: 'underline' }}>
                            {u}
                          </a>
                        ))}
                      </div>
                    );
                  })}
                </div>
              );
            }

            const attachedMsgs = messages.filter((m) => {
              if (!m.attachment || !m.attachment.fileUrl) return false;
              if (galleryTab === 'all') return true;
              if (galleryTab === 'image') return m.attachment.fileType === 'image';
              if (galleryTab === 'document') return m.attachment.fileType === 'document' || m.attachment.fileType === 'pdf';
              if (galleryTab === 'audio') return m.type === 'audio-voice' || m.attachment.fileType === 'audio';
              return true;
            });

            if (attachedMsgs.length === 0) {
              return (
                <div style={{ textAlign: 'center', padding: '3rem', color: 'var(--text-muted)', fontSize: '0.85rem' }}>
                  <Folder size={36} style={{ marginBottom: '0.5rem', opacity: 0.4 }} />
                  <div>No files or media found for category "{galleryTab}".</div>
                </div>
              );
            }

            return (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(180px, 1fr))', gap: '0.75rem' }}>
                {attachedMsgs.map((m) => {
                  const att = m.attachment;
                  const isImg = att.fileType === 'image';
                  const isAudio = m.type === 'audio-voice' || att.fileType === 'audio';

                  const rawName = att.fileName || att.originalName || '';
                  const fromUrl = (typeof att.fileUrl === 'string' ? decodeURIComponent(att.fileUrl.split('/').pop().split('?')[0]) : '');
                  let cleanFileName = rawName;
                  if (!cleanFileName || cleanFileName.toLowerCase() === 'blob' || cleanFileName.toLowerCase() === 'blob.blob' || cleanFileName.startsWith('blob:') || cleanFileName.toLowerCase() === 'image') {
                    cleanFileName = (fromUrl && !fromUrl.startsWith('blob')) ? fromUrl : (isImg ? 'Photo' : isAudio ? 'Voice Note' : 'Attachment');
                  }

                  return (
                    <div
                      key={m._id}
                      style={{
                        borderRadius: '10px',
                        border: '1px solid var(--border-light)',
                        background: 'var(--bg-card)',
                        overflow: 'hidden',
                        display: 'flex',
                        flexDirection: 'column'
                      }}
                    >
                      {isImg ? (
                        <img
                          src={att.fileUrl}
                          alt={cleanFileName}
                          onClick={() => {
                            setViewerZoom(1);
                            setViewerRotation(0);
                            setAttachmentViewer({
                              url: att.fileUrl,
                              fileName: cleanFileName,
                              fileType: 'image',
                              fileSize: att.fileSize,
                              senderName: m.senderId?.name || 'Staff',
                              createdAt: m.createdAt
                            });
                          }}
                          style={{ width: '100%', height: '110px', objectFit: 'cover', cursor: 'zoom-in' }}
                        />
                      ) : (
                        <div
                          onClick={() => {
                            if (isAudio) return;
                            const isPdf = att.fileType === 'pdf' || cleanFileName.toLowerCase().endsWith('.pdf');
                            const isSheet = ['xlsx', 'xls', 'csv'].some((ext) => cleanFileName.toLowerCase().endsWith(ext));
                            setViewerZoom(1);
                            setViewerRotation(0);
                            setAttachmentViewer({
                              url: att.fileUrl,
                              fileName: cleanFileName,
                              fileType: isPdf ? 'pdf' : isSheet ? 'spreadsheet' : 'document',
                              fileSize: att.fileSize,
                              senderName: m.senderId?.name || 'Staff',
                              createdAt: m.createdAt
                            });
                          }}
                          style={{
                            height: '110px',
                            background: isAudio ? '#eff6ff' : '#f8fafc',
                            display: 'flex',
                            flexDirection: 'column',
                            alignItems: 'center',
                            justifyContent: 'center',
                            padding: '0.5rem',
                            cursor: isAudio ? 'default' : 'pointer'
                          }}
                        >
                          {isAudio ? <Volume2 size={28} color="#2563eb" /> : <FileText size={28} color="#64748b" />}
                          <span style={{ fontSize: '0.68rem', fontWeight: 800, color: 'var(--text-primary)', marginTop: '4px', textAlign: 'center', wordBreak: 'break-all' }}>
                            {cleanFileName}
                          </span>
                        </div>
                      )}

                      <div style={{ padding: '0.5rem 0.65rem', flex: 1, display: 'flex', flexDirection: 'column', justifyContent: 'space-between' }}>
                        <div>
                          <div style={{ fontSize: '0.72rem', fontWeight: 700, color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={cleanFileName}>
                            {cleanFileName}
                          </div>
                          <div style={{ fontSize: '0.65rem', color: 'var(--text-muted)', marginTop: '2px' }}>
                            Shared by: {m.senderId?.name || 'Staff'} · {formatDateLabel(m.createdAt)}
                          </div>
                        </div>

                        <div style={{ marginTop: '0.4rem', display: 'flex', gap: '0.4rem' }}>
                          {!isAudio && (
                            <button
                              type="button"
                              onClick={() => {
                                const isPdf = att.fileType === 'pdf' || cleanFileName.toLowerCase().endsWith('.pdf');
                                const isSheet = ['xlsx', 'xls', 'csv'].some((ext) => cleanFileName.toLowerCase().endsWith(ext));
                                setViewerZoom(1);
                                setViewerRotation(0);
                                setAttachmentViewer({
                                  url: att.fileUrl,
                                  fileName: cleanFileName,
                                  fileType: isImg ? 'image' : isPdf ? 'pdf' : isSheet ? 'spreadsheet' : 'document',
                                  fileSize: att.fileSize,
                                  senderName: m.senderId?.name || 'Staff',
                                  createdAt: m.createdAt
                                });
                              }}
                              style={{
                                flex: 1,
                                padding: '0.25rem',
                                fontSize: '0.68rem',
                                fontWeight: 600,
                                textAlign: 'center',
                                borderRadius: '4px',
                                background: 'var(--bg-secondary, #f1f5f9)',
                                color: 'var(--text-primary, #334155)',
                                border: '1px solid var(--border-light, #cbd5e1)',
                                cursor: 'pointer'
                              }}
                            >
                              Open
                            </button>
                          )}
                          <a
                            href={att.fileUrl}
                            download={cleanFileName}
                            className="btn-primary"
                            style={{ flex: 1, padding: '0.25rem', fontSize: '0.68rem', textAlign: 'center', textDecoration: 'none', borderRadius: '4px', display: 'flex', alignItems: 'center', justifyContent: 'center' }}
                          >
                            Download
                          </a>
                        </div>
                      </div>
                    </div>
                  );
                })}
              </div>
            );
          })()}
        </div>
      </div>
    </div>
  )
}

{/* ── CREATE TASK FROM CHAT MODAL ── */ }
{
  showChatTaskModal && (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: 540, borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out', background: 'var(--bg-card, #ffffff)', maxHeight: '90vh' }}>
        <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light, #e2e8f0)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th, #f8fafc)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CheckSquare size={18} color="#10b981" />
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary, #0f172a)' }}>
              Create Task from Chat
            </h3>
          </div>
          <button
            type="button"
            onClick={() => setShowChatTaskModal(false)}
            className="btn-secondary"
            style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', borderRadius: '6px', background: '#f1f5f9', border: '1px solid #cbd5e1', cursor: 'pointer' }}
          >
            Cancel
          </button>
        </div>

        <form onSubmit={handleSubmitChatTask} style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.85rem', overflowY: 'auto' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '4px' }}>
              Task Title *
            </label>
            <input
              type="text"
              placeholder="e.g. Inspect fabric defect before dispatch"
              value={chatTaskForm.title}
              onChange={(e) => setChatTaskForm((prev) => ({ ...prev, title: e.target.value }))}
              style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.84rem', borderRadius: '8px', border: '1px solid var(--border-light, #cbd5e1)', background: 'var(--bg-input, #ffffff)', color: 'var(--text-primary, #0f172a)', boxSizing: 'border-box' }}
              required
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '4px' }}>
              Description / Context
            </label>
            <textarea
              rows={3}
              placeholder="Additional instructions or chat reference details..."
              value={chatTaskForm.description}
              onChange={(e) => setChatTaskForm((prev) => ({ ...prev, description: e.target.value }))}
              style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.82rem', borderRadius: '8px', border: '1px solid var(--border-light, #cbd5e1)', background: 'var(--bg-input, #ffffff)', color: 'var(--text-primary, #0f172a)', boxSizing: 'border-box', resize: 'vertical' }}
            />
          </div>

          <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '4px' }}>
                Priority
              </label>
              <select
                value={chatTaskForm.priority}
                onChange={(e) => setChatTaskForm((prev) => ({ ...prev, priority: e.target.value }))}
                style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.84rem', borderRadius: '8px', border: '1px solid var(--border-light, #cbd5e1)', background: 'var(--bg-input, #ffffff)', color: 'var(--text-primary, #0f172a)', boxSizing: 'border-box' }}
              >
                <option value="low">Low</option>
                <option value="medium">Medium</option>
                <option value="high">High</option>
                <option value="urgent">Urgent (SOS)</option>
              </select>
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '4px' }}>
                Due Date
              </label>
              <input
                type="date"
                value={chatTaskForm.dueDate}
                onChange={(e) => setChatTaskForm((prev) => ({ ...prev, dueDate: e.target.value }))}
                style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.84rem', borderRadius: '8px', border: '1px solid var(--border-light, #cbd5e1)', background: 'var(--bg-input, #ffffff)', color: 'var(--text-primary, #0f172a)', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.75rem' }}>
            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '4px' }}>
                Job / Project Ref
              </label>
              <input
                type="text"
                placeholder="e.g. Job #2841"
                value={chatTaskForm.projectRef}
                onChange={(e) => setChatTaskForm((prev) => ({ ...prev, projectRef: e.target.value }))}
                style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.84rem', borderRadius: '8px', border: '1px solid var(--border-light, #cbd5e1)', background: 'var(--bg-input, #ffffff)', color: 'var(--text-primary, #0f172a)', boxSizing: 'border-box' }}
              />
            </div>

            <div>
              <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '4px' }}>
                Client Name
              </label>
              <input
                type="text"
                placeholder="Optional client name"
                value={chatTaskForm.clientName}
                onChange={(e) => setChatTaskForm((prev) => ({ ...prev, clientName: e.target.value }))}
                style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.84rem', borderRadius: '8px', border: '1px solid var(--border-light, #cbd5e1)', background: 'var(--bg-input, #ffffff)', color: 'var(--text-primary, #0f172a)', boxSizing: 'border-box' }}
              />
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '6px' }}>
              Assignees
            </label>
            <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', maxHeight: '110px', overflowY: 'auto', padding: '6px', border: '1px solid var(--border-light, #e2e8f0)', borderRadius: '8px', background: '#fafafa' }}>
              {(staffUsers && staffUsers.length > 0 ? staffUsers : allUsers).map((u) => {
                const uId = String(u._id || u.id);
                const isSelected = Array.isArray(chatTaskForm.assignees) && chatTaskForm.assignees.some((a) => String(a) === uId);
                return (
                  <button
                    key={uId}
                    type="button"
                    onClick={() => {
                      setChatTaskForm((prev) => {
                        const cur = prev.assignees || [];
                        const exists = cur.some((a) => String(a) === uId);
                        return {
                          ...prev,
                          assignees: exists ? cur.filter((a) => String(a) !== uId) : [...cur, uId]
                        };
                      });
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '4px',
                      padding: '3px 8px',
                      borderRadius: '16px',
                      fontSize: '0.74rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      border: isSelected ? '1px solid #10b981' : '1px solid #cbd5e1',
                      background: isSelected ? '#ecfdf5' : '#ffffff',
                      color: isSelected ? '#065f46' : '#475569'
                    }}
                  >
                    {isSelected && <CheckCircle size={12} color="#10b981" />}
                    <span>{u.name || u.username || 'Staff'}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.5rem', paddingTop: '0.75rem', borderTop: '1px solid var(--border-light, #e2e8f0)' }}>
            <button
              type="button"
              onClick={() => setShowChatTaskModal(false)}
              style={{ padding: '0.55rem 1rem', fontSize: '0.82rem', borderRadius: '8px', border: '1px solid #cbd5e1', background: '#ffffff', color: '#475569', cursor: 'pointer', fontWeight: 600 }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={isCreatingChatTask}
              style={{ padding: '0.55rem 1.2rem', fontSize: '0.82rem', borderRadius: '8px', border: 'none', background: '#10b981', color: '#ffffff', cursor: isCreatingChatTask ? 'not-allowed' : 'pointer', fontWeight: 700, display: 'flex', alignItems: 'center', gap: '6px', opacity: isCreatingChatTask ? 0.7 : 1 }}
            >
              {isCreatingChatTask && <RefreshCw size={13} className="spin" />}
              <span>{isCreatingChatTask ? 'Creating...' : 'Create Task'}</span>
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

{/* ── CREATE POLL MODAL ── */ }
{
  showPollModal && activeGroup && (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: 500, borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out' }}>
        <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <BarChart2 size={18} color="#10b981" />
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Create Department Poll &amp; Voting
            </h3>
          </div>
          <button onClick={() => setShowPollModal(false)} className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', borderRadius: '6px' }}>
            Cancel
          </button>
        </div>

        <form onSubmit={handleCreatePollSubmit} style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
              Poll Question *
            </label>
            <input
              type="text"
              placeholder="e.g. Which shift should run the high-speed printing machine today?"
              value={pollQuestion}
              onChange={(e) => setPollQuestion(e.target.value)}
              style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.84rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-input)', color: 'var(--text-primary)', boxSizing: 'border-box' }}
              required
            />
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '6px' }}>
              Poll Options (At least 2 required)
            </label>
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {pollOptions.map((opt, idx) => (
                <div key={idx} style={{ display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
                  <input
                    type="text"
                    placeholder={`Option ${idx + 1}`}
                    value={opt}
                    onChange={(e) => {
                      const copy = [...pollOptions];
                      copy[idx] = e.target.value;
                      setPollOptions(copy);
                    }}
                    style={{ flex: 1, padding: '0.45rem 0.75rem', fontSize: '0.8rem', borderRadius: '6px', border: '1px solid var(--border-light)', background: 'var(--bg-input)', color: 'var(--text-primary)' }}
                    required={idx < 2}
                  />
                  {pollOptions.length > 2 && (
                    <button
                      type="button"
                      onClick={() => setPollOptions(pollOptions.filter((_, i) => i !== idx))}
                      style={{ background: 'none', border: 'none', color: '#ef4444', cursor: 'pointer', padding: '4px' }}
                    >
                      <X size={14} />
                    </button>
                  )}
                </div>
              ))}
            </div>

            <button
              type="button"
              onClick={() => setPollOptions([...pollOptions, ''])}
              style={{ marginTop: '0.5rem', background: 'none', border: 'none', color: '#2563eb', fontSize: '0.75rem', fontWeight: 800, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '3px' }}
            >
              <Plus size={14} />
              <span>+ Add Option</span>
            </button>
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', background: 'var(--bg-main)', padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px solid var(--border-light)' }}>
            <input
              type="checkbox"
              id="pollMultiSelect"
              checked={pollMultiSelect}
              onChange={(e) => setPollMultiSelect(e.target.checked)}
              style={{ cursor: 'pointer' }}
            />
            <label htmlFor="pollMultiSelect" style={{ fontSize: '0.78rem', fontWeight: 600, color: 'var(--text-primary)', cursor: 'pointer' }}>
              Allow voters to select multiple options
            </label>
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.4rem' }}>
            <button
              type="button"
              onClick={() => setShowPollModal(false)}
              className="btn-secondary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem', borderRadius: '8px' }}
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={submittingPoll}
              className="btn-primary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 1.1rem', borderRadius: '8px', background: 'linear-gradient(135deg, #10b981 0%, #059669 100%)' }}
            >
              {submittingPoll ? 'Publishing Poll...' : 'Publish Poll →'}
            </button>
          </div>
        </form>
      </div>
    </div>
  )
}

{/* ── ADVANCED CHAT MODALS (THREAD, INFO, SCHEDULE, STARRED, DISAPPEAR, BULK) ── */ }
{
  isMultiSelectMode && selectedMsgIds.length > 0 && (
    <BulkActionToolbar
      count={selectedMsgIds.length}
      groups={groups}
      onBulkDelete={async () => {
        await api.bulkChatMessageAction('delete', selectedMsgIds).catch(() => { });
        setIsMultiSelectMode(false);
        setSelectedMsgIds([]);
        if (activeGroup?._id) fetchGroupMessages(activeGroup._id, 'all', false);
      }}
      onBulkForward={async (targetRoomId) => {
        await api.bulkChatMessageAction('forward', selectedMsgIds, targetRoomId).catch(() => { });
        setIsMultiSelectMode(false);
        setSelectedMsgIds([]);
      }}
      onCancel={() => { setIsMultiSelectMode(false); setSelectedMsgIds([]); }}
    />
  )
}

{
  threadParentMsg && (
    <ThreadDrawer
      parentMessage={threadParentMsg}
      onClose={() => setThreadParentMsg(null)}
      onSendThreadReply={async (txt, parentId) => {
        if (!activeGroup?._id) return null;
        const res = await api.sendCommunicationMessage(activeGroup._id, {
          content: txt,
          replyTo: parentId,
          type: 'text',
        });
        return res?.data || null;
      }}
    />
  )
}

{
  infoTargetMsg && (
    <MessageInfoModal
      message={infoTargetMsg}
      onClose={() => setInfoTargetMsg(null)}
    />
  )
}

{
  showScheduleModal && activeGroup?._id && (
    <ScheduleMessageModal
      roomId={activeGroup._id}
      initialText={inputMessage}
      onClose={() => setShowScheduleModal(false)}
      onScheduled={() => {
        setInputMessage('');
        saveRoomDraft(activeGroup._id, '');
        refreshRoomScheduledMsgs(activeGroup._id);
        soundEffects.playMilestone?.();
        showToast('Message Scheduled', 'Your message will be delivered automatically at the scheduled time.', 'success');
      }}
    />
  )
}

{
  showStarredModal && (
    <StarredMessagesModal
      onClose={() => setShowStarredModal(false)}
      onJumpToRoom={(rId) => {
        const found = groups.find((g) => String(g._id) === String(rId));
        if (found) setActiveGroup(found);
      }}
    />
  )
}

{
  showDisappearModal && activeGroup?._id && (
    <DisappearTimerModal
      roomId={activeGroup._id}
      currentSeconds={activeGroup.disappearAfterSec || 0}
      onClose={() => setShowDisappearModal(false)}
      onUpdated={(sec) => {
        setActiveGroup((prev) => prev ? { ...prev, disappearAfterSec: sec } : prev);
      }}
    />
  )
}

{
  lockModalState && (
    <ChatLockModal
      mode={lockModalState.mode}
      roomName={lockModalState.room?.name || 'Chat'}
      onClose={() => setLockModalState(null)}
      onConfirm={async (pin) => {
        if (lockModalState.mode === 'unlock') {
          const res = await api.verifyChatRoomLock(lockModalState.room._id, pin);
          if (!res?.success) throw new Error(res?.message || 'Incorrect PIN');
          setUnlockedRoomIds((prev) => [...prev, String(lockModalState.room._id)]);
          const roomToOpen = lockModalState.room;
          setLockModalState(null);
          setActiveGroup(roomToOpen);
        } else {
          const res = await api.setChatRoomLock(lockModalState.room._id, pin, true);
          if (!res?.success) throw new Error(res?.message || 'Failed to lock');
          const myId = String(currentUser?._id || currentUser?.id || '');
          setGroups((prev) => prev.map((g) => String(g._id) === String(lockModalState.room._id) ? { ...g, lockedBy: [...(g.lockedBy || []), { userId: myId }] } : g));
          setLockModalState(null);
        }
      }}
      onRemoveLock={async () => {
        await api.setChatRoomLock(lockModalState.room._id, '', false);
        const myId = String(currentUser?._id || currentUser?.id || '');
        setGroups((prev) => prev.map((g) => String(g._id) === String(lockModalState.room._id) ? { ...g, lockedBy: (g.lockedBy || []).filter((l) => String(l.userId || l) !== myId) } : g));
        setLockModalState(null);
      }}
    />
  )
}

{
  showWallpaperModal && (
    <WallpaperPickerModal
      currentWallpaper={(activeGroup?._id && chatPrefs?.roomWallpapers?.[String(activeGroup._id)]) || chatPrefs?.globalWallpaper || 'default'}
      scopeLabel={activeGroup?.name || 'Global'}
      onClose={() => setShowWallpaperModal(false)}
      onSelect={async (val) => {
        const payload = activeGroup?._id ? { roomId: activeGroup._id, roomWallpaper: val } : { globalWallpaper: val };
        const res = await api.updateChatPreferences(payload);
        if (res?.success && res.data) setChatPrefs(res.data);
        setShowWallpaperModal(false);
      }}
    />
  )
}

{
  showLocationModal && (
    <LocationShareModal
      onClose={() => setShowLocationModal(false)}
      onSendLocation={handleSendLocationMsg}
    />
  )
}

{
  showContactModal && (
    <ContactShareModal
      allUsers={allUsers}
      onClose={() => setShowContactModal(false)}
      onSendContact={handleSendContactMsg}
    />
  )
}

{
  showInviteModal && (
    <GroupInviteModal
      group={activeGroup}
      onClose={() => setShowInviteModal(false)}
      onJoined={() => fetchGroups && fetchGroups()}
    />
  )
}

{
  showBroadcastModal && (
    <BroadcastListModal
      allUsers={allUsers}
      currentUserId={currentUser?._id || currentUser?.id}
      onClose={() => setShowBroadcastModal(false)}
      onCreated={(newRoom) => {
        setGroups((prev) => [newRoom, ...prev]);
        setActiveGroup(newRoom);
      }}
    />
  )
}

{
  showChatSettingsModal && (
    <ChatSettingsModal
      prefs={chatPrefs}
      onClose={() => setShowChatSettingsModal(false)}
      onUpdatePrefs={async (patch) => {
        const res = await api.updateChatPreferences(patch);
        if (res?.success && res.data) setChatPrefs(res.data);
      }}
    />
  )
}

{
  viewOnceViewerMsg && (
    <ViewOnceViewerModal
      message={viewOnceViewerMsg}
      onClose={() => setViewOnceViewerMsg(null)}
    />
  )
}

{
  showE2EEModal && activeGroup?._id && (
    <E2EEVerifyModal
      group={activeGroup}
      currentUserId={currentUser?._id || currentUser?.id}
      onClose={() => setShowE2EEModal(false)}
      onUpdated={(enabled) => {
        setActiveGroup((prev) => prev ? { ...prev, e2eeEnabled: enabled } : prev);
        setGroups((prev) => prev.map((g) => String(g._id) === String(activeGroup._id) ? { ...g, e2eeEnabled: enabled } : g));
      }}
    />
  )
}

{
  showCameraModal && activeGroup?._id && (
    <ChatCameraModal
      onClose={() => setShowCameraModal(false)}
      onSendCapture={handleCameraCaptureSend}
      onOpenMarkup={(file, isHd) => {
        setShowCameraModal(false);
        setHdImageUpload(Boolean(isHd));
        setMarkupImageFile(file);
      }}
    />
  )
}

{
  showMediaGalleryModal && activeGroup?._id && (
    <ChatMediaGalleryModal
      roomId={activeGroup._id}
      roomName={activeGroup.displayName || activeGroup.name}
      onClose={() => setShowMediaGalleryModal(false)}
      onDeletedMessages={(deletedIds) => {
        const delSet = new Set(deletedIds.map(String));
        setMessages((prev) => prev.filter((m) => !delSet.has(String(m._id))));
      }}
    />
  )
}

{
  showGroupPermissionsModal && activeGroup?._id && (
    <GroupPermissionsModal
      group={activeGroup}
      onClose={() => setShowGroupPermissionsModal(false)}
      onUpdated={(updatedGroup) => {
        setActiveGroup((prev) => (prev ? { ...prev, ...updatedGroup } : prev));
        setGroups((prev) => prev.map((g) => (String(g._id) === String(activeGroup._id) ? { ...g, ...updatedGroup } : g)));
      }}
    />
  )
}

{
  showCustomListsModal && (
    <CustomListsModal
      customLists={chatPrefs?.customLists || []}
      groups={groups}
      onClose={() => setShowCustomListsModal(false)}
      onSaveLists={async (nextLists) => {
        const res = await api.updateChatPreferences({ customLists: nextLists });
        if (res?.success && res.data) {
          setChatPrefs(res.data);
          showToast('Lists Saved', 'Custom chat filter tabs updated.', 'success');
        }
      }}
    />
  )
}

{
  showStickerMakerModal && (
    <CustomStickerMakerModal
      onClose={() => setShowStickerMakerModal(false)}
      onSaveSticker={async (file, label) => {
        const uploaded = await api.uploadChatAttachment(file, activeGroup?.name || 'Stickers');
        if (uploaded?.fileUrl) {
          const res = await api.updateChatPreferences({
            addCustomSticker: { id: `stk_${Date.now()}`, url: uploaded.fileUrl, label },
          });
          if (res?.success && res.data) setChatPrefs(res.data);
          showToast('Sticker Created', `"${label}" added to your Custom Stickers!`, 'success');
        }
      }}
    />
  )
}

<CallWaitingBanner
  callWaiting={callWaiting}
  onHoldAndAccept={handleHoldAndAcceptCallWaiting}
  onDeclineBusy={handleDeclineCallWaiting}
/>

{
  showCommunityModal && (
    <CommunityModal
      groups={groups}
      onSelectRoom={(room) => handleSelectGroup(room)}
      onCreated={() => fetchGroups && fetchGroups()}
      onClose={() => setShowCommunityModal(false)}
    />
  )
}

{
  reminderTargetMsg && (
    <MessageReminderModal
      message={reminderTargetMsg}
      existingReminders={myReminders}
      onClose={() => setReminderTargetMsg(null)}
      onCreated={(created) => {
        if (created) {
          setMyReminders((prev) => [...prev, created]);
          const whenStr = created.remindAt
            ? new Date(created.remindAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', hour: '2-digit', minute: '2-digit' })
            : 'scheduled time';
          showToast('Reminder Scheduled', `You will be reminded at ${whenStr}.`, 'success');
        }
      }}
      onDeleted={(deletedId) => {
        setMyReminders((prev) => prev.filter((r) => String(r._id) !== String(deletedId)));
        showToast('Reminder Cancelled', 'Scheduled reminder removed.', 'info');
      }}
    />
  )
}

{
  showRemindersModal && (
    <div
      style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}
      onClick={() => setShowRemindersModal(false)}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Scheduled Reminders"
        className="glass-panel"
        style={{ width: '100%', maxWidth: 460, borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', maxHeight: '80vh' }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Bell size={18} color="#f59e0b" />
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Scheduled Reminders ({myReminders.length})
            </h3>
          </div>
          <button type="button" onClick={() => setShowRemindersModal(false)} className="btn-secondary" style={{ padding: '0.25rem 0.6rem', fontSize: '0.75rem', borderRadius: '6px' }}>
            Close
          </button>
        </div>
        <div style={{ padding: '1rem', overflowY: 'auto', display: 'flex', flexDirection: 'column', gap: '0.6rem' }}>
          {myReminders.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '1.5rem 0.5rem', fontSize: '0.82rem', color: 'var(--text-muted)' }}>
              No active message reminders. Use "Remind Me" from any message menu to set one.
            </div>
          ) : (
            myReminders.map((r) => (
              <div key={r._id} style={{ padding: '0.7rem 0.85rem', borderRadius: '10px', border: '1px solid var(--border-light)', background: 'var(--bg-main)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ minWidth: 0, flex: 1 }}>
                  <div style={{ fontSize: '0.72rem', fontWeight: 800, color: '#f59e0b', marginBottom: '2px' }}>
                    {r.remindAt ? new Date(r.remindAt).toLocaleString('en-IN', { timeZone: 'Asia/Kolkata', day: '2-digit', month: 'short', year: 'numeric', hour: '2-digit', minute: '2-digit' }) : 'Scheduled'}
                  </div>
                  <div style={{ fontSize: '0.8rem', color: 'var(--text-primary)', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {r.snippet || r.note || r.messageSnippet || r.messageId?.content || 'Message reminder'}
                  </div>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '6px', flexShrink: 0 }}>
                  {r.roomId && (
                    <button
                      type="button"
                      onClick={() => {
                        const targetRoom = groups.find((g) => String(g._id) === String(r.roomId?._id || r.roomId));
                        if (targetRoom) handleSelectGroup(targetRoom);
                        setShowRemindersModal(false);
                      }}
                      style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid rgba(56,189,248,0.45)', background: 'rgba(56,189,248,0.14)', color: '#38bdf8', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer' }}
                    >
                      Jump
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={async () => {
                      try {
                        await api.deleteChatReminder(r._id);
                        setMyReminders((prev) => prev.filter((item) => String(item._id) !== String(r._id)));
                        showToast('Reminder Cancelled', 'Scheduled reminder removed.', 'info');
                      } catch {
                        showToast('Error', 'Failed to cancel reminder.', 'error');
                      }
                    }}
                    style={{ padding: '4px 10px', borderRadius: '6px', border: '1px solid #fca5a5', background: '#fee2e2', color: '#dc2626', fontSize: '0.72rem', fontWeight: 700, cursor: 'pointer', flexShrink: 0 }}
                  >
                    Cancel
                  </button>
                </div>
              </div>
            ))
          )}
        </div>
      </div>
    </div>
  )
}

{
  dueReminderBanner && typeof document !== 'undefined' && ReactDOM.createPortal(
    <div
      className="erp-island-toast"
      style={{
        position: 'fixed',
        top: '20px',
        right: '20px',
        zIndex: 99999,
        width: 'min(360px, 92vw)',
        background: 'linear-gradient(135deg, #1e293b, #0f172a)',
        border: '1px solid rgba(245, 158, 11, 0.55)',
        borderRadius: '14px',
        boxShadow: '0 20px 45px rgba(0, 0, 0, 0.55)',
        padding: '0.85rem 1rem',
        color: '#f8fafc',
        display: 'flex',
        alignItems: 'flex-start',
        gap: '0.7rem',
      }}
    >
      <div style={{ width: '34px', height: '34px', borderRadius: '10px', background: 'rgba(245, 158, 11, 0.2)', display: 'flex', alignItems: 'center', justifyContent: 'center', flexShrink: 0 }}>
        <Bell size={18} color="#fbbf24" />
      </div>
      <div style={{ flex: 1, minWidth: 0 }}>
        <div style={{ fontWeight: 700, fontSize: '0.86rem', color: '#fcd34d' }}>Message Reminder Due</div>
        <div style={{ fontSize: '0.8rem', color: '#e2e8f0', marginTop: '2px', wordBreak: 'break-word' }}>
          {dueReminderBanner.snippet || dueReminderBanner.note || dueReminderBanner.previewText || 'Check your saved reminder'}
        </div>
      </div>
      <button
        type="button"
        onClick={() => setDueReminderBanner(null)}
        style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '2px' }}
      >
        <X size={16} />
      </button>
    </div>,
    document.body
  )
}

{
  showEventModal && activeGroup?._id && (
    <GroupEventModal
      onClose={() => setShowEventModal(false)}
      onCreateEvent={async (eventMeta) => {
        setShowEventModal(false);
        const res = await api.sendCommunicationMessage(activeGroup._id, {
          content: `Event: ${eventMeta.title}`,
          type: 'event',
          eventMeta,
        });
        if (res?.success && res.data) {
          setMessages((prev) => mergeMessages(prev, [res.data]));
        }
      }}
    />
  )
}

{
  showCallLinkModal && activeGroup?._id && (
    <CallLinkModal
      groupId={activeGroup._id}
      onClose={() => setShowCallLinkModal(false)}
      onCreated={(msg) => setMessages((prev) => mergeMessages(prev, [msg]))}
    />
  )
}

{
  showToneModal && activeGroup?._id && (
    <CustomToneModal
      roomName={activeGroup.name || 'Chat'}
      currentTone={chatPrefs?.roomTones?.[String(activeGroup._id)] || 'default'}
      onClose={() => setShowToneModal(false)}
      onSelectTone={async (toneKey) => {
        const res = await api.updateChatPreferences({ roomId: activeGroup._id, roomTone: toneKey });
        if (res?.success && res.data) setChatPrefs(res.data);
        setShowToneModal(false);
      }}
    />
  )
}

{
  markupImageFile && (
    <ImageMarkupModal
      file={markupImageFile}
      isHdInitial={hdImageUpload}
      onClose={() => setMarkupImageFile(null)}
      onConfirm={async (editedFile, isHd) => {
        setHdImageUpload(isHd);
        setMarkupImageFile(null);
        await processFileUpload(editedFile);
      }}
    />
  )
}

{/* ── CROSS-ROOM FORWARD MESSAGE MODAL ── */ }
{
  showForwardModal && forwardTargetMsg && (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.65)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: 460, borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out' }}>
        <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: 'var(--bg-th)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <CornerUpRight size={18} color="#8b5cf6" />
            <h3 style={{ margin: 0, fontSize: '0.95rem', fontWeight: 800, color: 'var(--text-primary)' }}>
              Forward Message
            </h3>
          </div>
          <button onClick={() => setShowForwardModal(false)} className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', borderRadius: '6px' }}>
            Cancel
          </button>
        </div>

        <div style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <div style={{ background: 'var(--bg-main)', padding: '0.6rem 0.8rem', borderRadius: '8px', borderLeft: '3.5px solid #8b5cf6', fontSize: '0.78rem' }}>
            <div style={{ fontWeight: 800, color: '#8b5cf6', marginBottom: '2px' }}>
              Original Message ({typeof forwardTargetMsg.senderId === 'object' ? (forwardTargetMsg.senderId.name || forwardTargetMsg.senderId.username) : 'Staff'}):
            </div>
            <div style={{ color: 'var(--text-primary)', lineHeight: 1.35 }}>
              {forwardTargetMsg.content}
            </div>
          </div>

          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary)', marginBottom: '4px' }}>
              Select Target Channel / DM *
            </label>
            <select
              value={forwardTargetRoomId}
              onChange={(e) => {
                setForwardTargetRoomId(e.target.value);
                setForwardGroupConfirmed(false);
              }}
              style={{ width: '100%', padding: '0.55rem 0.8rem', fontSize: '0.82rem', borderRadius: '8px', border: '1px solid var(--border-light)', background: 'var(--bg-input)', color: 'var(--text-primary)' }}
            >
              <option value="">-- Choose Channel or DM Room --</option>
              <optgroup label="Saved Messages &amp; Direct Messages">
                {groups.filter((g) => !g.isArchived && g.type === 'direct').map((g) => {
                  const dmPeer = getDMColleague(g);
                  const dmLabel = dmPeer ? (dmPeer.name || dmPeer.username || dmPeer.email || g.name) : g.name;
                  return (
                    <option key={g._id} value={g._id}>
                      {`💬 DM: ${dmLabel}`}
                    </option>
                  );
                })}
              </optgroup>
              <optgroup label="Group Channels (Multi-Member)">
                {groups.filter((g) => !g.isArchived && g.type !== 'direct' && !/report|myntra|webhook|bot|alert|system/i.test(g.name || '') && g.type !== 'broadcast').map((g) => (
                  <option key={g._id} value={g._id}>
                    {`🏢 Group: ${g.name}${g.department ? ` (${g.department})` : ''}${g.members?.length ? ` · ${g.members.length} members` : ''}`}
                  </option>
                ))}
              </optgroup>
              <optgroup label="⚠️ Report &amp; Broadcast Channels (Confirm Carefully)">
                {groups.filter((g) => !g.isArchived && g.type !== 'direct' && (/report|myntra|webhook|bot|alert|system/i.test(g.name || '') || g.type === 'broadcast')).map((g) => (
                  <option key={g._id} value={g._id}>
                    {`⚠️ Report/Broadcast: ${g.name}${g.members?.length ? ` · ${g.members.length} members` : ''}`}
                  </option>
                ))}
              </optgroup>
            </select>
          </div>

          {(() => {
            const selectedTarget = groups.find((g) => String(g._id) === String(forwardTargetRoomId));
            if (!selectedTarget || selectedTarget.type === 'direct') return null;
            const isSensitiveChannel = /report|myntra|webhook|bot|alert|system/i.test(selectedTarget.name || '') || selectedTarget.type === 'broadcast';
            return (
              <label style={{
                display: 'flex',
                alignItems: 'flex-start',
                gap: '8px',
                padding: '0.65rem 0.75rem',
                borderRadius: '8px',
                background: isSensitiveChannel ? 'rgba(239, 68, 68, 0.12)' : 'rgba(245, 158, 11, 0.12)',
                border: `1px solid ${isSensitiveChannel ? 'rgba(239, 68, 68, 0.4)' : 'rgba(245, 158, 11, 0.35)'}`,
                fontSize: '0.76rem',
                color: isSensitiveChannel ? '#dc2626' : '#f59e0b',
                cursor: 'pointer'
              }}>
                <input
                  type="checkbox"
                  checked={forwardGroupConfirmed}
                  onChange={(e) => setForwardGroupConfirmed(e.target.checked)}
                  style={{ marginTop: '2px' }}
                />
                <span>
                  {isSensitiveChannel ? (
                    <><strong>⚠️ Report / Automated Channel Warning:</strong> <strong>{selectedTarget.name}</strong> is a reporting or broadcast channel. Tick to confirm you intentionally want to forward this message here.</>
                  ) : (
                    <><strong>Multi-member group:</strong> Confirm forwarding this message into <strong>{selectedTarget.name}</strong>{selectedTarget.members?.length ? ` (${selectedTarget.members.length} members)` : ''}.</>
                  )}
                </span>
              </label>
            );
          })()}

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.4rem' }}>
            <button
              type="button"
              onClick={() => setShowForwardModal(false)}
              className="btn-secondary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem', borderRadius: '8px' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleSubmitForward}
              disabled={forwardingMsg || !forwardTargetRoomId || (groups.find((g) => String(g._id) === String(forwardTargetRoomId))?.type !== 'direct' && !forwardGroupConfirmed)}
              className="btn-primary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 1.1rem', borderRadius: '8px', background: 'linear-gradient(135deg, #a855f7 0%, #7c3aed 100%)', opacity: (!forwardTargetRoomId || (groups.find((g) => String(g._id) === String(forwardTargetRoomId))?.type !== 'direct' && !forwardGroupConfirmed)) ? 0.6 : 1 }}
            >
              {forwardingMsg ? 'Forwarding...' : 'Forward Message →'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

{/* ── ADMIN CLEAN SLATE DATA RESET MODAL ── */ }
{
  showClearAllModal && (
    <div style={{ position: 'fixed', inset: 0, zIndex: 9999, background: 'rgba(15, 23, 42, 0.75)', backdropFilter: 'blur(5px)', display: 'flex', alignItems: 'center', justifyContent: 'center', padding: '1rem' }}>
      <div className="glass-panel" style={{ width: '100%', maxWidth: 460, borderRadius: '16px', overflow: 'hidden', display: 'flex', flexDirection: 'column', animation: 'slideUp 0.2s ease-out', border: '1.5px solid #fca5a5' }}>
        <div style={{ padding: '1rem 1.2rem', borderBottom: '1px solid #fee2e2', display: 'flex', justifyContent: 'space-between', alignItems: 'center', background: '#fef2f2' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <Trash2 size={18} color="#dc2626" />
            <h3 style={{ margin: 0, fontSize: '0.98rem', fontWeight: 800, color: '#991b1b' }}>
              Clean Slate: Clear All Communication Data
            </h3>
          </div>
          <button onClick={() => setShowClearAllModal(false)} className="btn-secondary" style={{ padding: '0.2rem 0.5rem', fontSize: '0.75rem', borderRadius: '6px' }}>
            Cancel
          </button>
        </div>

        <div style={{ padding: '1.2rem', display: 'flex', flexDirection: 'column', gap: '0.85rem' }}>
          <p style={{ margin: 0, fontSize: '0.84rem', color: '#7f1d1d', lineHeight: 1.45, fontWeight: 600 }}>
            Are you sure you want to delete ALL chat messages across all channels and direct messages, and reset department groups to default authority rooms?
          </p>
          <div style={{ fontSize: '0.75rem', color: '#b91c1c', background: '#fee2e2', padding: '0.6rem 0.8rem', borderRadius: '8px', border: '1px solid #fca5a5' }}>
            ⚠️ <strong>WARNING:</strong> This action is permanent. All test history will be deleted and connected clients will reset their stream immediately.
          </div>

          <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '0.5rem', marginTop: '0.4rem' }}>
            <button
              type="button"
              onClick={() => setShowClearAllModal(false)}
              className="btn-secondary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 0.9rem', borderRadius: '8px' }}
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleClearAllData}
              disabled={clearingData}
              className="btn-primary"
              style={{ fontSize: '0.8rem', padding: '0.45rem 1.1rem', borderRadius: '8px', background: '#dc2626', color: '#fff' }}
            >
              {clearingData ? 'Deleting Data...' : 'Yes, Delete All Data & Reset'}
            </button>
          </div>
        </div>
      </div>
    </div>
  )
}

{/* ─── CALL SUITE ANIMATIONS & STYLES ─── */ }
<style>{`
        @keyframes callRipple {
          0% { transform: scale(0.95); opacity: 0.8; }
          50% { transform: scale(1.15); opacity: 0.3; }
          100% { transform: scale(1.35); opacity: 0; }
        }
        @keyframes bannerSlideDown {
          0% { transform: translate(-50%, -120%); opacity: 0; }
          100% { transform: translate(-50%, 0); opacity: 1; }
        }
        .call-ctrl-btn {
          width: 50px;
          height: 50px;
          border-radius: 50%;
          display: flex;
          align-items: center;
          justify-content: center;
          cursor: pointer;
          transition: all 0.2s cubic-bezier(0.4, 0, 0.2, 1);
          border: 1px solid rgba(255, 255, 255, 0.16);
          background: rgba(255, 255, 255, 0.1);
          color: #ffffff;
        }
        .call-ctrl-btn:hover {
          transform: translateY(-2px) scale(1.06);
          background: rgba(255, 255, 255, 0.2);
        }
        .call-ctrl-btn.active-danger {
          background: #ef4444;
          border-color: #f87171;
          color: #ffffff;
        }
        .call-ctrl-btn.active-primary {
          background: #3874ff;
          border-color: #60a5fa;
          color: #ffffff;
        }
        .call-ctrl-btn.end-call {
          width: 54px;
          height: 54px;
          background: linear-gradient(135deg, #ef4444, #dc2626);
          border-color: #f87171;
          box-shadow: 0 8px 20px rgba(239, 68, 68, 0.45);
        }
        .call-ctrl-btn.end-call:hover {
          background: #b91c1c;
          transform: translateY(-2px) scale(1.08);
        }
        .dialpad-btn {
          width: 60px;
          height: 44px;
          border-radius: 10px;
          background: rgba(255, 255, 255, 0.08);
          border: 1px solid rgba(255, 255, 255, 0.12);
          color: #fff;
          font-size: 1.1rem;
          font-weight: 700;
          cursor: pointer;
          display: flex;
          flex-direction: column;
          align-items: center;
          justify-content: center;
          transition: all 0.15s ease;
        }
        .dialpad-btn:hover {
          background: rgba(255, 255, 255, 0.22);
          transform: scale(1.05);
        }
      `}</style>

{/* ─── INCOMING CALL BANNER / NOTIFICATION (Portal to document.body so it rings over any screen) ─── */ }
{
  incomingCall && typeof document !== 'undefined' && ReactDOM.createPortal(
    <div style={{
      position: 'fixed',
      top: '24px',
      left: '50%',
      transform: 'translateX(-50%)',
      zIndex: 99999,
      animation: 'bannerSlideDown 0.35s cubic-bezier(0.16, 1, 0.3, 1)',
      minWidth: '360px',
      maxWidth: '92vw',
      background: 'linear-gradient(135deg, rgba(15, 23, 42, 0.94), rgba(30, 41, 59, 0.96))',
      backdropFilter: 'blur(20px)',
      border: '1px solid rgba(56, 189, 248, 0.4)',
      boxShadow: '0 20px 40px -10px rgba(0,0,0,0.6), 0 0 25px rgba(56, 189, 248, 0.25)',
      borderRadius: '20px',
      padding: '16px 20px',
      display: 'flex',
      alignItems: 'center',
      justifyContent: 'space-between',
      gap: '16px'
    }}>
      <div style={{ display: 'flex', alignItems: 'center', gap: '14px' }}>
        <div style={{
          width: '46px',
          height: '46px',
          borderRadius: '50%',
          background: 'linear-gradient(135deg, #3874ff, #06b6d4)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          color: '#fff',
          boxShadow: '0 0 15px rgba(56, 189, 248, 0.5)',
          position: 'relative'
        }}>
          {incomingCall.callType === 'video' ? <Video size={22} /> : <PhoneIncoming size={22} />}
          <span style={{
            position: 'absolute',
            inset: -4,
            borderRadius: '50%',
            border: '2px solid rgba(56, 189, 248, 0.6)',
            animation: 'callRipple 1.6s infinite ease-out'
          }} />
        </div>
        <div>
          <div style={{ fontSize: '0.96rem', fontWeight: 800, color: '#f8fafc', display: 'flex', alignItems: 'center', gap: '6px' }}>
            <span>{incomingCall.callerName || 'Team Member'}</span>
            <span style={{ fontSize: '0.68rem', padding: '2px 7px', borderRadius: '10px', background: 'rgba(56, 189, 248, 0.2)', color: '#38bdf8', fontWeight: 700 }}>
              {incomingCall.callType === 'video' ? 'Video' : 'Voice'} Call
            </span>
          </div>
          <div style={{ fontSize: '0.78rem', color: '#94a3b8', marginTop: '2px' }}>
            Incoming call from Elite Enterprise...
          </div>
        </div>
      </div>

      <div style={{ display: 'flex', alignItems: 'center', gap: '10px' }}>
        <button
          type="button"
          onClick={declineIncomingCall}
          title="Decline"
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '50%',
            background: '#ef4444',
            border: 'none',
            color: '#fff',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(239, 68, 68, 0.4)',
            transition: 'transform 0.15s ease'
          }}
        >
          <PhoneOff size={18} />
        </button>
        <button
          type="button"
          onClick={answerIncomingCall}
          title="Accept"
          style={{
            width: '42px',
            height: '42px',
            borderRadius: '50%',
            background: '#10b981',
            border: 'none',
            color: '#fff',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            boxShadow: '0 4px 12px rgba(16, 185, 129, 0.4)',
            transition: 'transform 0.15s ease'
          }}
        >
          <Phone size={18} />
        </button>
      </div>
    </div>,
    document.body
  )
}

{/* ─── ACTIVE CALL MODAL (Portal to document.body so call stays visible over any screen) ─── */ }
{
  activeCall && typeof document !== 'undefined' && ReactDOM.createPortal(
    isCallMinimized ? (
      <DraggablePiPCallWindow
        activeCall={activeCall}
        isMuted={Boolean(activeCall.isMuted)}
        onToggleMute={toggleMute}
        onExpand={() => setIsCallMinimized(false)}
        onEndCall={() => {
          setIsCallMinimized(false);
          endCall(true);
        }}
      />
    ) : (
      <div style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99998,
        background: 'rgba(10, 15, 30, 0.88)',
        backdropFilter: 'blur(24px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
        animation: 'fadeIn 0.25s ease-out'
      }}>
        <div style={{
          width: '100%',
          maxWidth: activeCall.type === 'video' ? '860px' : '460px',
          background: 'linear-gradient(135deg, rgba(20, 27, 45, 0.95), rgba(11, 15, 25, 0.98))',
          border: '1px solid rgba(255, 255, 255, 0.14)',
          borderRadius: '26px',
          boxShadow: '0 30px 60px -15px rgba(0,0,0,0.8), 0 0 50px rgba(56, 189, 248, 0.15)',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          position: 'relative'
        }}>
          {/* Top Bar */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'space-between',
            padding: '16px 22px',
            borderBottom: '1px solid rgba(255, 255, 255, 0.08)',
            background: 'rgba(255, 255, 255, 0.02)'
          }}>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <span style={{
                width: '8px',
                height: '8px',
                borderRadius: '50%',
                background: activeCall.status === 'connected' ? '#10b981' : '#f59e0b',
                boxShadow: activeCall.status === 'connected' ? '0 0 10px #10b981' : '0 0 10px #f59e0b'
              }} />
              <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.6px' }}>
                {activeCall.type === 'video' ? 'HD Video Conference' : 'HD Voice Call'}
              </span>
              <span style={{ fontSize: '0.72rem', background: 'rgba(56, 189, 248, 0.15)', color: '#38bdf8', padding: '2px 8px', borderRadius: '12px', fontWeight: 600 }}>
                Encrypted
              </span>
            </div>
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <button
                type="button"
                onClick={() => setIsCallMinimized(true)}
                title="Minimize to Picture-in-Picture"
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: 'none',
                  borderRadius: '8px',
                  width: '30px',
                  height: '30px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#38bdf8',
                  cursor: 'pointer'
                }}
              >
                <Minimize2 size={15} />
              </button>
              <button
                type="button"
                onClick={() => endCall(true)}
                style={{
                  background: 'rgba(255,255,255,0.06)',
                  border: 'none',
                  borderRadius: '8px',
                  width: '30px',
                  height: '30px',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#94a3b8',
                  cursor: 'pointer'
                }}
              >
                <X size={16} />
              </button>
            </div>
          </div>

          {/* Main Call Body */}
          {activeCall.type === 'voice' ? (
            /* VOICE CALL VIEW */
            <div style={{
              padding: '36px 24px 28px',
              display: 'flex',
              flexDirection: 'column',
              alignItems: 'center',
              justifyContent: 'center',
              position: 'relative'
            }}>
              {/* Concentric Pulsing Avatar Container */}
              <div style={{
                position: 'relative',
                width: '140px',
                height: '140px',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                marginBottom: '20px'
              }}>
                {/* Outer Ripples */}
                {activeCall.status === 'connected' && (
                  <>
                    <div style={{
                      position: 'absolute',
                      inset: -12 - (audioLevel * 0.25),
                      borderRadius: '50%',
                      border: '2px solid rgba(56, 189, 248, 0.4)',
                      opacity: Math.max(0.2, audioLevel / 100),
                      transition: 'all 0.15s ease'
                    }} />
                    <div style={{
                      position: 'absolute',
                      inset: -26 - (audioLevel * 0.4),
                      borderRadius: '50%',
                      border: '1.5px solid rgba(56, 189, 248, 0.2)',
                      opacity: Math.max(0.1, audioLevel / 150),
                      transition: 'all 0.15s ease'
                    }} />
                  </>
                )}
                {activeCall.status === 'calling' && (
                  <div style={{
                    position: 'absolute',
                    inset: -16,
                    borderRadius: '50%',
                    border: '2px solid rgba(56, 189, 248, 0.5)',
                    animation: 'callRipple 2s infinite ease-out'
                  }} />
                )}

                {/* Center Avatar */}
                <div style={{
                  width: '110px',
                  height: '110px',
                  borderRadius: '50%',
                  background: 'linear-gradient(135deg, #2563eb, #3874ff)',
                  boxShadow: '0 12px 30px rgba(37, 99, 235, 0.45)',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '2.4rem',
                  fontWeight: 800,
                  color: '#ffffff',
                  border: '3px solid rgba(255, 255, 255, 0.25)',
                  zIndex: 2,
                  textTransform: 'uppercase'
                }}>
                  {activeCall.recipientName.slice(0, 2)}
                </div>
              </div>

              {/* Recipient Name & Status */}
              <h2 style={{ margin: '0 0 6px', fontSize: '1.45rem', fontWeight: 800, color: '#f8fafc', textAlign: 'center' }}>
                {activeCall.recipientName}
              </h2>
              <div style={{
                fontSize: '0.88rem',
                fontWeight: 600,
                color: activeCall.status === 'connected' ? '#10b981' : (activeCall.status === 'ended' ? '#ef4444' : '#38bdf8'),
                marginBottom: '18px',
                display: 'flex',
                alignItems: 'center',
                gap: '6px'
              }}>
                {activeCall.status === 'calling' && 'Ringing...'}
                {activeCall.status === 'connected' && `Connected (${formatDuration(callDuration)})`}
                {activeCall.status === 'ended' && (activeCall.error || 'Call Ended')}
              </div>

              {/* Audio Waveform Equalizer */}
              {activeCall.status === 'connected' && (
                <div style={{ display: 'flex', alignItems: 'center', gap: '5px', height: '30px', marginBottom: '22px' }}>
                  {[12, 22, 16, 28, 18, 26, 14, 20].map((h, i) => (
                    <div
                      key={i}
                      style={{
                        width: '4px',
                        borderRadius: '3px',
                        background: 'linear-gradient(to top, #3874ff, #38bdf8)',
                        height: `${Math.max(6, Math.min(30, (h * (audioLevel + 30)) / 80))}px`,
                        transition: 'height 0.12s ease'
                      }}
                    />
                  ))}
                </div>
              )}

              {/* Multi-Participant Voice Call Tiles & Add Person Invite */}
              {(groupCallParticipants.length > 0 || activeCall.isGroupCall || (activeGroup && activeGroup.type !== 'direct')) && (
                <div style={{ width: '100%', marginBottom: '14px' }}>
                  <GroupCallGrid
                    participants={groupCallParticipants}
                    isVideoCall={false}
                    staffDirectory={allUsers}
                    onInviteUser={handleInviteUserToActiveCall}
                  />
                </div>
              )}

              {/* Dialpad Overlay */}
              {showDialpad && (
                <div style={{
                  width: '100%',
                  maxWidth: '280px',
                  background: 'rgba(15, 23, 42, 0.8)',
                  borderRadius: '16px',
                  padding: '14px',
                  border: '1px solid rgba(255,255,255,0.1)',
                  marginBottom: '18px'
                }}>
                  <div style={{
                    minHeight: '32px',
                    background: 'rgba(0,0,0,0.3)',
                    borderRadius: '8px',
                    marginBottom: '10px',
                    padding: '4px 10px',
                    textAlign: 'center',
                    fontSize: '1.1rem',
                    fontWeight: 700,
                    color: '#38bdf8',
                    letterSpacing: '3px'
                  }}>
                    {dialpadDigits || '—'}
                  </div>
                  <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: '8px' }}>
                    {['1', '2', '3', '4', '5', '6', '7', '8', '9', '*', '0', '#'].map((key) => (
                      <button
                        key={key}
                        type="button"
                        className="dialpad-btn"
                        onClick={() => setDialpadDigits((prev) => (prev.length < 16 ? prev + key : prev))}
                      >
                        {key}
                      </button>
                    ))}
                  </div>
                </div>
              )}
            </div>
          ) : (
            /* VIDEO CALL VIEW */
            <div style={{
              position: 'relative',
              width: '100%',
              height: '460px',
              background: '#090d16',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              overflow: 'hidden'
            }}>
              {/* Local Video Stream or Placeholder */}
              {activeCall.isVideoOff ? (
                <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '12px' }}>
                  <div style={{
                    width: '90px',
                    height: '90px',
                    borderRadius: '50%',
                    background: 'linear-gradient(135deg, #1e293b, #334155)',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#94a3b8'
                  }}>
                    <VideoOff size={36} />
                  </div>
                  <div style={{ color: '#94a3b8', fontSize: '0.9rem', fontWeight: 600 }}>
                    Camera is Turned Off
                  </div>
                </div>
              ) : (
                <>
                  {/* Main Remote Video Stream */}
                  <video
                    ref={remoteVideoRef}
                    autoPlay
                    playsInline
                    style={{
                      width: '100%',
                      height: '100%',
                      objectFit: 'cover'
                    }}
                  />

                  {/* Floating Local Video PiP Preview */}
                  <div style={{
                    position: 'absolute',
                    bottom: '20px',
                    right: '20px',
                    width: '130px',
                    height: '95px',
                    borderRadius: '10px',
                    overflow: 'hidden',
                    border: '2px solid rgba(255,255,255,0.4)',
                    boxShadow: '0 4px 16px rgba(0,0,0,0.5)',
                    background: '#0f172a',
                    zIndex: 4
                  }}>
                    <video
                      ref={localVideoRef}
                      autoPlay
                      playsInline
                      muted
                      style={{
                        width: '100%',
                        height: '100%',
                        objectFit: 'cover'
                      }}
                    />
                  </div>
                </>
              )}

              {/* Floating Top Pill Overlay */}
              <div style={{
                position: 'absolute',
                top: '16px',
                left: '16px',
                background: 'rgba(15, 23, 42, 0.75)',
                backdropFilter: 'blur(12px)',
                border: '1px solid rgba(255,255,255,0.12)',
                borderRadius: '20px',
                padding: '6px 14px',
                display: 'flex',
                alignItems: 'center',
                gap: '8px',
                color: '#fff',
                zIndex: 3
              }}>
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: '#10b981', display: 'inline-block' }} />
                <span style={{ fontSize: '0.84rem', fontWeight: 700 }}>{activeCall.recipientName}</span>
                <span style={{ fontSize: '0.74rem', color: '#94a3b8' }}>•</span>
                <span style={{ fontSize: '0.78rem', color: '#38bdf8', fontWeight: 600 }}>
                  {activeCall.status === 'connected' ? formatDuration(callDuration) : 'Connecting...'}
                </span>
              </div>

              {/* Floating Screen Share Badge */}
              {activeCall.isScreenSharing && (
                <div style={{
                  position: 'absolute',
                  top: '16px',
                  right: '16px',
                  background: '#3874ff',
                  color: '#fff',
                  borderRadius: '16px',
                  padding: '6px 12px',
                  fontSize: '0.75rem',
                  fontWeight: 700,
                  display: 'flex',
                  alignItems: 'center',
                  gap: '6px',
                  zIndex: 3
                }}>
                  <Monitor size={14} /> Screen Sharing Active
                </div>
              )}

              {/* Multi-Participant Group Call Tile Grid & Invite Control */}
              {(groupCallParticipants.length > 0 || activeCall.isGroupCall || (activeGroup && activeGroup.type !== 'direct')) && (
                <div style={{
                  position: 'absolute',
                  bottom: 14,
                  left: 14,
                  right: 160,
                  zIndex: 4,
                  maxHeight: '190px',
                  overflowY: 'auto',
                }}>
                  <GroupCallGrid
                    participants={groupCallParticipants}
                    isVideoCall={activeCall.type === 'video'}
                    staffDirectory={allUsers}
                    onInviteUser={handleInviteUserToActiveCall}
                  />
                </div>
              )}
            </div>
          )}

          {/* Bottom Controls Bar */}
          <div style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '14px',
            padding: '18px 24px',
            background: 'rgba(15, 23, 42, 0.7)',
            borderTop: '1px solid rgba(255, 255, 255, 0.08)'
          }}>
            {/* Mute Toggle */}
            <button
              type="button"
              className={`call-ctrl-btn ${activeCall.isMuted ? 'active-danger' : ''}`}
              onClick={toggleMute}
              title={activeCall.isMuted ? 'Unmute Microphone' : 'Mute Microphone'}
            >
              {activeCall.isMuted ? <MicOff size={20} /> : <Mic size={20} />}
            </button>

            {/* Video Toggle */}
            <button
              type="button"
              className={`call-ctrl-btn ${activeCall.isVideoOff ? 'active-danger' : (activeCall.type === 'video' ? 'active-primary' : '')}`}
              onClick={toggleVideo}
              title={activeCall.isVideoOff ? 'Turn Camera On' : 'Turn Camera Off'}
            >
              {activeCall.isVideoOff ? <VideoOff size={20} /> : <Video size={20} />}
            </button>

            {/* Screen Share */}
            <button
              type="button"
              className={`call-ctrl-btn ${activeCall.isScreenSharing ? 'active-primary' : ''}`}
              onClick={toggleScreenShare}
              title={activeCall.isScreenSharing ? 'Stop Screen Share' : 'Share Screen'}
            >
              {activeCall.isScreenSharing ? <MonitorOff size={20} /> : <Monitor size={20} />}
            </button>

            {/* Dialpad Toggle (Voice Call) */}
            {activeCall.type === 'voice' && (
              <button
                type="button"
                className={`call-ctrl-btn ${showDialpad ? 'active-primary' : ''}`}
                onClick={() => setShowDialpad(!showDialpad)}
                title="Toggle Keypad"
              >
                <Grid size={20} />
              </button>
            )}

            {/* End Call Button */}
            <button
              type="button"
              className="call-ctrl-btn end-call"
              onClick={() => endCall(true)}
              title="End Call"
            >
              <PhoneOff size={22} color="#ffffff" />
            </button>
          </div>
        </div>
      </div>
    ),
    document.body
  )
}

{/* In-App Delete Message Confirmation Modal */ }
{
  deleteTargetMsg && (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        backgroundColor: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        WebkitBackdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 99999,
        padding: '1rem'
      }}
      onClick={() => setDeleteTargetMsg(null)}
    >
      <div
        style={{
          background: '#ffffff',
          borderRadius: '14px',
          padding: '1.4rem',
          maxWidth: '380px',
          width: '100%',
          boxShadow: '0 20px 40px rgba(0,0,0,0.25)',
          animation: 'fadeIn 0.15s ease'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        <div style={{ display: 'flex', alignItems: 'center', gap: '10px', marginBottom: '0.75rem' }}>
          <div style={{ width: 36, height: 36, borderRadius: '50%', background: '#fee2e2', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#dc2626', flexShrink: 0 }}>
            <Trash2 size={18} />
          </div>
          <h4 style={{ margin: 0, fontSize: '1rem', fontWeight: 800, color: '#0f172a' }}>Delete Message?</h4>
        </div>
        <p style={{ margin: '0 0 0.6rem', fontSize: '0.85rem', color: '#64748b', lineHeight: 1.5 }}>
          {deleteTargetMsg.canDeleteForEveryone !== false
            ? 'Choose whether to remove this message only from your screen or delete it for everyone in this chat.'
            : 'This message will be hidden only for you. Other participants will still see it.'}
        </p>
        {deleteTargetMsg.text && (
          <div
            style={{
              background: '#f8fafc',
              border: '1px solid #e2e8f0',
              borderRadius: '6px',
              padding: '7px 10px',
              fontSize: '0.8rem',
              color: '#334155',
              maxHeight: '64px',
              overflow: 'hidden',
              textOverflow: 'ellipsis',
              marginBottom: '1.1rem',
              lineHeight: 1.4
            }}
          >
            "{deleteTargetMsg.text.length > 90 ? deleteTargetMsg.text.slice(0, 90) + '…' : deleteTargetMsg.text}"
          </div>
        )}
        <div style={{ display: 'flex', justifyContent: 'flex-end', gap: '8px', flexWrap: 'wrap' }}>
          <button
            type="button"
            onClick={() => setDeleteTargetMsg(null)}
            style={{
              padding: '7px 14px',
              borderRadius: '7px',
              border: '1px solid #cbd5e1',
              background: '#ffffff',
              color: '#475569',
              fontSize: '0.82rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={() => {
              const target = deleteTargetMsg;
              if (target?.id) {
                confirmDeleteMessage(target.id, 'me');
              }
            }}
            style={{
              padding: '7px 14px',
              borderRadius: '7px',
              border: '1px solid #fecaca',
              background: '#fef2f2',
              color: '#b91c1c',
              fontSize: '0.82rem',
              fontWeight: 700,
              cursor: 'pointer'
            }}
          >
            Delete for Me
          </button>
          {deleteTargetMsg.canDeleteForEveryone !== false && (
            <button
              type="button"
              onClick={() => {
                const target = deleteTargetMsg;
                if (target?.id) {
                  confirmDeleteMessage(target.id, 'everyone');
                }
              }}
              style={{
                padding: '7px 16px',
                borderRadius: '7px',
                border: 'none',
                background: '#dc2626',
                color: '#ffffff',
                fontSize: '0.82rem',
                fontWeight: 700,
                cursor: 'pointer',
                boxShadow: '0 2px 6px rgba(220, 38, 38, 0.3)'
              }}
            >
              Delete for Everyone
            </button>
          )}
        </div>
      </div>
    </div>
  )
}

{/* ERP Copilot Dialog Window */ }
{
  showCopilotModal && (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 99999,
        background: 'rgba(15, 23, 42, 0.65)',
        backdropFilter: 'blur(4px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '16px'
      }}
      onClick={() => setShowCopilotModal(false)}
    >
      <div onClick={(e) => e.stopPropagation()} style={{ width: '100%', maxWidth: '680px' }}>
        <ChatContainer onClose={() => setShowCopilotModal(false)} />
      </div>
    </div>
  )
}

{/* ── WHATSAPP-STYLE USER SETTINGS & PROFILE MODAL ── */ }
{
  showUserSettingsModal && (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.7)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem'
      }}
      onClick={() => setShowUserSettingsModal(false)}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 500,
          minHeight: '520px',
          height: '520px',
          maxHeight: '90vh',
          borderRadius: '20px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
          background: 'var(--bg-card, #ffffff)',
          border: '1px solid var(--border-light, #e2e8f0)',
          animation: 'scrollBottomEntrance 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Modal Header */}
        <div
          style={{
            padding: '1.2rem 1.4rem',
            borderBottom: '1px solid var(--border-light, #e2e8f0)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)',
            color: '#ffffff'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff'
              }}
            >
              <Settings size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#ffffff' }}>
                Settings & Profile
              </h3>
              <p style={{ margin: 0, fontSize: '0.74rem', color: 'rgba(255,255,255,0.85)', fontWeight: 500 }}>
                Manage basic details, status bio, and chat settings
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowUserSettingsModal(false)}
            style={{
              background: 'rgba(255,255,255,0.15)',
              border: 'none',
              color: '#ffffff',
              width: 30,
              height: 30,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer',
              transition: 'background 0.2s ease'
            }}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Modal Navigation Tabs */}
        <div
          style={{
            display: 'flex',
            borderBottom: '1px solid var(--border-light, #e2e8f0)',
            background: 'var(--bg-main, #f8fafc)',
            padding: '0.4rem 1rem',
            gap: '8px'
          }}
        >
          <button
            type="button"
            onClick={() => setActiveSettingsTab('profile')}
            style={{
              padding: '7px 16px',
              borderRadius: '10px',
              border: 'none',
              fontSize: '0.82rem',
              fontWeight: activeSettingsTab === 'profile' ? 700 : 600,
              cursor: 'pointer',
              background: activeSettingsTab === 'profile' ? '#2563eb' : 'transparent',
              color: activeSettingsTab === 'profile' ? '#ffffff' : 'var(--text-secondary, #64748b)',
              transition: 'all 0.15s ease',
              boxShadow: activeSettingsTab === 'profile' ? '0 2px 8px rgba(37,99,235,0.3)' : 'none'
            }}
          >
            👤 Profile
          </button>
          <button
            type="button"
            onClick={() => setActiveSettingsTab('preferences')}
            style={{
              padding: '7px 16px',
              borderRadius: '10px',
              border: 'none',
              fontSize: '0.82rem',
              fontWeight: activeSettingsTab === 'preferences' ? 700 : 600,
              cursor: 'pointer',
              background: activeSettingsTab === 'preferences' ? '#2563eb' : 'transparent',
              color: activeSettingsTab === 'preferences' ? '#ffffff' : 'var(--text-secondary, #64748b)',
              transition: 'all 0.15s ease',
              boxShadow: activeSettingsTab === 'preferences' ? '0 2px 8px rgba(37,99,235,0.3)' : 'none'
            }}
          >
            ⚙️ Preferences
          </button>
        </div>

        {/* Modal Body */}
        <div style={{ padding: '1.2rem 1.4rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {activeSettingsTab === 'profile' ? (
            <>
              {/* Avatar Upload with Camera Badge */}
              <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem', marginBottom: '0.5rem' }}>
                <div style={{ position: 'relative' }}>
                  <div
                    style={{
                      width: 88,
                      height: 88,
                      borderRadius: '50%',
                      background: userProfileForm.avatarUrl
                        ? 'transparent'
                        : 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '2rem',
                      fontWeight: 800,
                      boxShadow: '0 8px 24px rgba(37,99,235,0.2)',
                      border: '3px solid var(--bg-card, #ffffff)',
                      overflow: 'hidden'
                    }}
                  >
                    {userProfileForm.avatarUrl ? (
                      <img
                        src={userProfileForm.avatarUrl}
                        alt="Avatar"
                        style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                      />
                    ) : (
                      (userProfileForm.name || currentUser?.name || 'U').charAt(0).toUpperCase()
                    )}
                  </div>

                  {/* Camera Button Badge */}
                  <label
                    style={{
                      position: 'absolute',
                      bottom: 0,
                      right: 0,
                      width: 30,
                      height: 30,
                      borderRadius: '50%',
                      background: '#2563eb',
                      color: '#ffffff',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      cursor: 'pointer',
                      boxShadow: '0 2px 8px rgba(37,99,235,0.35)',
                      border: '2px solid #ffffff',
                      transition: 'transform 0.15s ease'
                    }}
                    title="Upload Profile Photo"
                  >
                    <Camera size={15} />
                    <input
                      type="file"
                      accept="image/*"
                      style={{ display: 'none' }}
                      onChange={async (e) => {
                        const file = e.target.files?.[0];
                        if (!file) return;
                        try {
                          const reader = new FileReader();
                          reader.onload = (loadEvt) => {
                            setUserProfileForm((prev) => ({
                              ...prev,
                              avatarUrl: loadEvt.target.result
                            }));
                          };
                          reader.readAsDataURL(file);
                        } catch (err) {
                          console.error('Failed to read image', err);
                        }
                      }}
                    />
                  </label>
                </div>

                {userProfileForm.avatarUrl && (
                  <button
                    type="button"
                    onClick={() => setUserProfileForm((prev) => ({ ...prev, avatarUrl: '' }))}
                    style={{
                      background: 'none',
                      border: 'none',
                      color: '#ef4444',
                      fontSize: '0.74rem',
                      fontWeight: 700,
                      cursor: 'pointer',
                      padding: '2px 8px'
                    }}
                  >
                    Remove Photo
                  </button>
                )}
              </div>

              {/* Name Input */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '0.3rem' }}>
                  Your Name
                </label>
                <input
                  type="text"
                  maxLength={60}
                  value={userProfileForm.name}
                  onChange={(e) => setUserProfileForm({ ...userProfileForm, name: e.target.value })}
                  placeholder="Enter your display name"
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light, #cbd5e1)',
                    background: 'var(--bg-input, #f8fafc)',
                    color: 'var(--text-primary, #0f172a)',
                    fontSize: '0.88rem',
                    fontWeight: 600,
                    outline: 'none',
                    boxSizing: 'border-box'
                  }}
                />
                <span style={{ fontSize: '0.7rem', color: 'var(--text-muted, #94a3b8)', marginTop: '4px', display: 'block' }}>
                  This name is visible to your team members in chats and activity feeds.
                </span>
              </div>

              {/* WhatsApp-Style About / Status Bio */}
              <div>
                <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '0.3rem' }}>
                  About / Status
                </label>
                <textarea
                  rows={2}
                  maxLength={200}
                  value={userProfileForm.about}
                  onChange={(e) => setUserProfileForm({ ...userProfileForm, about: e.target.value })}
                  placeholder="e.g. Available, At work, In a meeting..."
                  style={{
                    width: '100%',
                    padding: '9px 12px',
                    borderRadius: '10px',
                    border: '1px solid var(--border-light, #cbd5e1)',
                    background: 'var(--bg-input, #f8fafc)',
                    color: 'var(--text-primary, #0f172a)',
                    fontSize: '0.86rem',
                    outline: 'none',
                    resize: 'none',
                    boxSizing: 'border-box'
                  }}
                />

                {/* Quick WhatsApp Status Chips */}
                <div style={{ display: 'flex', flexWrap: 'wrap', gap: '6px', marginTop: '8px' }}>
                  {[
                    'Available 🟢',
                    'Busy 🔴',
                    'At work 💼',
                    'In a meeting 📅',
                    'Urgent calls only 📞',
                    'Working remotely 🏡'
                  ].map((chip) => {
                    const currentAbout = (userProfileForm.about || '').trim().toLowerCase();
                    const chipLower = chip.toLowerCase();
                    const chipClean = chip.replace(/[\u{1F300}-\u{1F9FF}\u{2600}-\u{26FF}\u{2700}-\u{27BF}]/gu, '').trim().toLowerCase();
                    const isSelected = currentAbout === chipLower || currentAbout === chipClean || (chipClean && currentAbout.startsWith(chipClean));

                    return (
                      <button
                        key={chip}
                        type="button"
                        onClick={() => setUserProfileForm({ ...userProfileForm, about: chip })}
                        style={{
                          padding: '4px 10px',
                          borderRadius: '16px',
                          border: isSelected ? '1.5px solid #2563eb' : '1px solid var(--border-light, #cbd5e1)',
                          background: isSelected ? '#eff6ff' : 'var(--bg-card, #ffffff)',
                          color: isSelected ? '#1e40af' : 'var(--text-secondary, #64748b)',
                          fontSize: '0.74rem',
                          fontWeight: isSelected ? 700 : 500,
                          cursor: 'pointer',
                          boxShadow: isSelected ? '0 0 0 2px rgba(37,99,235,0.25)' : 'none',
                          transition: 'all 0.15s ease'
                        }}
                      >
                        {chip}
                      </button>
                    );
                  })}
                </div>
              </div>

              {/* Phone & Email Row */}
              <div className="responsive-form-grid" style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '10px' }}>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '0.3rem' }}>
                    Phone
                  </label>
                  <input
                    type="text"
                    maxLength={25}
                    value={userProfileForm.phone}
                    onChange={(e) => setUserProfileForm({ ...userProfileForm, phone: e.target.value })}
                    placeholder="+91 98765 43210"
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light, #cbd5e1)',
                      background: 'var(--bg-input, #f8fafc)',
                      color: 'var(--text-primary, #0f172a)',
                      fontSize: '0.84rem',
                      outline: 'none',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
                <div>
                  <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '0.3rem' }}>
                    Email (Login)
                  </label>
                  <input
                    type="text"
                    disabled
                    value={currentUser?.email || ''}
                    style={{
                      width: '100%',
                      padding: '8px 12px',
                      borderRadius: '10px',
                      border: '1px solid var(--border-light, #cbd5e1)',
                      background: 'var(--bg-main, #f1f5f9)',
                      color: 'var(--text-muted, #94a3b8)',
                      fontSize: '0.84rem',
                      outline: 'none',
                      cursor: 'not-allowed',
                      boxSizing: 'border-box'
                    }}
                  />
                </div>
              </div>

              {/* Role & Department info pill */}
              <div style={{ display: 'flex', alignItems: 'center', gap: '8px', padding: '8px 12px', background: 'rgba(37,99,235,0.06)', borderRadius: '10px', border: '1px solid rgba(37,99,235,0.15)' }}>
                <Shield size={16} color="#2563eb" />
                <span style={{ fontSize: '0.75rem', color: '#1e40af', fontWeight: 600 }}>
                  Role: <strong>{currentUser?.role === 'admin' ? 'Company Admin' : 'Staff Member'}</strong> • Department: <strong>{currentUser?.department || 'General'}</strong>
                </span>
              </div>
            </>
          ) : (
            /* Preferences Tab */
            <div style={{ display: 'flex', flexDirection: 'column', gap: '1rem' }}>
              {/* Sound Toggle */}
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px', borderRadius: '12px', background: 'var(--bg-main, #f8fafc)', border: '1px solid var(--border-light, #e2e8f0)' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                  <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: '8px', background: chatSoundMuted ? 'rgba(239, 68, 68, 0.16)' : 'rgba(16, 185, 129, 0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                    {chatSoundMuted ? <VolumeX size={18} color="#ef4444" /> : <Volume2 size={18} color="#10b981" />}
                  </div>
                  <div style={{ minWidth: 0 }}>
                    <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>Chat Notification Chime</div>
                    <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>Play subtle audio pop on incoming messages</div>
                  </div>
                </div>
                <ToggleSwitch
                  checked={!chatSoundMuted}
                  onChange={(nextEnabled) => {
                    const nextMuted = !nextEnabled;
                    setChatSoundMuted(nextMuted);
                    if (typeof localStorage !== 'undefined') localStorage.setItem('elite_chat_sound_muted', String(nextMuted));
                    if (nextEnabled) soundEffects.playChatReceive?.();
                  }}
                  accent="emerald"
                  ariaLabel="Toggle Chat Notification Chime"
                />
              </div>

              {/* Browser & Mobile Push Notifications */}
              {(() => {
                const isPushGranted = typeof Notification !== 'undefined' && Notification.permission === 'granted';
                return (
                  <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', gap: '12px', padding: '12px', borderRadius: '12px', background: 'var(--bg-main, #f8fafc)', border: '1px solid var(--border-light, #e2e8f0)' }}>
                    <div style={{ display: 'flex', alignItems: 'center', gap: '10px', minWidth: 0 }}>
                      <div style={{ width: 34, height: 34, flexShrink: 0, borderRadius: '8px', background: isPushGranted ? 'rgba(16, 185, 129, 0.16)' : 'rgba(59, 130, 246, 0.16)', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
                        <Bell size={18} color={isPushGranted ? '#10b981' : '#3b82f6'} />
                      </div>
                      <div style={{ minWidth: 0 }}>
                        <div style={{ fontSize: '0.86rem', fontWeight: 700, color: 'var(--text-primary)' }}>Push Notifications (Mobile &amp; Desktop)</div>
                        <div style={{ fontSize: '0.74rem', color: 'var(--text-muted)' }}>System push alerts on iPhone, Android &amp; Desktop when app is in background</div>
                      </div>
                    </div>
                    <ToggleSwitch
                      checked={isPushGranted}
                      onChange={async (next) => {
                        try {
                          if (!next) {
                            if (typeof webPushClient.unsubscribeFromPush === 'function') {
                              await webPushClient.unsubscribeFromPush(currentUser?._id || currentUser?.id);
                            } else if (typeof navigator !== 'undefined' && 'serviceWorker' in navigator) {
                              const reg = await navigator.serviceWorker.ready;
                              const sub = await reg.pushManager?.getSubscription?.();
                              if (sub) await sub.unsubscribe();
                            }
                            showToast('Push Notifications Disabled', 'Background push alerts paused for this device.', 'info');
                            return;
                          }
                          const res = await webPushClient.subscribeToPush(currentUser?._id || currentUser?.id);
                          if (res?.success) {
                            soundEffects.playMilestone?.();
                            showToast('Push Notifications Active', 'This device is now registered for background push alerts.', 'success');
                          } else {
                            showToast('Push Setup Notice', res?.message || 'Could not enable push notifications.', 'warning');
                          }
                        } catch (err) {
                          showToast('Push Error', err?.message || 'Failed to update push notification setting.', 'error');
                        }
                      }}
                      accent="emerald"
                      ariaLabel="Enable Push Notifications"
                    />
                  </div>
                );
              })()}
            </div>
          )}
        </div>

        {/* Modal Footer */}
        <div
          style={{
            padding: '0.9rem 1.4rem',
            borderTop: '1px solid var(--border-light, #e2e8f0)',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '8px',
            background: 'var(--bg-main, #f8fafc)'
          }}
        >
          <button
            type="button"
            onClick={() => setShowUserSettingsModal(false)}
            style={{
              padding: '8px 16px',
              borderRadius: '10px',
              border: '1px solid var(--border-light, #cbd5e1)',
              background: 'var(--bg-card, #ffffff)',
              color: 'var(--text-secondary, #64748b)',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={savingProfile}
            onClick={handleSaveUserProfile}
            style={{
              padding: '8px 22px',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)',
              color: '#ffffff',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: savingProfile ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 14px rgba(37,99,235,0.35)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            {savingProfile ? (
              <>
                <RefreshCw size={14} className="spin-loader" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check size={14} />
                <span>Save Changes</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

{/* ── WHATSAPP-STYLE GROUP SETTINGS & DETAILS MODAL ── */ }
{
  showGroupSettingsModal && activeGroup && (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 9999,
        background: 'rgba(15, 23, 42, 0.7)',
        backdropFilter: 'blur(6px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem'
      }}
      onClick={() => setShowGroupSettingsModal(false)}
    >
      <div
        className="glass-panel"
        style={{
          width: '100%',
          maxWidth: 500,
          maxHeight: '90vh',
          borderRadius: '20px',
          overflow: 'hidden',
          display: 'flex',
          flexDirection: 'column',
          boxShadow: '0 24px 60px rgba(0,0,0,0.3)',
          background: 'var(--bg-card, #ffffff)',
          border: '1px solid var(--border-light, #e2e8f0)',
          animation: 'scrollBottomEntrance 0.2s cubic-bezier(0.16, 1, 0.3, 1)'
        }}
        onClick={(e) => e.stopPropagation()}
      >
        {/* Header */}
        <div
          style={{
            padding: '1.2rem 1.4rem',
            borderBottom: '1px solid var(--border-light, #e2e8f0)',
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)',
            color: '#ffffff'
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.65rem' }}>
            <div
              style={{
                width: 38,
                height: 38,
                borderRadius: '10px',
                background: 'rgba(255,255,255,0.2)',
                display: 'flex',
                alignItems: 'center',
                justifyContent: 'center',
                color: '#ffffff'
              }}
            >
              <Settings size={20} />
            </div>
            <div>
              <h3 style={{ margin: 0, fontSize: '1.1rem', fontWeight: 800, color: '#ffffff' }}>
                Group Settings
              </h3>
              <p style={{ margin: 0, fontSize: '0.74rem', color: 'rgba(255,255,255,0.85)', fontWeight: 500 }}>
                Edit group subject, description, department and icon
              </p>
            </div>
          </div>

          <button
            type="button"
            onClick={() => setShowGroupSettingsModal(false)}
            style={{
              background: 'rgba(255,255,255,0.15)',
              border: 'none',
              color: '#ffffff',
              width: 30,
              height: 30,
              borderRadius: '50%',
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'center',
              cursor: 'pointer'
            }}
            title="Close"
          >
            <X size={16} />
          </button>
        </div>

        {/* Body */}
        <div style={{ padding: '1.2rem 1.4rem', overflowY: 'auto', flex: 1, display: 'flex', flexDirection: 'column', gap: '1.1rem' }}>
          {/* Group Icon with Camera Badge */}
          <div style={{ display: 'flex', flexDirection: 'column', alignItems: 'center', gap: '0.5rem' }}>
            <div style={{ position: 'relative' }}>
              <div
                style={{
                  width: 80,
                  height: 80,
                  borderRadius: '50%',
                  background: groupSettingsForm.avatarUrl
                    ? 'transparent'
                    : 'linear-gradient(135deg, #3b82f6 0%, #1d4ed8 100%)',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  fontSize: '1.8rem',
                  fontWeight: 800,
                  boxShadow: '0 8px 24px rgba(37,99,235,0.2)',
                  border: '3px solid var(--bg-card, #ffffff)',
                  overflow: 'hidden'
                }}
              >
                {groupSettingsForm.avatarUrl ? (
                  <img
                    src={groupSettingsForm.avatarUrl}
                    alt="Group Icon"
                    style={{ width: '100%', height: '100%', objectFit: 'cover' }}
                  />
                ) : (
                  <Building2 size={36} color="#ffffff" />
                )}
              </div>

              <label
                style={{
                  position: 'absolute',
                  bottom: 0,
                  right: 0,
                  width: 28,
                  height: 28,
                  borderRadius: '50%',
                  background: '#2563eb',
                  color: '#ffffff',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  cursor: 'pointer',
                  boxShadow: '0 2px 8px rgba(37,99,235,0.35)',
                  border: '2px solid #ffffff'
                }}
                title="Upload Group Photo"
              >
                <Camera size={14} />
                <input
                  type="file"
                  accept="image/*"
                  style={{ display: 'none' }}
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    try {
                      const reader = new FileReader();
                      reader.onload = (loadEvt) => {
                        setGroupSettingsForm((prev) => ({
                          ...prev,
                          avatarUrl: loadEvt.target.result
                        }));
                      };
                      reader.readAsDataURL(file);
                    } catch (err) {
                      console.error('Failed to read group photo', err);
                    }
                  }}
                />
              </label>
            </div>

            {groupSettingsForm.avatarUrl && (
              <button
                type="button"
                onClick={() => setGroupSettingsForm((prev) => ({ ...prev, avatarUrl: '' }))}
                style={{
                  background: 'none',
                  border: 'none',
                  color: '#ef4444',
                  fontSize: '0.74rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  padding: '2px 8px'
                }}
              >
                Remove Group Photo
              </button>
            )}
          </div>

          {/* Group Name */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '0.3rem' }}>
              Group Name *
            </label>
            <input
              type="text"
              maxLength={100}
              value={groupSettingsForm.name}
              onChange={(e) => setGroupSettingsForm({ ...groupSettingsForm, name: e.target.value })}
              placeholder="e.g. Production Team, Design Studio"
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-light, #cbd5e1)',
                background: 'var(--bg-input, #f8fafc)',
                color: 'var(--text-primary, #0f172a)',
                fontSize: '0.88rem',
                fontWeight: 600,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Group Description */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '0.3rem' }}>
              Group Description
            </label>
            <textarea
              rows={3}
              maxLength={500}
              value={groupSettingsForm.description}
              onChange={(e) => setGroupSettingsForm({ ...groupSettingsForm, description: e.target.value })}
              placeholder="Describe the objective or topics for this group channel..."
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-light, #cbd5e1)',
                background: 'var(--bg-input, #f8fafc)',
                color: 'var(--text-primary, #0f172a)',
                fontSize: '0.86rem',
                outline: 'none',
                resize: 'none',
                boxSizing: 'border-box'
              }}
            />
          </div>

          {/* Department */}
          <div>
            <label style={{ display: 'block', fontSize: '0.78rem', fontWeight: 700, color: 'var(--text-primary, #0f172a)', marginBottom: '0.3rem' }}>
              Department / Operational Unit
            </label>
            <select
              value={groupSettingsForm.department}
              onChange={(e) => setGroupSettingsForm({ ...groupSettingsForm, department: e.target.value })}
              style={{
                width: '100%',
                padding: '9px 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-light, #cbd5e1)',
                background: 'var(--bg-input, #f8fafc)',
                color: 'var(--text-primary, #0f172a)',
                fontSize: '0.86rem',
                fontWeight: 600,
                outline: 'none',
                boxSizing: 'border-box'
              }}
            >
              {['Production', 'Digital Print', 'Design', 'Stitching', 'Sales', 'Accounts', 'General', 'Management'].map((dept) => (
                <option key={dept} value={dept}>{dept}</option>
              ))}
            </select>
          </div>

          {/* Members Quick Link */}
          <div
            style={{
              display: 'flex',
              alignItems: 'center',
              justifyContent: 'space-between',
              padding: '10px 14px',
              borderRadius: '12px',
              background: 'rgba(37,99,235,0.06)',
              border: '1px solid rgba(37,99,235,0.18)'
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '8px' }}>
              <Users size={16} color="#2563eb" />
              <span style={{ fontSize: '0.82rem', fontWeight: 700, color: '#1e40af' }}>
                {activeGroup?.members?.length || 0} Members in Group
              </span>
            </div>
            <button
              type="button"
              onClick={() => {
                setShowGroupSettingsModal(false);
                handleOpenMembers();
              }}
              style={{
                background: 'none',
                border: 'none',
                color: '#2563eb',
                fontSize: '0.78rem',
                fontWeight: 800,
                cursor: 'pointer'
              }}
            >
              Manage Members →
            </button>
          </div>
        </div>

        {/* Footer */}
        <div
          style={{
            padding: '0.9rem 1.4rem',
            borderTop: '1px solid var(--border-light, #e2e8f0)',
            display: 'flex',
            justifyContent: 'flex-end',
            alignItems: 'center',
            gap: '8px',
            background: 'var(--bg-main, #f8fafc)'
          }}
        >
          <button
            type="button"
            onClick={() => setShowGroupSettingsModal(false)}
            style={{
              padding: '8px 16px',
              borderRadius: '10px',
              border: '1px solid var(--border-light, #cbd5e1)',
              background: 'var(--bg-card, #ffffff)',
              color: 'var(--text-secondary, #64748b)',
              fontSize: '0.84rem',
              fontWeight: 600,
              cursor: 'pointer'
            }}
          >
            Cancel
          </button>
          <button
            type="button"
            disabled={savingGroupSettings}
            onClick={handleSaveGroupSettings}
            style={{
              padding: '8px 22px',
              borderRadius: '10px',
              border: 'none',
              background: 'linear-gradient(135deg, #1e40af 0%, #2563eb 100%)',
              color: '#ffffff',
              fontSize: '0.84rem',
              fontWeight: 700,
              cursor: savingGroupSettings ? 'not-allowed' : 'pointer',
              boxShadow: '0 4px 14px rgba(37,99,235,0.35)',
              display: 'flex',
              alignItems: 'center',
              gap: '6px'
            }}
          >
            {savingGroupSettings ? (
              <>
                <RefreshCw size={14} className="spin-loader" />
                <span>Saving...</span>
              </>
            ) : (
              <>
                <Check size={14} />
                <span>Save Group Details</span>
              </>
            )}
          </button>
        </div>
      </div>
    </div>
  )
}

{/* WhatsApp-Style Full Profile Photo (DP) Viewer */ }
{
  dpViewerTarget && typeof document !== 'undefined' && ReactDOM.createPortal(
    <div
      onClick={() => setDpViewerTarget(null)}
      style={{
        position: 'fixed',
        inset: 0,
        zIndex: 100020,
        background: 'rgba(4, 7, 16, 0.88)',
        backdropFilter: 'blur(14px)',
        WebkitBackdropFilter: 'blur(14px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1.25rem',
      }}
    >
      <div
        className="erp-dp-lightbox-card"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: 'min(380px, 92vw)',
          background: 'rgba(15, 23, 42, 0.96)',
          border: '1px solid rgba(148, 163, 184, 0.28)',
          borderRadius: '20px',
          padding: '1.25rem',
          textAlign: 'center',
          color: '#f8fafc',
          boxShadow: '0 28px 70px rgba(0, 0, 0, 0.72)',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: '0.9rem' }}>
          <div style={{ textAlign: 'left' }}>
            <div style={{ fontWeight: 800, fontSize: '1rem', color: '#f8fafc' }}>{dpViewerTarget.name}</div>
            <div style={{ fontSize: '0.74rem', color: dpViewerTarget.isOnline ? '#34d399' : '#94a3b8' }}>
              {dpViewerTarget.isDirect ? (dpViewerTarget.isOnline ? 'Online' : 'Offline') : ''} {dpViewerTarget.subtitle ? `· ${dpViewerTarget.subtitle}` : ''}
            </div>
          </div>
          <button
            type="button"
            onClick={() => setDpViewerTarget(null)}
            style={{ background: 'rgba(148,163,184,0.16)', border: 'none', color: '#e2e8f0', borderRadius: '50%', width: 32, height: 32, cursor: 'pointer', display: 'inline-flex', alignItems: 'center', justifyContent: 'center' }}
          >
            <X size={16} />
          </button>
        </div>

        <div style={{
          width: '260px',
          height: '260px',
          maxWidth: '72vw',
          maxHeight: '72vw',
          margin: '0 auto 1rem',
          borderRadius: '22px',
          overflow: 'hidden',
          background: 'linear-gradient(135deg, #1e40af 0%, #38bdf8 100%)',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'center',
          fontSize: '4.5rem',
          fontWeight: 900,
          color: '#ffffff',
          border: '2px solid rgba(56, 189, 248, 0.4)',
        }}>
          {dpViewerTarget.avatarUrl ? (
            <img src={dpViewerTarget.avatarUrl} alt={dpViewerTarget.name} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
          ) : (
            (dpViewerTarget.name || 'E').charAt(0).toUpperCase()
          )}
        </div>

        <div style={{ display: 'flex', justifyContent: 'center', gap: '0.6rem' }}>
          <button
            type="button"
            onClick={() => { setDpViewerTarget(null); startCall('voice'); }}
            style={{ padding: '0.5rem 0.9rem', borderRadius: '10px', border: '1px solid rgba(56, 189, 248, 0.35)', background: 'rgba(37, 99, 235, 0.25)', color: '#93c5fd', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Phone size={14} /> Voice
          </button>
          <button
            type="button"
            onClick={() => { setDpViewerTarget(null); startCall('video'); }}
            style={{ padding: '0.5rem 0.9rem', borderRadius: '10px', border: '1px solid rgba(16, 185, 129, 0.35)', background: 'rgba(16, 185, 129, 0.2)', color: '#6ee7b7', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Video size={14} /> Video
          </button>
          <button
            type="button"
            onClick={() => { setDpViewerTarget(null); setShowChatInfoDrawer(true); }}
            style={{ padding: '0.5rem 0.9rem', borderRadius: '10px', border: '1px solid rgba(148, 163, 184, 0.3)', background: 'rgba(30, 41, 59, 0.85)', color: '#f8fafc', fontWeight: 700, fontSize: '0.8rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: '6px' }}
          >
            <Info size={14} /> Info
          </button>
        </div>
      </div>
    </div>,
    document.body
  )
}

{/* WhatsApp-Style Contact / Group Info & Settings Drawer */ }
{
  showChatInfoDrawer && activeGroup && typeof document !== 'undefined' && ReactDOM.createPortal(
    <>
      <div
        onClick={() => setShowChatInfoDrawer(false)}
        style={{ position: 'fixed', inset: 0, zIndex: 100005, background: 'rgba(2, 6, 23, 0.58)', backdropFilter: 'blur(4px)' }}
      />
      <aside
        className="erp-drawer-slide-in"
        style={{
          position: 'fixed',
          top: 0,
          right: 0,
          bottom: 0,
          width: 'min(390px, 94vw)',
          background: 'rgba(11, 17, 32, 0.97)',
          backdropFilter: 'blur(22px)',
          WebkitBackdropFilter: 'blur(22px)',
          borderLeft: '1px solid rgba(148, 163, 184, 0.24)',
          zIndex: 100006,
          display: 'flex',
          flexDirection: 'column',
          color: '#f8fafc',
          boxShadow: '-14px 0 40px rgba(0, 0, 0, 0.6)',
        }}
      >
        {(() => {
          const uid = String(currentUser?._id || currentUser?.id || '');
          const isDirectChat = activeGroup.type === 'direct';
          const peer = isDirectChat
            ? (activeGroup.members || []).find((m) => String(typeof m === 'object' ? (m._id || m.id) : m) !== uid)
            : null;
          const peerObj = typeof peer === 'object' ? peer : null;
          const titleName = isDirectChat
            ? (peerObj?.name || peerObj?.username || activeGroup.name || 'Direct Chat')
            : (activeGroup.name || 'Group');
          const avatar = isDirectChat ? (peerObj?.avatarUrl || '') : (activeGroup.avatarUrl || '');
          const isMuted = Array.isArray(activeGroup.mutedBy) && activeGroup.mutedBy.some((m) => String(m?.userId?._id || m?.userId || m) === uid);
          const isArch = Array.isArray(activeGroup.archivedBy) && activeGroup.archivedBy.some((id) => String(id?._id || id?.id || id) === uid);
          const isPinnedRoom = Boolean(activeGroup.isPinned || (Array.isArray(activeGroup.pinnedBy) && activeGroup.pinnedBy.some((id) => String(id?._id || id?.id || id) === uid)));

          const infoBtn = (icon, label, onClick, accent = 'var(--text-primary, #f8fafc)') => (
            <button
              type="button"
              onClick={() => { setShowChatInfoDrawer(false); onClick(); }}
              style={{
                display: 'flex',
                alignItems: 'center',
                gap: '10px',
                width: '100%',
                padding: '10px 12px',
                borderRadius: '10px',
                border: '1px solid var(--border-light, rgba(148, 163, 184, 0.14))',
                background: 'var(--bg-card, rgba(15, 23, 42, 0.72))',
                color: accent,
                fontSize: '0.82rem',
                fontWeight: 600,
                cursor: 'pointer',
                textAlign: 'left',
              }}
            >
              {icon}
              <span>{label}</span>
            </button>
          );

          return (
            <>
              <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '1rem 1.15rem', borderBottom: '1px solid rgba(148, 163, 184, 0.18)' }}>
                <span style={{ fontWeight: 800, fontSize: '0.95rem' }}>{isDirectChat ? 'Contact Info' : 'Group Info'}</span>
                <button
                  type="button"
                  onClick={() => setShowChatInfoDrawer(false)}
                  style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}
                >
                  <X size={18} />
                </button>
              </div>

              <div style={{ flex: 1, overflowY: 'auto', padding: '1.1rem', display: 'flex', flexDirection: 'column', gap: '1rem' }}>
                {/* Profile Card with Clickable DP */}
                <div style={{ textAlign: 'center', padding: '0.75rem', borderRadius: '14px', background: 'rgba(15, 23, 42, 0.75)', border: '1px solid rgba(148, 163, 184, 0.18)' }}>
                  <div
                    role="button"
                    tabIndex={0}
                    title="Click to enlarge DP"
                    onClick={() => setDpViewerTarget({
                      name: titleName,
                      avatarUrl: avatar,
                      subtitle: isDirectChat ? (peerObj?.role || 'Team Member') : `${activeGroup.members?.length || 0} members`,
                      isOnline: isDirectChat && peerObj?._id ? onlineUserIds.has(String(peerObj._id)) : false,
                      isDirect: isDirectChat,
                    })}
                    style={{
                      width: 86,
                      height: 86,
                      margin: '0 auto 0.65rem',
                      borderRadius: '50%',
                      overflow: 'hidden',
                      cursor: 'pointer',
                      background: 'linear-gradient(135deg, #38bdf8 0%, #2563eb 100%)',
                      display: 'flex',
                      alignItems: 'center',
                      justifyContent: 'center',
                      fontSize: '2rem',
                      fontWeight: 900,
                      color: '#ffffff',
                      border: '2px solid rgba(56, 189, 248, 0.45)',
                    }}
                  >
                    {avatar ? (
                      <img src={avatar} alt={titleName} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                    ) : (
                      titleName.charAt(0).toUpperCase()
                    )}
                  </div>
                  <div style={{ fontWeight: 800, fontSize: '1.05rem', color: '#f8fafc' }}>{titleName}</div>
                  <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: '2px' }}>
                    {isDirectChat ? (peerObj?.email || peerObj?.role || 'Direct Message') : `Group • ${activeGroup.members?.length || 0} ${(activeGroup.members?.length || 0) === 1 ? 'member' : 'members'}`}
                  </div>
                </div>

                {/* Media & Messages */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Media &amp; Messages</div>
                  {infoBtn(<Folder size={15} color="#38bdf8" />, 'Shared Gallery (Media, Docs, Links)', () => setShowGalleryModal(true))}
                  {infoBtn(<Star size={15} color="#fbbf24" />, 'Starred Messages', () => setShowStarredModal(true))}
                  {infoBtn(<FileText size={15} color="#a78bfa" />, 'Export Chat Log', () => handleExportChatLog())}
                </div>

                {/* Chat Controls */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Chat Preferences</div>
                  {infoBtn(<Pin size={15} color="#f59e0b" />, isPinnedRoom ? 'Unpin Chat from Top' : 'Pin Chat to Top', async () => {
                    try {
                      const res = await api.togglePinChatRoom(activeGroup._id);
                      if (res?.success) {
                        const nextPinned = Boolean(res.isPinned);
                        const updatePinnedList = (g) => {
                          const curr = Array.isArray(g.pinnedBy) ? g.pinnedBy.filter((id) => String(id?._id || id?.id || id) !== uid) : [];
                          return { ...g, isPinned: nextPinned, pinnedBy: nextPinned ? [...curr, uid] : curr };
                        };
                        setGroups((prev) => prev.map((g) => (String(g._id) === String(activeGroup._id) ? updatePinnedList(g) : g)));
                        setActiveGroup((prev) => (prev && String(prev._id) === String(activeGroup._id) ? updatePinnedList(prev) : prev));
                        showToast(nextPinned ? 'Chat Pinned' : 'Chat Unpinned', nextPinned ? 'Moved to the top of your chat list.' : 'Removed from pinned chats.', 'success');
                      } else {
                        showToast('Pin Failed', res?.message || 'Could not update pin status.', 'error');
                      }
                    } catch (err) {
                      showToast('Pin Failed', err?.message || 'Could not pin this chat.', 'error');
                    }
                  })}
                  {infoBtn(<MessageSquare size={15} color="#38bdf8" />, 'Mark as Unread', async () => {
                    try {
                      const res = await api.toggleMarkChatUnread(activeGroup._id, true);
                      if (res?.success) {
                        setGroups((prev) => prev.map((g) => String(g._id) === String(activeGroup._id) ? { ...g, unreadBy: [...(g.unreadBy || []), uid] } : g));
                        setActiveGroup(null);
                        showToast('Marked as Unread', 'Conversation marked unread.', 'info');
                      }
                    } catch (err) {
                      showToast('Error', err?.message || 'Could not mark chat as unread.', 'error');
                    }
                  })}
                  {infoBtn(<VolumeX size={15} color="#f59e0b" />, isMuted ? 'Unmute Chat Notifications' : 'Mute Chat Notifications', async () => {
                    try {
                      const nextMuted = !isMuted;
                      const res = await api.toggleMuteChatRoom(activeGroup._id, nextMuted);
                      if (res?.success) {
                        const updateMuted = (g) => {
                          const curr = Array.isArray(g.mutedBy) ? g.mutedBy.filter((m) => String(m?.userId?._id || m?.userId || m) !== uid) : [];
                          return { ...g, mutedBy: nextMuted ? [...curr, { userId: uid }] : curr };
                        };
                        setGroups((prev) => prev.map((g) => (String(g._id) === String(activeGroup._id) ? updateMuted(g) : g)));
                        setActiveGroup((prev) => (prev && String(prev._id) === String(activeGroup._id) ? updateMuted(prev) : prev));
                        showToast(nextMuted ? 'Chat Muted' : 'Chat Unmuted', nextMuted ? 'Notifications muted for this chat.' : 'Notifications enabled for this chat.', 'info');
                      }
                      fetchGroups(true);
                    } catch (err) {
                      showToast('Mute Failed', err?.message || 'Could not update mute status.', 'error');
                    }
                  })}
                  {/* Quick Mute Duration Pills (1h / 8h / Always) */}
                  <div style={{ display: 'flex', gap: '6px', padding: '0 2px 4px', flexWrap: 'wrap' }}>
                    {[
                      { label: 'Mute 1h', mins: 60 },
                      { label: 'Mute 8h', mins: 480 },
                      { label: 'Always', mins: null }
                    ].map((opt) => (
                      <button
                        key={opt.label}
                        type="button"
                        onClick={async () => {
                          try {
                            const res = await api.toggleMuteChatRoom(activeGroup._id, true, opt.mins);
                            if (res?.success) {
                              const mutedUntil = opt.mins ? new Date(Date.now() + opt.mins * 60000).toISOString() : null;
                              const updateMuted = (g) => {
                                const curr = Array.isArray(g.mutedBy) ? g.mutedBy.filter((m) => String(m?.userId?._id || m?.userId || m) !== uid) : [];
                                return { ...g, mutedBy: [...curr, { userId: uid, mutedUntil }] };
                              };
                              setGroups((prev) => prev.map((g) => (String(g._id) === String(activeGroup._id) ? updateMuted(g) : g)));
                              setActiveGroup((prev) => (prev && String(prev._id) === String(activeGroup._id) ? updateMuted(prev) : prev));
                              soundEffects.playGlassWhoosh?.();
                              showToast('Chat Muted', opt.mins ? `Muted for ${opt.mins === 60 ? '1 hour' : '8 hours'}.` : 'Muted until you unmute.', 'info');
                            }
                            fetchGroups(true);
                          } catch (err) {
                            showToast('Mute Failed', err?.message || 'Could not mute chat.', 'error');
                          }
                        }}
                        style={{
                          flex: 1,
                          minWidth: '64px',
                          padding: '5px 8px',
                          borderRadius: '8px',
                          border: '1px solid rgba(245, 158, 11, 0.35)',
                          background: 'rgba(245, 158, 11, 0.12)',
                          color: '#fbbf24',
                          fontSize: '0.72rem',
                          fontWeight: 700,
                          cursor: 'pointer'
                        }}
                      >
                        {opt.label}
                      </button>
                    ))}
                  </div>
                  {infoBtn(chatSoundMuted ? <Volume2 size={15} color="#10b981" /> : <VolumeX size={15} color="#ef4444" />, chatSoundMuted ? 'Unmute Sound' : 'Mute Sound', () => {
                    const next = !chatSoundMuted;
                    setChatSoundMuted(next);
                    if (typeof localStorage !== 'undefined') localStorage.setItem('elite_chat_sound_muted', String(next));
                    showToast(next ? 'Sound Muted' : 'Sound Enabled', next ? 'Chat notification sounds muted.' : 'Chat notification sounds enabled.', 'info');
                  })}
                  {infoBtn(<Archive size={15} color="#94a3b8" />, isArch ? 'Unarchive Chat' : 'Archive Chat', async () => {
                    try {
                      const nextArch = !isArch;
                      const res = await api.toggleArchiveChatRoom(activeGroup._id, nextArch);
                      if (res?.success) {
                        setGroups((prev) => prev.map((g) => {
                          if (String(g._id) !== String(activeGroup._id)) return g;
                          const curr = Array.isArray(g.archivedBy) ? g.archivedBy.filter((id) => String(id?._id || id?.id || id) !== uid) : [];
                          return { ...g, archivedBy: nextArch ? [...curr, uid] : curr };
                        }));
                        if (nextArch) setActiveGroup(null);
                        showToast(nextArch ? 'Chat Archived' : 'Chat Unarchived', nextArch ? 'Moved out of active chats.' : 'Restored to active chats.', 'info');
                      }
                      fetchGroups(true);
                    } catch (err) {
                      showToast('Archive Failed', err?.message || 'Could not update archive status.', 'error');
                    }
                  })}
                </div>

                {/* Privacy & Security */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Privacy &amp; Security</div>
                  {infoBtn(<Lock size={15} color="#fbbf24" />, 'Chat Lock (PIN)', () => setLockModalState({ mode: 'manage', room: activeGroup }))}
                  {infoBtn(<Shield size={15} color="#22c55e" />, 'Encryption (E2EE) & Security Code', () => setShowE2EEModal(true))}
                  {infoBtn(<Settings size={15} color="#94a3b8" />, 'Privacy, Auto-Download & Storage', () => setShowChatSettingsModal(true))}
                  {infoBtn(<Volume2 size={15} color="#38bdf8" />, 'Custom Notification Tone', () => setShowToneModal(true))}
                </div>

                {/* Group & Broadcast Actions */}
                <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                  <div style={{ fontSize: '0.7rem', fontWeight: 800, color: '#94a3b8', textTransform: 'uppercase', letterSpacing: '0.06em' }}>Groups &amp; Broadcasts</div>
                  {!isDirectChat && infoBtn(<Settings size={15} color="#f59e0b" />, 'Group Settings', () => handleOpenGroupSettings())}
                  {!isDirectChat && infoBtn(<Users size={15} color="#0ea5e9" />, `Members (${activeGroup.members?.length || 0})`, () => handleOpenMembers())}
                  {!isDirectChat && infoBtn(<CheckSquare size={15} color="#3874ff" />, 'Group Tasks & Kanban', () => {
                    setTaskGroupFilter({
                      groupId: activeGroup._id,
                      name: activeGroup.name,
                      department: activeGroup.department,
                      members: activeGroup.members?.map((m) => typeof m === 'object' ? (m._id || m.id) : m) || [],
                    });
                    setMainTab('task');
                  })}
                  {infoBtn(<Share2 size={15} color="#22c55e" />, 'Group Invite Link & Join', () => setShowInviteModal(true))}
                  {infoBtn(<Layers size={15} color="#a78bfa" />, 'Communities & Sub-Groups', () => setShowCommunityModal(true))}
                  {infoBtn(<Radio size={15} color="#f59e0b" />, 'New Broadcast List', () => setShowBroadcastModal(true))}
                  {infoBtn(<PhoneCall size={15} color="#4ade80" />, 'Create Shareable Call Link', () => setShowCallLinkModal(true))}
                </div>
              </div>
            </>
          );
        })()}
      </aside>
    </>,
    document.body
  )
}

{/* WebRTC Remote Audio Player (auto-plays incoming voice on speaker) */ }
<audio ref={remoteAudioRef} autoPlay style={{ display: 'none' }} />
    </div >
  );
}
