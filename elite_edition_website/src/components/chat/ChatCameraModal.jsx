import React, { useEffect, useRef, useState } from 'react';
import { createPortal } from 'react-dom';
import {
  Camera, Video, SwitchCamera, X, Send, EyeOff, Sparkles, Square, CircleDot, PenTool, RefreshCw
} from 'lucide-react';

/**
 * In-Chat Live Camera Capture Modal (WhatsApp-style full-screen on mobile)
 * Supports capturing photos or recording videos via WebRTC getUserMedia, flipping front/back lenses,
 * toggling HD & View-Once modes, adding a caption, or opening ImageMarkupModal before sending.
 */
export function ChatCameraModal({ onSendCapture, onOpenMarkup, onClose }) {
  const videoRef = useRef(null);
  const streamRef = useRef(null);
  const recorderRef = useRef(null);
  const chunksRef = useRef([]);
  const timerRef = useRef(null);

  const [isMobile, setIsMobile] = useState(() => (
    typeof window !== 'undefined' ? window.innerWidth <= 768 : false
  ));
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

  useEffect(() => {
    if (typeof window === 'undefined') return undefined;
    const onResize = () => setIsMobile(window.innerWidth <= 768);
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);

  useEffect(() => {
    const onKeyDown = (e) => {
      if (e.key === 'Escape') onClose?.();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [onClose]);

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

  const content = (
    <div
      style={{
        position: 'fixed',
        inset: 0,
        width: '100vw',
        height: '100dvh',
        background: isMobile ? '#000' : 'rgba(2, 6, 23, 0.94)',
        zIndex: 10050,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        justifyContent: 'center',
        padding: isMobile ? 0 : '1rem',
        overscrollBehavior: 'contain',
      }}
      onClick={isMobile ? undefined : onClose}
    >
      <div
        className="no-glass-override"
        onClick={(e) => e.stopPropagation()}
        style={{
          position: 'relative',
          width: isMobile ? '100%' : 'min(92vw, 720px)',
          height: isMobile ? '100dvh' : 'min(90dvh, 800px)',
          background: '#000',
          borderRadius: isMobile ? 0 : '20px',
          border: isMobile ? 'none' : '1px solid rgba(148,163,184,0.22)',
          overflow: 'hidden',
          boxShadow: isMobile ? 'none' : '0 24px 64px rgba(0,0,0,0.65)',
          color: '#f8fafc',
          display: 'flex',
          flexDirection: 'column',
        }}
      >
        {/* Floating WhatsApp-Style Top Overlay Bar */}
        <div
          style={{
            position: 'absolute',
            top: 0,
            left: 0,
            right: 0,
            zIndex: 10,
            display: 'flex',
            justifyContent: 'space-between',
            alignItems: 'center',
            padding: 'calc(0.75rem + env(safe-area-inset-top, 0px)) 0.9rem 0.9rem',
            background: 'linear-gradient(180deg, rgba(0,0,0,0.72) 0%, rgba(0,0,0,0) 100%)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            <button
              type="button"
              onClick={captured ? handleRetake : onClose}
              style={{
                width: 40,
                height: 40,
                borderRadius: '50%',
                border: 'none',
                background: 'rgba(15,23,42,0.58)',
                backdropFilter: 'blur(8px)',
                color: '#fff',
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                justifyContent: 'center',
              }}
              title={captured ? 'Discard & Retake' : 'Close Camera'}
            >
              <X size={20} />
            </button>
            {isRecording && (
              <span style={{ padding: '4px 10px', borderRadius: '999px', background: '#dc2626', color: '#fff', fontSize: '0.76rem', fontWeight: 700, letterSpacing: '0.02em' }}>
                ● REC 00:{String(recordingSec).padStart(2, '0')}
              </span>
            )}
          </div>

          <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
            {captured && captured.kind === 'image' && onOpenMarkup && (
              <button
                type="button"
                onClick={() => onOpenMarkup(captured.file, hdQuality)}
                style={{
                  height: 38,
                  padding: '0 0.75rem',
                  borderRadius: '999px',
                  border: '1px solid rgba(255,255,255,0.22)',
                  background: 'rgba(15,23,42,0.58)',
                  backdropFilter: 'blur(8px)',
                  color: '#fff',
                  fontSize: '0.76rem',
                  fontWeight: 700,
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  gap: 5,
                }}
                title="Draw or annotate photo"
              >
                <PenTool size={14} /> Edit
              </button>
            )}
            <button
              type="button"
              onClick={() => setHdQuality((v) => !v)}
              style={{
                height: 38,
                padding: '0 0.7rem',
                borderRadius: '999px',
                border: hdQuality ? '1px solid #22c55e' : '1px solid rgba(255,255,255,0.25)',
                background: hdQuality ? 'rgba(22,163,74,0.32)' : 'rgba(15,23,42,0.58)',
                backdropFilter: 'blur(8px)',
                color: hdQuality ? '#86efac' : '#e2e8f0',
                fontSize: '0.74rem',
                fontWeight: 700,
                cursor: 'pointer',
                display: 'inline-flex',
                alignItems: 'center',
                gap: 4,
              }}
              title="Toggle HD resolution"
            >
              <Sparkles size={13} /> HD
            </button>
          </div>
        </div>

        {/* Full-Height Camera Viewfinder / Captured Preview */}
        <div
          style={{
            position: 'relative',
            flex: 1,
            width: '100%',
            height: '100%',
            background: '#000',
            display: 'flex',
            alignItems: 'center',
            justifyContent: 'center',
            overflow: 'hidden',
          }}
        >
          {camError ? (
            <div style={{ padding: '1.5rem', textAlign: 'center', color: '#fca5a5', fontSize: '0.9rem', maxWidth: '340px' }}>
              <p>{camError}</p>
              <button
                type="button"
                onClick={() => startCamera(facingMode, mode)}
                style={{ marginTop: '0.75rem', padding: '0.55rem 1rem', borderRadius: '999px', border: 'none', background: '#2563eb', color: '#fff', cursor: 'pointer', fontWeight: 700 }}
              >
                <RefreshCw size={14} style={{ display: 'inline', marginRight: 6 }} /> Retry Camera
              </button>
            </div>
          ) : captured ? (
            captured.kind === 'video' ? (
              <video src={captured.previewUrl} controls autoPlay playsInline style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            ) : (
              <img src={captured.previewUrl} alt="Captured" style={{ width: '100%', height: '100%', objectFit: 'contain' }} />
            )
          ) : (
            <video
              ref={videoRef}
              autoPlay
              playsInline
              muted
              style={{
                width: '100%',
                height: '100%',
                objectFit: 'cover',
                transform: facingMode === 'user' ? 'scaleX(-1)' : 'none',
                opacity: starting ? 0.35 : 1,
              }}
            />
          )}
        </div>

        {/* Floating WhatsApp-Style Bottom Controls */}
        {!captured ? (
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: 10,
              padding: '1.25rem 1.25rem calc(1.1rem + env(safe-area-inset-bottom, 0px))',
              background: 'linear-gradient(0deg, rgba(0,0,0,0.82) 0%, rgba(0,0,0,0.4) 65%, rgba(0,0,0,0) 100%)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.85rem',
              alignItems: 'center',
            }}
          >
            {/* Primary Action Row: Flip + Shutter + Mode Spacer */}
            <div style={{ width: '100%', maxWidth: '380px', display: 'flex', alignItems: 'center', justifyContent: 'space-between', padding: '0 0.75rem' }}>
              <button
                type="button"
                disabled={isRecording}
                onClick={() => setFacingMode((f) => (f === 'environment' ? 'user' : 'environment'))}
                style={{
                  width: 46,
                  height: 46,
                  borderRadius: '50%',
                  border: '1px solid rgba(255,255,255,0.22)',
                  background: 'rgba(15,23,42,0.58)',
                  backdropFilter: 'blur(8px)',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  opacity: isRecording ? 0.4 : 1,
                }}
                title="Flip camera"
              >
                <SwitchCamera size={20} />
              </button>

              {mode === 'photo' ? (
                <button
                  type="button"
                  disabled={starting || Boolean(camError)}
                  onClick={handleCapturePhoto}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: '50%',
                    border: '4px solid #fff',
                    background: 'rgba(255,255,255,0.24)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    boxShadow: '0 4px 18px rgba(0,0,0,0.45)',
                  }}
                  title="Capture Photo"
                >
                  <div style={{ width: 54, height: 54, borderRadius: '50%', background: '#fff' }} />
                </button>
              ) : (
                <button
                  type="button"
                  disabled={starting || Boolean(camError)}
                  onClick={handleToggleVideoRecord}
                  style={{
                    width: 72,
                    height: 72,
                    borderRadius: '50%',
                    border: '4px solid #fff',
                    background: isRecording ? 'rgba(220,38,38,0.3)' : 'rgba(239,68,68,0.88)',
                    cursor: 'pointer',
                    display: 'flex',
                    alignItems: 'center',
                    justifyContent: 'center',
                    color: '#fff',
                    boxShadow: '0 4px 18px rgba(0,0,0,0.45)',
                  }}
                  title={isRecording ? 'Stop Recording' : 'Start Recording'}
                >
                  {isRecording ? <Square size={24} fill="#ef4444" color="#ef4444" /> : <CircleDot size={30} />}
                </button>
              )}

              <div style={{ width: 46, height: 46 }} />
            </div>

            {/* Photo / Video Pill Switcher */}
            <div style={{ display: 'flex', gap: '0.4rem', background: 'rgba(15,23,42,0.72)', backdropFilter: 'blur(8px)', padding: '0.25rem', borderRadius: '999px', border: '1px solid rgba(255,255,255,0.14)' }}>
              <button
                type="button"
                disabled={isRecording}
                onClick={() => setMode('photo')}
                style={{
                  padding: '0.36rem 1rem',
                  borderRadius: '999px',
                  border: 'none',
                  background: mode === 'photo' ? '#ffffff' : 'transparent',
                  color: mode === 'photo' ? '#0f172a' : '#cbd5e1',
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
                  padding: '0.36rem 1rem',
                  borderRadius: '999px',
                  border: 'none',
                  background: mode === 'video' ? '#dc2626' : 'transparent',
                  color: mode === 'video' ? '#fff' : '#cbd5e1',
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
          </div>
        ) : (
          <div
            style={{
              position: 'absolute',
              bottom: 0,
              left: 0,
              right: 0,
              zIndex: 10,
              padding: '1rem 0.9rem calc(0.95rem + env(safe-area-inset-bottom, 0px))',
              background: 'linear-gradient(0deg, rgba(0,0,0,0.88) 0%, rgba(0,0,0,0.5) 75%, rgba(0,0,0,0) 100%)',
              display: 'flex',
              flexDirection: 'column',
              gap: '0.6rem',
            }}
          >
            <div style={{ display: 'flex', alignItems: 'center', gap: '0.5rem' }}>
              <button
                type="button"
                onClick={() => setViewOnce((v) => !v)}
                style={{
                  width: 42,
                  height: 42,
                  flexShrink: 0,
                  borderRadius: '50%',
                  border: viewOnce ? '1.5px solid #22c55e' : '1px solid rgba(255,255,255,0.28)',
                  background: viewOnce ? 'rgba(22,163,74,0.32)' : 'rgba(15,23,42,0.75)',
                  color: viewOnce ? '#86efac' : '#e2e8f0',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                }}
                title={viewOnce ? 'View Once enabled' : 'Enable View Once'}
              >
                <EyeOff size={17} />
              </button>
              <input
                type="text"
                placeholder="Add a caption..."
                value={caption}
                onChange={(e) => setCaption(e.target.value)}
                style={{
                  flex: 1,
                  minWidth: 0,
                  height: 42,
                  padding: '0 0.95rem',
                  borderRadius: '999px',
                  border: '1px solid rgba(255,255,255,0.22)',
                  background: 'rgba(15,23,42,0.78)',
                  backdropFilter: 'blur(8px)',
                  color: '#f8fafc',
                  fontSize: '0.9rem',
                  outline: 'none',
                }}
              />
              <button
                type="button"
                onClick={handleSend}
                style={{
                  width: 46,
                  height: 46,
                  flexShrink: 0,
                  borderRadius: '50%',
                  border: 'none',
                  background: 'linear-gradient(135deg, #22c55e, #16a34a)',
                  color: '#fff',
                  cursor: 'pointer',
                  display: 'inline-flex',
                  alignItems: 'center',
                  justifyContent: 'center',
                  boxShadow: '0 4px 14px rgba(22,163,74,0.45)',
                }}
                title="Send"
              >
                <Send size={18} />
              </button>
            </div>
            <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', padding: '0 0.25rem', fontSize: '0.72rem', color: '#cbd5e1' }}>
              <span>{viewOnce ? 'View Once active' : 'Tap eye icon for View Once'}</span>
              <button
                type="button"
                onClick={handleRetake}
                style={{ background: 'none', border: 'none', color: '#93c5fd', fontWeight: 700, cursor: 'pointer', padding: '2px 4px', fontSize: '0.75rem' }}
              >
                Retake
              </button>
            </div>
          </div>
        )}
      </div>
    </div>
  );

  return typeof document !== 'undefined' ? createPortal(content, document.body) : content;
}

export default ChatCameraModal;
