import React, { useState } from 'react';
import {
  Check,
  Copy,
  MoreVertical,
  Share,
  Share2,
  Smartphone,
  SquarePlus,
  WifiOff,
  X,
} from 'lucide-react';
import { useOnlineStatus, usePWAInstall } from '../hooks/usePWAInstall';

type InstallTab = 'android' | 'apple';

export const PWAInstallButton: React.FC = () => {
  const { isInstallable, isInstalled, isIOS, install } = usePWAInstall();
  const [showModal, setShowModal] = useState(false);
  const [tab, setTab] = useState<InstallTab>(isIOS ? 'apple' : 'android');
  const [copiedUrl, setCopiedUrl] = useState(false);

  if (isInstalled) return null;

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';

  const handleOpen = () => {
    setTab(isIOS ? 'apple' : 'android');
    setShowModal(true);
  };

  const handleCopyUrl = async () => {
    try {
      if (navigator.clipboard?.writeText) {
        await navigator.clipboard.writeText(appUrl);
      } else {
        const input = document.createElement('input');
        input.value = appUrl;
        document.body.appendChild(input);
        input.select();
        document.execCommand('copy');
        input.remove();
      }
      setCopiedUrl(true);
      window.setTimeout(() => setCopiedUrl(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleShareApp = async () => {
    if (typeof navigator !== 'undefined' && navigator.share) {
      try {
        await navigator.share({
          title: 'Archery Form Corrector',
          text: 'تطبيق Archery Form Corrector لتحليل أخطاء الرماية بالقوس والسهم بالصورة والفيديو',
          url: appUrl,
        });
        return;
      } catch (err) {
        if (err instanceof Error && err.name === 'AbortError') return;
      }
    }
    await handleCopyUrl();
  };

  return (
    <>
      <button
        type="button"
        onClick={handleOpen}
        className="inline-flex min-h-[40px] items-center gap-2 rounded-lg bg-[#0D7A5F] px-3.5 py-2 text-xs font-bold text-white transition hover:bg-[#09624c] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
      >
        <Share2 className="h-4 w-4 shrink-0" />
        <span>مشاركة وتثبيت</span>
      </button>

      {showModal && (
        <div
          className="fixed inset-0 z-50 flex items-end justify-center bg-black/50 p-0 backdrop-blur-sm sm:items-center sm:p-4"
          onClick={() => setShowModal(false)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="install-dialog-title"
            onClick={(e) => e.stopPropagation()}
            className="w-full max-w-md rounded-t-3xl bg-white p-6 text-right shadow-2xl sm:rounded-2xl"
          >
            <div className="flex items-start justify-between gap-3">
              <div>
                <h2 id="install-dialog-title" className="font-display text-lg font-extrabold text-slate-900">
                  تثبيت ومشاركة <span dir="ltr">Archery Form Corrector</span>
                </h2>
                <p className="mt-0.5 text-xs text-slate-500">
                  يعمل على أندرويد وآيفون كأيقونة مستقلة وبشاشة كاملة
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="inline-flex h-10 w-10 shrink-0 items-center justify-center rounded-full text-slate-500 transition hover:bg-slate-100 cursor-pointer"
                aria-label="إغلاق"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            {/* Platform segmented tabs */}
            <div className="mt-4 grid grid-cols-2 gap-1 rounded-xl bg-slate-100 p-1">
              <button
                type="button"
                onClick={() => setTab('android')}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                  tab === 'android'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                أندرويد / APK
              </button>
              <button
                type="button"
                onClick={() => setTab('apple')}
                className={`min-h-[40px] rounded-lg px-3 text-xs font-bold transition cursor-pointer ${
                  tab === 'apple'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                آيفون / آبل (iOS)
              </button>
            </div>

            {tab === 'android' ? (
              <div className="mt-5 space-y-4 text-sm text-slate-700">
                {isInstallable && (
                  <button
                    type="button"
                    onClick={async () => {
                      const ok = await install();
                      if (ok) setShowModal(false);
                    }}
                    className="inline-flex min-h-[46px] w-full items-center justify-center gap-2 rounded-xl bg-[#0D7A5F] px-4 text-sm font-bold text-white transition hover:bg-[#09624c] cursor-pointer"
                  >
                    <Smartphone className="h-4 w-4" />
                    <span>تثبيت التطبيق الآن على الجهاز</span>
                  </button>
                )}

                <div className="space-y-2.5">
                  <h3 className="font-display text-xs font-bold text-slate-900">
                    التثبيت المباشر على أندرويد:
                  </h3>
                  <ol className="space-y-2 text-xs leading-relaxed text-slate-600 sm:text-sm">
                    <li className="flex items-start gap-2">
                      <span className="font-mono font-bold text-[#0D7A5F]">1.</span>
                      <span>افتح رابط التطبيق في متصفح Google Chrome.</span>
                    </li>
                    <li className="flex items-start gap-2">
                      <span className="font-mono font-bold text-[#0D7A5F]">2.</span>
                      <span>
                        اضغط قائمة <MoreVertical className="mx-0.5 inline h-4 w-4 text-slate-700" /> أعلى الشاشة واختر <strong>تثبيت التطبيق</strong> أو <strong>إضافة إلى الشاشة الرئيسية</strong>.
                      </span>
                    </li>
                  </ol>
                </div>

                <div className="border-t border-slate-200 pt-4">
                  <h3 className="font-display text-xs font-bold text-slate-900">
                    تحويل التطبيق إلى ملف APK رسمي:
                  </h3>
                  <p className="mt-1.5 text-xs leading-relaxed text-slate-600">
                    لا يمكن تصدير ملف APK جاهز مباشرة من داخل هذه المعاينة. بعد نشر التطبيق، انسخ رابط التطبيق وضعه في موقع <strong>pwabuilder.com</strong> ليولّد لك ملف <strong>APK / AAB</strong> جاهزاً للتثبيت على أندرويد.
                  </p>
                  <button
                    type="button"
                    onClick={() => void handleCopyUrl()}
                    className="mt-3 inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100 cursor-pointer"
                  >
                    {copiedUrl ? (
                      <>
                        <Check className="h-4 w-4 text-[#0D7A5F]" />
                        <span>تم نسخ رابط التطبيق</span>
                      </>
                    ) : (
                      <>
                        <Copy className="h-4 w-4 text-slate-500" />
                        <span>نسخ رابط التطبيق لاستخدامه في PWABuilder</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            ) : (
              <div className="mt-5 space-y-4 text-sm text-slate-700">
                <p className="text-xs leading-relaxed text-slate-600 sm:text-sm">
                  أجهزة آبل (iPhone و iPad) لا تثبّت ملفات APK، لكن يمكنك تثبيت التطبيق مباشرة على الشاشة الرئيسية بشاشة كاملة وأيقونة مستقلة عبر متصفح <strong>Safari</strong>:
                </p>
                <ol className="space-y-3 text-xs leading-relaxed text-slate-700 sm:text-sm">
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono font-bold text-[#0D7A5F]">1.</span>
                    <span>افتح رابط التطبيق في متصفح <strong>Safari</strong> على الآيفون أو الآيباد.</span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono font-bold text-[#0D7A5F]">2.</span>
                    <span>
                      اضغط زر المشاركة <Share className="mx-0.5 inline h-4 w-4 text-slate-800" /> أسفل الشاشة.
                    </span>
                  </li>
                  <li className="flex items-start gap-2.5">
                    <span className="font-mono font-bold text-[#0D7A5F]">3.</span>
                    <span>
                      اختر <SquarePlus className="mx-0.5 inline h-4 w-4 text-slate-800" /> <strong>إضافة إلى الشاشة الرئيسية</strong> ثم اضغط <strong>إضافة</strong>.
                    </span>
                  </li>
                </ol>
                <button
                  type="button"
                  onClick={() => void handleCopyUrl()}
                  className="inline-flex min-h-[42px] w-full items-center justify-center gap-2 rounded-xl border border-slate-300 bg-slate-50 px-3 text-xs font-bold text-slate-800 transition hover:bg-slate-100 cursor-pointer"
                >
                  {copiedUrl ? (
                    <>
                      <Check className="h-4 w-4 text-[#0D7A5F]" />
                      <span>تم نسخ رابط التطبيق لفتحه في Safari</span>
                    </>
                  ) : (
                    <>
                      <Copy className="h-4 w-4 text-slate-500" />
                      <span>نسخ رابط التطبيق</span>
                    </>
                  )}
                </button>
              </div>
            )}

            <div className="mt-5 flex items-center gap-2">
              <button
                type="button"
                onClick={() => void handleShareApp()}
                className="inline-flex min-h-[44px] flex-1 items-center justify-center gap-2 rounded-xl bg-[#0D7A5F] text-sm font-bold text-white transition hover:bg-[#09624c] cursor-pointer"
              >
                <Share2 className="h-4 w-4" />
                <span>مشاركة التطبيق لشخص</span>
              </button>
              <button
                type="button"
                onClick={() => setShowModal(false)}
                className="min-h-[44px] rounded-xl bg-slate-900 px-5 text-sm font-bold text-white transition hover:bg-slate-800 cursor-pointer"
              >
                تم
              </button>
            </div>
          </div>
        </div>
      )}
    </>
  );
};

export const OfflineIndicator: React.FC = () => {
  const isOnline = useOnlineStatus();
  if (isOnline) return null;

  return (
    <div
      role="status"
      className="fixed bottom-20 left-4 right-4 z-50 mx-auto flex max-w-md items-center justify-center gap-2 rounded-xl bg-amber-600 px-4 py-2.5 text-xs font-bold text-white shadow-lg print:hidden md:bottom-6 md:left-6 md:right-auto md:mx-0"
    >
      <WifiOff className="h-4 w-4 shrink-0" />
      <span>لا يوجد اتصال بالإنترنت — السجل والشروحات المحفوظة متاحة الآن دون اتصال.</span>
    </div>
  );
};
