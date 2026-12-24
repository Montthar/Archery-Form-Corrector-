import React, { useState } from 'react';
import {
  AlertTriangle,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  Download,
  Printer,
  Share2,
  Target,
} from 'lucide-react';
import {
  BOW_TYPE_LABELS,
  CAMERA_ANGLE_LABELS,
  SEVERITY_LABELS,
  type ArcheryAnalysisResult,
  type ArcheryErrorItem,
} from '../types/archery';
import { SEVERITY_COLORS, formatSeconds } from '../utils/media';
import {
  copyReportToClipboard,
  downloadReportAsTextFile,
  formatReportAsText,
} from '../utils/reportExport';

interface AnalysisReportProps {
  result: ArcheryAnalysisResult;
  selectedErrorId: string | null;
  onSelectError: (error: ArcheryErrorItem) => void;
  isHistoricalOnly?: boolean;
  isSavedLocally?: boolean;
}

export const AnalysisReport: React.FC<AnalysisReportProps> = ({
  result,
  selectedErrorId,
  onSelectError,
  isHistoricalOnly = false,
  isSavedLocally = true,
}) => {
  const [copied, setCopied] = useState(false);
  const [sharedMsg, setSharedMsg] = useState<string | null>(null);

  const handleCopy = async () => {
    try {
      await copyReportToClipboard(result);
      setCopied(true);
      window.setTimeout(() => setCopied(false), 2000);
    } catch {
      // ignore
    }
  };

  const handleShareReport = async () => {
    const text = formatReportAsText(result);
    try {
      if (typeof navigator !== 'undefined' && navigator.share) {
        await navigator.share({
          title: 'Archery Form Corrector',
          text,
        });
        setSharedMsg('تمت المشاركة');
        window.setTimeout(() => setSharedMsg(null), 2000);
        return;
      }
      await copyReportToClipboard(result);
      setSharedMsg('تم نسخ الشرح للمشاركة');
      window.setTimeout(() => setSharedMsg(null), 2400);
    } catch (err) {
      if (err instanceof Error && err.name === 'AbortError') return;
      try {
        await copyReportToClipboard(result);
        setSharedMsg('تم نسخ الشرح للمشاركة');
        window.setTimeout(() => setSharedMsg(null), 2400);
      } catch {
        // ignore
      }
    }
  };

  if (result.noArcherDetected) {
    return (
      <div className="rounded-2xl border border-amber-200 bg-amber-50 p-6 text-right">
        <div className="flex items-start gap-3">
          <AlertTriangle className="mt-0.5 h-5 w-5 shrink-0 text-amber-600" />
          <div>
            <h3 className="font-display text-base font-bold text-amber-900">
              لم نتمكن من رصد رامي واضح
            </h3>
            <p className="mt-1.5 text-sm leading-relaxed text-amber-800">
              {result.noArcherMessage ||
                'تأكد من ظهور جسم الرامي والقوس بوضوح في الإطار مع إضاءة جيدة وزاوية جانبية مناسبة.'}
            </p>
          </div>
        </div>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-6 text-right">
      {/* Editorial summary block */}
      <div className="border-b border-slate-200 pb-5">
        <div className="flex flex-wrap items-center gap-2 text-xs text-slate-500">
          <span>{BOW_TYPE_LABELS[result.bowType]}</span>
          <span aria-hidden="true">·</span>
          <span>{CAMERA_ANGLE_LABELS[result.cameraAngle]}</span>
          <span aria-hidden="true">·</span>
          <span>{result.mediaKind === 'video' ? 'تحليل فيديو' : 'تحليل صورة'}</span>
          {isSavedLocally && (
            <>
              <span aria-hidden="true">·</span>
              <span className="font-bold text-[#0D7A5F]">محفوظ في السجل</span>
            </>
          )}
        </div>
        <h2 className="mt-2 font-display text-2xl font-bold text-slate-900">
          التقييم: {result.overallLevel}
        </h2>
        <p className="mt-2 text-sm leading-relaxed text-slate-700">{result.summary}</p>

        {/* Share / Save / Export written explanation controls */}
        <div className="mt-4 flex flex-wrap items-center gap-2 print:hidden">
          <button
            type="button"
            onClick={() => void handleShareReport()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl bg-[#0D7A5F] px-3.5 text-xs font-bold text-white transition hover:bg-[#09624c] active:scale-[0.98] whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Share2 className="h-3.5 w-3.5" />
            <span>{sharedMsg ?? 'مشاركة الشرح'}</span>
          </button>

          <button
            type="button"
            onClick={() => downloadReportAsTextFile(result)}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>حفظ TXT</span>
          </button>

          <button
            type="button"
            onClick={() => window.print()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            <Printer className="h-3.5 w-3.5" />
            <span>حفظ PDF</span>
          </button>

          <button
            type="button"
            onClick={() => void handleCopy()}
            className="inline-flex min-h-[40px] items-center gap-1.5 rounded-xl border border-slate-300 bg-white px-3.5 text-xs font-bold text-slate-800 transition hover:bg-slate-50 whitespace-nowrap shrink-0 cursor-pointer"
          >
            {copied ? (
              <>
                <Check className="h-3.5 w-3.5 text-[#0D7A5F]" />
                <span>تم النسخ</span>
              </>
            ) : (
              <>
                <Copy className="h-3.5 w-3.5" />
                <span>نسخ</span>
              </>
            )}
          </button>
        </div>
      </div>

      {/* Errors list */}
      <section aria-labelledby="errors-heading">
        <div className="mb-3 flex items-center justify-between">
          <h3 id="errors-heading" className="font-display text-base font-bold text-slate-900">
            الأخطاء والملاحظات ({result.errors.length})
          </h3>
          {result.mediaKind === 'video' && !isHistoricalOnly && result.errors.length > 0 && (
            <span className="text-xs text-slate-500 print:hidden">اضغط على أي خطأ للانتقال إليه</span>
          )}
        </div>

        {result.errors.length === 0 ? (
          <div className="rounded-xl border border-emerald-200 bg-emerald-50 p-4 text-sm text-emerald-900">
            لم تُرصد أخطاء واضحة في هذه اللقطة. وضعية الرماية متوازنة وجيدة.
          </div>
        ) : (
          <div className="divide-y divide-slate-200 overflow-hidden rounded-2xl border border-slate-200 bg-white">
            {result.errors.map((err, idx) => {
              const colors = SEVERITY_COLORS[err.severity];
              const isSelected = selectedErrorId === err.id;
              return (
                <button
                  key={err.id}
                  type="button"
                  onClick={() => onSelectError(err)}
                  className={`block w-full p-4 text-right transition cursor-pointer ${
                    isSelected ? 'bg-[#0D7A5F]/[0.06]' : 'hover:bg-slate-50'
                  }`}
                >
                  <div className="flex items-start gap-3">
                    <span
                      style={{ backgroundColor: colors.solid }}
                      className="mt-0.5 flex h-7 w-7 shrink-0 items-center justify-center rounded-full font-mono text-xs font-bold text-white"
                    >
                      {idx + 1}
                    </span>

                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <h4 className="font-display text-sm font-bold text-slate-900 sm:text-[15px]">
                          {err.title}
                        </h4>
                        {result.mediaKind === 'video' && (
                          <span
                            dir="ltr"
                            className="inline-flex items-center gap-1 font-mono text-xs font-semibold text-slate-600 tabular-nums"
                          >
                            <Clock className="h-3.5 w-3.5 text-slate-400" />
                            {formatSeconds(err.timestampSec)}
                          </span>
                        )}
                      </div>

                      <div className="mt-1 flex flex-wrap items-center gap-2 text-xs text-slate-500">
                        <span>{err.bodyPart}</span>
                        <span aria-hidden="true">·</span>
                        <span style={{ color: colors.text }} className="font-bold">
                          {SEVERITY_LABELS[err.severity]}
                        </span>
                      </div>

                      {err.description && (
                        <p className="mt-2.5 text-sm leading-relaxed text-slate-700">
                          <span className="font-bold">الشرح: </span>
                          {err.description}
                        </p>
                      )}

                      {err.correction && (
                        <div className="mt-2.5 flex items-start gap-2 rounded-xl bg-slate-50 p-3 text-xs leading-relaxed text-slate-800 sm:text-sm">
                          <Target className="mt-0.5 h-4 w-4 shrink-0 text-[#0D7A5F]" />
                          <div>
                            <span className="font-bold text-[#0D7A5F]">التصحيح: </span>
                            {err.correction}
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* Strengths */}
      {result.strengths.length > 0 && (
        <section aria-labelledby="strengths-heading" className="border-t border-slate-200 pt-5">
          <h3 id="strengths-heading" className="mb-3 font-display text-base font-bold text-slate-900">
            نقاط القوة
          </h3>
          <ul className="space-y-2.5">
            {result.strengths.map((item, idx) => (
              <li key={idx} className="flex items-start gap-2.5 text-sm leading-relaxed text-slate-700">
                <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0 text-[#0D7A5F]" />
                <span>{item}</span>
              </li>
            ))}
          </ul>
        </section>
      )}
    </div>
  );
};
