import React, { useEffect, useState } from 'react';
import { Image as ImageIcon, FileText, Link2, Trash2, X, ExternalLink, CheckSquare, Square, HardDrive } from 'lucide-react';
import api from '../../services/api';

const formatBytes = (b = 0) => {
  if (!b) return '0 KB';
  if (b < 1024 * 1024) return `${(b / 1024).toFixed(1)} KB`;
  return `${(b / (1024 * 1024)).toFixed(2)} MB`;
};

/**
 * Room Media, Links & Docs Tabbed Gallery with Per-Chat Storage Cleanup
 */
export function ChatMediaGalleryModal({ roomId, roomName, onDeletedMessages, onClose }) {
  const [tab, setTab] = useState('media'); // 'media' | 'docs' | 'links'
  const [data, setData] = useState({ media: [], docs: [], links: [], stats: {} });
  const [loading, setLoading] = useState(true);
  const [selectedIds, setSelectedIds] = useState([]);
  const [deleting, setDeleting] = useState(false);

  const loadGallery = async () => {
    setLoading(true);
    try {
      const res = await api.getRoomMediaGallery(roomId);
      if (res?.success && res.data) {
        setData(res.data);
      }
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    if (roomId) loadGallery();
  }, [roomId]);

  const toggleSelect = (msgId) => {
    setSelectedIds((prev) => (prev.includes(msgId) ? prev.filter((id) => id !== msgId) : [...prev, msgId]));
  };

  const handleBulkClean = async () => {
    if (selectedIds.length === 0) return;
    if (!window.confirm(`Delete ${selectedIds.length} selected item(s) from "${roomName}" to free storage?`)) return;
    setDeleting(true);
    try {
      const res = await api.bulkChatMessageAction('delete', selectedIds);
      if (res?.success) {
        setSelectedIds([]);
        await loadGallery();
        if (onDeletedMessages) onDeletedMessages(selectedIds);
      }
    } finally {
      setDeleting(false);
    }
  };

  const { media = [], docs = [], links = [], stats = {} } = data;

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(2, 6, 23, 0.78)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 9999,
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '640px',
          maxHeight: '88vh',
          background: '#0f172a',
          border: '1px solid rgba(148,163,184,0.22)',
          borderRadius: '16px',
          padding: '1.15rem',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.8rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div>
            <div style={{ fontWeight: 700, fontSize: '1rem', display: 'flex', alignItems: 'center', gap: 6 }}>
              <HardDrive size={17} color="#38bdf8" /> Media, Docs & Links — {roomName}
            </div>
            <div style={{ fontSize: '0.75rem', color: '#94a3b8', marginTop: 2 }}>
              Total stored: <strong style={{ color: '#e2e8f0' }}>{formatBytes(stats.totalBytes || 0)}</strong> · {stats.mediaCount || 0} media · {stats.docsCount || 0} docs · {stats.linksCount || 0} links
            </div>
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        {/* Tab Bar + Cleanup Button */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem' }}>
          <div style={{ display: 'flex', gap: '0.4rem' }}>
            {[
              { id: 'media', label: `Media (${media.length})`, icon: <ImageIcon size={13} /> },
              { id: 'docs', label: `Docs (${docs.length})`, icon: <FileText size={13} /> },
              { id: 'links', label: `Links (${links.length})`, icon: <Link2 size={13} /> },
            ].map((item) => (
              <button
                key={item.id}
                type="button"
                onClick={() => { setTab(item.id); setSelectedIds([]); }}
                style={{
                  padding: '0.4rem 0.75rem',
                  borderRadius: '999px',
                  border: tab === item.id ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.22)',
                  background: tab === item.id ? 'rgba(56,189,248,0.16)' : 'transparent',
                  color: tab === item.id ? '#38bdf8' : '#cbd5e1',
                  fontWeight: 600,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                {item.icon} {item.label}
              </button>
            ))}
          </div>

          {selectedIds.length > 0 && (
            <button
              type="button"
              disabled={deleting}
              onClick={handleBulkClean}
              style={{
                padding: '0.4rem 0.85rem',
                borderRadius: '9px',
                border: 'none',
                background: '#dc2626',
                color: '#fff',
                fontWeight: 700,
                fontSize: '0.78rem',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 5,
              }}
            >
              <Trash2 size={13} /> Delete Selected ({selectedIds.length})
            </button>
          )}
        </div>

        {/* Scrollable Content */}
        <div style={{ flex: 1, overflowY: 'auto', minHeight: '220px' }}>
          {loading ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>Loading chat media gallery...</div>
          ) : tab === 'media' ? (
            media.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>No images or videos shared in this chat yet.</div>
            ) : (
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(125px, 1fr))', gap: '0.6rem' }}>
                {media.map((item) => {
                  const isSel = selectedIds.includes(item.messageId);
                  const isVideo = (item.mimeType || '').startsWith('video/') || (item.fileType || '').includes('video');
                  return (
                    <div
                      key={item.messageId}
                      style={{
                        position: 'relative',
                        borderRadius: '10px',
                        overflow: 'hidden',
                        border: isSel ? '2px solid #38bdf8' : '1px solid rgba(148,163,184,0.2)',
                        background: '#020617',
                        aspectRatio: '1',
                      }}
                    >
                      {isVideo ? (
                        <video src={item.fileUrl} style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      ) : (
                        <img src={item.fileUrl} alt={item.fileName} loading="lazy" style={{ width: '100%', height: '100%', objectFit: 'cover' }} />
                      )}
                      <button
                        type="button"
                        onClick={() => toggleSelect(item.messageId)}
                        style={{
                          position: 'absolute',
                          top: 6,
                          left: 6,
                          background: 'rgba(15,23,42,0.82)',
                          border: 'none',
                          borderRadius: '6px',
                          padding: '3px',
                          color: isSel ? '#38bdf8' : '#e2e8f0',
                          cursor: 'pointer',
                        }}
                        title="Select for cleanup"
                      >
                        {isSel ? <CheckSquare size={15} /> : <Square size={15} />}
                      </button>
                      <a
                        href={item.fileUrl}
                        target="_blank"
                        rel="noreferrer"
                        style={{
                          position: 'absolute',
                          bottom: 4,
                          right: 4,
                          background: 'rgba(15,23,42,0.82)',
                          borderRadius: '6px',
                          padding: '2px 5px',
                          fontSize: '0.66rem',
                          color: '#fff',
                          textDecoration: 'none',
                        }}
                      >
                        {formatBytes(item.fileSize)}
                      </a>
                    </div>
                  );
                })}
              </div>
            )
          ) : tab === 'docs' ? (
            docs.length === 0 ? (
              <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>No documents or audio files shared in this chat yet.</div>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
                {docs.map((doc) => {
                  const isSel = selectedIds.includes(doc.messageId);
                  return (
                    <div
                      key={doc.messageId}
                      style={{
                        display: 'flex',
                        alignItems: 'center',
                        gap: '0.6rem',
                        padding: '0.6rem 0.75rem',
                        borderRadius: '10px',
                        background: 'rgba(30,41,59,0.55)',
                        border: isSel ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.16)',
                      }}
                    >
                      <button
                        type="button"
                        onClick={() => toggleSelect(doc.messageId)}
                        style={{ background: 'none', border: 'none', color: isSel ? '#38bdf8' : '#94a3b8', cursor: 'pointer', padding: 2 }}
                      >
                        {isSel ? <CheckSquare size={16} /> : <Square size={16} />}
                      </button>
                      <FileText size={16} color="#38bdf8" />
                      <div style={{ flex: 1, minWidth: 0 }}>
                        <div style={{ fontWeight: 600, fontSize: '0.84rem', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>{doc.fileName}</div>
                        <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>{doc.senderName} · {formatBytes(doc.fileSize)}</div>
                      </div>
                      <a href={doc.fileUrl} target="_blank" rel="noreferrer" style={{ color: '#38bdf8', fontSize: '0.78rem', fontWeight: 600, textDecoration: 'none', display: 'inline-flex', alignItems: 'center', gap: 4 }}>
                        Open <ExternalLink size={12} />
                      </a>
                    </div>
                  );
                })}
              </div>
            )
          ) : links.length === 0 ? (
            <div style={{ textAlign: 'center', padding: '2rem', color: '#94a3b8' }}>No links shared in this chat yet.</div>
          ) : (
            <div style={{ display: 'flex', flexDirection: 'column', gap: '0.45rem' }}>
              {links.map((lk, idx) => (
                <a
                  key={`${lk.messageId}-${idx}`}
                  href={lk.url}
                  target="_blank"
                  rel="noreferrer"
                  style={{
                    display: 'flex',
                    flexDirection: 'column',
                    gap: '0.2rem',
                    padding: '0.65rem 0.8rem',
                    borderRadius: '10px',
                    background: 'rgba(30,41,59,0.55)',
                    border: '1px solid rgba(148,163,184,0.16)',
                    textDecoration: 'none',
                    color: '#f8fafc',
                  }}
                >
                  <div style={{ fontWeight: 700, fontSize: '0.84rem', color: '#38bdf8', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }}>
                    {lk.title || lk.url}
                  </div>
                  <div style={{ fontSize: '0.72rem', color: '#94a3b8' }}>
                    {lk.domain || 'Link'} · Shared by {lk.senderName}
                  </div>
                </a>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}

export default ChatMediaGalleryModal;
