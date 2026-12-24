import React, { useCallback, useEffect, useRef, useState } from 'react';
import {
  AlertCircle,
  Camera,
  Clock,
  Crosshair,
  Image as ImageIcon,
  Plus,
  Upload,
  Video,
} from 'lucide-react';
import { AnnotatedViewer } from './components/AnnotatedViewer';
import { AnalysisReport } from './components/AnalysisReport';
import { CameraCapture } from './components/CameraCapture';
import { HistoryView } from './components/HistoryView';
import { OfflineIndicator, PWAInstallButton } from './components/PWAInstallButton';
import {
  BOW_TYPE_LABELS,
  CAMERA_ANGLE_LABELS,
  type ArcheryAnalysisResult,
  type ArcheryErrorItem,
  type BowType,
  type CameraAngle,
  type MediaKind,
  type SavedSessionRecord,
} from './types/archery';
import {
  blobToBase64,
  captureVideoThumbnail,
  getVideoMetadata,
  resizeImageToJpegBlob,
} from './utils/media';
import {
  clearAllSessionsFromDB,
  deleteSessionFromDB,
  loadAllSessionsFromDB,
  loadSessionMediaBlob,
  saveSessionWithMedia,
} from './utils/storage';

type AppTab = 'analyze' | 'camera' | 'history';

const SAMPLE_ARCHER_IMAGE = '/src/assets/images/archery_hero_guide_1798102998804.jpg';
const STORAGE_KEY = 'rased_alqaws_history_v1';
const MAX_VIDEO_MB = 22;

function loadSavedHistory(): SavedSessionRecord[] {
  try {
    const raw = localStorage.getItem(STORAGE_KEY);
    if (!raw) return [];
    const parsed = JSON.parse(raw);
    return Array.isArray(parsed) ? parsed : [];
  } catch {
    return [];
  }
}

function persistHistory(records: SavedSessionRecord[]) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(0, 15)));
  } catch {
    // If localStorage is tight because of thumbnails, keep the latest 6
    try {
      localStorage.setItem(STORAGE_KEY, JSON.stringify(records.slice(0, 6)));
    } catch {
      // ignore storage quota errors gracefully
    }
  }
}

export default function App() {
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const objectUrlRef = useRef<string | null>(null);

  const [activeTab, setActiveTab] = useState<AppTab>('analyze');
  const [cameraMode, setCameraMode] = useState<MediaKind>('video');
  const [bowType, setBowType] = useState<BowType>('recurve');
  const [cameraAngle, setCameraAngle] = useState<CameraAngle>('side');

  const [mediaSrc, setMediaSrc] = useState<string | null>(null);
  const [mediaKind, setMediaKind] = useState<MediaKind>('image');
  const [isHistoricalOnly, setIsHistoricalOnly] = useState(false);

  const [isAnalyzing, setIsAnalyzing] = useState(false);
  const [analysisError, setAnalysisError] = useState<string | null>(null);
  const [result, setResult] = useState<ArcheryAnalysisResult | null>(null);

  const [selectedErrorId, setSelectedErrorId] = useState<string | null>(null);
  const [seekRequest, setSeekRequest] = useState<{ error: ArcheryErrorItem; nonce: number } | null>(null);
  const [isDragOver, setIsDragOver] = useState(false);

  const [history, setHistory] = useState<SavedSessionRecord[]>(() => loadSavedHistory());

  useEffect(() => {
    let active = true;
    void loadAllSessionsFromDB().then((dbRecords) => {
      if (!active || dbRecords.length === 0) return;
      setHistory(dbRecords);
    });
    return () => {
      active = false;
      if (objectUrlRef.current) {
        URL.revokeObjectURL(objectUrlRef.current);
      }
    };
  }, []);

  const replaceMediaSrc = useCallback((nextUrl: string, isObjectUrl: boolean) => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    if (isObjectUrl) objectUrlRef.current = nextUrl;
    setMediaSrc(nextUrl);
  }, []);

  const saveToHistory = useCallback(
    (
      analysis: ArcheryAnalysisResult,
      thumbnailDataUrl: string,
      durationSec?: number,
      mediaBlob?: Blob
    ) => {
      const record: SavedSessionRecord = {
        id: `session-${Date.now()}`,
        createdAt: analysis.analyzedAt,
        mediaKind: analysis.mediaKind,
        bowType: analysis.bowType,
        cameraAngle: analysis.cameraAngle,
        thumbnailDataUrl,
        result: analysis,
        durationSec,
      };
      setHistory((prev) => {
        const updated = [record, ...prev].slice(0, 20);
        persistHistory(updated);
        return updated;
      });
      void saveSessionWithMedia(record, mediaBlob);
    },
    []
  );

  const runAnalysis = useCallback(
    async (payload: {
      blob: Blob;
      kind: MediaKind;
      mimeType: string;
      durationSec?: number;
    }) => {
      setAnalysisError(null);
      setResult(null);
      setSelectedErrorId(null);
      setSeekRequest(null);
      setIsHistoricalOnly(false);
      setMediaKind(payload.kind);
      setActiveTab('analyze');
      setIsAnalyzing(true);

      try {
        let uploadBlob = payload.blob;
        let uploadMime = payload.mimeType;
        let previewUrl = '';
        let thumbUrl = '';
        let durationSec = payload.durationSec;

        if (payload.kind === 'image') {
          const resized = await resizeImageToJpegBlob(payload.blob, 1280, 0.86);
          uploadBlob = resized.blob;
          uploadMime = 'image/jpeg';
          previewUrl = URL.createObjectURL(resized.blob);
          replaceMediaSrc(previewUrl, true);

          const thumb = await resizeImageToJpegBlob(payload.blob, 420, 0.72);
          thumbUrl = thumb.dataUrl;
        } else {
          if (payload.blob.size > MAX_VIDEO_MB * 1024 * 1024) {
            throw new Error(
              `حجم الفيديو كبير (${Math.round(payload.blob.size / (1024 * 1024))} ميجابايت). يرجى اختيار فيديو أقصر من ${MAX_VIDEO_MB} ميجابايت.`
            );
          }
          previewUrl = URL.createObjectURL(payload.blob);
          replaceMediaSrc(previewUrl, true);

          const meta = await getVideoMetadata(previewUrl);
          if (!durationSec && meta.durationSec > 0) {
            durationSec = meta.durationSec;
          }
          thumbUrl = await captureVideoThumbnail(previewUrl, 400);
        }

        const mediaBase64 = await blobToBase64(uploadBlob);

        const apiBaseUrl = (import.meta.env.VITE_API_URL as string | undefined)?.replace(/\/$/, '');
        const response = await fetch(`${apiBaseUrl || ''}/api/analyze`, {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            mediaBase64,
            mimeType: uploadMime,
            mediaKind: payload.kind,
            bowType,
            cameraAngle,
            durationSec,
          }),
        });

        const data = (await response.json()) as ArcheryAnalysisResult & { error?: string };
        if (!response.ok) {
          throw new Error(data.error || 'تعذر إتمام التحليل. يرجى المحاولة مرة أخرى.');
        }

        setResult(data);
        if (data.errors.length > 0) {
          setSelectedErrorId(data.errors[0].id);
        }
        saveToHistory(data, thumbUrl, durationSec, uploadBlob);
      } catch (err) {
        setAnalysisError(err instanceof Error ? err.message : 'حدث خطأ غير متوقع أثناء التحليل.');
      } finally {
        setIsAnalyzing(false);
      }
    },
    [bowType, cameraAngle, replaceMediaSrc, saveToHistory]
  );

  const handleFileChange = (file: File | null | undefined) => {
    if (!file) return;
    const isVideo = file.type.startsWith('video/');
    const isImage = file.type.startsWith('image/');
    if (!isVideo && !isImage) {
      setAnalysisError('يرجى اختيار ملف صورة (JPG/PNG) أو فيديو (MP4/WebM/MOV).');
      return;
    }
    void runAnalysis({
      blob: file,
      kind: isVideo ? 'video' : 'image',
      mimeType: file.type || (isVideo ? 'video/mp4' : 'image/jpeg'),
    });
  };

  const handleTrySample = async () => {
    setAnalysisError(null);
    try {
      const res = await fetch(SAMPLE_ARCHER_IMAGE);
      if (!res.ok) throw new Error('تعذر تحميل الصورة النموذجية.');
      const blob = await res.blob();
      setBowType('recurve');
      setCameraAngle('side');
      await runAnalysis({
        blob,
        kind: 'image',
        mimeType: 'image/jpeg',
      });
    } catch (err) {
      setAnalysisError(err instanceof Error ? err.message : 'تعذر تحليل الصورة النموذجية.');
    }
  };

  const handleSelectError = useCallback((error: ArcheryErrorItem) => {
    setSelectedErrorId(error.id);
    setSeekRequest({ error, nonce: Date.now() });
  }, []);

  const handleResetToNew = () => {
    if (objectUrlRef.current) {
      URL.revokeObjectURL(objectUrlRef.current);
      objectUrlRef.current = null;
    }
    setMediaSrc(null);
    setResult(null);
    setAnalysisError(null);
    setSelectedErrorId(null);
    setSeekRequest(null);
    setIsHistoricalOnly(false);
    setActiveTab('analyze');
  };

  const handleOpenHistory = async (record: SavedSessionRecord) => {
    setMediaKind(record.mediaKind);
    setBowType(record.bowType);
    setCameraAngle(record.cameraAngle);
    setResult(record.result);
    setAnalysisError(null);
    setSelectedErrorId(record.result.errors[0]?.id ?? null);
    setActiveTab('analyze');

    const savedBlob = await loadSessionMediaBlob(record.id);
    if (savedBlob) {
      const blobUrl = URL.createObjectURL(savedBlob);
      replaceMediaSrc(blobUrl, true);
      setIsHistoricalOnly(false);
    } else {
      replaceMediaSrc(record.thumbnailDataUrl || SAMPLE_ARCHER_IMAGE, false);
      setIsHistoricalOnly(true);
    }
  };

  const handleDeleteHistory = (id: string) => {
    setHistory((prev) => {
      const updated = prev.filter((item) => item.id !== id);
      persistHistory(updated);
      return updated;
    });
    void deleteSessionFromDB(id);
  };

  const handleClearHistory = () => {
    setHistory([]);
    try {
      localStorage.removeItem(STORAGE_KEY);
    } catch {
      // ignore
    }
    void clearAllSessionsFromDB();
  };

  const openFilePicker = () => {
    if (fileInputRef.current) {
      fileInputRef.current.value = '';
      fileInputRef.current.click();
    }
  };

  return (
    <div className="min-h-screen bg-[#F6F7F8] text-[#111827] pb-24 md:pb-12">
      {/* Hidden shared file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*,video/*"
        className="hidden"
        onChange={(e) => handleFileChange(e.target.files?.[0])}
      />

      {/* Top Navigation Bar — clean 3-zone contract */}
      <header className="sticky top-0 z-40 h-14 border-b border-slate-200 bg-white/95 backdrop-blur-md">
        <div className="mx-auto flex h-full max-w-6xl items-center justify-between gap-8 px-4 sm:px-6">
          {/* Zone 1: Single wordmark */}
          <button
            type="button"
            onClick={handleResetToNew}
            dir="ltr"
            className="font-display text-base font-extrabold tracking-tight text-slate-900 whitespace-nowrap shrink-0 cursor-pointer sm:text-lg"
          >
            Archery Form Corrector
          </button>

          {/* Zone 2: Primary text nav links (desktop) */}
          <nav className="hidden items-center gap-7 text-sm font-bold text-slate-600 md:flex" aria-label="التنقل الرئيسي">
            <button
              type="button"
              onClick={() => setActiveTab('analyze')}
              className={`border-b-2 py-4 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'analyze'
                  ? 'border-[#0D7A5F] text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              التحليل
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('camera')}
              className={`border-b-2 py-4 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'camera'
                  ? 'border-[#0D7A5F] text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              الكاميرا
            </button>
            <button
              type="button"
              onClick={() => setActiveTab('history')}
              className={`border-b-2 py-4 transition whitespace-nowrap shrink-0 cursor-pointer ${
                activeTab === 'history'
                  ? 'border-[#0D7A5F] text-slate-900'
                  : 'border-transparent hover:text-slate-900'
              }`}
            >
              السجل
            </button>
          </nav>

          {/* Zone 3: Single primary action */}
          <div className="flex items-center gap-2 shrink-0">
            <PWAInstallButton />
            {mediaSrc && activeTab === 'analyze' && (
              <button
                type="button"
                onClick={handleResetToNew}
                className="inline-flex min-h-[38px] items-center gap-1.5 rounded-lg bg-slate-900 px-3.5 text-xs font-bold text-white transition hover:bg-slate-800 whitespace-nowrap shrink-0 cursor-pointer"
              >
                <Plus className="h-4 w-4" />
                <span>تحليل جديد</span>
              </button>
            )}
          </div>
        </div>
      </header>

      <main className="mx-auto max-w-6xl px-4 py-6 sm:px-6 sm:py-8">
        {/* Global error message */}
        {analysisError && (
          <div
            role="alert"
            className="mb-6 flex items-start gap-3 rounded-2xl border border-red-200 bg-red-50 p-4 text-sm text-red-900"
          >
            <AlertCircle className="mt-0.5 h-5 w-5 shrink-0 text-red-600" />
            <div className="flex-1">
              <p className="font-bold">تعذر التحليل</p>
              <p className="mt-0.5 text-red-800">{analysisError}</p>
            </div>
          </div>
        )}

        {/* TAB 1: ANALYZE / HOME */}
        {activeTab === 'analyze' && (
          <>
            {!mediaSrc ? (
              <div className="grid grid-cols-1 items-stretch gap-8 lg:grid-cols-12">
                {/* Right column (in RTL): Setup & actions */}
                <div className="flex flex-col justify-between gap-6 lg:col-span-6">
                  <div>
                    <h1
                      className="font-display text-3xl font-extrabold leading-tight text-slate-900 sm:text-4xl"
                      style={{ textWrap: 'balance' }}
                    >
                      حلّل رميتك بالصورة أو الفيديو وشاهد الخطأ مباشرة على اللقطة
                    </h1>
                    <p className="mt-4 max-w-xl text-base leading-relaxed text-slate-600">
                      صوّر وضعية الرماية بالكاميرا أو ارفع مقطعاً جاهزاً، وسيضع التطبيق إشارات واضحة فوق الفيديو والصورة تُبيّن كل خطأ وتوقيته مع شرح وتصحيح مكتوب.
                    </p>
                  </div>

                  {/* Bow type & camera angle selectors */}
                  <div className="space-y-4 rounded-2xl border border-slate-200 bg-white p-5">
                    <div>
                      <span className="mb-2 block text-xs font-bold text-slate-600">نوع القوس</span>
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                        {(['recurve', 'compound', 'traditional'] as BowType[]).map((bt) => (
                          <button
                            key={bt}
                            type="button"
                            onClick={() => setBowType(bt)}
                            className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                              bowType === bt
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {BOW_TYPE_LABELS[bt]}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div>
                      <span className="mb-2 block text-xs font-bold text-slate-600">زاوية التصوير</span>
                      <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                        {(['side', 'front', 'rear'] as CameraAngle[]).map((ang) => (
                          <button
                            key={ang}
                            type="button"
                            onClick={() => setCameraAngle(ang)}
                            className={`min-h-[40px] rounded-lg px-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                              cameraAngle === ang
                                ? 'bg-white text-slate-900 shadow-sm'
                                : 'text-slate-600 hover:text-slate-900'
                            }`}
                          >
                            {CAMERA_ANGLE_LABELS[ang]}
                          </button>
                        ))}
                      </div>
                    </div>
                  </div>

                  {/* Primary capture & upload actions */}
                  <div className="flex flex-wrap items-center gap-3">
                    <button
                      type="button"
                      onClick={() => {
                        setCameraMode('video');
                        setActiveTab('camera');
                      }}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D7A5F] px-5 text-sm font-bold text-white transition hover:bg-[#09624c] active:scale-[0.98] whitespace-nowrap cursor-pointer sm:flex-none"
                    >
                      <Camera className="h-4 w-4" />
                      <span>تصوير فيديو أو صورة</span>
                    </button>

                    <button
                      type="button"
                      onClick={openFilePicker}
                      className="inline-flex min-h-[48px] flex-1 items-center justify-center gap-2 rounded-xl border border-slate-300 bg-white px-5 text-sm font-bold text-slate-900 transition hover:bg-slate-50 active:scale-[0.98] whitespace-nowrap cursor-pointer sm:flex-none"
                    >
                      <Upload className="h-4 w-4" />
                      <span>رفع من الجهاز</span>
                    </button>
                  </div>

                  {/* Drop zone & quick demo */}
                  <div
                    onDragOver={(e) => {
                      e.preventDefault();
                      setIsDragOver(true);
                    }}
                    onDragLeave={() => setIsDragOver(false)}
                    onDrop={(e) => {
                      e.preventDefault();
                      setIsDragOver(false);
                      handleFileChange(e.dataTransfer.files?.[0]);
                    }}
                    className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-dashed px-4 py-3.5 text-sm transition ${
                      isDragOver
                        ? 'border-[#0D7A5F] bg-[#0D7A5F]/5 text-[#0D7A5F]'
                        : 'border-slate-300 bg-transparent text-slate-600'
                    }`}
                  >
                    <div className="flex items-center gap-2.5 text-xs sm:text-sm">
                      <Video className="h-4 w-4 shrink-0 text-slate-400" />
                      <span>اسحب صورة أو فيديو هنا (حتى {MAX_VIDEO_MB} ميجابايت)</span>
                    </div>
                    <button
                      type="button"
                      onClick={() => void handleTrySample()}
                      className="inline-flex items-center gap-1.5 text-xs font-bold text-[#0D7A5F] underline underline-offset-4 hover:text-[#09624c] whitespace-nowrap shrink-0 cursor-pointer"
                    >
                      <ImageIcon className="h-3.5 w-3.5" />
                      <span>جرّب بصورة نموذجية</span>
                    </button>
                  </div>
                </div>

                {/* Left column (in RTL): Visual reference stage */}
                <div className="relative flex min-h-[280px] overflow-hidden rounded-2xl bg-[#0F1419] lg:col-span-6">
                  <img
                    src={SAMPLE_ARCHER_IMAGE}
                    alt="رامي قوس منحني بزاوية تصوير جانبية مثالية لتحليل الوضعية"
                    referrerPolicy="no-referrer"
                    className="h-full w-full object-cover"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-black/75 via-black/15 to-transparent" />
                  <div className="absolute inset-x-5 bottom-5 text-right text-white">
                    <p className="font-display text-base font-bold">أفضل زاوية للحصول على تحليل دقيق</p>
                    <p className="mt-1 text-xs leading-relaxed text-white/85">
                      ثبّت الهاتف على مستوى الكتف بزاوية جانبية واضحة تُظهر الجسم والقوس ومرفق السحب بالكامل.
                    </p>
                  </div>
                </div>
              </div>
            ) : (
              /* Active Analysis Workspace */
              <div className="grid grid-cols-1 items-start gap-6 lg:grid-cols-12">
                <div className="lg:col-span-7">
                  {isHistoricalOnly && mediaKind === 'video' && (
                    <div className="mb-3 rounded-xl border border-slate-200 bg-white px-4 py-2.5 text-xs text-slate-600">
                      يُعرض هنا ملخص اللقطة المحفوظة من السجل مع إشارات الأخطاء. لتشغيل الفيديو بالكامل، ارفعه مجدداً.
                    </div>
                  )}
                  <AnnotatedViewer
                    mediaSrc={mediaSrc}
                    mediaKind={mediaKind}
                    errors={result?.errors ?? []}
                    selectedErrorId={selectedErrorId}
                    onSelectError={handleSelectError}
                    seekRequest={seekRequest}
                    isHistoricalOnly={isHistoricalOnly}
                    isAnalyzing={isAnalyzing}
                  />
                </div>

                <div className="lg:col-span-5">
                  {isAnalyzing && !result && (
                    <div className="rounded-2xl border border-slate-200 bg-white p-6 text-right">
                      <h2 className="font-display text-lg font-bold text-slate-900">
                        جاري إعداد التقرير الفني
                      </h2>
                      <p className="mt-2 text-sm leading-relaxed text-slate-600">
                        يتم الآن فحص الوقفة ورفع الكتف ونقطة الارتكاز وخط السحب لتحديد الأخطاء بدقة مع مواقعها على اللقطة.
                      </p>
                    </div>
                  )}
                  {result && (
                    <AnalysisReport
                      result={result}
                      selectedErrorId={selectedErrorId}
                      onSelectError={handleSelectError}
                      isHistoricalOnly={isHistoricalOnly}
                    />
                  )}
                </div>
              </div>
            )}
          </>
        )}

        {/* TAB 2: LIVE CAMERA */}
        {activeTab === 'camera' && (
          <div className="mx-auto max-w-4xl space-y-5">
            <div className="flex flex-wrap items-end justify-between gap-4">
              <div>
                <h1 className="font-display text-2xl font-bold text-slate-900">
                  التصوير المباشر للتحليل
                </h1>
                <p className="mt-1 text-sm text-slate-600">
                  اختر وضع الصورة أو الفيديو، ثم اضبط خط الكتفين على الدليل الإرشادي داخل الشاشة.
                </p>
              </div>
              <div className="flex items-center gap-2 text-xs font-bold text-slate-600">
                <span>{BOW_TYPE_LABELS[bowType]}</span>
                <span aria-hidden="true">·</span>
                <span>{CAMERA_ANGLE_LABELS[cameraAngle]}</span>
              </div>
            </div>

            <CameraCapture
              mode={cameraMode}
              onModeChange={setCameraMode}
              onCaptured={(payload) => void runAnalysis(payload)}
              onPickFile={openFilePicker}
              disabled={isAnalyzing}
            />

            {/* Quick settings below viewfinder */}
            <div className="grid grid-cols-1 gap-4 rounded-2xl border border-slate-200 bg-white p-4 sm:grid-cols-2">
              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-600">نوع القوس</span>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                  {(['recurve', 'compound', 'traditional'] as BowType[]).map((bt) => (
                    <button
                      key={bt}
                      type="button"
                      onClick={() => setBowType(bt)}
                      className={`min-h-[38px] rounded-lg px-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        bowType === bt ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {BOW_TYPE_LABELS[bt]}
                    </button>
                  ))}
                </div>
              </div>
              <div>
                <span className="mb-1.5 block text-xs font-bold text-slate-600">زاوية الكاميرا</span>
                <div className="grid grid-cols-3 gap-1 rounded-xl bg-slate-100 p-1">
                  {(['side', 'front', 'rear'] as CameraAngle[]).map((ang) => (
                    <button
                      key={ang}
                      type="button"
                      onClick={() => setCameraAngle(ang)}
                      className={`min-h-[38px] rounded-lg px-2 text-xs font-bold transition whitespace-nowrap cursor-pointer ${
                        cameraAngle === ang ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600'
                      }`}
                    >
                      {CAMERA_ANGLE_LABELS[ang]}
                    </button>
                  ))}
                </div>
              </div>
            </div>
          </div>
        )}

        {/* TAB 3: HISTORY */}
        {activeTab === 'history' && (
          <HistoryView
            sessions={history}
            onOpen={handleOpenHistory}
            onDelete={handleDeleteHistory}
            onClearAll={handleClearHistory}
          />
        )}
      </main>

      {/* Mobile Bottom Navigation Bar — strictly compact so header + bottom bar <= 15% */}
      <nav
        aria-label="تنقل الهاتف"
        className="fixed bottom-0 left-0 right-0 z-40 grid h-16 grid-cols-3 items-center border-t border-slate-200 bg-white/95 backdrop-blur-md md:hidden"
      >
        <button
          type="button"
          onClick={() => setActiveTab('analyze')}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
            activeTab === 'analyze' ? 'text-[#0D7A5F]' : 'text-slate-500'
          }`}
        >
          <Crosshair className="h-5 w-5" />
          <span>التحليل</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('camera')}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
            activeTab === 'camera' ? 'text-[#0D7A5F]' : 'text-slate-500'
          }`}
        >
          <Camera className="h-5 w-5" />
          <span>الكاميرا</span>
        </button>

        <button
          type="button"
          onClick={() => setActiveTab('history')}
          className={`flex min-h-[48px] flex-col items-center justify-center gap-0.5 text-[11px] font-bold transition cursor-pointer ${
            activeTab === 'history' ? 'text-[#0D7A5F]' : 'text-slate-500'
          }`}
        >
          <Clock className="h-5 w-5" />
          <span>السجل</span>
        </button>
      </nav>

      <OfflineIndicator />
    </div>
  );
}
