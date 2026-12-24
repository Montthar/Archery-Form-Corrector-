import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  Camera,
  Crosshair,
  RefreshCw,
  Square,
  Upload,
  Video,
  AlertCircle,
} from 'lucide-react';
import type { MediaKind } from '../types/archery';

interface CameraCaptureProps {
  mode: MediaKind;
  onModeChange: (mode: MediaKind) => void;
  onCaptured: (payload: { blob: Blob; kind: MediaKind; mimeType: string; durationSec?: number }) => void;
  onPickFile: () => void;
  disabled?: boolean;
}

const MAX_RECORD_SECONDS = 30;

export const CameraCapture: React.FC<CameraCaptureProps> = ({
  mode,
  onModeChange,
  onCaptured,
  onPickFile,
  disabled = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<Blob[]>([]);
  const timerRef = useRef<number | null>(null);
  const startedAtRef = useRef<number>(0);

  const [facingMode, setFacingMode] = useState<'environment' | 'user'>('environment');
  const [showGuide, setShowGuide] = useState(true);
  const [cameraError, setCameraError] = useState<string | null>(null);
  const [isStarting, setIsStarting] = useState(false);
  const [isReady, setIsReady] = useState(false);
  const [isRecording, setIsRecording] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);

  const stopStream = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      try {
        recorderRef.current.stop();
      } catch {
        // ignore
      }
    }
    recorderRef.current = null;
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
      streamRef.current = null;
    }
    if (videoRef.current) {
      videoRef.current.srcObject = null;
    }
    setIsReady(false);
    setIsRecording(false);
    setElapsedSec(0);
  }, []);

  const startCamera = useCallback(
    async (facing: 'environment' | 'user') => {
      if (!navigator.mediaDevices || !navigator.mediaDevices.getUserMedia) {
        setCameraError('المتصفح الحالي لا يدعم تشغيل الكاميرا مباشرة. يمكنك رفع صورة أو فيديو من جهازك.');
        return;
      }

      stopStream();
      setIsStarting(true);
      setCameraError(null);

      try {
        const stream = await navigator.mediaDevices.getUserMedia({
          video: {
            facingMode: { ideal: facing },
            width: { ideal: 1280 },
            height: { ideal: 720 },
          },
          audio: false,
        });
        streamRef.current = stream;
        if (videoRef.current) {
          videoRef.current.srcObject = stream;
          await videoRef.current.play();
        }
        setIsReady(true);
      } catch (err) {
        console.error('[camera] failed:', err);
        setCameraError(
          'تعذر الوصول إلى الكاميرا. اسمح بإذن الكاميرا من إعدادات المتصفح أو اختر رفع ملف من جهازك.'
        );
      } finally {
        setIsStarting(false);
      }
    },
    [stopStream]
  );

  useEffect(() => {
    void startCamera(facingMode);
    return () => {
      stopStream();
    };
  }, [facingMode, startCamera, stopStream]);

  const handleToggleFacing = () => {
    if (isRecording) return;
    setFacingMode((prev) => (prev === 'environment' ? 'user' : 'environment'));
  };

  const handleTakePhoto = () => {
    const video = videoRef.current;
    if (!video || !isReady || disabled) return;

    const canvas = document.createElement('canvas');
    canvas.width = video.videoWidth || 1280;
    canvas.height = video.videoHeight || 720;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

    if (facingMode === 'user') {
      ctx.translate(canvas.width, 0);
      ctx.scale(-1, 1);
    }
    ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

    canvas.toBlob(
      (blob) => {
        if (blob) {
          onCaptured({ blob, kind: 'image', mimeType: 'image/jpeg' });
        }
      },
      'image/jpeg',
      0.92
    );
  };

  const stopRecording = useCallback(() => {
    if (timerRef.current) {
      window.clearInterval(timerRef.current);
      timerRef.current = null;
    }
    if (recorderRef.current && recorderRef.current.state !== 'inactive') {
      recorderRef.current.stop();
    }
    setIsRecording(false);
  }, []);

  const handleStartRecording = () => {
    const stream = streamRef.current;
    if (!stream || !isReady || disabled) return;

    if (typeof MediaRecorder === 'undefined') {
      setCameraError('تسجيل الفيديو المباشر غير مدعوم في هذا المتصفح. يمكنك تصوير الفيديو بهاتفك ثم رفعه هنا.');
      return;
    }

    chunksRef.current = [];
    const candidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
    const preferred = candidates.find((m) => MediaRecorder.isTypeSupported(m));
    const recorder = preferred
      ? new MediaRecorder(stream, { mimeType: preferred, videoBitsPerSecond: 2_800_000 })
      : new MediaRecorder(stream);

    recorderRef.current = recorder;
    startedAtRef.current = Date.now();

    recorder.ondataavailable = (ev) => {
      if (ev.data && ev.data.size > 0) chunksRef.current.push(ev.data);
    };

    recorder.onstop = () => {
      const durationSec = Math.max(0.5, Number(((Date.now() - startedAtRef.current) / 1000).toFixed(1)));
      const mimeType = (recorder.mimeType || preferred || 'video/webm').split(';')[0];
      const blob = new Blob(chunksRef.current, { type: mimeType });
      if (blob.size > 0) {
        onCaptured({ blob, kind: 'video', mimeType, durationSec });
      }
      setElapsedSec(0);
    };

    recorder.start(200);
    setIsRecording(true);
    setElapsedSec(0);

    timerRef.current = window.setInterval(() => {
      const elapsed = (Date.now() - startedAtRef.current) / 1000;
      setElapsedSec(elapsed);
      if (elapsed >= MAX_RECORD_SECONDS) {
        stopRecording();
      }
    }, 100);
  };

  return (
    <div className="flex flex-col gap-4">
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#0F1419] sm:aspect-video">
        <video
          ref={videoRef}
          muted
          playsInline
          autoPlay
          className={`h-full w-full object-cover ${facingMode === 'user' ? '-scale-x-100' : ''}`}
        />

        {/* Alignment reference grid for archery posture */}
        {isReady && showGuide && !cameraError && (
          <div className="pointer-events-none absolute inset-0" aria-hidden="true">
            {/* Vertical posture line */}
            <div className="absolute inset-y-6 left-1/2 w-px -translate-x-1/2 bg-white/30" />
            {/* Shoulder horizontal guide */}
            <div className="absolute inset-x-10 top-[34%] h-px bg-emerald-400/50" />
            {/* Framing corner ticks */}
            <div className="absolute right-5 top-5 h-6 w-6 border-r-2 border-t-2 border-white/60" />
            <div className="absolute left-5 top-5 h-6 w-6 border-l-2 border-t-2 border-white/60" />
            <div className="absolute bottom-5 right-5 h-6 w-6 border-b-2 border-r-2 border-white/60" />
            <div className="absolute bottom-5 left-5 h-6 w-6 border-b-2 border-l-2 border-white/60" />
            <div className="absolute left-1/2 top-[34%] -translate-x-1/2 -translate-y-1/2 rounded-md bg-black/55 px-2.5 py-1 text-[11px] font-medium text-white/90">
              ضع خط الكتفين على هذا المستوى
            </div>
          </div>
        )}

        {/* Active recording indicator */}
        {isRecording && (
          <div className="absolute right-4 top-4 flex items-center gap-2 rounded-lg bg-red-600 px-3 py-1.5 text-xs font-bold text-white shadow-md">
            <span className="h-2 w-2 rounded-full bg-white" />
            <span className="font-mono tabular-nums">
              {elapsedSec.toFixed(1)} / {MAX_RECORD_SECONDS}s
            </span>
          </div>
        )}

        {/* Camera top utility buttons */}
        {!cameraError && (
          <div className="absolute left-4 top-4 flex items-center gap-2">
            <button
              type="button"
              onClick={() => setShowGuide((v) => !v)}
              title="إظهار أو إخفاء خطوط التوجيه"
              className={`inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg backdrop-blur-md transition cursor-pointer ${
                showGuide
                  ? 'bg-[#0D7A5F]/90 text-white'
                  : 'bg-black/45 text-white/85 hover:bg-black/65'
              }`}
              aria-label="خطوط التوجيه"
            >
              <Crosshair className="h-4 w-4" />
            </button>
            <button
              type="button"
              onClick={handleToggleFacing}
              disabled={isRecording}
              title="تبديل الكاميرا"
              className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-black/45 text-white backdrop-blur-md transition hover:bg-black/65 disabled:opacity-40 cursor-pointer"
              aria-label="تبديل الكاميرا"
            >
              <RefreshCw className="h-4 w-4" />
            </button>
          </div>
        )}

        {/* Loading overlay */}
        {isStarting && !cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-2 bg-[#0F1419]/85 text-sm text-white/85">
            <RefreshCw className="h-5 w-5 animate-spin text-emerald-400" />
            <span>جاري تشغيل الكاميرا...</span>
          </div>
        )}

        {/* Permission error fallback */}
        {cameraError && (
          <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-[#141A21] p-6 text-center text-white">
            <AlertCircle className="h-9 w-9 text-amber-400" />
            <p className="max-w-sm text-sm leading-relaxed text-slate-200">{cameraError}</p>
            <div className="flex flex-wrap items-center justify-center gap-3">
              <button
                type="button"
                onClick={() => void startCamera(facingMode)}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-white/25 px-4 text-sm font-bold text-white transition hover:bg-white/10 cursor-pointer"
              >
                <RefreshCw className="h-4 w-4" />
                <span>إعادة المحاولة</span>
              </button>
              <button
                type="button"
                onClick={onPickFile}
                className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0D7A5F] px-5 text-sm font-bold text-white transition hover:bg-[#09624c] cursor-pointer"
              >
                <Upload className="h-4 w-4" />
                <span>رفع صورة أو فيديو</span>
              </button>
            </div>
          </div>
        )}
      </div>

      {/* Camera shutter & mode controls */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="inline-flex items-center gap-1 rounded-xl bg-slate-200/80 p-1">
          <button
            type="button"
            disabled={isRecording}
            onClick={() => onModeChange('image')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'image'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="h-4 w-4" />
            <span>صورة</span>
          </button>
          <button
            type="button"
            disabled={isRecording}
            onClick={() => onModeChange('video')}
            className={`inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-4 text-sm font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
              mode === 'video'
                ? 'bg-white text-slate-900 shadow-sm'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Video className="h-4 w-4" />
            <span>فيديو</span>
          </button>
        </div>

        <div className="flex items-center gap-2.5">
          <button
            type="button"
            disabled={isRecording}
            onClick={onPickFile}
            className="inline-flex min-h-[44px] items-center gap-2 rounded-xl border border-slate-300 bg-white px-4 text-sm font-bold text-slate-800 transition hover:bg-slate-50 disabled:opacity-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Upload className="h-4 w-4" />
            <span>رفع ملف</span>
          </button>

          {mode === 'image' ? (
            <button
              type="button"
              onClick={handleTakePhoto}
              disabled={!isReady || disabled}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-[#0D7A5F] px-5 text-sm font-bold text-white transition hover:bg-[#09624c] active:scale-[0.98] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Camera className="h-4 w-4" />
              <span>التقاط وتحليل</span>
            </button>
          ) : isRecording ? (
            <button
              type="button"
              onClick={stopRecording}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-bold text-white transition hover:bg-red-700 active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Square className="h-4 w-4 fill-current" />
              <span>إيقاف وتحليل</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={handleStartRecording}
              disabled={!isReady || disabled}
              className="inline-flex min-h-[44px] items-center gap-2 rounded-xl bg-red-600 px-5 text-sm font-bold text-white transition hover:bg-red-700 active:scale-[0.98] disabled:opacity-45 whitespace-nowrap shrink-0 cursor-pointer"
            >
              <Video className="h-4 w-4" />
              <span>بدء التسجيل</span>
            </button>
          )}
        </div>
      </div>
    </div>
  );
};
