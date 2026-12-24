import {
  BOW_TYPE_LABELS,
  CAMERA_ANGLE_LABELS,
  SEVERITY_LABELS,
  type ArcheryAnalysisResult,
} from '../types/archery';
import { formatSeconds } from './media';

export function formatReportAsText(result: ArcheryAnalysisResult): string {
  const dateStr = new Date(result.analyzedAt).toLocaleString('ar-EG', {
    year: 'numeric',
    month: 'long',
    day: 'numeric',
    hour: '2-digit',
    minute: '2-digit',
  });

  const lines: string[] = [
    'Archery Form Corrector — تقرير تحليل الرماية',
    `التاريخ: ${dateStr}`,
    `نوع القوس: ${BOW_TYPE_LABELS[result.bowType]}`,
    `زاوية التصوير: ${CAMERA_ANGLE_LABELS[result.cameraAngle]}`,
    `نوع اللقطة: ${result.mediaKind === 'video' ? 'فيديو' : 'صورة'}`,
    '',
  ];

  if (result.noArcherDetected) {
    lines.push('النتيجة: لم يظهر رامي قوس وسهم بوضوح في هذه اللقطة.');
    if (result.noArcherMessage) lines.push(result.noArcherMessage);
    return lines.join('\n');
  }

  lines.push(`التقييم العام: ${result.overallLevel}`);
  lines.push(`الملخص: ${result.summary}`);
  lines.push('');

  if (result.errors.length === 0) {
    lines.push('الأخطاء والملاحظات: لا توجد أخطاء واضحة.');
  } else {
    lines.push(`الأخطاء والملاحظات (${result.errors.length}):`);
    result.errors.forEach((err, i) => {
      const timeTag = result.mediaKind === 'video' ? ` [الوقت: ${formatSeconds(err.timestampSec)}]` : '';
      lines.push(
        `${i + 1}. ${err.title} (${err.bodyPart} — ${SEVERITY_LABELS[err.severity]})${timeTag}`
      );
      if (err.description) lines.push(`   الشرح: ${err.description}`);
      if (err.correction) lines.push(`   التصحيح: ${err.correction}`);
      lines.push('');
    });
  }

  if (result.strengths.length > 0) {
    lines.push('نقاط القوة:');
    result.strengths.forEach((s) => lines.push(`- ${s}`));
  }

  return lines.join('\n');
}

export function downloadReportAsTextFile(result: ArcheryAnalysisResult): void {
  const content = formatReportAsText(result);
  const blob = new Blob([`\uFEFF${content}`], { type: 'text/plain;charset=utf-8' });
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  const datePart = new Date(result.analyzedAt).toISOString().slice(0, 10);
  a.download = `archery-form-corrector-report-${datePart}.txt`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function copyReportToClipboard(result: ArcheryAnalysisResult): Promise<void> {
  const text = formatReportAsText(result);
  if (navigator.clipboard && navigator.clipboard.writeText) {
    await navigator.clipboard.writeText(text);
    return;
  }
  const textarea = document.createElement('textarea');
  textarea.value = text;
  textarea.style.position = 'fixed';
  textarea.style.opacity = '0';
  document.body.appendChild(textarea);
  textarea.select();
  document.execCommand('copy');
  textarea.remove();
}
