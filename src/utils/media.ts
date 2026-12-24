import type { ArcheryErrorItem, ErrorSeverity } from '../types/archery';

export const SEVERITY_COLORS: Record<ErrorSeverity, { solid: string; ring: string; bg: string; text: string }> = {
  high: { solid: '#DC2626', ring: 'rgba(220, 38, 38, 0.35)', bg: '#FEF2F2', text: '#991B1B' },
  medium: { solid: '#D97706', ring: 'rgba(217, 119, 6, 0.35)', bg: '#FFFBEB', text: '#92400E' },
  low: { solid: '#0D7A5F', ring: 'rgba(13, 122, 95, 0.32)', bg: '#ECFDF5', text: '#065F46' },
};

export function formatSeconds(sec: number): string {
  const safe = Math.max(0, Number.isFinite(sec) ? sec : 0);
  const mins = Math.floor(safe / 60);
  const rem = safe - mins * 60;
  const whole = Math.floor(rem);
  const tenths = Math.floor((rem - whole) * 10);
  return `${String(mins).padStart(2, '0')}:${String(whole).padStart(2, '0')}.${tenths}`;
}

export async function blobToBase64(blob: Blob): Promise<string> {
  return new Promise((resolve, reject) => {
    const reader = new FileReader();
    reader.onloadend = () => {
      const res = String(reader.result || '');
      const base64 = res.includes(',') ? res.split(',')[1] : res;
      resolve(base64);
    };
    reader.onerror = () => reject(new Error('تعذر قراءة الملف.'));
    reader.readAsDataURL(blob);
  });
}

export async function resizeImageToJpegBlob(
  sourceBlob: Blob,
  maxDimension = 1280,
  quality = 0.86
): Promise<{ blob: Blob; dataUrl: string; width: number; height: number }> {
  const objectUrl = URL.createObjectURL(sourceBlob);
  try {
    const img = await loadImage(objectUrl);
    const scale = Math.min(1, maxDimension / Math.max(img.naturalWidth || 1, img.naturalHeight || 1));
    const width = Math.max(1, Math.round(img.naturalWidth * scale));
    const height = Math.max(1, Math.round(img.naturalHeight * scale));

    const canvas = document.createElement('canvas');
    canvas.width = width;
    canvas.height = height;
    const ctx = canvas.getContext('2d');
    if (!ctx) throw new Error('تعذر معالجة الصورة.');
    ctx.drawImage(img, 0, 0, width, height);

    const blob = await new Promise<Blob>((resolve, reject) => {
      canvas.toBlob(
        (b) => (b ? resolve(b) : reject(new Error('تعذر حفظ الصورة المضغوطة.'))),
        'image/jpeg',
        quality
      );
    });
    const dataUrl = canvas.toDataURL('image/jpeg', quality);
    return { blob, dataUrl, width, height };
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

export async function loadImage(src: string): Promise<HTMLImageElement> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.crossOrigin = 'anonymous';
    img.onload = () => resolve(img);
    img.onerror = () => reject(new Error('تعذر تحميل الصورة.'));
    img.src = src;
  });
}

export async function getVideoMetadata(url: string): Promise<{ durationSec: number; width: number; height: number }> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.preload = 'metadata';
    video.muted = true;
    video.playsInline = true;
    const cleanup = () => {
      video.removeAttribute('src');
      video.load();
    };
    video.onloadedmetadata = () => {
      const durationSec = Number.isFinite(video.duration) && video.duration > 0 ? video.duration : 0;
      const width = video.videoWidth || 1280;
      const height = video.videoHeight || 720;
      cleanup();
      resolve({ durationSec, width, height });
    };
    video.onerror = () => {
      cleanup();
      resolve({ durationSec: 0, width: 1280, height: 720 });
    };
    video.src = url;
  });
}

export async function captureVideoThumbnail(videoUrl: string, maxWidth = 360): Promise<string> {
  return new Promise((resolve) => {
    const video = document.createElement('video');
    video.crossOrigin = 'anonymous';
    video.muted = true;
    video.playsInline = true;
    video.preload = 'auto';

    const finish = (dataUrl: string) => {
      video.removeAttribute('src');
      video.load();
      resolve(dataUrl);
    };

    video.onloadeddata = () => {
      const targetTime = video.duration && video.duration > 1 ? Math.min(1.0, video.duration * 0.3) : 0;
      video.currentTime = targetTime;
    };

    video.onseeked = () => {
      try {
        const ratio = (video.videoHeight || 9) / (video.videoWidth || 16);
        const w = Math.min(maxWidth, video.videoWidth || maxWidth);
        const h = Math.max(1, Math.round(w * ratio));
        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        if (!ctx) return finish('');
        ctx.drawImage(video, 0, 0, w, h);
        finish(canvas.toDataURL('image/jpeg', 0.72));
      } catch {
        finish('');
      }
    };

    video.onerror = () => finish('');
    video.src = videoUrl;
  });
}

function drawRoundedRect(
  ctx: CanvasRenderingContext2D,
  x: number,
  y: number,
  w: number,
  h: number,
  r: number
) {
  const radius = Math.min(r, w / 2, h / 2);
  ctx.beginPath();
  ctx.moveTo(x + radius, y);
  ctx.arcTo(x + w, y, x + w, y + h, radius);
  ctx.arcTo(x + w, y + h, x, y + h, radius);
  ctx.arcTo(x, y + h, x, y, radius);
  ctx.arcTo(x, y, x + w, y, radius);
  ctx.closePath();
}

function wrapCaptionText(
  ctx: CanvasRenderingContext2D,
  text: string,
  maxWidth: number,
  maxLines: number
): string[] {
  const words = text.trim().split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];

  const lines: string[] = [];
  let line = '';
  for (const word of words) {
    const candidate = line ? `${line} ${word}` : word;
    if (line && ctx.measureText(candidate).width > maxWidth) {
      lines.push(line);
      line = word;
    } else {
      line = candidate;
    }
  }
  if (line) lines.push(line);

  if (lines.length <= maxLines) return lines;
  const visible = lines.slice(0, maxLines);
  let last = `${visible[maxLines - 1]}…`;
  while (last.length > 1 && ctx.measureText(last).width > maxWidth) {
    last = `${last.slice(0, -2)}…`;
  }
  visible[maxLines - 1] = last;
  return visible;
}

export function drawAnnotationMarkers(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  errors: ArcheryErrorItem[],
  numberOffsetMap: Map<string, number>
) {
  const baseScale = Math.max(0.7, Math.min(1.4, width / 960));
  const pinRadius = Math.round(16 * baseScale);
  const fontSize = Math.round(15 * baseScale);

  ctx.save();
  ctx.font = `700 ${fontSize}px Cairo, Tajawal, sans-serif`;
  ctx.textBaseline = 'middle';

  for (const err of errors) {
    const px = (err.x / 100) * width;
    const py = (err.y / 100) * height;
    const color = SEVERITY_COLORS[err.severity].solid;
    const idxNum = numberOffsetMap.get(err.id) ?? 1;

    // Outer target ring
    ctx.beginPath();
    ctx.arc(px, py, pinRadius * 1.45, 0, Math.PI * 2);
    ctx.fillStyle = SEVERITY_COLORS[err.severity].ring;
    ctx.fill();

    // Solid numbered pin
    ctx.beginPath();
    ctx.arc(px, py, pinRadius, 0, Math.PI * 2);
    ctx.fillStyle = color;
    ctx.fill();
    ctx.lineWidth = Math.max(2, 2.5 * baseScale);
    ctx.strokeStyle = '#FFFFFF';
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.fillText(String(idxNum), px, py + 1);

    // Callout label pill
    const label = err.title;
    const metrics = ctx.measureText(label);
    const padX = Math.round(12 * baseScale);
    const boxW = Math.min(width * 0.45, metrics.width + padX * 2);
    const boxH = Math.round(30 * baseScale);

    const placeLeft = px > width * 0.58;
    const placeAbove = py > height * 0.78;
    let bx = placeLeft ? px - pinRadius - 10 - boxW : px + pinRadius + 10;
    let by = placeAbove ? py - boxH - pinRadius : py - boxH / 2;

    bx = Math.max(12, Math.min(width - boxW - 12, bx));
    by = Math.max(12, Math.min(height - boxH - 12, by));

    // Connector line
    ctx.beginPath();
    ctx.strokeStyle = 'rgba(255,255,255,0.9)';
    ctx.lineWidth = Math.max(1.5, 2 * baseScale);
    ctx.moveTo(px + (placeLeft ? -pinRadius : pinRadius), py);
    ctx.lineTo(placeLeft ? bx + boxW : bx, by + boxH / 2);
    ctx.stroke();

    // Label background
    drawRoundedRect(ctx, bx, by, boxW, boxH, Math.round(8 * baseScale));
    ctx.fillStyle = 'rgba(15, 20, 25, 0.88)';
    ctx.fill();
    ctx.lineWidth = Math.max(1.5, 1.8 * baseScale);
    ctx.strokeStyle = color;
    ctx.stroke();

    ctx.fillStyle = '#FFFFFF';
    ctx.textAlign = 'center';
    ctx.direction = 'rtl';
    ctx.fillText(label, bx + boxW / 2, by + boxH / 2 + 1, boxW - padX);
  }
  ctx.restore();
}

export async function downloadAnnotatedImage(
  imageSrc: string,
  errors: ArcheryErrorItem[]
): Promise<void> {
  const img = await loadImage(imageSrc);
  const canvas = document.createElement('canvas');
  canvas.width = img.naturalWidth || 1280;
  canvas.height = img.naturalHeight || 720;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تصدير الصورة.');

  ctx.drawImage(img, 0, 0, canvas.width, canvas.height);
  const map = new Map<string, number>();
  errors.forEach((e, i) => map.set(e.id, i + 1));
  drawAnnotationMarkers(ctx, canvas.width, canvas.height, errors, map);

  const blob = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, 'image/png'));
  if (!blob) throw new Error('تعذر إنشاء ملف الصورة.');

  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = `archery-form-corrector-${Date.now()}.png`;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export function downloadBlob(blob: Blob, filename: string): void {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = filename;
  document.body.appendChild(a);
  a.click();
  a.remove();
  URL.revokeObjectURL(url);
}

export async function exportAnnotatedVideo(
  videoSrc: string,
  errors: ArcheryErrorItem[],
  onProgress: (percent: number) => void
): Promise<Blob> {
  if (typeof MediaRecorder === 'undefined' || !HTMLCanvasElement.prototype.captureStream) {
    throw new Error('متصفحك لا يدعم تصدير الفيديو المباشر حالياً.');
  }

  const video = document.createElement('video');
  video.crossOrigin = 'anonymous';
  video.src = videoSrc;
  video.muted = true;
  video.playsInline = true;
  video.preload = 'auto';

  await new Promise<void>((resolve, reject) => {
    video.onloadedmetadata = () => resolve();
    video.onerror = () => reject(new Error('تعذر قراءة الفيديو للتصدير.'));
  });

  const maxW = 1280;
  const scale = Math.min(1, maxW / (video.videoWidth || maxW));
  const width = Math.max(2, Math.round((video.videoWidth || 1280) * scale));
  const height = Math.max(2, Math.round((video.videoHeight || 720) * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) throw new Error('تعذر تهيئة لوحة تصدير الفيديو.');

  const mimeCandidates = ['video/webm;codecs=vp9', 'video/webm;codecs=vp8', 'video/webm', 'video/mp4'];
  const chosenMime = mimeCandidates.find((m) => MediaRecorder.isTypeSupported(m)) || '';
  const stream = canvas.captureStream(30);
  const recorder = chosenMime
    ? new MediaRecorder(stream, { mimeType: chosenMime, videoBitsPerSecond: 3_500_000 })
    : new MediaRecorder(stream);

  const chunks: Blob[] = [];
  recorder.ondataavailable = (ev) => {
    if (ev.data && ev.data.size > 0) chunks.push(ev.data);
  };

  const map = new Map<string, number>();
  errors.forEach((e, i) => map.set(e.id, i + 1));

  const duration = video.duration || 1;
  let rafId = 0;

  const finished = new Promise<Blob>((resolve, reject) => {
    recorder.onstop = () => {
      const mimeType = recorder.mimeType || chosenMime || 'video/webm';
      resolve(new Blob(chunks, { type: mimeType }));
    };
    recorder.onerror = () => reject(new Error('حدث خطأ أثناء تسجيل الفيديو المعدّل.'));
  });

  const renderFrame = () => {
    ctx.drawImage(video, 0, 0, width, height);
    const t = video.currentTime;
    const active = errors.filter((e) => t >= e.timestampSec && t <= e.timestampSec + Math.max(1.6, e.durationSec));
    if (active.length > 0) {
      drawAnnotationMarkers(ctx, width, height, active, map);

      const first = active[0];
      const fontSize = Math.max(11, Math.min(20, Math.round(height * 0.028)));
      const lineHeight = Math.round(fontSize * 1.4);
      const padding = Math.max(7, Math.round(fontSize * 0.65));
      const maxTextWidth = Math.max(1, width - padding * 2 - 16);
      ctx.font = `700 ${fontSize}px Cairo, Tajawal, sans-serif`;
      const titleLines = wrapCaptionText(
        ctx,
        `${first.bodyPart}: ${first.title}`,
        maxTextWidth,
        1
      );
      const descriptionLines = first.description
        ? wrapCaptionText(ctx, `الشرح: ${first.description}`, maxTextWidth, 2)
        : [];
      const correctionLines = first.correction
        ? wrapCaptionText(ctx, `التصحيح: ${first.correction}`, maxTextWidth, 2)
        : [];
      const captionLines = [...titleLines, ...descriptionLines, ...correctionLines];
      const barH = Math.min(
        Math.round(height * 0.45),
        padding * 2 + lineHeight * captionLines.length
      );
      ctx.save();
      ctx.fillStyle = 'rgba(15, 20, 25, 0.82)';
      ctx.fillRect(0, height - barH, width, barH);
      ctx.fillStyle = SEVERITY_COLORS[first.severity].solid;
      ctx.fillRect(width - 6, height - barH, 6, barH);
      ctx.fillStyle = '#FFFFFF';
      ctx.font = `700 ${fontSize}px Cairo, Tajawal, sans-serif`;
      ctx.textAlign = 'right';
      ctx.textBaseline = 'top';
      ctx.direction = 'rtl';
      captionLines.forEach((line, index) => {
        ctx.fillText(line, width - padding - 8, height - barH + padding + index * lineHeight);
      });
      ctx.restore();
    }

    onProgress(Math.min(99, Math.round((t / duration) * 100)));

    if (!video.ended && !video.paused) {
      rafId = requestAnimationFrame(renderFrame);
    }
  };

  video.currentTime = 0;
  recorder.start(100);
  await video.play();
  renderFrame();

  await new Promise<void>((resolve) => {
    video.onended = () => resolve();
  });

  cancelAnimationFrame(rafId);
  renderFrame();
  recorder.stop();
  onProgress(100);

  const outputBlob = await finished;
  return outputBlob;
}
