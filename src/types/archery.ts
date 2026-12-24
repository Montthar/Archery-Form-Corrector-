export type MediaKind = 'image' | 'video';

export type BowType = 'recurve' | 'compound' | 'traditional';

export type CameraAngle = 'side' | 'front' | 'rear';

export type ErrorSeverity = 'high' | 'medium' | 'low';

export interface ArcheryErrorItem {
  id: string;
  title: string;
  bodyPart: string;
  severity: ErrorSeverity;
  timestampSec: number;
  durationSec: number;
  x: number;
  y: number;
  description: string;
  correction: string;
}

export interface ArcheryAnalysisResult {
  noArcherDetected: boolean;
  noArcherMessage?: string;
  overallLevel: 'ممتاز' | 'جيد جداً' | 'يحتاج تحسين' | 'أساسيات تحتاج ضبط';
  summary: string;
  strengths: string[];
  errors: ArcheryErrorItem[];
  analyzedAt: string;
  mediaKind: MediaKind;
  bowType: BowType;
  cameraAngle: CameraAngle;
}

export interface SavedSessionRecord {
  id: string;
  createdAt: string;
  mediaKind: MediaKind;
  bowType: BowType;
  cameraAngle: CameraAngle;
  thumbnailDataUrl: string;
  result: ArcheryAnalysisResult;
  durationSec?: number;
}

export const BOW_TYPE_LABELS: Record<BowType, string> = {
  recurve: 'قوس منحني',
  compound: 'قوس مركب',
  traditional: 'قوس تقليدي',
};

export const CAMERA_ANGLE_LABELS: Record<CameraAngle, string> = {
  side: 'تصوير جانبي',
  front: 'تصوير أمامي',
  rear: 'تصوير خلفي',
};

export const SEVERITY_LABELS: Record<ErrorSeverity, string> = {
  high: 'خطأ مؤثر',
  medium: 'يحتاج تعديل',
  low: 'ملاحظة دقيقة',
};
