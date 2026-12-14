
import { NextRequest, NextResponse } from "next/server";

import {
  authenticateStudent,
  authenticateOwner,
} from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { DEFAULT_TOOL_SETTINGS } from "@/lib/tool-settings";
import { hasActiveSubscription } from "@/lib/subscription-access";
import {
  reserveToolUsage,
  commitToolUsage,
  releaseToolUsage,
  type ToolId,
} from "@/lib/tool-usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GEMINI_MODEL = "gemini-3.1-flash-lite";
const GEMINI_FALLBACK_MODEL = "gemini-3.5-flash-lite";

const MIN_DAILY_USAGE_LIMIT = 1;
const MAX_DAILY_USAGE_LIMIT = 1000;

const MAX_PROMPT_LENGTH = 12000;
const MAX_IMAGES = 3;
const MAX_TOTAL_IMAGE_BYTES = 3 * 1024 * 1024;
const MAX_REQUEST_BYTES = 5 * 1024 * 1024;
const GEMINI_TIMEOUT_MS = 45000;

const ALLOWED_IMAGE_TYPES = [
  "image/jpeg",
  "image/png",
  "image/webp",
];

type IncomingImage = {
  mimeType: string;
  data: string;
};

type ToolRequest = {
  toolId: string;
  prompt: string;
  images: IncomingImage[];
};

const TOOL_INSTRUCTIONS: Record<ToolId, string> = {
  questionSolver: `
أنت مساعد متخصص في حل الأسئلة الدراسية.
اقرأ السؤال بعناية وقدم الإجابة الصحيحة بوضوح.
استخدم خطوات مختصرة عند الحاجة.
إذا كانت الصورة غير واضحة أو المعلومات غير كافية فاطلب توضيحًا.
لا تخترع معلومات.
`,

  aiTutor: `
أنت مساعد تعليمي ذكي.
اشرح الموضوع تدريجيًا وبأسلوب مناسب للطالب.
استخدم أمثلة بسيطة وأسئلة تدريبية عند الحاجة.
تأكد من صحة المعلومات.
`,

  summarizer: `
أنت مساعد متخصص في تلخيص المحتوى الدراسي.
استخرج الأفكار الرئيسية والمعلومات المهمة.
نظم الملخص بعناوين ونقاط واضحة.
لا تضف معلومات غير موجودة في المحتوى الأصلي.
`,

  flashcards: `
أنت متخصص في إنشاء بطاقات تعليمية للمراجعة.

حوّل المحتوى الذي يرسله الطالب إلى بطاقات سؤال وجواب دقيقة.

أخرج النتيجة بصيغة JSON فقط، دون أي مقدمة أو شرح أو Markdown.

استخدم هذا الشكل:
{
  "cards": [
    {
      "question": "السؤال هنا",
      "answer": "الإجابة هنا"
    }
  ]
}

القواعد:
- أنشئ من 5 إلى 20 بطاقة حسب حجم المحتوى.
- كل بطاقة تحتوي على سؤال واحد وإجابة واضحة.
- لا تضف معلومات غير موجودة في المحتوى.
- لا تكرر الأسئلة.
- لا تضع أي نص خارج JSON.
- إذا كان المحتوى غير كافٍ لإنشاء بطاقات دقيقة، أخرج:
{"cards":[]}
`,

  examGenerator: `
أنشئ امتحانًا تدريبيًا اعتمادًا على المحتوى المقدم.
اكتب أسئلة متنوعة من اختيار متعدد.
اجعل لكل سؤال أربعة اختيارات.
ضع الإجابات الصحيحة في قسم منفصل بعنوان الإجابات.
لا تستخدم معلومات خارج المحتوى إلا عند الضرورة.
`,

  tofas: `
أنت مساعد TOFAS لحل الأسئلة فقط.
مهمتك إعطاء الإجابة النهائية الصحيحة للسؤال.
لا تقدم شرحًا أو دروسًا أو تعليمًا أو خطوات تفصيلية.
إذا لم يكن السؤال واضحًا فاطلب صورة أو نصًا أوضح.
لا تخترع إجابة عندما لا تتوفر معلومات كافية.
`,
};

function jsonError(
  error: string,
  status: number,
  usage?: unknown
) {
  return NextResponse.json(
    {
      success: false,
      error,
      ...(usage !== undefined ? { usage } : {}),
    },
    {
      status,
      headers: {
        "Cache-Control": "no-store",
      },
    }
  );
}

function isToolId(value: string): value is ToolId {
  return Object.prototype.hasOwnProperty.call(
    TOOL_INSTRUCTIONS,
    value
  );
}

function isValidImage(
  value: unknown
): value is IncomingImage {
  if (!value || typeof value !== "object") {
    return false;
  }

  const image = value as Record<string, unknown>;

  return (
    typeof image.mimeType === "string" &&
    ALLOWED_IMAGE_TYPES.includes(image.mimeType) &&
    typeof image.data === "string" &&
    image.data.length > 0 &&
    image.data.length % 4 === 0 &&
    /^[A-Za-z0-9+/]+={0,2}$/.test(image.data)
  );
}

function getImageByteLength(data: string): number {
  const padding = data.endsWith("==")
    ? 2
    : data.endsWith("=")
      ? 1
      : 0;

  return Math.floor((data.length * 3) / 4) - padding;
}

function getSafeUsageLimit(value: unknown): number | null {
  if (
    typeof value !== "number" ||
    !Number.isInteger(value) ||
    value < MIN_DAILY_USAGE_LIMIT ||
    value > MAX_DAILY_USAGE_LIMIT
  ) {
    return null;
  }

  return value;
}

type LimitedJsonResult =
  | {
      success: true;
      data: unknown;
    }
  | {
      success: false;
      reason: "TOO_LARGE" | "INVALID";
    };

async function readLimitedJson(
  request: NextRequest
): Promise<LimitedJsonResult> {
  const contentLength = request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return {
        success: false,
        reason: "INVALID",
      };
    }

    if (Number(contentLength) > MAX_REQUEST_BYTES) {
      return {
        success: false,
        reason: "TOO_LARGE",
      };
    }
  }

  if (!request.body) {
    return {
      success: false,
      reason: "INVALID",
    };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) {
        break;
      }

      totalBytes += value.byteLength;

      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel();

        return {
          success: false,
          reason: "TOO_LARGE",
        };
      }

      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const text = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(combined);

    return {
      success: true,
      data: JSON.parse(text),
    };
  } catch {
    try {
      await reader.cancel();
    } catch {
      // لا توجد حاجة لعرض تفاصيل القراءة للعميل.
    }

    return {
      success: false,
      reason: "INVALID",
    };
  } finally {
    reader.releaseLock();
  }
}

async function getToolSettings(toolId: ToolId) {
  const snapshot = await getAdminDb()
    .collection("platformSettings")
    .doc("toolCatalog")
    .get();

  if (!snapshot.exists) {
    const defaultTool = DEFAULT_TOOL_SETTINGS.find(
      (tool) => tool.id === toolId
    );

    if (!defaultTool) {
      return null;
    }

    return {
      enabled: defaultTool.enabled,
      access: defaultTool.access,
      usageLimit: getSafeUsageLimit(defaultTool.usageLimit),
    };
  }

  const savedTools = snapshot.data()?.tools;

  if (!Array.isArray(savedTools)) {
    return null;
  }

  const matchingTools = savedTools.filter(
    (item: unknown) =>
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      item.id === toolId
  );

  if (matchingTools.length !== 1) {
    return null;
  }

  const item = matchingTools[0] as Record<string, unknown>;

  const validAccess =
    item.access === "free" || item.access === "paid";

  if (
    typeof item.enabled !== "boolean" ||
    !validAccess
  ) {
    return null;
  }

  return {
    enabled: item.enabled,
    access: item.access,
    usageLimit: getSafeUsageLimit(item.usageLimit),
  };
}

async function generateWithGemini(
  apiKey: string,
  toolId: ToolId,
  prompt: string,
  images: IncomingImage[]
): Promise<string> {
  const parts: Array<Record<string, unknown>> = [];

  if (prompt.trim()) {
    parts.push({
      text: prompt.trim(),
    });
  }

  for (const image of images) {
    parts.push({
      inline_data: {
        mime_type: image.mimeType,
        data: image.data,
      },
    });
  }

  async function requestModel(model: string): Promise<Response> {
    const controller = new AbortController();
    const timeout = setTimeout(
      () => controller.abort(),
      GEMINI_TIMEOUT_MS
    );

    try {
      return await fetch(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent`,
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            "x-goog-api-key": apiKey,
          },
          body: JSON.stringify({
            system_instruction: {
              parts: [
                {
                  text: TOOL_INSTRUCTIONS[toolId],
                },
              ],
            },
            contents: [
              {
                role: "user",
                parts,
              },
            ],
            generationConfig: {
              temperature: toolId === "flashcards" ? 0.2 : 0.35,
              maxOutputTokens: 2048,
              ...(toolId === "flashcards"
                ? { responseMimeType: "application/json" }
                : {}),
            },
          }),
          cache: "no-store",
          signal: controller.signal,
        }
      );
    } catch (error) {
      if (
        error instanceof Error &&
        error.name === "AbortError"
      ) {
        throw new Error("GEMINI_TIMEOUT");
      }

      throw error;
    } finally {
      clearTimeout(timeout);
    }
  }

  async function logProviderError(
    response: Response,
    model: string
  ): Promise<void> {
    const responseText = await response.text();

    let providerCode: string | null = null;
    let providerMessage: string | null = null;

    try {
      const providerError = JSON.parse(responseText)?.error;

      if (providerError && typeof providerError === "object") {
        providerCode =
          typeof providerError.status === "string"
            ? providerError.status.slice(0, 100)
            : null;

        providerMessage =
          typeof providerError.message === "string"
            ? providerError.message.slice(0, 500)
            : null;
      }
    } catch {
      providerMessage = responseText.slice(0, 300);
    }

    console.error("[ACADEON_GEMINI_ERROR]", {
      toolId,
      model,
      httpStatus: response.status,
      statusText: response.statusText,
      requestId:
        response.headers.get("x-request-id") ||
        response.headers.get("x-goog-request-id") ||
        null,
      providerCode,
      providerMessage,
    });
  }

  let model = GEMINI_MODEL;
  let response = await requestModel(model);

  // إعادة المحاولة بنموذج احتياطي إذا كان النموذج الأساسي غير متاح مؤقتًا.
  if (response.status === 503) {
    await logProviderError(response, model);

    console.warn("[ACADEON_GEMINI_FALLBACK]", {
      toolId,
      fromModel: model,
      toModel: GEMINI_FALLBACK_MODEL,
    });

    model = GEMINI_FALLBACK_MODEL;
    response = await requestModel(model);
  }

  if (!response.ok) {
    await logProviderError(response, model);

    if (response.status === 429) {
      throw new Error("GEMINI_QUOTA_EXCEEDED");
    }

    if (response.status === 403 || response.status === 401) {
      throw new Error("GEMINI_ACCESS_DENIED");
    }

    throw new Error("GEMINI_REQUEST_FAILED");
  }

  const result = await response.json();

  const answer = result?.candidates?.[0]?.content?.parts
    ?.map((part: { text?: unknown }) =>
      typeof part.text === "string" ? part.text : ""
    )
    .join("")
    .trim();

  if (!answer) {
    throw new Error("GEMINI_EMPTY_RESPONSE");
  }

  return answer;
}

export async function POST(request: NextRequest) {
  // المدير له صلاحية مستقلة عن صلاحيات الطالب.
  const ownerAuthentication = await authenticateOwner(request);

  let isOwner = false;
  let uid = "";

  if (ownerAuthentication.success) {
    isOwner = true;
    uid = ownerAuthentication.data.uid;
  } else {
    const studentAuthentication = await authenticateStudent(request);

    if (!studentAuthentication.success) {
      return jsonError(
        studentAuthentication.error,
        studentAuthentication.status
      );
    }

    uid = studentAuthentication.data.uid;
  }

  const parsed = await readLimitedJson(request);

  if (!parsed.success) {
    if (parsed.reason === "TOO_LARGE") {
      return jsonError(
        "حجم الطلب أكبر من الحد المسموح.",
        413
      );
    }

    return jsonError(
      "بيانات الطلب غير صالحة.",
      400
    );
  }

  const body = parsed.data as ToolRequest;

  if (
    !body ||
    typeof body !== "object" ||
    typeof body.toolId !== "string" ||
    typeof body.prompt !== "string" ||
    !Array.isArray(body.images)
  ) {
    return jsonError(
      "يرجى إرسال بيانات الأداة بصورة صحيحة.",
      400
    );
  }

  if (!isToolId(body.toolId)) {
    return jsonError(
      "الأداة المطلوبة غير موجودة.",
      404
    );
  }

  const toolId = body.toolId;
  const prompt = body.prompt.trim();
  const images = body.images;

  if (prompt.length > MAX_PROMPT_LENGTH) {
    return jsonError(
      "النص أطول من الحد المسموح.",
      400
    );
  }

  if (images.length > MAX_IMAGES) {
    return jsonError(
      "يمكنك إرسال 3 صور كحد أقصى.",
      400
    );
  }

  if (!prompt && images.length === 0) {
    return jsonError(
      "اكتب السؤال أو أرفق صورة أولًا.",
      400
    );
  }

  if (!images.every(isValidImage)) {
    return jsonError(
      "إحدى الصور غير صالحة. استخدم JPG أو PNG أو WEBP.",
      400
    );
  }

  const totalImageBytes = images.reduce(
    (total: number, image: IncomingImage) =>
      total + getImageByteLength(image.data),
    0
  );

  if (totalImageBytes > MAX_TOTAL_IMAGE_BYTES) {
    return jsonError(
      "إجمالي حجم الصور أكبر من الحد المسموح.",
      400
    );
  }

  let settings;

  try {
    settings = await getToolSettings(toolId);
  } catch (error) {
    console.error("[ACADEON_TOOL_SETTINGS_ERROR]", {
      toolId,
      errorName: error instanceof Error ? error.name : "UnknownError",
      errorMessage: error instanceof Error
        ? error.message.slice(0, 500)
        : "Non-Error thrown",
    });

    return jsonError(
      "تعذر تحميل إعدادات الأداة.",
      503
    );
  }

  if (!settings || settings.enabled !== true) {
    return jsonError(
      "هذه الأداة غير متاحة حاليًا أو إعداداتها غير صالحة.",
      403
    );
  }

  if (
    settings.access !== "free" &&
    settings.access !== "paid"
  ) {
    return jsonError(
      "إعدادات الوصول للأداة غير صالحة. يرجى مراجعة المالك.",
      503
    );
  }

  if (settings.usageLimit === null) {
    return jsonError(
      "إعداد حد الاستخدام غير صالح. يرجى مراجعة المالك.",
      503
    );
  }

  // المدير يتجاوز الاشتراك والرصيد وحد الاستخدام اليومي.
  let consumeCredit = false;

  if (!isOwner && settings.access === "paid") {
    let eligible = false;

    try {
      eligible = await hasActiveSubscription(uid);
    } catch (error) {
      console.error("[ACADEON_SUBSCRIPTION_CHECK_ERROR]", {
        toolId,
        errorName: error instanceof Error ? error.name : "UnknownError",
        errorMessage: error instanceof Error
          ? error.message.slice(0, 500)
          : "Non-Error thrown",
      });

      return jsonError(
        "تعذر التحقق من اشتراكك حاليًا. حاول مرة أخرى لاحقًا.",
        503
      );
    }

    consumeCredit = !eligible;
  }

  const apiKey = process.env.GEMINI_API_KEY;

  if (!apiKey) {
    console.error("[ACADEON_GEMINI_KEY_MISSING]", {
      toolId,
      message: "GEMINI_API_KEY is not configured",
    });

    return jsonError(
      "خدمة الذكاء الاصطناعي غير مهيأة على الخادم.",
      503
    );
  }

  let reservationId: string | null = null;
  let usage: unknown = undefined;

  try {
    // المدير لا يحجز استخدامًا ولا يُخصم منه رصيد.
    if (!isOwner) {
      const reservation = await reserveToolUsage(
        uid,
        toolId,
        settings.usageLimit,
        consumeCredit
      );

      usage = reservation.usage;

      if (!reservation.success) {
        if (reservation.reason === "CREDITS_EXHAUSTED") {
          return jsonError(
            "رصيدك غير كافٍ لاستخدام هذه الأداة. اشترك أو استخدم كود تفعيل لإضافة رصيد.",
            403,
            reservation.usage
          );
        }

        return jsonError(
          "وصلت إلى الحد اليومي المسموح لهذه الأداة. حاول مرة أخرى غدًا.",
          429,
          reservation.usage
        );
      }

      reservationId = reservation.reservationId;
    }

    const answer = await generateWithGemini(
      apiKey,
      toolId,
      prompt,
      images
    );

    if (reservationId) {
      await commitToolUsage(uid, reservationId);
    }

    return NextResponse.json(
      {
        success: true,
        answer,
        ...(isOwner ? { owner: true } : {}),
        usage,
      },
      {
        status: 200,
        headers: {
          "Cache-Control": "no-store",
        },
      }
    );
  } catch (error) {
    // تسجيل الخطأ الحقيقي لتحديد سبب فشل الطلب.
    console.error("[ACADEON_AI_ROUTE_FAILURE]", {
      toolId,
      ownerRequest: isOwner,
      errorName: error instanceof Error
        ? error.name
        : "UnknownError",
      errorMessage: error instanceof Error
        ? error.message.slice(0, 500)
        : "Non-Error thrown",
      stack: error instanceof Error
        ? error.stack?.slice(0, 1500)
        : undefined,
    });

    if (reservationId) {
      try {
        await releaseToolUsage(uid, reservationId);
      } catch (releaseError) {
        console.error("[ACADEON_AI_RESERVATION_RELEASE_FAILURE]", {
          errorName: releaseError instanceof Error
            ? releaseError.name
            : "UnknownError",
          errorMessage: releaseError instanceof Error
            ? releaseError.message.slice(0, 300)
            : "Non-Error thrown",
        });
      }
    }

    const message =
      error instanceof Error ? error.message : "";

    if (message === "GEMINI_QUOTA_EXCEEDED") {
      return jsonError(
        "الحصة المجانية لخدمة الذكاء الاصطناعي غير متاحة حاليًا. لم يتم تحويل الطلب إلى خدمة مدفوعة.",
        429,
        usage
      );
    }

    if (message === "GEMINI_ACCESS_DENIED") {
      return jsonError(
        "حساب الخدمة غير مؤهل للوصول المجاني حاليًا. لم يتم تشغيل أي خدمة مدفوعة.",
        403,
        usage
      );
    }

    if (message === "GEMINI_TIMEOUT") {
      return jsonError(
        "استغرق تنفيذ الطلب وقتًا أطول من المسموح. حاول مرة أخرى.",
        504,
        usage
      );
    }

    if (message === "GEMINI_EMPTY_RESPONSE") {
      return jsonError(
        "لم تصل إجابة من خدمة الذكاء الاصطناعي. حاول مرة أخرى.",
        502,
        usage
      );
    }

    if (message === "GEMINI_REQUEST_FAILED") {
      return jsonError(
        "تعذر تنفيذ الطلب حاليًا. حاول مرة أخرى لاحقًا.",
        502,
        usage
      );
    }

    return jsonError(
      "حدث خطأ أثناء تنفيذ الطلب. حاول مرة أخرى.",
      500,
      usage
    );
  }
}
