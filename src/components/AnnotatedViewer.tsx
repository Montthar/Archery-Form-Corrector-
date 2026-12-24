import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  ChevronLeft,
  ChevronRight,
  Download,
  Eye,
  EyeOff,
  Loader2,
  Pause,
  Play,
  RotateCcw,
  Share2,
} from 'lucide-react';
import type { ArcheryErrorItem, MediaKind } from '../types/archery';
import {
  SEVERITY_COLORS,
  downloadBlob,
  downloadAnnotatedImage,
  exportAnnotatedVideo,
  formatSeconds,
} from '../utils/media';

interface AnnotatedViewerProps {
  mediaSrc: string;
  mediaKind: MediaKind;
  errors: ArcheryErrorItem[];
  selectedErrorId: string | null;
  onSelectError: (error: ArcheryErrorItem) => void;
  seekRequest: { error: ArcheryErrorItem; nonce: number } | null;
  isHistoricalOnly?: boolean;
  isAnalyzing?: boolean;
}

const SPEED_OPTIONS = [0.25, 0.5, 1];

export const AnnotatedViewer: React.FC<AnnotatedViewerProps> = ({
  mediaSrc,
  mediaKind,
  errors,
  selectedErrorId,
  onSelectError,
  seekRequest,
  isHistoricalOnly = false,
  isAnalyzing = false,
}) => {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const pausedForErrorIdsRef = useRef<Set<string>>(new Set());

  const [showMarkers, setShowMarkers] = useState(true);
  const [isPlaying, setIsPlaying] = useState(false);
  const [currentTime, setCurrentTime] = useState(0);
  const [duration, setDuration] = useState(0);
  const [playbackRate, setPlaybackRate] = useState(1);
  const [pauseOnError, setPauseOnError] = useState(false);
  const [isExporting, setIsExporting] = useState(false);
  const [exportProgress, setExportProgress] = useState(0);
  const [exportError, setExportError] = useState<string | null>(null);
  const [shareMessage, setShareMessage] = useState<string | null>(null);

  const errorIndexMap = useMemo(() => {
    const map = new Map<string, number>();
    errors.forEach((e, i) => map.set(e.id, i + 1));
    return map;
  }, [errors]);

  useEffect(() => {
    pausedForErrorIdsRef.current.clear();
    setCurrentTime(0);
    setIsPlaying(false);
    setExportError(null);
    setShareMessage(null);
  }, [mediaSrc, errors]);

  useEffect(() => {
    if (videoRef.current) {
      videoRef.current.playbackRate = playbackRate;
    }
  }, [playbackRate]);

  // Smooth sync loop while playing video
  useEffect(() => {
    if (mediaKind !== 'video' || !isPlaying) return;
    let rafId = 0;

    const tick = () => {
      const vid = videoRef.current;
      if (!vid) return;
      const t = vid.currentTime;
      setCurrentTime(t);

      if (pauseOnError && showMarkers) {
        const hit = errors.find(
          (e) =>
            !pausedForErrorIdsRef.current.has(e.id) &&
            t >= e.timestampSec &&
            t <= e.timestampSec + 0.35
        );
        if (hit) {
          pausedForErrorIdsRef.current.add(hit.id);
          vid.pause();
          setIsPlaying(false);
          onSelectError(hit);
          return;
        }
      }

      if (!vid.paused && !vid.ended) {
        rafId = requestAnimationFrame(tick);
      }
    };

    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [mediaKind, isPlaying, pauseOnError, showMarkers, errors, onSelectError]);

  // Jump to timestamp when an error card is clicked
  useEffect(() => {
    if (!seekRequest || mediaKind !== 'video' || isHistoricalOnly) return;
    const vid = videoRef.current;
    if (!vid) return;
    const target = Math.max(0, Math.min(seekRequest.error.timestampSec, vid.duration || seekRequest.error.timestampSec));
    vid.currentTime = target;
    setCurrentTime(target);
    vid.pause();
    setIsPlaying(false);
    setShowMarkers(true);
  }, [seekRequest, mediaKind, isHistoricalOnly]);

  const activeErrors = useMemo(() => {
    if (!showMarkers) return [];
    if (mediaKind === 'image' || isHistoricalOnly) return errors;
    return errors.filter((e) => {
      const windowEnd = e.timestampSec + Math.max(1.8, e.durationSec);
      return currentTime >= Math.max(0, e.timestampSec - 0.15) && currentTime <= windowEnd;
    });
  }, [errors, showMarkers, mediaKind, isHistoricalOnly, currentTime]);

  const togglePlay = useCallback(() => {
    const vid = videoRef.current;
    if (!vid) return;
    if (vid.paused || vid.ended) {
      if (vid.ended) {
        vid.currentTime = 0;
        pausedForErrorIdsRef.current.clear();
      }
      void vid.play();
      setIsPlaying(true);
    } else {
      vid.pause();
      setIsPlaying(false);
    }
  }, []);

  const stepFrame = (deltaSec: number) => {
    const vid = videoRef.current;
    if (!vid) return;
    vid.pause();
    setIsPlaying(false);
    const next = Math.max(0, Math.min(vid.duration || 0, vid.currentTime + deltaSec));
    vid.currentTime = next;
    setCurrentTime(next);
  };

  const handleRestart = () => {
    const vid = videoRef.current;
    if (!vid) return;
    pausedForErrorIdsRef.current.clear();
    vid.currentTime = 0;
    setCurrentTime(0);
    vid.pause();
    setIsPlaying(false);
  };

  const handleSeekBar = (e: React.ChangeEvent<HTMLInputElement>) => {
    const val = Number(e.target.value);
    const vid = videoRef.current;
    if (!vid) return;
    vid.currentTime = val;
    setCurrentTime(val);
    pausedForErrorIdsRef.current.clear();
  };

  const handleExport = async () => {
    if (isExporting || errors.length === 0) return;
    setExportError(null);
    setIsExporting(true);
    setExportProgress(0);
    try {
      if (mediaKind === 'image' || isHistoricalOnly) {
        await downloadAnnotatedImage(mediaSrc, errors);
        setExportProgress(100);
      } else {
        const blob = await exportAnnotatedVideo(mediaSrc, errors, (pct) => setExportProgress(pct));
        const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
        downloadBlob(blob, `archery-form-corrector-annotated-${Date.now()}.${ext}`);
      }
    } catch (err) {
      setExportError(err instanceof Error ? err.message : 'تعذر تصدير الملف.');
    } finally {
      setIsExporting(false);
    }
  };

  const handleShareVideo = async () => {
    if (isExporting || errors.length === 0) return;
    setExportError(null);
    setShareMessage(null);
    setIsExporting(true);
    setExportProgress(0);
    try {
      const blob = await exportAnnotatedVideo(mediaSrc, errors, (pct) => setExportProgress(pct));
      const ext = blob.type.includes('mp4') ? 'mp4' : 'webm';
      const file = new File([blob], `archery-form-corrector-annotated-${Date.now()}.${ext}`, {
        type: blob.type || `video/${ext}`,
      });
      const shareData: ShareData = {
        files: [file],
        title: 'مقطع الرماية مع شرح الأخطاء',
        text: 'مقطع الرماية مع إشارات الأخطاء وشرحها وطريقة تصحيحها.',
      };

      if (
        typeof navigator.share === 'function' &&
        typeof navigator.canShare === 'function' &&
        navigator.canShare(shareData)
      ) {
        await navigator.share(shareData);
        setShareMessage('تم فتح خيارات مشاركة المقطع.');
      } else {
        downloadBlob(file, file.name);
        setShareMessage('المشاركة المباشرة غير مدعومة؛ تم تنزيل المقطع لتشاركه يدوياً.');
      }
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      setExportError(err instanceof Error ? err.message : 'تعذرت مشاركة المقطع.');
    } finally {
      setIsExporting(false);
    }
  };

  const primaryActive =
    activeErrors.find((e) => e.id === selectedErrorId) || activeErrors[0] || null;

  return (
    <div className="flex flex-col gap-3">
      {/* Media Stage */}
      <div className="relative aspect-[4/3] w-full overflow-hidden rounded-2xl bg-[#0F1419] sm:aspect-video">
        {mediaKind === 'video' && !isHistoricalOnly ? (
          <video
            ref={videoRef}
            src={mediaSrc}
            playsInline
            preload="metadata"
            onClick={togglePlay}
            onLoadedMetadata={(e) => {
              const d = e.currentTarget.duration;
              if (Number.isFinite(d) && d > 0) setDuration(d);
            }}
            onTimeUpdate={(e) => {
              if (!isPlaying) setCurrentTime(e.currentTarget.currentTime);
            }}
            onEnded={() => setIsPlaying(false)}
            className="h-full w-full cursor-pointer object-contain"
          />
        ) : (
          <img
            src={mediaSrc}
            alt="لقطة الرماية بالقوس والسهم مع إشارات التحليل"
            referrerPolicy="no-referrer"
            className="h-full w-full object-contain"
          />
        )}

        {/* Analyzing veil */}
        {isAnalyzing && (
          <div className="absolute inset-0 z-30 flex flex-col items-center justify-center gap-3 bg-[#0F1419]/75 text-white backdrop-blur-sm">
            <Loader2 className="h-8 w-8 animate-spin text-emerald-400" />
            <div className="text-center">
              <p className="font-display text-base font-bold">جاري تحليل وضعية الرماية...</p>
              <p className="mt-1 text-xs text-white/75">
                {mediaKind === 'video'
                  ? 'يتم تحديد الأخطاء وأوقات ظهورها ومواقعها على الفيديو'
                  : 'يتم فحص المفاصل وخط السهم ونقطة الارتكاز'}
              </p>
            </div>
          </div>
        )}

        {/* Overlaid Error Markers */}
        {!isAnalyzing && showMarkers && (
          <div className="pointer-events-none absolute inset-0 z-10 overflow-hidden">
            {activeErrors.map((err) => {
              const colors = SEVERITY_COLORS[err.severity];
              const isSelected = err.id === selectedErrorId;
              const num = errorIndexMap.get(err.id) ?? 1;
              const placeLeftOfPin = err.x > 55;
              const placeAbovePin = err.y > 72;

              return (
                <div
                  key={err.id}
                  style={{ left: `${err.x}%`, top: `${err.y}%` }}
                  className="pointer-events-auto absolute -translate-x-1/2 -translate-y-1/2 animate-marker-appear"
                >
                  {/* Expanding pulse ring */}
                  <span
                    className="pointer-events-none absolute inset-0 rounded-full animate-ring-expand"
                    style={{ backgroundColor: colors.ring }}
                  />

                  {/* Pin button */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectError(err);
                    }}
                    style={{ backgroundColor: colors.solid }}
                    className={`relative flex h-8 w-8 items-center justify-center rounded-full border-2 border-white font-mono text-xs font-bold text-white shadow-lg transition-transform hover:scale-110 cursor-pointer ${
                      isSelected ? 'scale-115 ring-4 ring-white/50' : ''
                    }`}
                    aria-label={`خطأ ${num}: ${err.title}`}
                  >
                    {num}
                  </button>

                  {/* Edge-aware callout label showing what the error is */}
                  <button
                    type="button"
                    onClick={(e) => {
                      e.stopPropagation();
                      onSelectError(err);
                    }}
                    style={{ borderColor: colors.solid }}
                    className={`absolute whitespace-nowrap rounded-lg border bg-[#0F1419]/92 px-2.5 py-1 text-right text-[11px] font-bold text-white shadow-lg backdrop-blur-sm transition hover:bg-[#1a222c] sm:text-xs cursor-pointer ${
                      placeLeftOfPin ? 'right-10' : 'left-10'
                    } ${placeAbovePin ? 'bottom-8' : 'top-1/2 -translate-y-1/2'}`}
                  >
                    <span className="block max-w-[140px] truncate sm:max-w-[190px]">
                      {err.title}
                    </span>
                  </button>
                </div>
              );
            })}
          </div>
        )}

        {/* Active error caption bar at bottom of video frame */}
        {!isAnalyzing && mediaKind === 'video' && !isHistoricalOnly && showMarkers && primaryActive && (
          <div className="pointer-events-auto absolute inset-x-3 bottom-3 z-20 flex max-h-[45%] items-start gap-3 overflow-y-auto rounded-xl bg-[#0F1419]/90 px-3.5 py-2.5 text-white backdrop-blur-md">
            <span
              className="flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold text-white"
              style={{ backgroundColor: SEVERITY_COLORS[primaryActive.severity].solid }}
            >
              {errorIndexMap.get(primaryActive.id) ?? 1}
            </span>
            <div className="min-w-0 flex-1 space-y-1 text-right">
              <p className="font-display text-xs font-bold sm:text-sm">
                {primaryActive.title}
              </p>
              <p className="text-[11px] text-white/75">
                {primaryActive.bodyPart} · {formatSeconds(primaryActive.timestampSec)}
              </p>
              {primaryActive.description && (
                <p className="text-[11px] leading-relaxed text-white/90 sm:text-xs">
                  <span className="font-bold">الشرح: </span>
                  {primaryActive.description}
                </p>
              )}
              {primaryActive.correction && (
                <p className="text-[11px] leading-relaxed text-emerald-100 sm:text-xs">
                  <span className="font-bold">التصحيح: </span>
                  {primaryActive.correction}
                </p>
              )}
            </div>
          </div>
        )}

        {/* Big play button overlay when video is paused and no overlay obscures center */}
        {!isAnalyzing && mediaKind === 'video' && !isHistoricalOnly && !isPlaying && activeErrors.length === 0 && (
          <button
            type="button"
            onClick={togglePlay}
            className="absolute left-1/2 top-1/2 z-20 flex h-14 w-14 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full bg-white/92 text-slate-900 shadow-lg transition hover:scale-105 cursor-pointer"
            aria-label="تشغيل الفيديو"
          >
            <Play className="h-6 w-6 fill-current translate-x-0.5" />
          </button>
        )}
      </div>

      {/* Video Timeline Scrubber with Error Marker Ticks */}
      {mediaKind === 'video' && !isHistoricalOnly && (
        <div className="rounded-xl border border-slate-200 bg-white px-4 py-3">
          <div className="relative flex items-center">
            <input
              type="range"
              dir="ltr"
              min={0}
              max={duration || 1}
              step={0.05}
              value={Math.min(currentTime, duration || 1)}
              onChange={handleSeekBar}
              className="h-2 w-full cursor-pointer appearance-none rounded-full bg-slate-200 accent-[#0D7A5F]"
              aria-label="شريط وقت الفيديو"
            />
            {/* Clickable error ticks mapped on the timeline */}
            {duration > 0 && (
              <div className="pointer-events-none absolute inset-x-0 top-1/2 h-4 -translate-y-1/2" dir="ltr">
                {errors.map((err, i) => {
                  const pct = Math.max(0, Math.min(100, (err.timestampSec / duration) * 100));
                  return (
                    <button
                      key={err.id}
                      type="button"
                      onClick={() => {
                        const vid = videoRef.current;
                        if (vid) {
                          vid.currentTime = err.timestampSec;
                          vid.pause();
                        }
                        setCurrentTime(err.timestampSec);
                        setIsPlaying(false);
                        onSelectError(err);
                      }}
                      title={`${err.title} (${formatSeconds(err.timestampSec)})`}
                      style={{
                        left: `${pct}%`,
                        backgroundColor: SEVERITY_COLORS[err.severity].solid,
                      }}
                      className="pointer-events-auto absolute top-1/2 flex h-5 w-5 -translate-x-1/2 -translate-y-1/2 items-center justify-center rounded-full border-2 border-white font-mono text-[9px] font-bold text-white shadow transition hover:scale-125 cursor-pointer"
                    >
                      {i + 1}
                    </button>
                  );
                })}
              </div>
            )}
          </div>

          <div className="mt-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={togglePlay}
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg bg-slate-900 text-white transition hover:bg-slate-800 cursor-pointer"
                aria-label={isPlaying ? 'إيقاف مؤقت' : 'تشغيل'}
              >
                {isPlaying ? <Pause className="h-4 w-4" /> : <Play className="h-4 w-4 fill-current" />}
              </button>
              <button
                type="button"
                onClick={() => stepFrame(-0.08)}
                title="إطار للخلف"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                aria-label="إطار سابق"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => stepFrame(0.08)}
                title="إطار للأمام"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                aria-label="إطار تالي"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={handleRestart}
                title="إعادة من البداية"
                className="inline-flex min-h-[40px] min-w-[40px] items-center justify-center rounded-lg border border-slate-200 text-slate-700 transition hover:bg-slate-50 cursor-pointer"
                aria-label="إعادة التشغيل"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
              <span className="mr-1 font-mono text-xs font-medium text-slate-600 tabular-nums" dir="ltr">
                {formatSeconds(currentTime)} / {formatSeconds(duration)}
              </span>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {/* Slow motion control */}
              <div className="inline-flex items-center gap-0.5 rounded-lg bg-slate-100 p-0.5" dir="ltr">
                {SPEED_OPTIONS.map((spd) => (
                  <button
                    key={spd}
                    type="button"
                    onClick={() => setPlaybackRate(spd)}
                    className={`min-h-[34px] rounded-md px-2 font-mono text-[11px] font-semibold transition cursor-pointer ${
                      playbackRate === spd
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    {spd}x
                  </button>
                ))}
              </div>

              <button
                type="button"
                onClick={() => setPauseOnError((v) => !v)}
                className={`inline-flex min-h-[36px] items-center rounded-lg border px-2.5 text-xs font-bold transition whitespace-nowrap shrink-0 cursor-pointer ${
                  pauseOnError
                    ? 'border-[#0D7A5F] bg-[#0D7A5F]/10 text-[#0D7A5F]'
                    : 'border-slate-200 text-slate-600 hover:bg-slate-50'
                }`}
              >
                إيقاف عند الخطأ
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Viewer Actions Bar */}
      <div className="flex flex-wrap items-center justify-between gap-2">
        <button
          type="button"
          onClick={() => setShowMarkers((v) => !v)}
          className="inline-flex min-h-[40px] items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
        >
          {showMarkers ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
          <span>{showMarkers ? 'إخفاء الإشارات' : 'إظهار الإشارات'}</span>
        </button>

        {errors.length > 0 && !isAnalyzing && (
          <div className="flex flex-wrap gap-2">
            {mediaKind === 'video' && !isHistoricalOnly && (
              <button
                type="button"
                onClick={() => void handleShareVideo()}
                disabled={isExporting}
                className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-[#0D7A5F] px-4 text-xs font-bold text-white transition hover:bg-[#09624c] disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
              >
                {isExporting ? (
                  <>
                    <Loader2 className="h-4 w-4 animate-spin" />
                    <span className="tabular-nums">جاري تجهيز المقطع {exportProgress}%</span>
                  </>
                ) : (
                  <>
                    <Share2 className="h-4 w-4" />
                    <span>مشاركة المقطع بالإشارات</span>
                  </>
                )}
              </button>
            )}
            <button
              type="button"
              onClick={() => void handleExport()}
              disabled={isExporting}
              className="inline-flex min-h-[40px] items-center gap-2 rounded-xl bg-slate-900 px-4 text-xs font-bold text-white transition hover:bg-slate-800 disabled:opacity-60 whitespace-nowrap shrink-0 cursor-pointer"
            >
              {isExporting ? (
                <>
                  <Loader2 className="h-4 w-4 animate-spin" />
                  <span className="tabular-nums">جاري التصدير {exportProgress}%</span>
                </>
              ) : (
                <>
                  <Download className="h-4 w-4" />
                  <span>
                    {mediaKind === 'video' && !isHistoricalOnly
                      ? 'تحميل فيديو بالإشارات'
                      : 'حفظ الصورة بالإشارات'}
                  </span>
                </>
              )}
            </button>
          </div>
        )}
      </div>

      {shareMessage && <p className="text-xs font-medium text-emerald-700">{shareMessage}</p>}
      {exportError && (
        <p className="text-xs font-medium text-red-700">{exportError}</p>
      )}
    </div>
  );
};
