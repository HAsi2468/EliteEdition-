import React, { useState, useEffect, useRef, useMemo, useCallback } from 'react';
import { api, getBaseUrl } from '../services/api';
import { loadModuleCache, saveModuleCache, getActiveCacheUserId } from '../services/erpDB';
import {
  PlusCircle, Plus, Search, RefreshCw, Edit2, Trash2, X, Save, Image,
  Eye, FileText, ChevronLeft, ChevronRight, CheckCircle, AlertCircle,
  Layers, BookOpen, ChevronDown, Check, Sparkles, ShieldAlert, Palette, User, SlidersHorizontal
} from 'lucide-react';
import { COLOR_NAMES, getColorHex, detectDominantColors } from '../utils/colors';
import imageCompression from 'browser-image-compression';
import { triggerPushNotification, triggerGlobalDataRefresh } from './NotificationToast';
import { formatDateDDMMYYYY } from '../utils/dateUtils';
import {
  ERP_DEEPLINK_EVENT,
  peekErpDeepLink,
  clearErpDeepLink,
} from '../utils/erpDeepLink';
import { matchSearchQuery } from '../utils/searchUtils';
import { triggerEliteAlert, triggerEliteConfirm } from './EliteModalDialog';
import UnifiedFilterPopover from './common/UnifiedFilterPopover';

import PKDOrdersImportModal from './PKDOrdersImportModal';
import DesignMaster from './DesignMaster';
import DesignerScreen from './DesignerScreen';
import { R2_PUBLIC_BASE, convertDriveUrl, getImageCandidates, ACCEPTED_IMAGE_FORMATS, isTiffFile } from '../utils/imageUrlHelper';
import DesignImage from './DesignImage';
import InfiniteScrollPagination from './InfiniteScrollPagination';
import QuickActionMenu from './common/QuickActionMenu';
import { EntityBrandBadge } from './common/EntityBrandBadge';

// Image compression helper
function compressAndConvertToBase64(file, maxWidth = 900, maxHeight = 900, quality = 0.7) {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.readAsDataURL(file);
    reader.onload = (event) => {
      const img = new window.Image();
      img.src = event.target.result;
      img.onload = () => {
        let width = img.width;
        let height = img.height;
        if (width > maxWidth || height > maxHeight) {
          if (width > height) {
            height = Math.round((height * maxWidth) / width);
            width = maxWidth;
          } else {
            width = Math.round((width * maxHeight) / height);
            height = maxHeight;
          }
        }
        const canvas = document.createElement('canvas');
        canvas.width = width;
        canvas.height = height;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(img, 0, 0, width, height);
        resolve(canvas.toDataURL('image/jpeg', quality));
      };
      img.onerror = (err) => reject(err);
    };
    reader.onerror = (err) => reject(err);
  });
}

const BLANK_DESIGN = {
  designName: '',
  designerName: '',
  colourMatching: '',
  fabricName: '',
  fusingTemp: '',
  speed: '',
  machineProfiles: {},
  colors: '',
  panna: '',
  pass: '',
  category: '',
  imageUrl: '',
  imageUrl2: '',
  notes: '',
  status: 'Active',
  parties: [],
  partySkuId: '',
  sizeSalesRates: {
    xs_34: 0, s_36: 0, m_38: 0, l_40: 0, xl_42: 0,
    xl2_44: 0, xl3_46: 0, xl4_48: 0, xl5_50: 0, xl6_52: 0
  },
  top100: '',
  sleeve100: '',
  bottom100: '',
  dupatta100: '',
  cut100: '',
  totalMtr100: '',
  setCopy100: '',
};

// Form Field Component
function FormField({ label, name, value, onChange, placeholder, type = 'text', options, required, step, min, max }) {
  const showColorPreview = name === 'colors' && getColorHex(value);
  const inputStep = step !== undefined ? step : (type === 'number' ? 'any' : undefined);
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', flex: '1 1 calc(50% - 0.5rem)', minWidth: '180px' }}>
      <label htmlFor={`field-${name}`} style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
        {label} {required && <span style={{ color: 'var(--danger)' }}>*</span>}
      </label>
      <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', width: '100%' }}>
        <div style={{ flex: 1, display: 'flex', flexDirection: 'column', width: '100%' }}>
          {options ? (
            <>
              <input 
                id={`field-${name}`}
                type={type}
                step={inputStep}
                min={min}
                max={max}
                name={name} 
                value={value ?? ''} 
                onChange={onChange} 
                list={`${name}-options`}
                placeholder={placeholder || 'Select or type...'}
                required={required}
                aria-label={label}
                style={{ padding: '0.5rem 0.7rem', fontSize: '0.85rem', width: '100%' }}
              />
              <datalist id={`${name}-options`}>
                {options.filter(o => o).map(o => <option key={o} value={o} />)}
              </datalist>
            </>
          ) : (
            <input
              id={`field-${name}`}
              type={type}
              step={inputStep}
              min={min}
              max={max}
              name={name}
              value={value ?? ''}
              onChange={onChange}
              placeholder={placeholder}
              required={required}
              aria-label={label}
              style={{ padding: '0.5rem 0.7rem', fontSize: '0.85rem', width: '100%' }}
            />
          )}
        </div>
        {showColorPreview && (
          <div style={{
            width: '28px',
            height: '28px',
            borderRadius: 'var(--radius-sm)',
            backgroundColor: getColorHex(value),
            border: '1px solid var(--border-light)',
            boxShadow: 'var(--shadow-sm)',
            flexShrink: 0
          }} title={value} />
        )}
      </div>
    </div>
  );
}

// Multi-Select Component for Parties (Clients) - from Settings -> Parties (Clients)
function PartyMultiSelect({ label = "Parties (Clients)", selected = [], options = [], onChange }) {
  const [isOpen, setIsOpen] = useState(false);
  const [searchTerm, setSearchTerm] = useState('');
  const [customPartyInput, setCustomPartyInput] = useState('');
  const containerRef = useRef(null);

  useEffect(() => {
    const handleOutsideClick = (e) => {
      if (containerRef.current && !containerRef.current.contains(e.target)) {
        setIsOpen(false);
      }
    };
    if (isOpen) {
      document.addEventListener('mousedown', handleOutsideClick);
    }
    return () => {
      document.removeEventListener('mousedown', handleOutsideClick);
    };
  }, [isOpen]);

  const toggleParty = (party) => {
    if (!party) return;
    const exists = selected.includes(party);
    const updated = exists ? selected.filter(p => p !== party) : [...selected, party];
    onChange(updated);
  };

  const allUniqueOptions = Array.from(new Set([...options, ...selected])).filter(Boolean);
  const filteredOptions = allUniqueOptions.filter(opt =>
    opt.toLowerCase().includes(searchTerm.toLowerCase().trim())
  );

  const removeParty = (party, e) => {
    e.stopPropagation();
    onChange(selected.filter(p => p !== party));
  };

  const handleSelectAll = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const newSelected = Array.from(new Set([...selected, ...filteredOptions]));
    onChange(newSelected);
  };

  const handleClearAll = (e) => {
    e.preventDefault();
    e.stopPropagation();
    onChange([]);
  };

  const handleAddCustom = (e) => {
    e.preventDefault();
    e.stopPropagation();
    const trimmed = customPartyInput.trim();
    if (trimmed && !selected.includes(trimmed)) {
      onChange([...selected, trimmed]);
      setCustomPartyInput('');
    }
  };

  return (
    <div ref={containerRef} style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', flex: '1 1 calc(50% - 0.5rem)', minWidth: '220px', position: 'relative' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <label style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {label}
        </label>
        {selected.length > 0 && (
          <span style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--primary)', background: 'rgba(59, 130, 246, 0.1)', padding: '1px 6px', borderRadius: '4px' }}>
            {selected.length} Selected
          </span>
        )}
      </div>

      {/* Main trigger box */}
      <div
        onClick={() => setIsOpen(prev => !prev)}
        style={{
          minHeight: '38px',
          padding: '0.4rem 0.6rem',
          borderRadius: 'var(--radius-sm)',
          border: isOpen ? '1px solid var(--primary)' : '1px solid var(--border-light)',
          background: 'var(--input-bg, rgba(255, 255, 255, 0.04))',
          display: 'flex',
          alignItems: 'center',
          justifyContent: 'space-between',
          cursor: 'pointer',
          gap: '0.4rem',
          flexWrap: 'wrap',
          boxShadow: isOpen ? '0 0 0 2px rgba(59, 130, 246, 0.2)' : 'none',
          transition: 'all 0.15s ease'
        }}
      >
        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', alignItems: 'center', flex: 1 }}>
          {selected.length === 0 ? (
            <span style={{ color: 'var(--text-muted)', fontSize: '0.82rem' }}>
              Select party name(s)...
            </span>
          ) : (
            selected.map(party => (
              <span
                key={party}
                style={{
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: '4px',
                  background: 'rgba(59, 130, 246, 0.15)',
                  border: '1px solid rgba(59, 130, 246, 0.35)',
                  color: '#60a5fa',
                  padding: '2px 7px',
                  borderRadius: '4px',
                  fontSize: '0.75rem',
                  fontWeight: 600
                }}
              >
                {party}
                <button
                  type="button"
                  onClick={(e) => removeParty(party, e)}
                  style={{
                    background: 'none',
                    border: 'none',
                    color: '#93c5fd',
                    cursor: 'pointer',
                    padding: 0,
                    fontSize: '0.85rem',
                    lineHeight: 1,
                    display: 'flex',
                    alignItems: 'center'
                  }}
                  title={`Remove ${party}`}
                >
                  ×
                </button>
              </span>
            ))
          )}
        </div>
        <ChevronDown
          size={16}
          style={{
            color: 'var(--text-muted)',
            transform: isOpen ? 'rotate(180deg)' : 'none',
            transition: 'transform 0.15s ease',
            flexShrink: 0
          }}
        />
      </div>

      {/* Dropdown Menu */}
      {isOpen && (
        <div
          style={{
            position: 'absolute',
            top: 'calc(100% + 4px)',
            left: 0,
            right: 0,
            zIndex: 9999,
            background: '#ffffff',
            border: '1px solid var(--border-light, #e2e8f0)',
            borderRadius: 'var(--radius-md, 8px)',
            boxShadow: '0 10px 25px rgba(0, 0, 0, 0.1)',
            overflow: 'hidden',
            display: 'flex',
            flexDirection: 'column',
            maxHeight: '280px'
          }}
          onClick={(e) => e.stopPropagation()}
        >
          {/* Search bar inside dropdown */}
          <div style={{ padding: '0.5rem', borderBottom: '1px solid #e2e8f0', display: 'flex', gap: '0.4rem', alignItems: 'center', background: '#f8fafc' }}>
            <Search size={14} style={{ color: '#64748b' }} />
            <input
              id="party-multiselect-search"
              name="partyMultiselectSearch"
              aria-label="Filter party names"
              type="text"
              value={searchTerm}
              onChange={e => setSearchTerm(e.target.value)}
              placeholder="Filter party names..."
              style={{
                width: '100%',
                padding: '0.35rem 0.5rem',
                fontSize: '0.8rem',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '4px',
                color: '#0f172a',
                outline: 'none'
              }}
              autoFocus
            />
          </div>

          {/* Quick Actions */}
          <div style={{ display: 'flex', justifyContent: 'space-between', padding: '0.4rem 0.75rem', background: '#f1f5f9', borderBottom: '1px solid #e2e8f0', fontSize: '0.72rem' }}>
            <button
              type="button"
              onClick={handleSelectAll}
              style={{ background: 'none', border: 'none', color: '#2563eb', cursor: 'pointer', fontWeight: 700 }}
            >
              Select All
            </button>
            <button
              type="button"
              onClick={handleClearAll}
              style={{ background: 'none', border: 'none', color: '#64748b', cursor: 'pointer', fontWeight: 600 }}
            >
              Clear All
            </button>
          </div>

          {/* Parties List */}
          <div style={{ overflowY: 'auto', flex: 1, padding: '0.3rem 0', maxHeight: '200px' }}>
            {filteredOptions.length === 0 ? (
              <div style={{ padding: '0.8rem', textAlign: 'center', color: '#64748b', fontSize: '0.78rem' }}>
                {searchTerm ? 'No parties matching search.' : 'No parties found in Settings → Parties (Clients).'}
              </div>
            ) : (
              filteredOptions.map(party => {
                const isSelected = selected.includes(party);
                const partyChkId = `party-chk-${party.toLowerCase().replace(/[^a-z0-9]/g, '-')}`;
                return (
                  <label
                    key={party}
                    htmlFor={partyChkId}
                    onClick={(e) => {
                      e.preventDefault();
                      toggleParty(party);
                    }}
                    style={{
                      display: 'flex',
                      alignItems: 'center',
                      gap: '0.65rem',
                      padding: '0.45rem 0.75rem',
                      cursor: 'pointer',
                      background: isSelected ? '#eff6ff' : 'transparent',
                      color: isSelected ? '#1d4ed8' : '#1e293b',
                      fontSize: '0.82rem',
                      fontWeight: isSelected ? 700 : 500,
                      transition: 'background 0.1s ease'
                    }}
                    onMouseEnter={(e) => {
                      if (!isSelected) e.currentTarget.style.background = '#f8fafc';
                    }}
                    onMouseLeave={(e) => {
                      if (!isSelected) e.currentTarget.style.background = 'transparent';
                    }}
                  >
                    <input
                      id={partyChkId}
                      name={partyChkId}
                      aria-label={`Select party ${party}`}
                      type="checkbox"
                      checked={isSelected}
                      onChange={() => {}}
                      style={{ 
                        width: '16px',
                        height: '16px',
                        minHeight: '16px',
                        cursor: 'pointer', 
                        accentColor: '#2563eb',
                        margin: 0,
                        flexShrink: 0
                      }}
                    />
                    <span style={{ flex: 1, userSelect: 'none' }}>{party}</span>
                    {isSelected && <Check size={14} style={{ color: '#2563eb', flexShrink: 0 }} />}
                  </label>
                );
              })
            )}
          </div>

          {/* Quick Add Custom Party */}
          <div style={{ padding: '0.45rem 0.65rem', borderTop: '1px solid #e2e8f0', background: '#f8fafc', display: 'flex', gap: '0.4rem', alignItems: 'center' }}>
            <input
              id="catalogue-custom-party-input"
              name="catalogueCustomPartyInput"
              aria-label="Add custom party name"
              type="text"
              value={customPartyInput}
              onChange={e => setCustomPartyInput(e.target.value)}
              onKeyDown={e => { if (e.key === 'Enter') handleAddCustom(e); }}
              placeholder="+ Add party name..."
              style={{
                flex: 1,
                padding: '0.35rem 0.5rem',
                fontSize: '0.78rem',
                background: '#ffffff',
                border: '1px solid #cbd5e1',
                borderRadius: '4px',
                color: '#0f172a',
                outline: 'none'
              }}
            />
            <button
              type="button"
              onClick={handleAddCustom}
              style={{
                padding: '0.35rem 0.7rem',
                fontSize: '0.75rem',
                fontWeight: 700,
                background: '#2563eb',
                color: '#ffffff',
                border: 'none',
                borderRadius: '4px',
                cursor: 'pointer'
              }}
            >
              Add
            </button>
          </div>
        </div>
      )}
    </div>
  );
}

// Image Input Component with Drag & Drop / File Select / Live Preview
function DesignImageField({ label, name, value, onChange, placeholder }) {
  const raw = value || '';
  const [mode, setMode] = useState(raw && !raw.startsWith('data:') ? 'url' : 'file'); // 'file' or 'url'
  const fileInputRef = useRef(null);

  const processAndUploadFile = async (file) => {
    if (!file) return;
    if (isTiffFile(file)) {
      alert('TIFF files (.tif, .tiff) are not allowed. Please upload JPG, PNG, WEBP, or standard image formats.');
      if (fileInputRef.current) fileInputRef.current.value = '';
      return;
    }
    try {
      // 1. Convert file to compressed Base64 immediately so preview loads 100% instantly
      const base64 = await compressAndConvertToBase64(file);
      onChange({ target: { name, value: base64 } });

      // 2. Try background server upload
      try {
        const options = { maxSizeMB: 1.5, maxWidthOrHeight: 2048, useWebWorker: true };
        const compressedFile = await imageCompression(file, options);
        const res = await api.uploadImage(compressedFile);
        if (res && res.url) {
          // If server upload returned a CDN or server URL, upgrade to it
          onChange({ target: { name, value: res.url } });
        }
      } catch (uploadErr) {
        console.warn('[DesignImageField] Background server upload warning:', uploadErr.message);
      }
    } catch (err) {
      alert('Failed to process image file: ' + err.message);
    }
  };

  const handleFileChange = async (e) => {
    const file = e.target.files[0];
    await processAndUploadFile(file);
  };

  const handleClear = () => {
    onChange({ target: { name, value: '' } });
    if (fileInputRef.current) fileInputRef.current.value = '';
  };

  const isBase64 = raw.startsWith('data:');
  const directUrl = isBase64 ? raw : convertDriveUrl(raw);

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem', flex: '1 1 100%' }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
        <label style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase', letterSpacing: '0.04em' }}>
          {label}
        </label>
        <button
          type="button"
          onClick={() => {
            setMode(m => m === 'file' ? 'url' : 'file');
            handleClear();
          }}
          style={{ background: 'none', border: 'none', color: 'var(--primary)', fontSize: '0.7rem', fontWeight: 600, cursor: 'pointer', outline: 'none' }}
        >
          {mode === 'file' ? 'Paste Image URL instead' : 'Upload Image File instead'}
        </button>
      </div>

      {mode === 'file' ? (
        <div
          onClick={() => fileInputRef.current?.click()}
          onDragOver={(e) => e.preventDefault()}
          onDrop={async (e) => {
            e.preventDefault();
            const file = e.dataTransfer.files[0];
            if (file && file.type.startsWith('image/')) {
              await processAndUploadFile(file);
            }
          }}
          style={{
            border: '2px dashed var(--border-light)',
            borderRadius: 'var(--radius-sm)',
            padding: '1.25rem',
            textAlign: 'center',
            cursor: 'pointer',
            background: 'rgba(255,255,255,0.01)',
            transition: 'border-color 0.2s',
            display: 'flex',
            flexDirection: 'column',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.5rem'
          }}
          onMouseEnter={(e) => e.currentTarget.style.borderColor = 'var(--primary)'}
          onMouseLeave={(e) => e.currentTarget.style.borderColor = 'var(--border-light)'}
        >
          <input
            id="catalogue-file-upload-input"
            name="catalogueFileUpload"
            aria-label="Upload design image"
            type="file"
            ref={fileInputRef}
            onChange={handleFileChange}
            accept={ACCEPTED_IMAGE_FORMATS}
            style={{ display: 'none' }}
          />
          {directUrl ? (
            <div style={{ position: 'relative', display: 'inline-block' }}>
              <img
                src={directUrl}
                alt="Selected preview"
                style={{ maxHeight: '110px', maxWidth: '100%', objectFit: 'contain', borderRadius: '4px' }}
                onError={(e) => {
                  const currentSrc = e.target.src || '';
                  if (!e.target.dataset.retried) {
                    e.target.dataset.retried = '1';
                    if (currentSrc.endsWith('.jpg')) {
                      e.target.src = currentSrc.slice(0, -4) + '.jpeg';
                      return;
                    } else if (currentSrc.endsWith('.jpeg')) {
                      e.target.src = currentSrc.slice(0, -5) + '.jpg';
                      return;
                    } else if (currentSrc.endsWith('.png')) {
                      e.target.src = currentSrc.slice(0, -4) + '.jpeg';
                      return;
                    } else if (!currentSrc.includes('.')) {
                      e.target.src = currentSrc + '.jpeg';
                      return;
                    }
                  } else if (e.target.dataset.retried === '1') {
                    e.target.dataset.retried = '2';
                    if (currentSrc.endsWith('.jpeg')) {
                      e.target.src = currentSrc.slice(0, -5) + '.png';
                      return;
                    } else if (currentSrc.endsWith('.jpg')) {
                      e.target.src = currentSrc.slice(0, -4) + '.png';
                      return;
                    }
                  }
                  e.target.style.display = 'none';
                }}
              />
              <button
                type="button"
                onClick={(e) => {
                  e.stopPropagation();
                  handleClear();
                }}
                style={{
                  position: 'absolute', top: -8, right: -8,
                  background: 'var(--danger)', color: 'var(--text-primary)', border: 'none',
                  borderRadius: '50%', width: '20px', height: '20px',
                  display: 'flex', alignItems: 'center', justifyContent: 'center',
                  fontSize: '10px', cursor: 'pointer'
                }}
              >
                ✕
              </button>
            </div>
          ) : (
            <>
              <Image size={24} style={{ color: 'var(--text-muted)', opacity: 0.6 }} />
              <span style={{ fontSize: '0.78rem', color: 'var(--text-muted)' }}>
                Drag & Drop or <strong style={{ color: 'var(--primary)' }}>Browse</strong> to upload design image
              </span>
              <span style={{ fontSize: '0.65rem', color: 'var(--text-muted)', opacity: 0.7 }}>
                Supports JPG, PNG (automatically compressed client-side)
              </span>
            </>
          )}
        </div>
      ) : (
        <div style={{ display: 'flex', flexDirection: 'column', gap: '0.4rem' }}>
          <input
            id={`url-input-${name}`}
            type="text"
            name={name}
            value={raw}
            onChange={onChange}
            placeholder={placeholder}
            aria-label={label || 'Direct Image URL'}
            style={{ padding: '0.5rem 0.7rem', fontSize: '0.82rem', borderColor: directUrl ? 'rgba(52,211,153,0.4)' : undefined }}
          />
          {raw.includes('/folders/') && (
            <div style={{ fontSize: '0.7rem', color: 'var(--warning)', display: 'flex', gap: '0.3rem', alignItems: 'center' }}>
              ⚠️ Folder link detected. Copy direct link of individual files in Drive instead.
            </div>
          )}
          {directUrl && (
            <div style={{
              display: 'inline-flex',
              gap: '0.8rem',
              alignItems: 'center',
              borderRadius: 'var(--radius-sm)',
              border: '1px solid var(--border-light)',
              background: 'rgba(255,255,255,0.02)',
              padding: '0.5rem'
            }}>
              <img
                src={directUrl}
                alt="Preview"
                style={{ height: '60px', width: '60px', objectFit: 'cover', borderRadius: '4px', background: '#f8fafc', border: '1px solid #e2e8f0' }}
                onError={(e) => {
                  e.target.style.display = 'none';
                  e.target.nextSibling.style.display = 'block';
                }}
              />
              <div style={{ display: 'none', fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                🔒 CORS block (Will show in Print/PDF)
              </div>
              <span style={{ fontSize: '0.72rem', color: 'var(--success)', fontWeight: 600 }}>✓ Link Auto-Converted</span>
            </div>
          )}
        </div>
      )}
    </div>
  );
}

export default function DesignCatalogue({ department: rawDepartment, companyEntity, initialSubTab = 'catalogue', currentUser }) {
  const department = (rawDepartment === 'ethno_wear' || companyEntity === 'Ethno wear') ? 'ethno_wear' : rawDepartment;
  const userPerms = currentUser?.permissions || [];
  const hasSampleOnly = currentUser &&
    currentUser.role !== 'admin' &&
    (userPerms.includes('jobcards_sample') || userPerms.includes('designer_screen')) &&
    !userPerms.includes('jobcards_catalogue');
  const defaultSubTab = hasSampleOnly ? 'sample' : initialSubTab;
  const [activeSubTab, setActiveSubTab] = useState(defaultSubTab);

  useEffect(() => {
    if (initialSubTab) setActiveSubTab(initialSubTab);
  }, [initialSubTab]);

  const designerScreenRef = useRef(null);
  const [designs, setDesigns] = useState([]);
  const [failedImages, setFailedImages] = useState(new Set());
  const [categories, setCategories] = useState([]);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState('');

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

  useEffect(() => {
    if (initialSubTab) {
      setActiveSubTab(initialSubTab);
    }
  }, [initialSubTab]);
  
  useEffect(() => {
    const applyDeepLink = (dl) => {
      if (!dl || dl.moduleKey !== 'catalogue') return;
      setActiveSubTab('catalogue');
      setStatusFilter('All');
      if (dl.recordRef || dl.docNumber) {
        setSearch(String(dl.recordRef || dl.docNumber));
        setPage(1);
      }
      clearErpDeepLink(dl.recordId || dl.recordRef);
    };
    const pending = peekErpDeepLink('catalogue');
    if (pending) applyDeepLink(pending);
    const onDeepLink = (e) => applyDeepLink(e?.detail || peekErpDeepLink('catalogue'));
    window.addEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
    return () => window.removeEventListener(ERP_DEEPLINK_EVENT, onDeepLink);
  }, []);

  // Search & Filters
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState('All');
  const [colorFilter, setColorFilter] = useState('All');
  const [partyFilter, setPartyFilter] = useState('All');
  const [statusFilter, setStatusFilter] = useState('Active');
  const [sortBy, setSortBy] = useState('designName');
  const [sortOrder, setSortOrder] = useState('desc');
  
  // Pagination & Infinite Scroll State
  const [page, setPage] = useState(1);
  const [pages, setPages] = useState(1);
  const [total, setTotal] = useState(0);
  const [loadingMore, setLoadingMore] = useState(false);

  // Modal form states
  const [showForm, setShowForm] = useState(false);
  const [showPKDImportModal, setShowPKDImportModal] = useState(false);
  const [formDesign, setFormDesign] = useState(null); // null means New
  const [formVal, setFormVal] = useState({ ...BLANK_DESIGN });
  const [saving, setSaving] = useState(false);
  const [formError, setFormError] = useState('');
  const [allDesignsList, setAllDesignsList] = useState([]);

  const loadAllDesigns = useCallback(async () => {
    try {
      const res = await api.getDesigns({ department, limit: 2000 });
      if (res && res.data) {
        const cleanList = res.data.filter(d => {
          if (department === 'ethno_wear') {
            return d.department === 'ethno_wear' || /^EW-/i.test(d.designName || '') || d.companyEntity === 'Ethno wear';
          }
          if (department === 'stitching') {
            return d.department === 'stitching' || /^PKD-/i.test(d.designName || '');
          }
          return d.department !== 'stitching' && d.department !== 'ethno_wear' && !/^(PKD|EW)-/i.test(d.designName || '');
        });
        setAllDesignsList(cleanList);
      }
    } catch (e) {
      console.warn('Failed to load all designs for validation/filters', e);
    }
  }, [department]);

  useEffect(() => {
    loadAllDesigns();
  }, [loadAllDesigns]);

  // Dynamically compute filter options strictly from designs data present on this screen
  const availableCategories = useMemo(() => {
    const list = allDesignsList.length > 0 ? allDesignsList : designs;
    const set = new Set();
    list.forEach(d => {
      if (d.category && String(d.category).trim()) {
        set.add(String(d.category).trim());
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allDesignsList, designs]);

  const availableColors = useMemo(() => {
    const list = allDesignsList.length > 0 ? allDesignsList : designs;
    const set = new Set();
    list.forEach(d => {
      if (d.colors && String(d.colors).trim()) {
        String(d.colors).split(',').forEach(c => {
          const clean = c.trim();
          if (clean) set.add(clean);
        });
      }
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allDesignsList, designs]);

  const availableParties = useMemo(() => {
    const list = allDesignsList.length > 0 ? allDesignsList : designs;
    const set = new Set();
    list.forEach(d => {
      const pList = Array.isArray(d.parties) ? d.parties : (d.partyName || d.party ? [d.partyName || d.party] : []);
      pList.forEach(p => {
        const clean = String(p || '').trim();
        if (clean) set.add(clean);
      });
    });
    return Array.from(set).sort((a, b) => a.localeCompare(b));
  }, [allDesignsList, designs]);

  // Unified Filter Popover Categories Definition for Design Catalogue
  const catalogueFilters = useMemo(() => [
    {
      id: 'category',
      label: 'Category',
      icon: Layers,
      options: availableCategories
    },
    {
      id: 'color',
      label: 'Color',
      icon: Palette,
      options: availableColors
    },
    ...(department !== 'ethno_wear' ? [{
      id: 'party',
      label: 'Party (Client)',
      icon: User,
      options: availableParties
    }] : []),
    {
      id: 'status',
      label: 'Status',
      multi: false,
      options: ['Active', 'Inactive', 'All']
    }
  ], [availableCategories, availableColors, availableParties, department]);

  const catalogueFilterValues = useMemo(() => ({
    category: Array.isArray(categoryFilter) ? categoryFilter : (categoryFilter && categoryFilter !== 'All' ? [categoryFilter] : []),
    color: Array.isArray(colorFilter) ? colorFilter : (colorFilter && colorFilter !== 'All' ? [colorFilter] : []),
    party: Array.isArray(partyFilter) ? partyFilter : (partyFilter && partyFilter !== 'All' ? [partyFilter] : []),
    status: Array.isArray(statusFilter) ? statusFilter : (statusFilter && statusFilter !== 'All' ? [statusFilter] : ['Active'])
  }), [categoryFilter, colorFilter, partyFilter, statusFilter]);

  const handleFilterChange = (newVals) => {
    setCategoryFilter(newVals.category || []);
    setColorFilter(newVals.color || []);
    setPartyFilter(newVals.party || []);
    if (newVals.status !== undefined) {
      const sVal = Array.isArray(newVals.status) && newVals.status.length > 0 ? newVals.status[0] : (newVals.status || 'Active');
      setStatusFilter(sVal);
    }
    setPage(1);
  };

  const handleClearAllFilters = () => {
    setCategoryFilter([]);
    setColorFilter([]);
    setPartyFilter([]);
    setStatusFilter('All');
    setPage(1);
  };

  // Real-time unique design name check
  const isDuplicateName = useMemo(() => {
    const trimmed = String(formVal.designName || '').trim().toLowerCase();
    if (!trimmed) return false;
    return allDesignsList.some(d => 
      String(d.designName || '').trim().toLowerCase() === trimmed && 
      (!formDesign || d._id !== formDesign._id)
    );
  }, [formVal.designName, allDesignsList, formDesign]);

  // Auto-detect color state
  const [detectingColor, setDetectingColor] = useState(false);
  const [detectedColors, setDetectedColors] = useState(null);

  // Bulk auto-detect state
  const [bulkDetecting, setBulkDetecting] = useState(false);
  const [bulkProgress, setBulkProgress] = useState({ current: 0, total: 0, updated: 0, skipped: 0, failed: 0, log: [] });

  // Print Config state
  const [printConfig, setPrintConfig] = useState({
    categories: [], passes: [], parties: [], widths: [], fabrics: []
  });

  // Image zoom modal
  const [zoomImg, setZoomImg] = useState(null);

  useEffect(() => {
    const fetchConfig = async () => {
      try {
        const [printCfg, stitchingCfg] = await Promise.all([
          api.getPrintConfig().catch(() => ({})),
          api.getStitchingConfig().catch(() => ({}))
        ]);
        const isGarment = department === 'stitching' || department === 'ethno_wear';
        const activeCfg = isGarment ? stitchingCfg : printCfg;
        const combinedParties = Array.from(new Set([
          ...(printCfg?.parties || []),
          ...(stitchingCfg?.parties || []),
        ])).filter(Boolean).sort((a, b) => a.localeCompare(b));
        setPrintConfig({
          ...activeCfg,
          parties: combinedParties
        });
      } catch (err) {
        console.error('Failed to load settings:', err);
      }
    };

    const loadAll = (isSilent = false) => {
      // On background/focus refresh, NEVER wipe scrolled pages back to Page 1!
      if (isSilent && pageRef.current > 1) {
        fetchDesigns(true, 1, { preserveLoadedPages: true });
      } else {
        fetchDesigns(isSilent, 1);
      }
      loadAllDesigns();
      fetchCategories();
      fetchConfig();
    };

    loadAll(false);

    // Refresh immediately when new designs are added, edited, or deleted
    const handleDataRefresh = () => loadAll(true);
    window.addEventListener('elite-data-refresh', handleDataRefresh);

    // Refresh on window focus only if at least 60 seconds have elapsed and user hasn't scrolled deep
    let lastLoaded = Date.now();
    const handleFocus = () => {
      if (Date.now() - lastLoaded > 60000 && pageRef.current <= 1) {
        lastLoaded = Date.now();
        loadAll(true);
      }
    };
    window.addEventListener('focus', handleFocus);

    return () => {
      window.removeEventListener('elite-data-refresh', handleDataRefresh);
      window.removeEventListener('focus', handleFocus);
    };
  }, [search, categoryFilter, colorFilter, partyFilter, statusFilter, sortBy, sortOrder, department, activeSubTab]);

  const PAGE_SIZE = 36;
  const pageRef = useRef(page);
  pageRef.current = page;
  const pagesRef = useRef(pages);
  pagesRef.current = pages;
  const loadingMoreRef = useRef(false);
  const fetchSeqRef = useRef(0);

  const filterDeptDesigns = useCallback((rows) => {
    return (rows || []).filter(d => {
      if (department === 'ethno_wear') {
        return d.department === 'ethno_wear' || /^EW-/i.test(d.designName || '') || d.companyEntity === 'Ethno wear';
      }
      if (department === 'stitching') {
        return d.department === 'stitching' || /^PKD-/i.test(d.designName || '') || /stitching/i.test(d.category || '');
      }
      return d.department !== 'stitching' && d.department !== 'ethno_wear' && !/^(PKD|EW)-/i.test(d.designName || '');
    });
  }, [department]);

  const buildQueryParams = useCallback((targetPage, targetLimit) => ({
    search,
    category: Array.isArray(categoryFilter) ? (categoryFilter.length > 0 ? categoryFilter.join(',') : 'All') : categoryFilter,
    colors: Array.isArray(colorFilter) ? (colorFilter.length > 0 ? colorFilter.join(',') : 'All') : colorFilter,
    party: Array.isArray(partyFilter) ? (partyFilter.length > 0 ? partyFilter.join(',') : 'All') : partyFilter,
    status: statusFilter,
    department,
    sortBy,
    sortOrder,
    page: targetPage,
    limit: targetLimit,
  }), [search, categoryFilter, colorFilter, partyFilter, statusFilter, department, sortBy, sortOrder]);

  const fetchDesigns = async (isSilent = false, targetPage = 1, opts = {}) => {
    const seq = ++fetchSeqRef.current;
    // Cancel any in-flight loadMore lock on fresh filter/sort reset
    if (!opts.preserveLoadedPages) {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
    const loadedPages = Math.max(1, pageRef.current || 1);
    const effectiveLimit = opts.loadAll
      ? 2000
      : opts.preserveLoadedPages
        ? Math.min(2000, loadedPages * PAGE_SIZE)
        : PAGE_SIZE;
    const effectivePage = opts.preserveLoadedPages || opts.loadAll ? 1 : targetPage;
    const queryParams = buildQueryParams(effectivePage, effectiveLimit);
    const isDefaultDesignQuery = !String(queryParams.search || '').trim() &&
      queryParams.category === 'All' &&
      queryParams.colors === 'All' &&
      queryParams.party === 'All' &&
      queryParams.status === 'Active' &&
      targetPage === 1 &&
      !opts.loadAll &&
      !opts.preserveLoadedPages;
    const desCacheKey = `designs:${getActiveCacheUserId() || 'anon'}:${department || 'default'}`;

    let hadWarmDesigns = designs.length > 0;
    if (!isSilent && isDefaultDesignQuery && !hadWarmDesigns) {
      const cachedDes = await loadModuleCache(desCacheKey);
      if (seq !== fetchSeqRef.current) return;
      if (cachedDes && Array.isArray(cachedDes.designs) && cachedDes.designs.length > 0) {
        setDesigns(cachedDes.designs);
        setTotal(cachedDes.total || cachedDes.designs.length);
        setPages(cachedDes.pages || 1);
        pagesRef.current = cachedDes.pages || 1;
        hadWarmDesigns = true;
      }
    }

    if (!isSilent && !hadWarmDesigns) setLoading(true);
    setError('');
    try {
      const res = await api.getDesigns(queryParams);
      // Ignore stale out-of-order response
      if (seq !== fetchSeqRef.current) return;

      if (res && res.data) {
        const cleanData = filterDeptDesigns(res.data);
        const deduped = Array.from(new Map(cleanData.map(d => [String(d._id || d.id), d])).values());
        const serverTotal = Number(res.total) || deduped.length;
        const computedPages = Math.max(1, Math.ceil(serverTotal / PAGE_SIZE));
        const nextTotal = department === 'ethno_wear' ? deduped.length : serverTotal;
        const nextPages = opts.loadAll ? 1 : computedPages;

        setDesigns(deduped);
        setTotal(nextTotal);
        setPages(nextPages);
        pagesRef.current = nextPages;

        if (isDefaultDesignQuery) {
          saveModuleCache(desCacheKey, {
            designs: deduped,
            total: nextTotal,
            pages: nextPages
          });
        }

        const nextLoadedPage = opts.loadAll
          ? 1
          : opts.preserveLoadedPages
            ? Math.min(loadedPages, computedPages)
            : targetPage;
        setPage(nextLoadedPage);
        pageRef.current = nextLoadedPage;
      }
    } catch (err) {
      if (seq !== fetchSeqRef.current) return;
      if (!isSilent) setError(err.message || 'Failed to fetch designs');
      if (!opts.preserveLoadedPages) {
        setDesigns([]);
        setTotal(0);
      }
    } finally {
      if (seq === fetchSeqRef.current) {
        setLoading(false);
      }
    }
  };

  const loadMore = async () => {
    if (loadingMoreRef.current || pageRef.current >= pagesRef.current) return;
    const seqAtStart = fetchSeqRef.current;
    loadingMoreRef.current = true;
    setLoadingMore(true);
    try {
      const nextPage = pageRef.current + 1;
      const res = await api.getDesigns(buildQueryParams(nextPage, PAGE_SIZE));
      // Discard if filters/search changed while this page was loading
      if (seqAtStart !== fetchSeqRef.current) return;

      if (res && Array.isArray(res.data)) {
        const cleanMore = filterDeptDesigns(res.data);
        setDesigns(prev => {
          const map = new Map();
          prev.forEach(d => map.set(String(d._id || d.id), d));
          cleanMore.forEach(d => map.set(String(d._id || d.id), d));
          return Array.from(map.values());
        });
        const serverTotal = res.total !== undefined ? Number(res.total) : total;
        const computedPages = Math.max(1, Math.ceil(serverTotal / PAGE_SIZE));
        // If server returned empty page, stop infinite scroll cleanly
        const finalPage = res.data.length === 0 ? computedPages : nextPage;
        setPage(finalPage);
        pageRef.current = finalPage;
        setPages(computedPages);
        pagesRef.current = computedPages;
        if (res.total !== undefined) setTotal(serverTotal);
      }
    } catch (err) {
      console.warn('Failed to load more designs:', err);
    } finally {
      loadingMoreRef.current = false;
      setLoadingMore(false);
    }
  };

  const fetchCategories = async () => {
    try {
      const cats = await api.getDesignCategories({ department });
      setCategories(cats || []);
    } catch (e) {
      console.error(e);
    }
  };

  const openNew = async () => {
    setFormDesign(null);
    setFormVal({ ...BLANK_DESIGN });
    setFormError('');
    setDetectedColors(null);
    setShowForm(true);

    try {
      const res = await api.getNextDesignNumber({ department: department || 'digital_print' });
      if (res && res.nextDesignNo) {
        setFormVal(prev => ({ ...prev, designName: res.nextDesignNo }));
      }
    } catch (e) {
      console.warn('Failed to fetch next design number:', e);
    }
  };

  const openEdit = (d) => {
    setFormDesign(d);
    const existingParties = Array.isArray(d.parties)
      ? d.parties
      : (d.parties ? [d.parties] : (d.party ? [d.party] : []));
    setFormVal({
      ...BLANK_DESIGN,
      ...d,
      parties: existingParties,
      top100: (d.top100 !== undefined && d.top100 !== null && d.top100 !== 0) ? d.top100 : (d.top100 === 0 ? '' : ''),
      sleeve100: (d.sleeve100 !== undefined && d.sleeve100 !== null && d.sleeve100 !== 0) ? d.sleeve100 : (d.sleeve100 === 0 ? '' : ''),
      bottom100: (d.bottom100 !== undefined && d.bottom100 !== null && d.bottom100 !== 0) ? d.bottom100 : (d.bottom100 === 0 ? '' : ''),
      dupatta100: (d.dupatta100 !== undefined && d.dupatta100 !== null && d.dupatta100 !== 0) ? d.dupatta100 : (d.dupatta100 === 0 ? '' : ''),
      cut100: (d.cut100 !== undefined && d.cut100 !== null && d.cut100 !== 0) ? d.cut100 : (d.cut100 === 0 ? '' : ''),
      totalMtr100: (d.totalMtr100 !== undefined && d.totalMtr100 !== null && d.totalMtr100 !== 0) ? d.totalMtr100 : (d.totalMtr100 === 0 ? '' : ''),
      setCopy100: (d.setCopy100 !== undefined && d.setCopy100 !== null && d.setCopy100 !== 0) ? d.setCopy100 : (d.setCopy100 === 0 ? '' : ''),
      sizeSalesRates: d.sizeSalesRates || { ...BLANK_DESIGN.sizeSalesRates }
    });
    setFormError('');
    setDetectedColors(null);
    setShowForm(true);
  };

  // Auto-detect dominant color from the currently attached image
  const handleAutoDetectColor = async () => {
    const raw = formVal.imageUrl || '';
    if (!raw) {
      setFormError('Please upload or paste an image first, then detect colour.');
      return;
    }
    const isBase64 = raw.startsWith('data:');
    const imageSrc = isBase64 ? raw : (raw.startsWith('http') ? raw : convertDriveUrl(raw));
    if (!imageSrc) {
      setFormError('Could not resolve image URL. Please upload a file instead.');
      return;
    }

    setDetectingColor(true);
    setDetectedColors(null);
    setFormError('');
    try {
      const colors = await detectDominantColors(imageSrc, 3);
      setDetectedColors(colors);
      // Auto-fill the first (most dominant) color
      if (colors && colors.length > 0) {
        setFormVal(prev => ({ ...prev, colors: colors[0].name }));
      }
    } catch (err) {
      setFormError('⚠️ Auto-detect failed: ' + err.message);
    } finally {
      setDetectingColor(false);
    }
  };

  const handleFormChange = (e) => {
    const { name, value } = e.target;
    setFormVal(prev => ({ ...prev, [name]: value }));
  };

  const handleSizeSalesRateChange = (key, val) => {
    const num = parseFloat(val) || 0;
    setFormVal(prev => ({
      ...prev,
      sizeSalesRates: {
        ...(prev.sizeSalesRates || {}),
        [key]: num
      }
    }));
  };

  const handleApplyAllSalesRates = (val) => {
    const num = parseFloat(val) || 0;
    const updated = {};
    ['xs_34', 's_36', 'm_38', 'l_40', 'xl_42', 'xl2_44', 'xl3_46', 'xl4_48', 'xl5_50', 'xl6_52'].forEach(k => {
      updated[k] = num;
    });
    setFormVal(prev => ({
      ...prev,
      sizeSalesRates: updated
    }));
  };

  const handleMachineProfileChange = (machineName, profileValue) => {
    setFormVal(prev => ({
      ...prev,
      machineProfiles: {
        ...(prev.machineProfiles || {}),
        [machineName]: profileValue
      }
    }));
  };

  const handleFormSubmit = async (e) => {
    e.preventDefault();
    if (!formVal.designName.trim()) {
      setFormError('Design Name is required.');
      return;
    }
    if (isDuplicateName) {
      setFormError(`A design with name "${formVal.designName.trim()}" already exists. Design name must be unique.`);
      return;
    }
    setSaving(true);
    setFormError('');
    try {
      const sanitizedVal = {
        ...formVal,
        parties: department === 'ethno_wear' ? [] : (Array.isArray(formVal.parties) ? formVal.parties.filter(Boolean) : (formVal.parties ? [formVal.parties] : [])),
        party: department === 'ethno_wear' ? '' : (formVal.party || ''),
        partySkuId: department === 'ethno_wear' ? '' : (formVal.partySkuId || ''),
        department: department || (formDesign?.department) || 'digital_print',
        companyEntity: department === 'ethno_wear' ? 'Ethno wear' : (formVal.companyEntity || ''),
        category: formVal.category || '',
        top100: formVal.top100 === '' || formVal.top100 === null || formVal.top100 === undefined ? 0 : Number(formVal.top100),
        sleeve100: formVal.sleeve100 === '' || formVal.sleeve100 === null || formVal.sleeve100 === undefined ? 0 : Number(formVal.sleeve100),
        bottom100: formVal.bottom100 === '' || formVal.bottom100 === null || formVal.bottom100 === undefined ? 0 : Number(formVal.bottom100),
        dupatta100: formVal.dupatta100 === '' || formVal.dupatta100 === null || formVal.dupatta100 === undefined ? 0 : Number(formVal.dupatta100),
        cut100: formVal.cut100 === '' || formVal.cut100 === null || formVal.cut100 === undefined ? 0 : Number(formVal.cut100),
        totalMtr100: formVal.totalMtr100 === '' || formVal.totalMtr100 === null || formVal.totalMtr100 === undefined ? 0 : Number(formVal.totalMtr100),
        setCopy100: formVal.setCopy100 === '' || formVal.setCopy100 === null || formVal.setCopy100 === undefined ? 0 : Number(formVal.setCopy100),
      };

      if (formDesign) {
        await api.updateDesign(formDesign._id, sanitizedVal);
        triggerPushNotification('🎨 Design Updated', `Design "${sanitizedVal.designName}" updated.`, 'info');
      } else {
        await api.createDesign(sanitizedVal);
        triggerPushNotification('🎨 Design Created', `New design "${sanitizedVal.designName}" added.`, 'success');
      }
      setShowForm(false);
      triggerGlobalDataRefresh('catalog');
      fetchDesigns();
      fetchCategories();
    } catch (err) {
      setFormError(err.message || 'Failed to save design.');
    } finally {
      setSaving(false);
    }
  };

  const handleDelete = async (id, name) => {
    const confirmed = await triggerEliteConfirm({
      title: 'Delete Design',
      message: `Are you sure you want to delete design "${name}"? This action cannot be undone.`,
      confirmText: 'Delete Design',
      type: 'danger'
    });
    if (!confirmed) return;
    try {
      await api.deleteDesign(id);
      triggerPushNotification('🗑️ Design Deleted', `Design "${name}" removed.`, 'warning');
      triggerGlobalDataRefresh('catalog');
      fetchDesigns();
      fetchCategories();
    } catch (err) {
      triggerEliteAlert('Delete Failed', err.message || 'Failed to delete design.', 'error');
    }
  };

  // Bulk auto-detect colours for ALL designs
  const handleBulkAutoDetectColors = async () => {
    const confirmed = await triggerEliteConfirm({
      title: 'Bulk Detect Colors',
      message: 'This will analyze every design image and set the colour field to the most dominant colour detected.\n\nDesigns without images will be skipped. Continue?',
      confirmText: 'Start Analysis',
      type: 'primary'
    });
    if (!confirmed) return;

    setBulkDetecting(true);
    setBulkProgress({ current: 0, total: 0, updated: 0, skipped: 0, failed: 0, log: [] });

    try {
      // Fetch ALL designs for current department (no filter, large limit)
      const res = await api.getDesigns({ department, status: 'All', limit: 9999 });
      const allDesigns = res?.data || [];
      const totalCount = allDesigns.length;
      setBulkProgress(prev => ({ ...prev, total: totalCount }));

      let updated = 0, skipped = 0, failed = 0;
      const log = [];

      for (let i = 0; i < allDesigns.length; i++) {
        const d = allDesigns[i];
        const rawUrl = d.imageUrl || '';

        // Skip designs with no image
        if (!rawUrl) {
          skipped++;
          log.push({ name: d.designName, status: 'skipped', reason: 'No image' });
          setBulkProgress({ current: i + 1, total: totalCount, updated, skipped, failed, log: [...log] });
          continue;
        }

        const isBase64 = rawUrl.startsWith('data:');
        const imageSrc = isBase64 ? rawUrl : (rawUrl.startsWith('http') ? rawUrl : convertDriveUrl(rawUrl));

        if (!imageSrc) {
          skipped++;
          log.push({ name: d.designName, status: 'skipped', reason: 'Invalid URL' });
          setBulkProgress({ current: i + 1, total: totalCount, updated, skipped, failed, log: [...log] });
          continue;
        }

        try {
          const colors = await detectDominantColors(imageSrc, 1);
          if (colors && colors.length > 0) {
            const dominantColor = colors[0].name;
            await api.updateDesign(d._id, { colors: dominantColor });
            updated++;
            log.push({ name: d.designName, status: 'updated', color: dominantColor, pct: colors[0].percentage });
          } else {
            skipped++;
            log.push({ name: d.designName, status: 'skipped', reason: 'No colours detected' });
          }
        } catch (err) {
          failed++;
          log.push({ name: d.designName, status: 'failed', reason: err.message?.includes('CORS') || err.message?.includes('load image') ? 'CORS / Image load failed' : err.message });
        }

        setBulkProgress({ current: i + 1, total: totalCount, updated, skipped, failed, log: [...log] });
      }

      // Refresh the grid
      fetchDesigns();
    } catch (err) {
      triggerEliteAlert('Bulk Error', 'Bulk operation failed: ' + err.message, 'error');
    } finally {
      // Keep modal open so user can see results — they close it manually
    }
  };

  return (
    <div className="ent-screen-container">
      
      {/* ── TIER 1: HEADER (Rule 5: No Extra Text, Quick Action on Right) ── */}
      <div className="glass-screen-header" style={{ marginBottom: '0.65rem' }}>
        <div className="glass-title-capsule">
          <div className="glass-title-icon" style={{ background: 'linear-gradient(135deg, #0284c7, #2563eb)' }}>
            <Image size={16} color="#ffffff" />
          </div>
          <span className="glass-screen-title">
            {activeSubTab === 'sample' || activeSubTab === 'sample_design'
              ? (department === 'stitching' ? 'Stitching Sample Designs' : department === 'ethno_wear' ? 'Ethno Wear Sample Designs' : 'Sample Designs')
              : (department === 'stitching' ? 'Stitching Design Room' : department === 'ethno_wear' ? 'Ethno Wear Design Room' : 'Design Catalog')}
          </span>
          <EntityBrandBadge entityId="EDP" />
        </div>

        <div className="ent-header-actions" style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
          {activeSubTab === 'sample' || activeSubTab === 'sample_design' ? (
            <button
              type="button"
              className="ent-btn ent-btn-primary"
              onClick={() => designerScreenRef.current?.openCreateModal?.()}
              style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 700 }}
            >
              <Plus size={14} />
              <span>New Sample Design</span>
            </button>
          ) : (
            <>
              {isMasterAdmin ? (
                <button
                  type="button"
                  onClick={openNew}
                  className="ent-btn ent-btn-primary"
                  style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 700 }}
                >
                  <PlusCircle size={14} />
                  <span>New Design</span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => setActiveSubTab('sample')}
                  className="ent-btn ent-btn-primary"
                  style={{ padding: '0.45rem 0.95rem', borderRadius: '8px', fontSize: '0.82rem', fontWeight: 700 }}
                  title="Non-admin users must create a Sample Design first and add to Design Catalog from there"
                >
                  <PlusCircle size={14} />
                  <span>Add via Sample Design</span>
                </button>
              )}
            </>
          )}
          <QuickActionMenu />
        </div>
      </div>

      {/* ── TIER 2: SUB-SCREEN BUTTONS BAR (Rule 5) ── */}
      {department !== 'stitching' && department !== 'ethno_wear' && (
        <div className="glass-subtabs-bar" style={{ marginBottom: '1rem' }}>
          <button
            type="button"
            className={`glass-subtab-btn ${(activeSubTab === 'sample' || activeSubTab === 'sample_design') ? 'active' : ''}`}
            onClick={() => setActiveSubTab('sample')}
          >
            <span>Sample Design</span>
          </button>

          <button
            type="button"
            className={`glass-subtab-btn ${activeSubTab === 'catalogue' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('catalogue')}
          >
            <span>Design Catalog ({total})</span>
          </button>
          
          <button
            type="button"
            className={`glass-subtab-btn ${activeSubTab === 'master' ? 'active' : ''}`}
            onClick={() => setActiveSubTab('master')}
          >
            <span>Design Master (100 Pic)</span>
          </button>
        </div>
      )}

      {activeSubTab === 'master' ? (
        <DesignMaster department={department} />
      ) : (activeSubTab === 'sample' || activeSubTab === 'sample_design') ? (
        <DesignerScreen
          ref={designerScreenRef}
          currentUser={currentUser}
          isAdmin={currentUser?.role === 'admin' || currentUser?.isMainAdmin}
          embedded={true}
        />
      ) : (
        <>
          {showPKDImportModal && (
            <PKDOrdersImportModal
              onClose={() => setShowPKDImportModal(false)}
              onImportSuccess={() => {
                fetchDesigns();
                fetchCategories();
              }}
            />
          )}

      {/* Filter panel */}
      <div className="glass-panel" style={{ padding: '1rem 1.25rem' }}>
        <div style={{ display: 'flex', gap: '0.8rem', alignItems: 'center', flexWrap: 'wrap' }}>
          <div style={{ position: 'relative', flex: '1 1 220px' }}>
            <label htmlFor="catalogue-search-field" style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', border: 0 }}>
              Search Design Name, Fabric, Matching, Designer
            </label>
            <Search size={14} style={{ position: 'absolute', left: 10, top: '50%', transform: 'translateY(-50%)', color: 'var(--text-muted)' }} />
            <input
              id="catalogue-search-field"
              name="catalogueSearch"
              aria-label="Search Design name, fabric, matching, designer"
              type="text"
              value={search}
              onChange={e => { setSearch(e.target.value); setPage(1); }}
              placeholder="Search Design name, fabric, matching, designer..."
              style={{ paddingLeft: 32, width: '100%', fontSize: '0.85rem' }}
            />
          </div>

          {/* Unified Filter Popover */}
          <UnifiedFilterPopover
            filters={catalogueFilters}
            values={catalogueFilterValues}
            onChange={handleFilterChange}
            onClear={handleClearAllFilters}
            triggerLabel="Filters"
            showChips={true}
          />

          {/* Sorting */}
          <div style={{ minWidth: 140 }}>
            <label htmlFor="catalogue-sort-by" style={{ position: 'absolute', width: 1, height: 1, padding: 0, margin: -1, overflow: 'hidden', clip: 'rect(0,0,0,0)', border: 0 }}>
              Sort Catalogue
            </label>
            <select
              id="catalogue-sort-by"
              name="catalogueSortBy"
              aria-label="Sort Catalogue"
              value={sortBy}
              onChange={e => { setSortBy(e.target.value); setPage(1); }}
              style={{ width: '100%', padding: '0.45rem 0.7rem', fontSize: '0.85rem' }}
            >
              <option value="designName">Sort by Name</option>
              <option value="createdAt">Sort by Date</option>
            </select>
          </div>
          <button
            onClick={() => { setSortOrder(prev => prev === 'asc' ? 'desc' : 'asc'); setPage(1); }}
            style={{
              padding: '0.45rem 0.9rem', fontSize: '0.8rem', borderRadius: 'var(--radius-sm)',
              fontWeight: 600, cursor: 'pointer', border: '1px solid var(--border-light)',
              background: 'transparent', color: 'var(--text-muted)',
              transition: 'all 0.15s'
            }}
          >
            {sortOrder === 'asc' ? '▲ Asc' : '▼ Desc'}
          </button>
        </div>
      </div>

      {error && (
        <div style={{ background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)',
          borderRadius: 'var(--radius-sm)', padding: '0.75rem 1rem', color: '#fca5a5', fontSize: '0.85rem' }}>{error}</div>
      )}

      {/* Grid catalogue / Skeleton Loading */}
      {loading && designs.length === 0 ? (
        <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(280px, 1fr))', gap: '1.25rem', margin: '1rem 0' }}>
          {[1, 2, 3, 4, 5, 6, 7, 8].map(i => (
            <div
              key={i}
              className="glass-panel"
              style={{
                padding: '1rem',
                borderRadius: '16px',
                background: '#ffffff',
                border: '1px solid #e2e8f0',
                display: 'flex',
                flexDirection: 'column',
                gap: '0.85rem'
              }}
            >
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
                <div style={{ width: '70px', height: '18px', background: '#f1f5f9', borderRadius: '6px', animation: 'pulse 1.5s infinite' }} />
                <div style={{ width: '50px', height: '18px', background: '#f1f5f9', borderRadius: '6px', animation: 'pulse 1.5s infinite' }} />
              </div>
              <div style={{ height: '180px', background: '#f1f5f9', borderRadius: '10px', animation: 'pulse 1.5s infinite' }} />
              <div style={{ display: 'flex', flexDirection: 'column', gap: '6px' }}>
                <div style={{ width: '60%', height: '16px', background: '#f1f5f9', borderRadius: '4px', animation: 'pulse 1.5s infinite' }} />
                <div style={{ width: '80%', height: '12px', background: '#f1f5f9', borderRadius: '4px', animation: 'pulse 1.5s infinite' }} />
              </div>
              <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', paddingTop: '0.5rem', borderTop: '1px solid #f8fafc' }}>
                <div style={{ width: '65px', height: '14px', background: '#f1f5f9', borderRadius: '4px', animation: 'pulse 1.5s infinite' }} />
                <div style={{ display: 'flex', gap: '6px' }}>
                  <div style={{ width: '28px', height: '28px', background: '#f1f5f9', borderRadius: '6px', animation: 'pulse 1.5s infinite' }} />
                  <div style={{ width: '28px', height: '28px', background: '#f1f5f9', borderRadius: '6px', animation: 'pulse 1.5s infinite' }} />
                </div>
              </div>
            </div>
          ))}
        </div>
      ) : designs.length === 0 ? (
        <div className="glass-panel" style={{ padding: '3rem', textAlign: 'center' }}>
          <Image size={48} color="var(--text-muted)" style={{ opacity: 0.4 }} />
          <h4 style={{ marginTop: '1rem', color: 'var(--text-primary)' }}>No Designs Stored</h4>
          <p style={{ fontSize: '0.85rem', color: 'var(--text-muted)', marginTop: 4 }}>Click "New Design" to upload design parameters and image.</p>
          <button className="btn-primary" onClick={openNew} style={{ marginTop: '1.25rem', padding: '0.55rem 1.3rem' }}>
            <PlusCircle size={14} /> Add First Design
          </button>
        </div>
      ) : (
        (() => {
          const deptFiltered = filterDeptDesigns(designs);
          const filteredDesigns = search && search.trim()
            ? deptFiltered.filter(d => matchSearchQuery(d, search, ['designNo', 'designName', 'designerName', 'category', 'colors', 'colourMatching', 'fabricName', 'fabric', 'parties', 'party', 'partySkuId', 'notes']))
            : deptFiltered;
          return (
            <>
              <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(min(100%, 250px), 1fr))', gap: '1rem' }}>
                {filteredDesigns.map((d, dIdx) => {
                  return (
                    <div
                      key={d._id}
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
                        {d.category ? (
                          <span style={{
                            background: 'rgba(139,92,246,0.12)', color: '#7c3aed',
                            fontSize: '0.67rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px',
                            border: '1px solid rgba(139,92,246,0.25)',
                            textTransform: 'uppercase', letterSpacing: '0.02em', whiteSpace: 'nowrap'
                          }}>
                            {d.category}
                          </span>
                        ) : <span />}

                        <span style={{
                          background: d.status === 'Active' ? '#ecfdf5' : '#f1f5f9',
                          color: d.status === 'Active' ? '#059669' : 'var(--text-muted, #64748b)',
                          fontSize: '0.67rem', fontWeight: 800, padding: '2px 8px', borderRadius: '6px',
                          border: d.status === 'Active' ? '1px solid #a7f3d0' : '1px solid #e2e8f0',
                          whiteSpace: 'nowrap'
                        }}>
                          {d.status}
                        </span>
                      </div>

                      {/* Main Image View */}
                      <div
                        style={{
                          height: '180px',
                          background: 'rgba(11, 17, 32, 0.75)',
                          borderRadius: '10px',
                          overflow: 'hidden',
                          display: 'flex',
                          alignItems: 'center',
                          justifyContent: 'center',
                          position: 'relative',
                          border: '1px solid rgba(148, 163, 184, 0.22)'
                        }}
                      >
                        <DesignImage
                          rawUrl={d.imageUrl}
                          designName={d.designName}
                          category={d.category}
                          identifiers={[d.designName, d.partySkuId].filter(Boolean)}
                          priority={dIdx < 8}
                          thumbnail={true}
                          width={360}
                          onZoom={(src) => setZoomImg(src)}
                          style={{ width: '100%', height: '100%' }}
                        />

                        {/* Small Sub image thumbnail inside card if available */}
                        {d.imageUrl2 && (
                          <div
                            onClick={(e) => {
                              e.stopPropagation();
                              const hdCandidates = getImageCandidates(d.imageUrl2, `${d.designName}-2`, { thumbnail: false });
                              setZoomImg(hdCandidates[0] || convertDriveUrl(d.imageUrl2, `${d.designName}-2`));
                            }}
                            style={{
                              position: 'absolute', bottom: 6, right: 6, width: '38px', height: '38px',
                              border: '1px solid #e2e8f0', borderRadius: '6px', overflow: 'hidden',
                              background: '#ffffff', cursor: 'pointer', zIndex: 3, boxShadow: '0 2px 6px rgba(0,0,0,0.1)'
                            }}
                            title="Click to view secondary image"
                          >
                            <DesignImage
                              rawUrl={d.imageUrl2}
                              designName={`${d.designName}-2`}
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
                        {d.designName}
                      </span>
                    </div>

                    {/* Assigned Parties */}
                    {department !== 'ethno_wear' && ((Array.isArray(d.parties) && d.parties.length > 0) || d.party) && (
                      <div style={{ display: 'flex', flexWrap: 'wrap', gap: '4px', alignItems: 'center' }}>
                        {(Array.isArray(d.parties) ? d.parties : [d.parties || d.party]).filter(Boolean).map((pName, pIdx) => (
                          <span
                            key={pIdx}
                            style={{
                              fontSize: '0.68rem',
                              color: '#10b981',
                              fontWeight: 700,
                              background: 'rgba(16, 185, 129, 0.12)',
                              padding: '2px 7px',
                              borderRadius: '4px',
                              border: '1px solid rgba(16, 185, 129, 0.25)',
                              display: 'inline-flex',
                              alignItems: 'center',
                              gap: '3px'
                            }}
                            title={`Party (Client): ${pName}`}
                          >
                            <span style={{ fontSize: '0.72rem' }}>🏢</span> {pName}
                          </span>
                        ))}
                      </div>
                    )}

                    {/* STITCHING ONLY: Party SKU ID badge */}
                    {department === 'stitching' && d.partySkuId && (
                      <div style={{ fontSize: '0.73rem', color: '#60a5fa', fontWeight: 800, background: 'rgba(59,130,246,0.12)', padding: '2px 8px', borderRadius: '4px', border: '1px solid rgba(59,130,246,0.25)', width: 'fit-content' }}>
                        Party SKU: {d.partySkuId}
                      </div>
                    )}

                    {/* Parameters grid: only show clean design-specific details */}
                    <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '0.3rem 0.5rem', fontSize: '0.78rem', borderTop: '1px dashed var(--border-light)', paddingTop: '0.5rem' }}>
                      {((department === 'stitching' || department === 'ethno_wear') ? [
                        ['Fabric', d.fabricName],
                        ['Category', d.category]
                      ] : [
                        ['Colour Match', d.colourMatching],
                        ['Fabric', d.fabricName],
                        ['Colors', d.colors],
                        ['Category', d.category]
                      ]).map(([k, v]) => (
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

                    {/* STITCHING & ETHNO WEAR: Size Sales Rates display */}
                    {(department === 'stitching' || department === 'ethno_wear') && d.sizeSalesRates && Object.values(d.sizeSalesRates).some(v => Number(v) > 0) && (
                      <div style={{ width: '100%', marginTop: '0.4rem', borderTop: '1px solid var(--border-light)', paddingTop: '0.4rem' }}>
                        <span style={{ fontSize: '0.65rem', fontWeight: 800, color: '#34d399', textTransform: 'uppercase', display: 'block', marginBottom: '0.25rem' }}>
                          💰 Size Sales Rates (₹):
                        </span>
                        <div style={{ display: 'flex', flexWrap: 'wrap', gap: '0.3rem', fontSize: '0.68rem' }}>
                          {[
                            ['xs_34','XS'],['s_36','S'],['m_38','M'],['l_40','L'],['xl_42','XL'],
                            ['xl2_44','2XL'],['xl3_46','3XL'],['xl4_48','4XL'],['xl5_50','5XL'],['xl6_52','6XL']
                          ].map(([k, lbl]) => Number(d.sizeSalesRates[k]) > 0 ? (
                            <span key={k} style={{ background: 'rgba(16,185,129,0.12)', border: '1px solid rgba(16,185,129,0.25)', color: '#34d399', padding: '1px 6px', borderRadius: '4px', fontWeight: 800 }}>
                              {lbl}: ₹{d.sizeSalesRates[k]}
                            </span>
                          ) : null)}
                        </div>
                      </div>
                    )}

                    {d.notes && (
                      <div style={{ fontSize: '0.72rem', color: 'var(--text-muted)', background: 'rgba(255,255,255,0.02)', padding: '0.35rem 0.5rem', borderRadius: 4, fontStyle: 'italic' }}>
                        Notes: {d.notes}
                      </div>
                    )}
                  </div>

                  {/* Actions */}
                  <div style={{ display: 'flex', gap: '0.5rem', borderTop: '1px solid var(--border-light)', paddingTop: '0.7rem', marginTop: 'auto' }}>
                    <button onClick={() => openEdit(d)} className="btn-secondary" style={{ flex: 1, padding: '0.4rem', fontSize: '0.78rem', justifyContent: 'center' }}>
                      <Edit2 size={13} /> Edit Design
                    </button>
                    <button
                      onClick={() => handleDelete(d._id, d.designName)}
                      style={{
                        padding: '0.4rem 0.7rem', fontSize: '0.78rem', borderRadius: 'var(--radius-sm)',
                        background: 'rgba(239,68,68,0.08)', border: '1px solid rgba(239,68,68,0.2)',
                        color: '#f87171', cursor: 'pointer', display: 'flex', alignItems: 'center', gap: '0.3rem',
                        fontFamily: 'var(--font-sans)', transition: 'all 0.15s'
                      }}
                    >
                      <Trash2 size={13} />
                    </button>
                  </div>
                </div>
              );
            })}
          </div>

          {/* Infinite Scroll & Pagination */}
          <InfiniteScrollPagination
            hasMore={page < pages && designs.length < total}
            loading={loading && designs.length === 0}
            loadingMore={loadingMore}
            onLoadMore={loadMore}
            onLoadAll={() => fetchDesigns(false, 1, { loadAll: true })}
            onFirstPage={() => fetchDesigns(false, 1)}
            page={page}
            pages={pages}
            total={total}
            currentCount={filteredDesigns.length}
            itemName="designs"
            onPrevPage={() => {
              const prevPage = Math.max(1, page - 1);
              fetchDesigns(false, prevPage);
            }}
            onNextPage={() => {
              if (page < pages) {
                loadMore();
              }
            }}
          />
            </>
          );
        })()
      )}

      {/* Form Modal */}
      {showForm && (
        <div className="modal-overlay" style={{ alignItems: 'flex-start', paddingTop: '2rem' }}>
          <div style={{
            position: 'relative',
            background: 'var(--bg-modal,#ffffff)', border: '1px solid var(--border-light)',
            borderRadius: 'var(--radius-lg)', width: '100%', maxWidth: 700,
            boxShadow: 'var(--shadow-lg)', overflow: 'hidden', maxHeight: '92vh', display: 'flex', flexDirection: 'column' }}>

            {/* Modal Saving Loading Screen */}
            {saving && (
              <div
                style={{
                  position: 'absolute',
                  inset: 0,
                  background: 'rgba(15, 23, 42, 0.82)',
                  backdropFilter: 'blur(10px)',
                  display: 'flex',
                  flexDirection: 'column',
                  alignItems: 'center',
                  justifyContent: 'center',
                  zIndex: 100,
                  padding: '2rem',
                  animation: 'fadeIn 0.2s ease',
                  textAlign: 'center',
                }}
              >
                <div style={{ position: 'relative', width: '76px', height: '76px', marginBottom: '1.25rem' }}>
                  <div style={{ position: 'absolute', inset: 0, borderRadius: '50%', border: '3px solid transparent', borderTopColor: '#38bdf8', borderRightColor: '#818cf8', animation: 'spin 1.1s linear infinite' }} />
                  <div style={{ position: 'absolute', inset: '4px', borderRadius: '50%', background: 'linear-gradient(135deg, #1d4ed8, #2563eb)', display: 'flex', alignItems: 'center', justifyContent: 'center', color: '#ffffff', boxShadow: '0 0 25px rgba(37,99,235,0.6)', animation: 'pulseGlow 2s infinite' }}>
                    <Save size={28} />
                  </div>
                </div>
                <h3 style={{ margin: '0 0 0.35rem', fontSize: '1.25rem', fontWeight: 800, color: '#ffffff' }}>
                  {formDesign ? 'Updating Design Catalogue' : 'Saving New Master Design'}
                </h3>
                <p style={{ margin: '0 0 1.25rem', fontSize: '0.85rem', color: '#cbd5e1', maxWidth: '340px' }}>
                  Syncing parameters, color tags, and publishing records to ERP database...
                </p>
                <div style={{ width: '100%', maxWidth: '280px', height: '5px', background: 'rgba(255,255,255,0.15)', borderRadius: '999px', overflow: 'hidden' }}>
                  <div style={{ width: '60%', height: '100%', background: 'linear-gradient(90deg, #38bdf8, #818cf8)', borderRadius: '999px', animation: 'shimmer 1.5s infinite linear' }} />
                </div>
              </div>
            )}

            {/* Header */}
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-light)',
              display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: 36, height: 36, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'var(--primary-glow)' }}>
                  <Image size={18} color="var(--primary)" />
                </div>
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    {formDesign ? `Edit Design — ${formDesign.designName}` : 'New Master Design'}
                  </h3>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 1 }}>Design Catalogue parameters</p>
                </div>
              </div>
              <button onClick={() => setShowForm(false)} className="btn-icon"><X size={16} /></button>
            </div>

            {/* Form Fields */}
            <form onSubmit={handleFormSubmit} style={{ overflowY: 'auto', padding: '1.25rem 1.5rem', flex: 1, display: 'flex', flexFlow: 'row wrap', gap: '0.85rem' }}>
              {formError && (
                <div style={{ width: '100%', background: 'rgba(239,68,68,0.1)', border: '1px solid rgba(239,68,68,0.2)',
                  borderRadius: 'var(--radius-sm)', padding: '0.6rem 0.9rem', color: '#fca5a5', fontSize: '0.8rem' }}>
                  {formError}
                </div>
              )}

              <FormField
                label={department === 'stitching' ? "Design Name (e.g. PKD-1001)" : department === 'ethno_wear' ? "Design Name (e.g. EW-1, EW-2)" : "Design Name (e.g. ED-709, ED-710)"}
                name="designName"
                value={formVal.designName}
                onChange={handleFormChange}
                required
                placeholder={department === 'stitching' ? "PKD-1001" : department === 'ethno_wear' ? "EW-1" : "e.g. ED-709"}
              />

              {department !== 'ethno_wear' && (
                <PartyMultiSelect
                  label="Parties (Clients)"
                  selected={formVal.parties || []}
                  options={printConfig.parties || []}
                  onChange={(updated) => setFormVal(prev => ({ ...prev, parties: updated }))}
                />
              )}

              {department === 'stitching' && (
                <FormField label="Party SKU ID" name="partySkuId" value={formVal.partySkuId} onChange={handleFormChange} placeholder="e.g. SKU-9042" />
              )}

              {isDuplicateName && (
                <div style={{ color: '#ef4444', fontSize: '0.74rem', fontWeight: 700, width: '100%', marginTop: '-0.3rem', paddingLeft: '4px', display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <span>⚠️</span> Design name must be unique. A design named "{formVal.designName.trim()}" already exists.
                </div>
              )}

              {department !== 'stitching' && department !== 'ethno_wear' && (
                <FormField label="Colour Matching Name" name="colourMatching" value={formVal.colourMatching} onChange={handleFormChange} options={['', ...(printConfig.designers || [])]} placeholder="e.g. Green Matching" />
              )}

              <FormField 
                label="Fabric Name" 
                name="fabricName" 
                value={formVal.fabricName} 
                onChange={handleFormChange} 
                options={department === 'stitching' || department === 'ethno_wear' ? ['', ...(printConfig.fabrics?.length ? printConfig.fabrics : ['Cotton', 'Silk', 'Georgette', 'Chiffon', 'Organza', 'Velvet', 'Rayon', 'Crepe'])] : ['', ...(printConfig.fabrics || [])]} 
              />

              {department !== 'stitching' && department !== 'ethno_wear' && (
                <FormField label="Paper Type" name="paperType" value={formVal.paperType} onChange={handleFormChange} options={['', ...(printConfig.paperTypes || [])]} />
              )}

              <FormField
                label="Category"
                name="category"
                value={formVal.category}
                onChange={handleFormChange}
                options={department === 'stitching' || department === 'ethno_wear' ? ['', ...(printConfig.categories?.length ? printConfig.categories : ['SUIT', 'KURTI', 'DUPATTA', 'SAREE', 'LEHENGA', 'TOP', 'BOTTOM', 'ETHNIC', 'OTHER'])] : ['', ...(printConfig.categories || [])]}
              />

              {/* STITCHING & ETHNO WEAR: Dynamic Size-Wise Sales Rates (Dropdown & Grid) */}
              {(department === 'stitching' || department === 'ethno_wear') && (
                <>
                  <div style={{
                    fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em',
                    color: 'var(--primary)', marginBottom: '0.4rem', marginTop: '0.8rem', width: '100%',
                    borderBottom: '1px solid var(--border-light)', paddingBottom: '0.2rem',
                    display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: '0.5rem'
                  }}>
                    <span>💰 Size-Wise Sales Rates (₹)</span>
                    <div style={{ display: 'flex', gap: '0.5rem', alignItems: 'center' }}>
                      <select
                        id="select-size-rate-shortcut"
                        name="selectSizeRateShortcut"
                        aria-label="Select size to set rate"
                        onChange={(e) => {
                          if (!e.target.value) return;
                          const sizeKey = e.target.value.toLowerCase().replace(/[^a-z0-9]/g, '_');
                          const currentVal = (formVal.sizeSalesRates || {})[sizeKey] || '';
                          const rate = prompt(`Enter Sales Rate (₹) for ${e.target.value}:`, currentVal);
                          if (rate !== null && rate !== '') handleSizeSalesRateChange(sizeKey, rate);
                          e.target.value = '';
                        }}
                        style={{ background: 'rgba(59,130,246,0.15)', border: '1px solid rgba(59,130,246,0.3)', color: '#60a5fa', fontSize: '0.7rem', fontWeight: 700, padding: '0.25rem 0.5rem', borderRadius: '4px', cursor: 'pointer', outline: 'none' }}
                      >
                        <option value="" style={{ background: '#ffffff', color: '#0f172a' }}>+ Select Size to Set Rate...</option>
                        {(printConfig.sizes?.length ? printConfig.sizes : ['XS (34)', 'S (36)', 'M (38)', 'L (40)', 'XL (42)', '2XL (44)', '3XL (46)', '4XL (48)', '5XL (50)', '6XL (52)', 'FREE SIZE', 'UNSTITCHED']).map(sz => (
                          <option key={sz} value={sz} style={{ background: '#ffffff', color: '#0f172a' }}>{sz}</option>
                        ))}
                      </select>

                      <button
                        type="button"
                        onClick={() => {
                          const rate = prompt('Enter Sales Rate (₹) to apply across ALL sizes:');
                          if (rate !== null && rate !== '') handleApplyAllSalesRates(rate);
                        }}
                        style={{ background: 'rgba(16,185,129,0.15)', border: '1px solid rgba(16,185,129,0.3)', color: '#34d399', fontSize: '0.68rem', fontWeight: 700, padding: '0.25rem 0.5rem', borderRadius: '4px', cursor: 'pointer' }}
                      >
                        ⚡ Set All Sizes Rate
                      </button>
                    </div>
                  </div>

                  <div style={{ width: '100%', display: 'grid', gridTemplateColumns: 'repeat(auto-fill, minmax(105px, 1fr))', gap: '0.6rem' }}>
                    {(printConfig.sizes?.length ? printConfig.sizes : ['XS (34)', 'S (36)', 'M (38)', 'L (40)', 'XL (42)', '2XL (44)', '3XL (46)', '4XL (48)', '5XL (50)', '6XL (52)', 'FREE SIZE', 'UNSTITCHED']).map(sz => {
                      const key = sz.toLowerCase().replace(/[^a-z0-9]/g, '_');
                      const fieldId = `size-sales-rate-${key}`;
                      return (
                        <div key={sz} style={{ display: 'flex', flexDirection: 'column', gap: '0.25rem', background: 'rgba(255,255,255,0.03)', padding: '0.4rem', borderRadius: '6px', border: '1px solid var(--border-light)' }}>
                          <label htmlFor={fieldId} style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textAlign: 'center', overflow: 'hidden', textOverflow: 'ellipsis', whiteSpace: 'nowrap' }} title={sz}>
                            {sz}
                          </label>
                          <input
                            id={fieldId}
                            name={`sizeSalesRate_${key}`}
                            aria-label={`Sales Rate for ${sz}`}
                            type="number"
                            step="0.01"
                            value={(formVal.sizeSalesRates || {})[key] || ''}
                            onChange={e => handleSizeSalesRateChange(key, e.target.value)}
                            placeholder="0.00"
                            style={{ width: '100%', textAlign: 'center', fontWeight: 700, fontSize: '0.82rem', padding: '0.3rem 0.2rem', background: 'var(--bg-input)', border: '1px solid var(--border-light)', borderRadius: '4px', color: 'var(--text-primary)' }}
                          />
                        </div>
                      );
                    })}
                  </div>
                </>
              )}

              {/* Design Image Field */}
              <DesignImageField label="Primary Design Image (Upload File or Drive Link)" name="imageUrl" value={formVal.imageUrl} onChange={handleFormChange} placeholder="Paste Drive link or upload file..." />

              {department !== 'stitching' && department !== 'ethno_wear' && (
                <DesignImageField label="Secondary Design Image URL (Optional)" name="imageUrl2" value={formVal.imageUrl2} onChange={handleFormChange} placeholder="Paste Drive link..." />
              )}

              {/* DIGITAL PRINT ONLY SECTIONS */}
              {department !== 'stitching' && department !== 'ethno_wear' && (
                <>
                  {/* Section: Fusing Configuration */}
                  <div style={{
                    fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em',
                    color: 'var(--primary)', marginBottom: '0.4rem', marginTop: '0.8rem', width: '100%',
                    borderBottom: '1px solid var(--border-light)', paddingBottom: '0.2rem'
                  }}>
                    🔥 Fusing Configuration
                  </div>
                  <FormField label="Fusing Temperature" name="fusingTemp" value={formVal.fusingTemp} onChange={handleFormChange} options={['', ...(printConfig.temperatures || [])]} />
                  <FormField label="Speed" name="speed" value={formVal.speed} onChange={handleFormChange} options={['', ...(printConfig.speeds || [])]} />

                  {/* Section: Print Configuration */}
                  <div style={{
                    fontSize: '0.7rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em',
                    color: 'var(--primary)', marginBottom: '0.4rem', marginTop: '0.8rem', width: '100%',
                    borderBottom: '1px solid var(--border-light)', paddingBottom: '0.2rem'
                  }}>
                    🖨 Print Configuration
                  </div>
                  <FormField label="Colour" name="colors" value={formVal.colors} onChange={handleFormChange} options={COLOR_NAMES} placeholder="Select or type colour..." />

                  <FormField label="Panna (width)" name="panna" value={formVal.panna} onChange={handleFormChange} options={['', ...(printConfig.widths || [])]} />

                  {printConfig.machines?.map(machine => (
                    <FormField 
                      key={machine.name}
                      label={`${machine.name} Profile`} 
                      name={`profile_${machine.name}`} 
                      value={(formVal.machineProfiles || {})[machine.name] || ''} 
                      onChange={e => handleMachineProfileChange(machine.name, e.target.value)} 
                      options={['', ...(machine.profiles || [])]} 
                    />
                  ))}

                  <FormField label="Pass" name="pass" value={formVal.pass} onChange={handleFormChange} options={['', ...printConfig.passes]} />

                  {/* Section: 100 Pcs Standards */}
                  <div style={{
                    display: 'flex', flexDirection: 'column', gap: '0.2rem',
                    marginBottom: '0.6rem', marginTop: '0.8rem', width: '100%',
                    borderBottom: '1px solid var(--border-light)', paddingBottom: '0.4rem'
                  }}>
                    <span style={{ fontSize: '0.72rem', fontWeight: 800, textTransform: 'uppercase', letterSpacing: '0.08em', color: 'var(--primary)' }}>
                      👗 100 Pcs Standards (for Job Card auto-calculations)
                    </span>
                    <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>
                      💡 Enter total requirement for <strong>100 Garments</strong>. E.g. for 1 Top per garment, enter <strong>100</strong> (so 1 pc = 1 Top). If 2.50m per garment, enter <strong>250</strong>.
                    </span>
                  </div>
                  <FormField label="Top (100 Pcs)" name="top100" value={formVal.top100} onChange={handleFormChange} type="number" step="any" placeholder="e.g. 100 (for 1 pc) or 250 mtr" />
                  <FormField label="Sleeve (100 Pcs)" name="sleeve100" value={formVal.sleeve100} onChange={handleFormChange} type="number" step="any" placeholder="e.g. 100 or 60 mtr" />
                  <FormField label="Bottom (100 Pcs)" name="bottom100" value={formVal.bottom100} onChange={handleFormChange} type="number" step="any" placeholder="e.g. 100 or 200 mtr" />
                  <FormField label="Dupatta (100 Pcs)" name="dupatta100" value={formVal.dupatta100} onChange={handleFormChange} type="number" step="any" placeholder="e.g. 100 or 225 mtr" />
                  <FormField label="Cut (100 Pcs)" name="cut100" value={formVal.cut100} onChange={handleFormChange} type="number" step="any" placeholder="e.g. 735" />
                  <FormField label="Total Mtr (mtr per 100 pcs)" name="totalMtr100" value={formVal.totalMtr100} onChange={handleFormChange} type="number" step="any" placeholder="e.g. 735" />
                  <FormField label="Set Copy (100 Pcs)" name="setCopy100" value={formVal.setCopy100} onChange={handleFormChange} type="number" step="any" placeholder="e.g. 100" />
                </>
              )}

              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem', width: '100%' }}>
                <label style={{ fontSize: '0.68rem', fontWeight: 700, color: 'var(--text-muted)', textTransform: 'uppercase' }}>Notes / Printing Instructions</label>
                <textarea
                  name="notes"
                  value={formVal.notes}
                  onChange={handleFormChange}
                  rows={2}
                  placeholder="Any extra instructions..."
                  style={{ width: '100%', padding: '0.5rem 0.7rem', fontSize: '0.85rem', background: 'var(--bg-input)', border: '1px solid var(--border-light)', borderRadius: 'var(--radius-sm)', color: 'var(--text-primary)' }}
                />
              </div>

              <FormField label="Status" name="status" value={formVal.status} onChange={handleFormChange} options={['Active', 'Inactive']} />

              {/* Actions Footer */}
              <div style={{ width: '100%', display: 'flex', gap: '0.75rem', justifyContent: 'flex-end', borderTop: '1px solid var(--border-light)', paddingTop: '1.25rem', marginTop: '0.75rem' }}>
                <button type="button" onClick={() => setShowForm(false)} className="btn-secondary" style={{ padding: '0.5rem 1.2rem' }}>
                  Cancel
                </button>
                <button type="submit" disabled={saving || isDuplicateName} className="btn-primary" style={{ padding: '0.5rem 1.5rem', opacity: isDuplicateName ? 0.6 : 1, cursor: isDuplicateName ? 'not-allowed' : 'pointer' }}>
                  <Save size={14} style={{ marginRight: '0.25rem' }} /> {saving ? 'Saving...' : 'Save Design'}
                </button>
              </div>
            </form>
          </div>
        </div>
      )}

      {/* Bulk Auto-detect Progress Modal */}
      {bulkDetecting && (
        <div className="modal-overlay" style={{ alignItems: 'center', zIndex: 10000 }}>
          <div style={{
            background: 'var(--bg-modal,#ffffff)', border: '1px solid var(--border-light)',
            borderRadius: 'var(--radius-lg)', width: '100%', maxWidth: 560,
            boxShadow: 'var(--shadow-lg)', overflow: 'hidden', maxHeight: '85vh', display: 'flex', flexDirection: 'column'
          }}>
            {/* Header */}
            <div style={{ padding: '1.25rem 1.5rem', borderBottom: '1px solid var(--border-light)', display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexShrink: 0 }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.75rem' }}>
                <div style={{ width: 36, height: 36, borderRadius: 9, display: 'flex', alignItems: 'center', justifyContent: 'center', background: 'linear-gradient(135deg, rgba(139,92,246,0.2), rgba(56,189,248,0.2))' }}>
                  <span style={{ fontSize: '1.2rem' }}>🎨</span>
                </div>
                <div>
                  <h3 style={{ fontSize: '1.05rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                    Auto-setting All Colours
                  </h3>
                  <p style={{ fontSize: '0.75rem', color: 'var(--text-muted)', marginTop: 1 }}>
                    Analyzing design images...
                  </p>
                </div>
              </div>
              {bulkProgress.current === bulkProgress.total && bulkProgress.total > 0 && (
                <button onClick={() => setBulkDetecting(false)} className="btn-icon"><X size={16} /></button>
              )}
            </div>

            {/* Progress bar */}
            <div style={{ padding: '1rem 1.5rem', flexShrink: 0 }}>
              <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: '0.4rem' }}>
                <span style={{ fontSize: '0.8rem', fontWeight: 700, color: 'var(--text-primary)' }}>
                  {bulkProgress.current} / {bulkProgress.total} designs
                </span>
                <span style={{ fontSize: '0.8rem', color: 'var(--text-muted)' }}>
                  {bulkProgress.total > 0 ? Math.round((bulkProgress.current / bulkProgress.total) * 100) : 0}%
                </span>
              </div>
              <div style={{ width: '100%', height: '8px', borderRadius: '4px', background: 'rgba(255,255,255,0.06)', overflow: 'hidden' }}>
                <div style={{
                  width: `${bulkProgress.total > 0 ? (bulkProgress.current / bulkProgress.total) * 100 : 0}%`,
                  height: '100%',
                  borderRadius: '4px',
                  background: 'linear-gradient(90deg, #8b5cf6, #38bdf8)',
                  transition: 'width 0.3s ease'
                }} />
              </div>

              {/* Stats */}
              <div style={{ display: 'flex', gap: '1rem', marginTop: '0.8rem', flexWrap: 'wrap' }}>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <CheckCircle size={14} color="#34d399" />
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#34d399' }}>{bulkProgress.updated}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Updated</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <AlertCircle size={14} color="#fbbf24" />
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#fbbf24' }}>{bulkProgress.skipped}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Skipped</span>
                </div>
                <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                  <X size={14} color="#f87171" />
                  <span style={{ fontSize: '0.8rem', fontWeight: 700, color: '#f87171' }}>{bulkProgress.failed}</span>
                  <span style={{ fontSize: '0.75rem', color: 'var(--text-muted)' }}>Failed</span>
                </div>
              </div>
            </div>

            {/* Log */}
            <div style={{ flex: 1, overflowY: 'auto', padding: '0 1.5rem 1.25rem', maxHeight: '340px' }}>
              <div style={{ display: 'flex', flexDirection: 'column', gap: '0.3rem' }}>
                {bulkProgress.log.slice().reverse().map((entry, i) => (
                  <div key={i} style={{
                    display: 'flex', alignItems: 'center', gap: '0.5rem', padding: '0.35rem 0.6rem',
                    borderRadius: 'var(--radius-sm)', fontSize: '0.78rem',
                    background: entry.status === 'updated' ? 'rgba(52,211,153,0.06)' : entry.status === 'failed' ? 'rgba(248,113,113,0.06)' : 'rgba(255,255,255,0.02)',
                    border: '1px solid',
                    borderColor: entry.status === 'updated' ? 'rgba(52,211,153,0.12)' : entry.status === 'failed' ? 'rgba(248,113,113,0.12)' : 'rgba(255,255,255,0.04)'
                  }}>
                    {entry.status === 'updated' && <CheckCircle size={12} color="#34d399" />}
                    {entry.status === 'skipped' && <AlertCircle size={12} color="#fbbf24" />}
                    {entry.status === 'failed' && <X size={12} color="#f87171" />}
                    <span style={{ fontWeight: 700, color: 'var(--text-primary)', minWidth: '60px' }}>{entry.name}</span>
                    {entry.status === 'updated' ? (
                      <div style={{ display: 'flex', alignItems: 'center', gap: '0.3rem' }}>
                        <span style={{ fontSize: '0.7rem', color: 'var(--text-muted)' }}>→</span>
                        <span style={{
                          width: '12px', height: '12px', borderRadius: '2px',
                          backgroundColor: getColorHex(entry.color) || '#000', border: '1px solid rgba(255,255,255,0.2)',
                          flexShrink: 0
                        }} />
                        <span style={{ color: '#34d399', fontWeight: 600 }}>{entry.color}</span>
                        <span style={{ color: 'var(--text-muted)', fontSize: '0.65rem' }}>({entry.pct}%)</span>
                      </div>
                    ) : (
                      <span style={{ color: entry.status === 'failed' ? '#f87171' : '#fbbf24', fontSize: '0.72rem' }}>
                        {entry.reason}
                      </span>
                    )}
                  </div>
                ))}
              </div>
            </div>

            {/* Done footer */}
            {bulkProgress.current === bulkProgress.total && bulkProgress.total > 0 && (
              <div style={{ padding: '1rem 1.5rem', borderTop: '1px solid var(--border-light)', display: 'flex', justifyContent: 'flex-end', flexShrink: 0 }}>
                <button onClick={() => setBulkDetecting(false)} className="btn-primary" style={{ padding: '0.5rem 1.5rem' }}>
                  <CheckCircle size={14} style={{ marginRight: '0.3rem' }} /> Done
                </button>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Lightbox / Zoom modal */}
      {zoomImg && (
        <div
          onClick={() => setZoomImg(null)}
          style={{
            position: 'fixed', inset: 0, background: 'rgba(0,0,0,0.92)', zIndex: 9999,
            display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'zoom-out'
          }}
        >
          <button
            onClick={() => setZoomImg(null)}
            style={{ position: 'absolute', top: 20, right: 20, background: 'rgba(255,255,255,0.1)', border: 'none', color: 'var(--text-primary)', borderRadius: '50%', width: 40, height: 40, display: 'flex', alignItems: 'center', justifyContent: 'center', cursor: 'pointer' }}
          >
            <X size={20} />
          </button>
          <img src={zoomImg} alt="Zoomed view" style={{ maxWidth: '94%', maxHeight: '90%', objectFit: 'contain', borderRadius: '4px', boxShadow: '0 10px 40px rgba(0,0,0,0.5)' }} />
        </div>
      )}
        </>
      )}
    </div>
  );
}
