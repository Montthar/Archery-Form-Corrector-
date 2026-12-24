import React from 'react';
import { Camera, Clock, Trash2, Video } from 'lucide-react';
import {
  BOW_TYPE_LABELS,
  CAMERA_ANGLE_LABELS,
  type SavedSessionRecord,
} from '../types/archery';

interface HistoryViewProps {
  sessions: SavedSessionRecord[];
  onOpen: (record: SavedSessionRecord) => void;
  onDelete: (id: string) => void;
  onClearAll: () => void;
}

export const HistoryView: React.FC<HistoryViewProps> = ({
  sessions,
  onOpen,
  onDelete,
  onClearAll,
}) => {
  if (sessions.length === 0) {
    return (
      <div className="rounded-2xl border border-slate-200 bg-white px-6 py-16 text-center">
        <Clock className="mx-auto h-10 w-10 text-slate-300" />
        <h2 className="mt-4 font-display text-lg font-bold text-slate-900">
          لا توجد جلسات محفوظة بعد
        </h2>
        <p className="mt-1.5 text-sm text-slate-600">
          عند تحليل أي صورة أو فيديو، سيُحفظ التقرير واللقطة هنا تلقائياً لمراجعتها لاحقاً.
        </p>
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-5">
      <div className="flex items-center justify-between">
        <div>
          <h2 className="font-display text-2xl font-bold text-slate-900">سجل التحليلات</h2>
          <p className="mt-0.5 text-sm text-slate-600">
            {sessions.length} {sessions.length === 1 ? 'جلسة محفوظة' : 'جلسات محفوظة'} على هذا الجهاز
          </p>
        </div>
        <button
          type="button"
          onClick={onClearAll}
          className="inline-flex min-h-[40px] items-center gap-1.5 rounded-lg px-3 text-xs font-bold text-red-700 transition hover:bg-red-50 cursor-pointer"
        >
          <Trash2 className="h-4 w-4" />
          <span>مسح الكل</span>
        </button>
      </div>

      <div className="grid grid-cols-1 gap-4 md:grid-cols-2 lg:grid-cols-3">
        {sessions.map((item) => {
          const dateLabel = new Date(item.createdAt).toLocaleDateString('ar-EG', {
            year: 'numeric',
            month: 'short',
            day: 'numeric',
          });
          return (
            <article
              key={item.id}
              className="group overflow-hidden rounded-2xl border border-slate-200 bg-white transition hover:border-slate-300"
            >
              <button
                type="button"
                onClick={() => onOpen(item)}
                className="block w-full text-right cursor-pointer"
              >
                <div className="relative aspect-video w-full overflow-hidden bg-slate-900">
                  {item.thumbnailDataUrl ? (
                    <img
                      src={item.thumbnailDataUrl}
                      alt={`جلسة ${dateLabel}`}
                      referrerPolicy="no-referrer"
                      className="h-full w-full object-cover transition duration-200 group-hover:scale-[1.02]"
                    />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center text-slate-500">
                      {item.mediaKind === 'video' ? (
                        <Video className="h-8 w-8" />
                      ) : (
                        <Camera className="h-8 w-8" />
                      )}
                    </div>
                  )}
                  <div className="absolute bottom-2.5 right-2.5 rounded-md bg-black/70 px-2 py-0.5 text-[11px] font-bold text-white backdrop-blur-sm">
                    {item.mediaKind === 'video' ? 'فيديو' : 'صورة'}
                  </div>
                </div>

                <div className="p-4">
                  <div className="flex items-center gap-1.5 text-xs text-slate-500">
                    <span>{dateLabel}</span>
                    <span aria-hidden="true">·</span>
                    <span>{BOW_TYPE_LABELS[item.bowType]}</span>
                  </div>
                  <h3 className="mt-1.5 font-display text-base font-bold text-slate-900">
                    {item.result.noArcherDetected
                      ? 'لقطة بدون رامي واضح'
                      : `التقييم: ${item.result.overallLevel}`}
                  </h3>
                  <p className="mt-1 text-xs text-slate-600 tabular-nums">
                    {item.result.noArcherDetected
                      ? CAMERA_ANGLE_LABELS[item.cameraAngle]
                      : `${item.result.errors.length} ${item.result.errors.length === 1 ? 'ملاحظة' : 'ملاحظات'} · ${CAMERA_ANGLE_LABELS[item.cameraAngle]}`}
                  </p>
                </div>
              </button>

              <div className="flex items-center justify-end border-t border-slate-100 px-3 py-2">
                <button
                  type="button"
                  onClick={() => onDelete(item.id)}
                  className="inline-flex min-h-[36px] items-center gap-1 rounded-lg px-2.5 text-xs font-medium text-slate-500 transition hover:bg-red-50 hover:text-red-700 cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>حذف</span>
                </button>
              </div>
            </article>
          );
        })}
      </div>
    </div>
  );
};
