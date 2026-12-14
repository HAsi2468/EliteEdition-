import React, { useEffect, useRef, useState } from 'react';
import {
  Camera, Video, SwitchCamera, X, Send, EyeOff, Sparkles, Square, CircleDot, PenTool, RefreshCw
} from 'lucide-react';

/**
 * In-Chat Live Camera Capture Modal
 * Supports capturing photos or recording videos via WebRTC getUserMedia, flipping front/back lenses,
 * toggling HD & View-Once modes, adding a caption, or opening ImageMarkupModal before sending.
 */
export function ChatCameraModal({ onSendCapture, onOpenMarkup, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  const [mode, setMode] = useState('photo'); // 'photo' | 'video'
  const [facingMode, setFacingMode] = useState('environment');
  const [isRecording, setIsRecording] = useState(false);
  const [recordingSec, setRecordingSec] = useState(0);
  const [captured, setCaptured] = useState(null); // { file, previewUrl, kind: 'image' | 'video' }
  const [caption, setCaption] = useState('');
  const [viewOnce, setViewOnce] = useState(false);
  const [hdQuality, setHdQuality] = useState(true);
  const [camError, setCamError] = useState('');
  const [starting, setStarting] = useState(true);

  const stopCamera = () => {
    if (timerRef.current) {
      clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => {
        try { t.stop(); } catch (_) {}
      });
      streamRef.current = null;
    }
  };

  const startCamera = async (targetFacing = facingMode, targetMode = mode) => {
    stopCamera();
    setStarting(true);
    setCamError('');
    try {
      if (!navigator?.mediaDevices?.getUserMedia) {
        throw new Error('Camera API requires HTTPS or localhost.');
      }
      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          facingMode: targetFacing,
          width: { ideal: hdQuality ? 1920 : 1280 },
          height: { ideal: hdQuality ? 1080 : 720 },
        },
        audio: targetMode === 'video',
      });
      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play().catch(() => {});
      }
    } catch (err) {
      setCamError(err?.message || 'Unable to access camera. Check browser camera permissions.');
    } finally {
      setStarting(false);
    }
  };

  useEffect(() => {
    if (!captured) {
      startCamera(facingMode, mode);
    }
    return () => stopCamera();
  }, [facingMode, mode]);

  useEffect(() => () => {
    if (captured?.previewUrl) URL.revokeObjectURL(captured.previewUrl);
  }, [captured]);

  const handleCapturePhoto = () => {
    const video = videoRef.current;
    if (!video || !video.videoWidth) return;
    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth;
    canvas.height = video.videoHeight;
    const ctx = canvas.getContext('2d');
    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);
    canvas.toBlob(
      (blob) => {
        if (!blob) return;
        const file = new File([blob], `camera_photo_${Date.now()}.jpg`, { type: 'image/jpeg' });
        const previewUrl = URL.createObjectURL(blob);
        stopCamera();
        setCaptured({ file, previewUrl, kind: 'image' });
      },
      'image/jpeg',
      hdQuality ? 0.92 : 0.78
    );
  };

  const handleToggleVideoRecord = () => {
    if (isRecording) {
      try {
        recorderRef.current?.stop();
      } catch (_) {}
      setIsRecording(false);
      if (timerRef.current) {
        clearInterval(timerRef.current);
        timerRef.current = null;
      }
      return;
    }

    if (!streamRef.current) return;
    chunksRef.current = [];
    const mimeType = MediaRecorder.isTypeSupported('video/webm;codecs=vp8,opus')
      ? 'video/webm;codecs=vp8,opus'
      : 'video/webm';
    const recorder = new MediaRecorder(streamRef.current, { mimeType });
    recorder.ondataavailable = (e) => {
      if (e.data && e.data.size > 0) chunksRef.current.push(e.data);
    };
    recorder.onstop = () => {
      const blob = new Blob(chunksRef.current, { type: mimeType });
      const file = new File([blob], `camera_video_${Date.now()}.webm`, { type: 'video/webm' });
      const previewUrl = URL.createObjectURL(blob);
      stopCamera();
      setCaptured({ file, previewUrl, kind: 'video' });
    };
    recorderRef.current = recorder;
    recorder.start(200);
    setRecordingSec(0);
    setIsRecording(true);
    timerRef.current = setInterval(() => {
      setRecordingSec((s) => {
        if (s >= 59) {
          try { recorder.stop(); } catch (_) {}
          setIsRecording(false);
          clearInterval(timerRef.current);
          return 60;
        }
        return s + 1;
      });
    }, 1000);
  };

  const handleRetake = () => {
    if (captured?.previewUrl) URL.revokeObjectURL(captured.previewUrl);
    setCaptured(null);
    startCamera(facingMode, mode);
  };

  const handleSend = () => {
    if (!captured?.file) return;
    onSendCapture({
      file: captured.file,
      caption: caption.trim(),
      viewOnce,
      isHd: hdQuality,
    });
  };

  return (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        background: 'rgba(2, 6, 23, 0.94)',
        zIndex: 10010,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: '1rem',
      }}
      onClick={onClose}
    >
      <div
        className="no-glass-override"
        onClick={(e) => e.stopPropagation()}
        style={{
          width: '100%',
          maxWidth: '580px',
          background: '#090f1d',
          borderRadius: '18px',
          border: '1px solid rgba(148,163,184,0.22)',
          overflow: 'hidden',
          boxShadow: '0 24px 64px rgba(0,0,0,0.65)',
          color: '#f8fafc',
        }}
      >
        {/* Top Bar */}
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0.75rem 1rem', borderBottom: '1px solid rgba(148,163,184,0.16)' }}>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem', fontWeight: 700, fontSize: '0.92rem' }}>
            <Camera size={17} color="#38bdf8" /> In-Chat Camera
            {isRecording && (
              <span style={{ padding: '2px 8px', borderRadius: '999px', background: '#dc2626', color: '#fff', fontSize: '0.74rem', fontWeight: 700 }}>
                REC 00:{String(recordingSec).padStart(2, '0')}
              </span>
            )}
          </div>
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.45rem' }}>
            <button
              type="button"
              onClick={() => setHdQuality((v) => !v)}
              style={{
                padding: '0.28rem 0.55rem',
                borderRadius: '8px',
                border: hdQuality ? '1px solid #22c55e' : '1px solid rgba(148,163,184,0.3)',
                background: hdQuality ? 'rgba(34,197,94,0.18)' : 'transparent',
                color: hdQuality ? '#4ade80' : '#94a3b8',
                fontSize: '0.72rem',
                fontWeight: 700,
                cursor: 'pointer',
              }}
              title="Toggle HD resolution"
            >
              <Sparkles size={12} style={{ display: 'inline', marginRight: 3 }} /> HD
            </button>
            {!captured && (
              <button
                type="button"
                onClick={() => setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))}
                style={{ background: 'rgba(30,41,59,0.8)', border: 'none', borderRadius: '8px', color: '#e2e8f0', padding: '0.35rem 0.55rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 4, fontSize: '0.75rem' }}
                title="Flip camera"
              >
                <SwitchCamera size={15} /> Flip
              </button>
            )}
            <button type="button" onClick={onClose} style={{ background: 'none', border: 'none', color: '#94a3b8', cursor: 'pointer', padding: '4px' }}>
              <X size={18} />
            </button>
          </div>
        </div>

        {/* Viewport */}
        <div style={{ position: 'relative', background: '#000', minHeight: '320px', maxHeight: '58vh', display: 'flex', alignItems: 'center', justifyContent: 'center' }}>
          {camError ? (
            <div style={{ padding: '1.5rem', textAlign: 'center', color: '#fca5a5', fontSize: '0.86rem' }}>
              <p>{camError}</p>
              <button
                type="button"
                onClick={() => startCamera(facingMode, mode)}
                style={{ marginTop: '0.75rem', padding: '0.45rem 0.9rem', borderRadius: '8px', border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 600 }}
              >
                <RefreshCw size={13} style={{ display: 'inline', marginRight: 5 }} /> Retry Camera
              </button>
            </div>
          ) : captured ? (
            captured.kind === 'video' ? (
              <video src={captured.previewUrl} controls autoPlay style={{ width: '100%', maxHeight: '56vh', objectFit: 'contain' }} />
            ) : (
              <img src={captured.previewUrl} alt="Captured" style={{ width: '100%', maxHeight: '56vh', objectFit: 'contain' }} />
            )
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                maxHeight: '56vh',
                objectFit: 'cover',
                transform: facingMode === 'user' ? 'scaleX(-1)' : 'none',
                opacity: starting ? 0.35 : 1,
              }}
            />
          )}
        </div>

        {/* Footer Controls */}
        {!captured ? (
          <div style={{ padding: '0.9rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.75rem', alignItems: 'center' }}>
            <div style={{ display: 'flex', gap: '0.5rem', background: 'rgba(30,41,59,0.75)', padding: '0.25rem', borderRadius: '999px' }}>
              <button
                type="button"
                disabled={isRecording}
                onClick={() => setMode('photo')}
                style={{
                  padding: '0.35rem 0.9rem',
                  borderRadius: '999px',
                  border: 'none',
                  background: mode === 'photo' ? '#2563eb' : 'transparent',
                  color: mode === 'photo' ? '#fff' : '#94a3b8',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Camera size={13} /> Photo
              </button>
              <button
                type="button"
                disabled={isRecording}
                onClick={() => setMode('video')}
                style={{
                  padding: '0.35rem 0.9rem',
                  borderRadius: '999px',
                  border: 'none',
                  background: mode === 'video' ? '#dc2626' : 'transparent',
                  color: mode === 'video' ? '#fff' : '#94a3b8',
                  fontWeight: 700,
                  fontSize: '0.78rem',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
              >
                <Video size={13} /> Video
              </button>
            </div>

            {mode === 'photo' ? (
              <button
                type="button"
                disabled={starting || Boolean(camError)}
                onClick={handleCapturePhoto}
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: '50%',
                  border: '4px solid #fff',
                  background: 'rgba(255,255,255,0.22)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title="Capture Photo"
              >
                <div style={{ width: 46, height: 46, borderRadius: '50%', background: '#fff' }} />
              </button>
            ) : (
              <button
                type="button"
                disabled={starting || Boolean(camError)}
                onClick={handleToggleVideoRecord}
                style={{
                  width: 62,
                  height: 62,
                  borderRadius: '50%',
                  border: '4px solid #fff',
                  background: isRecording ? 'rgba(220,38,38,0.25)' : 'rgba(239,68,68,0.85)',
                  cursor: 'pointer',
                  display: 'flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  color: '#fff',
                }}
                title={isRecording ? 'Stop Recording' : 'Start Recording'}
              >
                {isRecording ? <Square size={22} fill="#ef4444" color="#ef4444" /> : <CircleDot size={26} />}
              </button>
            )}
          </div>
        ) : (
          <div style={{ padding: '0.85rem 1rem', display: 'flex', flexDirection: 'column', gap: '0.65rem' }}>
            <input
              type="text"
              placeholder="Add a caption (optional)..."
              value={caption}
              onChange={(e) => setCaption(e.target.value)}
              style={{
                width: '100%',
                padding: '0.55rem 0.75rem',
                borderRadius: '10px',
                border: '1px solid rgba(148,163,184,0.28)',
                background: 'rgba(15,23,42,0.85)',
                color: '#f8fafc',
                fontSize: '0.86rem',
                outline: 'none',
              }}
            />
            <div style={{ display: 'flex', flexWrap: 'wrap', justifyContent: 'space-between', alignItems: 'center', gap: '0.5rem' }}>
              <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={() => setViewOnce((v) => !v)}
                  style={{
                    padding: '0.38rem 0.7rem',
                    borderRadius: '8px',
                    border: viewOnce ? '1px solid #f59e0b' : '1px solid rgba(148,163,184,0.28)',
                    background: viewOnce ? 'rgba(245,158,11,0.18)' : 'transparent',
                    color: viewOnce ? '#fbbf24' : '#cbd5e1',
                    fontSize: '0.78rem',
                    fontWeight: 600,
                    cursor: 'pointer',
                    display: 'inline-flex',
                    alignItems: 'center',
                    gap: 4,
                  }}
                >
                  <EyeOff size={13} /> View Once
                </button>
                {captured.kind === 'image' && onOpenMarkup && (
                  <button
                    type="button"
                    onClick={() => onOpenMarkup(captured.file, hdQuality)}
                    style={{
                      padding: '0.38rem 0.7rem',
                      borderRadius: '8px',
                      border: '1px solid rgba(148,163,184,0.28)',
                      background: 'rgba(30,41,59,0.75)',
                      color: '#e2e8f0',
                      fontSize: '0.78rem',
                      fontWeight: 600,
                      cursor: 'pointer',
                      display: 'inline-flex',
                      alignItems: 'center',
                      gap: 4,
                    }}
                  >
                    <PenTool size={13} /> Draw / Annotate
                  </button>
                )}
              </div>

              <div style={{ display: 'flex', gap: '0.5rem' }}>
                <button
                  type="button"
                  onClick={handleRetake}
                  style={{ padding: '0.45rem 0.85rem', borderRadius: '9px', border: '1px solid rgba(148,163,184,0.28)', background: 'transparent', color: '#cbd5e1', fontWeight: 600, fontSize: '0.82rem', cursor: 'pointer' }}
                >
                  Retake
                </button>
                <button
                  type="button"
                  onClick={handleSend}
                  style={{ padding: '0.45rem 1rem', borderRadius: '9px', border: 'none', background: 'linear-gradient(135deg, #16a34a, #15803d)', color: '#fff', fontWeight: 700, fontSize: '0.84rem', cursor: 'pointer', display: 'inline-flex', alignItems: 'center', gap: 5 }}
                >
                  <Send size={14} /> Send
                </button>
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}

export default ChatCameraModal;
