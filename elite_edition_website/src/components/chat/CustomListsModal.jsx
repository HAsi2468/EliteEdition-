import React, { useState } from 'react';
import { ListFilter, Plus, Trash2, X, Check } from 'lucide-react';

const LIST_COLORS = ['#38bdf8', '#22c55e', '#f59e0b', '#ec4899', '#a855f7'];

/**
 * Custom Sidebar Chat Filter Lists Modal
 * Lets users create custom WhatsApp-style chat tabs (e.g. Dispatch, Urgent Parties)
 * and select which conversations belong in each list.
 */
export function CustomListsModal({ customLists = [], groups = [], onSaveLists, onClose }) {
  const [lists, setLists] = useState(() => customLists.map((l) => ({ ...l, roomIds: (l.roomIds || []).map(String) })));
  const [newName, setNewName] = useState('');
  const [newColor, setNewColor] = useState(LIST_COLORS[0]);
  const [editingId, setEditingId] = useState(null);
  const [saving, setSaving] = useState(false);

  const handleCreate = (e) => {
    e.preventDefault();
    const clean = newName.trim();
    if (!clean) return;
    const item = {
      id: `list_${Date.now()}`,
      name: clean,
      color: newColor,
      roomIds: [],
    };
    setLists((prev) => [...prev, item]);
    setEditingId(item.id);
    setNewName('');
  };

  const toggleRoomInList = (listId, roomId) => {
    const rId = String(roomId);
    setLists((prev) =>
      prev.map((l) => {
        if (l.id !== listId) return l;
        const exists = l.roomIds.includes(rId);
        return { ...l, roomIds: exists ? l.roomIds.filter((x) => x !== rId) : [...l.roomIds, rId] };
      })
    );
  };

  const handleSaveAll = async () => {
    setSaving(true);
    try {
      await onSaveLists(lists);
      onClose();
    } finally {
      setSaving(false);
    }
  };

  const activeEditList = lists.find((l) => l.id === editingId) || lists[0] || null;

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
        zIndex: 10002,
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '500px',
          maxHeight: '88vh',
          overflowY: 'auto',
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
          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <ListFilter size={17} color="#38bdf8" /> Custom Chat Filter Lists
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        <form onSubmit={handleCreate} style={{ display: 'flex', gap: '0.45rem', alignItems: 'center' }}>
          <input
            type="text"
            placeholder="New list name (e.g. Dispatch, Urgent)"
            value={newName}
            onChange={(e) => setNewName(e.target.value)}
            style={{
              flex: 1,
              padding: '0.5rem 0.75rem',
              borderRadius: '9px',
              border: '1px solid rgba(148,163,184,0.25)',
              background: 'rgba(30,41,59,0.65)',
              color: '#f8fafc',
              fontSize: '0.84rem',
            }}
          />
          <button
            type="submit"
            style={{ padding: '0.5rem 0.85rem', borderRadius: '9px', border: 'none', background: '#2563eb', color: '#fff', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4 }}
          >
            <Plus size={14} /> Add
          </button>
        </form>

        <div style={{ display: 'flex', gap: '0.35rem', flexWrap: 'wrap' }}>
          {LIST_COLORS.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setNewColor(c)}
              style={{
                width: 20,
                height: 20,
                borderRadius: '50%',
                background: c,
                border: newColor === c ? '2px solid #fff' : 'none',
                cursor: 'pointer',
              }}
            />
          ))}
        </div>

        {lists.length > 0 && (
          <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
            {lists.map((l) => (
              <div
                key={l.id}
                onClick={() => setEditingId(l.id)}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 6,
                  padding: '0.35rem 0.65rem',
                  borderRadius: '999px',
                  background: activeEditList?.id === l.id ? 'rgba(56,189,248,0.18)' : 'rgba(30,41,59,0.65)',
                  border: `1px solid ${activeEditList?.id === l.id ? l.color : 'rgba(148,163,184,0.22)'}`,
                  fontSize: '0.78rem',
                  fontWeight: 600,
                  cursor: 'pointer',
                }}
              >
                <span style={{ width: 8, height: 8, borderRadius: '50%', background: l.color }} />
                {l.name} ({l.roomIds.length})
                <button
                  type="button"
                  onClick={(e) => {
                    e.stopPropagation();
                    setLists((prev) => prev.filter((x) => x.id !== l.id));
                  }}
                  style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0, display: 'inline-flex' }}
                >
                  <Trash2 size={12} />
                </button>
              </div>
            ))}
          </div>
        )}

        {activeEditList && (
          <div style={{ border: '1px solid rgba(148,163,184,0.18)', borderRadius: '10px', padding: '0.6rem', maxHeight: '190px', overflowY: 'auto' }}>
            <div style={{ fontSize: '0.74rem', fontWeight: 700, color: '#94a3b8', marginBottom: '0.4rem' }}>
              CHATS IN &ldquo;{activeEditList.name.toUpperCase()}&rdquo;
            </div>
            {groups.filter((g) => !g.isVirtual).map((g) => {
              const checked = activeEditList.roomIds.includes(String(g._id));
              return (
                <label key={g._id} style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', fontSize: '0.82rem', padding: '0.28rem 0.35rem', cursor: 'pointer' }}>
                  <span>{g.name}</span>
                  <input type="checkbox" checked={checked} onChange={() => toggleRoomInList(activeEditList.id, g._id)} style={{ accentColor: activeEditList.color }} />
                </label>
              );
            })}
          </div>
        )}

        <button
          type="button"
          disabled={saving}
          onClick={handleSaveAll}
          style={{
            width: '100%',
            padding: '0.6rem',
            borderRadius: '10px',
            border: 'none',
            background: 'linear-gradient(135deg, #2563eb, #1d4ed8)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.85rem',
            cursor: 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Check size={15} /> {saving ? 'Saving...' : 'Save Lists'}
        </button>
      </div>
    </div>
  );
}

export default CustomListsModal;
