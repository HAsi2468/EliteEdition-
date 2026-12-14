import React, { useEffect, useRef, useState } from 'react';
import { Sparkles, X, Upload, Check } from 'lucide-react';

/**
 * Custom Photo-to-Sticker Maker Modal
 * Lets any user pick a photo/PNG, choose cutout shape (Circle, Rounded, Badge),
 * toggle a WhatsApp white sticker outline, add sticker caption text, and save a 512x512 PNG sticker.
 */
export function CustomStickerMakerModal({ onSaveSticker, onClose }) {
  const canvasRef = useRef(null);
  const [imageEl, setImageEl] = useState(null);
  const [shape, setShape] = useState('rounded'); // 'rounded' | 'circle' | 'square'
  const [borderWidth, setBorderWidth] = useState(14);
  const [caption, setCaption] = useState('');
  const [busy, setBusy] = useState(false);

  const handleFileChange = (e) => {
    const file = e.target.files?.[0];
    if (!file) return;
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImageEl(img);
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    const S = 512;
    canvas.width = S;
    canvas.height = S;
    ctx.clearRect(0, 0, S, S);

    if (!imageEl) {
      ctx.fillStyle = 'rgba(30,41,59,0.6)';
      ctx.fillRect(0, 0, S, S);
      ctx.fillStyle = '#94a3b8';
      ctx.font = '600 22px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.fillText('Choose a photo to create sticker', S / 2, S / 2);
      return;
    }

    const pad = 28;
    const drawSize = S - pad * 2;
    const clipShape = (inset = 0) => {
      const x = pad + inset;
      const y = pad + inset;
      const w = drawSize - inset * 2;
      ctx.beginPath();
      if (shape === 'circle') {
        ctx.arc(S / 2, S / 2, w / 2, 0, Math.PI * 2);
      } else {
        const r = shape === 'rounded' ? 76 : 16;
        ctx.roundRect(x, y, w, w, r);
      }
      ctx.closePath();
    };

    if (borderWidth > 0) {
      ctx.save();
      clipShape(0);
      ctx.fillStyle = '#ffffff';
      ctx.fill();
      ctx.restore();
    }

    ctx.save();
    clipShape(borderWidth);
    ctx.clip();
    const minSide = Math.min(imageEl.width, imageEl.height);
    const sx = (imageEl.width - minSide) / 2;
    const sy = (imageEl.height - minSide) / 2;
    ctx.drawImage(imageEl, sx, sy, minSide, minSide, pad + borderWidth, pad + borderWidth, drawSize - borderWidth * 2, drawSize - borderWidth * 2);
    ctx.restore();

    if (caption.trim()) {
      ctx.save();
      ctx.font = '800 44px system-ui, sans-serif';
      ctx.textAlign = 'center';
      ctx.lineWidth = 8;
      ctx.strokeStyle = '#0f172a';
      ctx.strokeText(caption.trim(), S / 2, S - 58);
      ctx.fillStyle = '#ffffff';
      ctx.fillText(caption.trim(), S / 2, S - 58);
      ctx.restore();
    }
  }, [imageEl, shape, borderWidth, caption]);

  const handleSave = () => {
    const canvas = canvasRef.current;
    if (!canvas || !imageEl) return;
    setBusy(true);
    canvas.toBlob(async (blob) => {
      try {
        if (!blob) return;
        const file = new File([blob], `custom_sticker_${Date.now()}.png`, { type: 'image/png' });
        await onSaveSticker(file, caption.trim() || 'Custom Sticker');
        onClose();
      } finally {
        setBusy(false);
      }
    }, 'image/png');
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(2, 6, 23, 0.8)',
        backdropFilter: 'blur(8px)',
        display: 'flex',
        alignItems: 'center',
        justifyContent: 'center',
        zIndex: 10005,
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '420px',
          background: '#0f172a',
          border: '1px solid rgba(148,163,184,0.22)',
          borderRadius: '16px',
          padding: '1.15rem',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
          gap: '0.75rem',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
          <div style={{ fontWeight: 700, display: 'flex', alignItems: 'center', gap: 6 }}>
            <Sparkles size={17} color="#f59e0b" /> Create Custom Sticker
          </div>
          <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer' }}>
            <X size={18} />
          </button>
        </div>

        <label
          style={{
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: '0.45rem',
            padding: '0.55rem',
            borderRadius: '10px',
            border: '1px dashed rgba(56,189,248,0.45)',
            background: 'rgba(30,41,59,0.55)',
            color: '#38bdf8',
            fontWeight: 600,
            fontSize: '0.84rem',
            cursor: 'pointer',
          }}
        >
          <Upload size={15} /> {imageEl ? 'Choose Another Image' : 'Upload Photo for Sticker'}
          <input type="file" accept="image/*" onChange={handleFileChange} style={{ display: 'none' }} />
        </label>

        <div style={{ display: 'flex', justifyContent: 'center', background: 'repeating-conic-gradient(#1e293b 0% 25%, #0f172a 0% 50%) 50% / 20px 20px', borderRadius: '12px', padding: '0.5rem' }}>
          <canvas ref={canvasRef} style={{ width: '210px', height: '210px', borderRadius: '10px' }} />
        </div>

        <div style={{ display: 'flex', gap: '0.4rem', flexWrap: 'wrap' }}>
          {[
            { id: 'rounded', label: 'Rounded' },
            { id: 'circle', label: 'Circle' },
            { id: 'square', label: 'Square' },
          ].map((opt) => (
            <button
              key={opt.id}
              type="button"
              onClick={() => setShape(opt.id)}
              style={{
                flex: 1,
                padding: '0.38rem',
                borderRadius: '8px',
                border: shape === opt.id ? '1px solid #38bdf8' : '1px solid rgba(148,163,184,0.25)',
                background: shape === opt.id ? 'rgba(56,189,248,0.16)' : 'transparent',
                color: shape === opt.id ? '#38bdf8' : '#cbd5e1',
                fontWeight: 600,
                fontSize: '0.78rem',
                cursor: 'pointer',
              }}
            >
              {opt.label}
            </button>
          ))}
          <button
            type="button"
            onClick={() => setBorderWidth((w) => (w > 0 ? 0 : 14))}
            style={{
              padding: '0.38rem 0.65rem',
              borderRadius: '8px',
              border: borderWidth > 0 ? '1px solid #22c55e' : '1px solid rgba(148,163,184,0.25)',
              background: borderWidth > 0 ? 'rgba(34,197,94,0.16)' : 'transparent',
              color: borderWidth > 0 ? '#4ade80' : '#cbd5e1',
              fontWeight: 600,
              fontSize: '0.78rem',
              cursor: 'pointer',
            }}
          >
            White Outline
          </button>
        </div>

        <input
          type="text"
          maxLength={24}
          placeholder="Sticker text overlay (optional)"
          value={caption}
          onChange={(e) => setCaption(e.target.value)}
          style={{
            width: '100%',
            padding: '0.5rem 0.75rem',
            borderRadius: '10px',
            border: '1px solid rgba(148,163,184,0.25)',
            background: 'rgba(15,23,42,0.8)',
            color: '#f8fafc',
            fontSize: '0.84rem',
          }}
        />

        <button
          type="button"
          disabled={!imageEl || busy}
          onClick={handleSave}
          style={{
            width: '100%',
            padding: '0.6rem',
            borderRadius: '10px',
            border: 'none',
            background: !imageEl ? 'rgba(148,163,184,0.2)' : 'linear-gradient(135deg, #2563eb, #1d4ed8)',
            color: '#fff',
            fontWeight: 700,
            fontSize: '0.86rem',
            cursor: !imageEl ? 'not-allowed' : 'pointer',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            gap: 6,
          }}
        >
          <Check size={15} /> {busy ? 'Saving Sticker...' : 'Save & Use Sticker'}
        </button>
      </div>
    </div>
  );
}

export default CustomStickerMakerModal;
