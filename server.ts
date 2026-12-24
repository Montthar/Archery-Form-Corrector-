import 'dotenv/config';
import express, { type Request, type Response } from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { GoogleGenAI } from '@google/genai';
import type {
  ArcheryAnalysisResult,
  ArcheryErrorItem,
  BowType,
  CameraAngle,
  ErrorSeverity,
  MediaKind,
} from './src/types/archery.ts';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const PORT = Number(process.env.PORT || 3000);
const IS_PROD = process.env.NODE_ENV === 'production';
const MAX_INLINE_MEDIA_BYTES = 20 * 1024 * 1024;

const ai = new GoogleGenAI({
  apiKey: process.env.GEMINI_API_KEY,
  httpOptions: { headers: { 'User-Agent': 'aistudio-build' } },
});

const BOW_CONTEXT: Record<BowType, string> = {
  recurve: 'القوس المنحني الأولمبي (Recurve Bow)',
  compound: 'القوس المركب (Compound Bow)',
  traditional: 'القوس التقليدي (Traditional / Barebow)',
};

const ANGLE_CONTEXT: Record<CameraAngle, string> = {
  side: 'زاوية تصوير جانبية تُظهر ذراع القوس ومرفق السحب ونقطة الارتكاز والرأس وخط العمود الفقري',
  front: 'زاوية تصوير أمامية تُظهر استقامة الكتفين وثبات الوقفة وزاوية مرفق القوس وميل الرأس',
  rear: 'زاوية تصوير خلفية تُظهر خط السهم مع لوح الكتف والساعدين ومحور الجسم',
};

const ANALYSIS_SCHEMA = {
  type: 'object',
  properties: {
    bowType: {
      type: 'string',
      enum: ['recurve', 'compound', 'traditional'],
      description: 'نوع القوس الظاهر فعلياً في اللقطة، وليس اختيارات المستخدم.',
    },
    noArcherDetected: {
      type: 'boolean',
      description: 'true فقط إذا كانت الصورة أو الفيديو لا يحتوي على رامي قوس وسهم واضح.',
    },
    noArcherMessage: {
      type: 'string',
      description: 'رسالة قصيرة باللغة العربية توضح للمستخدم كيف يصور وضعية الرماية بشكل صحيح إذا لم يظهر رامي.',
    },
    overallLevel: {
      type: 'string',
      enum: ['ممتاز', 'جيد جداً', 'يحتاج تحسين', 'أساسيات تحتاج ضبط'],
      description: 'التقييم العام لمستوى الوضعية في اللقطة.',
    },
    summary: {
      type: 'string',
      description: 'ملخص تدريبي واضح من جملتين إلى ثلاث جمل يصف الأداء العام وأهم خطأ يجب البدء بإصلاحه.',
    },
    strengths: {
      type: 'array',
      items: { type: 'string' },
      description: 'من 1 إلى 4 نقاط قوة حقيقية ظاهرة في الوضعية باللغة العربية.',
    },
    errors: {
      type: 'array',
      description: 'قائمة الأخطاء الفنية المكتشفة مع موقعها الدقيق على الإطار (نسبة مئوية x,y من 0 إلى 100) والتوقيت بالثواني في حال الفيديو.',
      items: {
        type: 'object',
        properties: {
          title: {
            type: 'string',
            description: 'عنوان قصير وواضح للخطأ (3 إلى 5 كلمات) ليظهر مباشرة كإشارة فوق الفيديو أو الصورة.',
          },
          bodyPart: {
            type: 'string',
            description: 'الجزء أو المنطقة المستهدفة مثل: الكتف الأمامي، مرفق السحب، نقطة الارتكاز، قبضة القوس، الرأس، الوقفة، الإفلات.',
          },
          severity: {
            type: 'string',
            enum: ['high', 'medium', 'low'],
            description: 'شدة الخطأ: high مؤثر جداً، medium متوسط، low ملاحظة دقيقة.',
          },
          timestampSec: {
            type: 'number',
            description: 'للفيديو: الثانية الدقيقة التي يظهر فيها الخطأ بوضوح. للصورة: 0.',
          },
          durationSec: {
            type: 'number',
            description: 'للفيديو: مدة بقاء الإشارة ظاهرة بالثواني (بين 1.8 و 4.0 ثوانٍ). للصورة: 0.',
          },
          x: {
            type: 'number',
            description: 'الموقع الأفقي للإشارة على إطار الصورة/الفيديو كنسبة مئوية من 0 (يسار الإطار) إلى 100 (يمين الإطار).',
          },
          y: {
            type: 'number',
            description: 'الموقع العمودي للإشارة على إطار الصورة/الفيديو كنسبة مئوية من 0 (أعلى الإطار) إلى 100 (أسفل الإطار).',
          },
          description: {
            type: 'string',
            description: 'شرح مكتوب واضح ومختصر لما يحدث خطأً ولماذا يؤثر على دقة السهم.',
          },
          correction: {
            type: 'string',
            description: 'توجيه عملي مباشر أو تمرين بسيط لتصحيح هذا الخطأ فوراً.',
          },
        },
        required: [
          'title',
          'bodyPart',
          'severity',
          'timestampSec',
          'durationSec',
          'x',
          'y',
          'description',
          'correction',
        ],
      },
    },
  },
  required: ['bowType', 'noArcherDetected', 'overallLevel', 'summary', 'strengths', 'errors'],
};

const SYSTEM_INSTRUCTION = `أنت مدرب رماية بالقوس والسهم محترف وخبير في الميكانيكا الحيوية (Archery Biomechanics Coach).
مهمتك تحليل صور ومقاطع فيديو رماية القوس والسهم بدقة عالية وإخراج النتائج باللغة العربية الواضحة والعملية.

القواعد الصارمة:
1. افحص فقط ما هو ظاهر فعلياً في الصورة أو الفيديو. لا تخترع أخطاء غير مرئية أو غير مدعومة باللقطة.
1. حدد نوع القوس تلقائياً من الشكل الظاهر وأعده في bowType: القوس المنحني أو المركب أو التقليدي. لا تفترض أنه recurve.
2. إذا لم يظهر رامي قوس وسهم أو كانت اللقطة مظلمة/بعيدة جداً بحيث لا يمكن تحليل الوضعية، اضبط noArcherDetected = true واكتب رسالة توجيه واضحة في noArcherMessage وأعد مصفوفة errors فارغة.
3. بالنسبة للإحداثيات (x, y):
   - x من 0 (يسار الإطار تماماً) إلى 100 (يمين الإطار تماماً).
   - y من 0 (أعلى الإطار تماماً) إلى 100 (أسفل الإطار تماماً).
   - ضع (x, y) بدقة مباشرة فوق العضو أو الجزء المقصود بالخطأ (مثلاً: فوق مفصل الكتف المرفوع، أو فوق مرفق السحب، أو فوق قبضة اليد على القوس، أو تحت الذقن لنقطة الارتكاز، أو عند القدمين للوقفة).
4. بالنسبة للفيديو:
   - حدد timestampSec بدقة عند الثانية التي يظهر فيها كل خطأ بوضوح (ولا تتجاوز مدة الفيديو).
   - اجعل durationSec بين 2.0 و 3.5 ثوانٍ لتظل الإشارة واضحة للمشاهد.
   - رتّب الأخطاء زمنياً من أول الفيديو إلى آخره.
   - رصد الأخطاء الممكنة عبر مراحل الرماية: الوقفة (Stance)، القبضة (Grip)، رفع الكتف الأمامي (Bow Shoulder Hike)، زاوية مرفق القوس (Bow Arm Lock/Torque)، نقطة الارتكاز (Anchor Point)، استقامة مرفق السحب وخط السهم (Draw Elbow Alignment)، شد الظهر (Back Tension)، وضعية الرأس (Head Position)، والإفلات والمتابعة (Release & Follow-through).
5. للصورة:
   - اجعل timestampSec = 0 و durationSec = 0.
   - ركّز على أهم 2 إلى 5 ملاحظات/أخطاء دقيقة مرئية بوضوح.
6. اجعل title قصيراً جداً ومباشراً (3-5 كلمات) لأنه سيُعرض مباشرة كملصق إشارة فوق الفيديو/الصورة.
7. حتى لو كانت الوضعية ممتازة، اذكر نقاط القوة الحقيقية وملاحظات تحسين دقيقة (severity: "low") فقط إن كانت مفيدة فعلاً ومرئية.`;

function clamp(value: number, min: number, max: number): number {
  if (!Number.isFinite(value)) return min;
  return Math.min(max, Math.max(min, value));
}

function sanitizeErrors(
  rawErrors: unknown,
  mediaKind: MediaKind,
  durationSec?: number
): ArcheryErrorItem[] {
  if (!Array.isArray(rawErrors)) return [];
  const maxTime = mediaKind === 'video' && durationSec && durationSec > 0 ? Math.max(0.5, durationSec - 0.1) : 60;

  return rawErrors.slice(0, 8).map((item, idx) => {
    const rec = (item && typeof item === 'object' ? item : {}) as Record<string, unknown>;
    const sevRaw = String(rec.severity || 'medium');
    const severity: ErrorSeverity =
      sevRaw === 'high' || sevRaw === 'medium' || sevRaw === 'low' ? sevRaw : 'medium';

    const ts =
      mediaKind === 'video'
        ? Number(clamp(Number(rec.timestampSec ?? 0), 0, maxTime).toFixed(2))
        : 0;
    const dur =
      mediaKind === 'video'
        ? Number(clamp(Number(rec.durationSec ?? 2.6), 1.5, 4.5).toFixed(1))
        : 0;

    return {
      id: `err-${idx + 1}-${Date.now()}`,
      title: String(rec.title || 'ملاحظة في الوضعية').trim(),
      bodyPart: String(rec.bodyPart || 'وضعية الجسم').trim(),
      severity,
      timestampSec: ts,
      durationSec: dur,
      x: Number(clamp(Number(rec.x ?? 50), 6, 94).toFixed(1)),
      y: Number(clamp(Number(rec.y ?? 50), 8, 92).toFixed(1)),
      description: String(rec.description || '').trim(),
      correction: String(rec.correction || '').trim(),
    };
  });
}

function parseJsonSafe(rawText: string): Record<string, unknown> {
  const trimmed = rawText.trim();
  try {
    return JSON.parse(trimmed) as Record<string, unknown>;
  } catch {
    const match = trimmed.match(/\{[\s\S]*\}/);
    if (match) {
      return JSON.parse(match[0]) as Record<string, unknown>;
    }
    throw new Error('تعذر قراءة نتيجة التحليل من النموذج.');
  }
}

const app = express();
app.use(express.json({ limit: '40mb' }));

app.get('/api/health', (_req: Request, res: Response) => {
  res.json({ ok: true });
});

app.post('/api/analyze', async (req: Request, res: Response) => {
  try {
    if (!process.env.GEMINI_API_KEY) {
      res.status(503).json({
        error: 'مفتاح Gemini API غير متوفر في إعدادات الخادم. يرجى التأكد من إضافته في Settings > Secrets.',
      });
      return;
    }

    const body = req.body as {
      mediaBase64?: string;
      mimeType?: string;
      mediaKind?: string;
      bowType?: string;
      cameraAngle?: string;
      durationSec?: number;
    };

    const mediaKind: MediaKind = body.mediaKind === 'video' ? 'video' : 'image';
    const requestedBowType: BowType | null =
      body.bowType === 'compound' || body.bowType === 'traditional' || body.bowType === 'recurve'
        ? body.bowType
        : null;
    const cameraAngle: CameraAngle =
      body.cameraAngle === 'front' || body.cameraAngle === 'rear' ? body.cameraAngle : 'side';

    if (!body.mediaBase64 || typeof body.mediaBase64 !== 'string') {
      res.status(400).json({ error: 'لم يتم استلام ملف الصورة أو الفيديو.' });
      return;
    }

    const cleanedBase64 = body.mediaBase64.replace(/^data:[^;]+;base64,/, '').trim();
    if (
      !cleanedBase64 ||
      cleanedBase64.length > Math.ceil(MAX_INLINE_MEDIA_BYTES / 3) * 4
    ) {
      res.status(400).json({ error: 'حجم الملف كبير جداً. يرجى اختيار فيديو أقصر أو صورة أصغر.' });
      return;
    }

    const rawMime = String(body.mimeType || (mediaKind === 'video' ? 'video/mp4' : 'image/jpeg'))
      .split(';')[0]
      .trim()
      .toLowerCase();

    const allowedImage = ['image/jpeg', 'image/jpg', 'image/png', 'image/webp', 'image/heic', 'image/heif'];
    const allowedVideo = ['video/mp4', 'video/webm', 'video/quicktime', 'video/mpeg', 'video/3gpp'];

    let normalizedMime = rawMime;
    if (mediaKind === 'image' && !allowedImage.includes(rawMime)) {
      normalizedMime = 'image/jpeg';
    } else if (mediaKind === 'video' && !allowedVideo.includes(rawMime)) {
      res.status(415).json({
        error: 'صيغة الفيديو غير مدعومة. استخدم MP4 أو WebM أو MOV.',
      });
      return;
    }

    const durationSec =
      typeof body.durationSec === 'number' && Number.isFinite(body.durationSec) && body.durationSec > 0
        ? Number(body.durationSec.toFixed(2))
        : undefined;

    const promptText =
      mediaKind === 'video'
        ? `حلل مقطع فيديو الرماية بالقوس والسهم التالي.
${requestedBowType ? `نوع القوس المعلَن: ${BOW_CONTEXT[requestedBowType]}، لكنه مجرد مرجع؛ حدد النوع الظاهر بنفسك وأعده في bowType.` : 'حدد نوع القوس الظاهر تلقائياً وأعده في bowType.'}
زاوية الكاميرا: ${ANGLE_CONTEXT[cameraAngle]}.
${durationSec ? `المدة الكلية للفيديو: ${durationSec} ثانية.` : ''}
ضع علامة وإشارة واضحة لكل خطأ مع التوقيت الدقيق (timestampSec) والموقع الدقيق على جسم الرامي أو القوس (x, y من 0 إلى 100)، واكتب شرح الخطأ وطريقة تصحيحه بالعربية.`
        : `حلل صورة الرماية بالقوس والسهم التالية.
${requestedBowType ? `نوع القوس المعلَن: ${BOW_CONTEXT[requestedBowType]}، لكنه مجرد مرجع؛ حدد النوع الظاهر بنفسك وأعده في bowType.` : 'حدد نوع القوس الظاهر تلقائياً وأعده في bowType.'}
زاوية الكاميرا: ${ANGLE_CONTEXT[cameraAngle]}.
حدد الأخطاء والملاحظات الفنية المرئية مع موقع كل خطأ بدقة على الصورة (x, y من 0 إلى 100)، واكتب شرحاً وتوجيهاً تصحيحياً بالعربية.`;

    let interaction;
    let lastError: unknown;
    for (let attempt = 0; attempt < 2; attempt++) {
      try {
        interaction = await ai.interactions.create({
          model: 'gemini-helium',
          system_instruction: SYSTEM_INSTRUCTION,
          input: [
            {
              type: mediaKind,
              mime_type: normalizedMime,
              data: cleanedBase64,
            },
            {
              type: 'text',
              text: promptText,
            },
          ],
          store: false,
          generation_config: {
            thinking_level: 'low',
          },
          response_format: {
            type: 'text',
            mime_type: 'application/json',
            schema: ANALYSIS_SCHEMA,
          },
        });
        break;
      } catch (err) {
        lastError = err;
        const msg = err instanceof Error ? err.message : String(err);
        if (/400|401|403|404|API_KEY_INVALID|PERMISSION_DENIED/.test(msg) || attempt === 1) {
          throw err;
        }
        await new Promise((r) => setTimeout(r, 900));
      }
    }

    if (!interaction) {
      throw lastError ?? new Error('تعذر إتمام التحليل.');
    }

    const outputText = interaction.output_text?.trim();
    if (!outputText) {
      res.status(502).json({ error: 'لم يعُد التحليل بنتيجة واضحة. يرجى المحاولة مرة أخرى.' });
      return;
    }

    const parsed = parseJsonSafe(outputText);
    const rawBowType = String(parsed.bowType || '');
    const bowType: BowType =
      rawBowType === 'compound' || rawBowType === 'traditional'
        ? rawBowType
        : rawBowType === 'recurve'
          ? rawBowType
          : requestedBowType || 'recurve';
    const noArcherDetected = Boolean(parsed.noArcherDetected);
    const validLevels = ['ممتاز', 'جيد جداً', 'يحتاج تحسين', 'أساسيات تحتاج ضبط'] as const;
    const rawLevel = String(parsed.overallLevel || 'يحتاج تحسين');
    const overallLevel = (validLevels as readonly string[]).includes(rawLevel)
      ? (rawLevel as ArcheryAnalysisResult['overallLevel'])
      : 'يحتاج تحسين';

    const errors = noArcherDetected ? [] : sanitizeErrors(parsed.errors, mediaKind, durationSec);
    if (mediaKind === 'video') {
      errors.sort((a, b) => a.timestampSec - b.timestampSec);
    }

    const result: ArcheryAnalysisResult = {
      noArcherDetected,
      noArcherMessage: noArcherDetected
        ? String(parsed.noArcherMessage || 'لم يظهر رامي قوس وسهم بوضوح. جرّب التصوير من زاوية جانبية أوضح وإضاءة جيدة.')
        : undefined,
      overallLevel,
      summary: String(parsed.summary || 'تم تحليل اللقطة بنجاح.').trim(),
      strengths: Array.isArray(parsed.strengths)
        ? parsed.strengths.map((s) => String(s).trim()).filter(Boolean).slice(0, 5)
        : [],
      errors,
      analyzedAt: new Date().toISOString(),
      mediaKind,
      bowType,
      cameraAngle,
    };

    res.json(result);
  } catch (err) {
    console.error('[analyze] error:', err);
    const msg = err instanceof Error ? err.message : String(err);
    if (/PERMISSION_DENIED|API_KEY_INVALID|401|403/.test(msg)) {
      res.status(403).json({
        error: 'تعذر التحقق من صلاحية مفتاح Gemini API. يرجى مراجعة الإعدادات في Settings > Secrets.',
      });
      return;
    }
    if (/RESOURCE_EXHAUSTED|429/.test(msg)) {
      res.status(429).json({
        error: 'تم تجاوز حد الطلبات مؤقتاً. انتظر قليلاً ثم أعد المحاولة.',
      });
      return;
    }
    res.status(500).json({
      error: 'حدث خطأ أثناء تحليل اللقطة. جرّب تقليل مدة الفيديو أو إعادة المحاولة.',
    });
  }
});

async function startServer() {
  if (!IS_PROD) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    const srcAssets = path.resolve(__dirname, 'src/assets');
    if (fs.existsSync(srcAssets)) {
      app.use('/src/assets', express.static(srcAssets));
    }
    app.use(express.static(distDir));
    app.get('*', (req: Request, res: Response) => {
      if (req.path.startsWith('/api/')) {
        res.status(404).json({ error: 'Not found' });
        return;
      }
      res.sendFile(path.join(distDir, 'index.html'));
    });
  }

  app.listen(PORT, '0.0.0.0', () => {
    console.log(`Rased Al-Qaws server listening on http://localhost:${PORT}`);
  });
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
