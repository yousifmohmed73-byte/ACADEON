import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { DEFAULT_TOOL_SETTINGS } from "@/lib/tool-settings";
import { hasActiveSubscription } from "@/lib/subscription-access";
import {
  reserveToolUsage,
  commitToolUsage,
  releaseToolUsage,
} from "@/lib/tool-usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GEMINI_MODEL = "gemini-3.1-flash-lite";
const MAX_MESSAGE_LENGTH = 12000;
const MAX_HISTORY = 20;

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

function errorResponse(error: string, status: number) {
  return NextResponse.json(
    { success: false, error },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

async function getAiTutorSettings() {
  const db = getAdminDb();

  const snapshot = await db
    .collection("platformSettings")
    .doc("toolCatalog")
    .get();

  if (!snapshot.exists) {
    return DEFAULT_TOOL_SETTINGS.find(
      (tool) => tool.id === "aiTutor"
    ) ?? null;
  }

  const tools = snapshot.data()?.tools;

  if (!Array.isArray(tools)) {
    return null;
  }

  const saved = tools.find(
    (item: unknown) =>
      typeof item === "object" &&
      item !== null &&
      "id" in item &&
      item.id === "aiTutor"
  );

  if (!saved || typeof saved !== "object") {
    return null;
  }

  const item = saved as Record<string, unknown>;

  if (
    typeof item.usageLimit !== "number" ||
    !Number.isInteger(item.usageLimit) ||
    item.usageLimit < 0 ||
    item.usageLimit > 100000
  ) {
    return null;
  }

  return {
    enabled: item.enabled === true,
    access: item.access === "paid" ? "paid" : "free",
    usageLimit: item.usageLimit,
  };
}

async function generateAnswer(
  apiKey: string,
  history: Array<{
    role: string;
    content: string;
  }>,
  message: string
): Promise<string> {
  const contents = [
    ...history.map((item) => ({
      role: item.role === "assistant" ? "model" : "user",
      parts: [{ text: item.content }],
    })),
    {
      role: "user",
      parts: [{ text: message }],
    },
  ];

  const response = await fetch(
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        system_instruction: {
          parts: [
            {
              text: `
أنت AI Tutor داخل منصة ACADEON التعليمية.

مهمتك مساعدة الطالب في التعلم والشرح التدريجي
بطريقة واضحة ومناسبة لمرحلته الدراسية.

- أجب باللغة التي يستخدمها الطالب.
- استخدم أمثلة بسيطة عند الحاجة.
- نظم الإجابة بعناوين ونقاط.
- إذا كان السؤال غير واضح، اطلب توضيحًا.
- لا تخترع معلومات أو مصادر.
- حافظ على سياق المحادثة السابقة.
- لا تدّعِ أنك نفذت عمليات خارج المحادثة.
              `.trim(),
            },
          ],
        },
        contents,
        generationConfig: {
          temperature: 0.4,
          maxOutputTokens: 2048,
        },
      }),
      cache: "no-store",
    }
  );

  if (response.status === 429) {
    throw new Error("GEMINI_QUOTA_EXCEEDED");
  }

  if (response.status === 403) {
    throw new Error("GEMINI_ACCESS_DENIED");
  }

  if (!response.ok) {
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

export async function POST(
  request: NextRequest,
  context: RouteContext
) {
  const authentication = await authenticateStudent(request);

  if (!authentication.success) {
    return errorResponse(
      authentication.error,
      authentication.status
    );
  }

  const uid = authentication.data.uid;
  const { conversationId } = await context.params;

  if (!/^[A-Za-z0-9_-]{10,150}$/.test(conversationId)) {
    return errorResponse("معرّف المحادثة غير صالح.", 400);
  }

  const contentLength = Number(
    request.headers.get("content-length") || 0
  );

  if (contentLength > 100000) {
    return errorResponse("حجم الطلب أكبر من المسموح.", 413);
  }

  let body: { message?: unknown };

  try {
    body = await request.json();
  } catch {
    return errorResponse("بيانات الطلب غير صالحة.", 400);
  }

  const message =
    typeof body?.message === "string"
      ? body.message.trim()
      : "";

  if (!message || message.length > MAX_MESSAGE_LENGTH) {
    return errorResponse(
      "اكتب رسالة صحيحة لا تتجاوز 12000 حرف.",
      400
    );
  }

  let reservationId: string | null = null;

  try {
    const db = getAdminDb();

    const conversationRef = db
      .collection("users")
      .doc(uid)
      .collection("aiConversations")
      .doc(conversationId);

    const conversationSnapshot = await conversationRef.get();

    if (!conversationSnapshot.exists) {
      return errorResponse("المحادثة غير موجودة.", 404);
    }

    const currentCount =
      conversationSnapshot.data()?.messageCount ?? 0;

    if (
      !Number.isInteger(currentCount) ||
      currentCount < 0 ||
      currentCount > 398
    ) {
      return errorResponse(
        "وصلت المحادثة إلى الحد الأقصى للرسائل.",
        409
      );
    }

    let settings;

    try {
      settings = await getAiTutorSettings();
    } catch {
      return errorResponse(
        "تعذر تحميل إعدادات AI Tutor.",
        503
      );
    }

    if (!settings || settings.enabled !== true) {
      return errorResponse(
        "AI Tutor غير متاح حاليًا.",
        403
      );
    }

    if (settings.access === "paid") {
      let eligible = false;

      try {
        eligible = await hasActiveSubscription(uid);
      } catch {
        return errorResponse(
          "تعذر التحقق من اشتراكك حاليًا.",
          503
        );
      }

      if (!eligible) {
        return errorResponse(
          "تحتاج إلى اشتراك ساري لاستخدام هذه الأداة.",
          403
        );
      }
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      return errorResponse(
        "خدمة الذكاء الاصطناعي غير مهيأة.",
        503
      );
    }

    const reservation = await reserveToolUsage(
      uid,
      "aiTutor",
      settings.usageLimit
    );

    if (!reservation.success) {
      return NextResponse.json(
        {
          success: false,
          error: "وصلت إلى حد الاستخدام اليومي المسموح.",
          usage: reservation.usage,
        },
        {
          status: 429,
          headers: { "Cache-Control": "no-store" },
        }
      );
    }

    reservationId = reservation.reservationId;

    const messagesSnapshot = await conversationRef
      .collection("messages")
      .orderBy("createdAt", "desc")
      .limit(MAX_HISTORY)
      .get();

    const history = messagesSnapshot.docs
      .map((document) => {
        const data = document.data();

        return {
          role: data.role,
          content: data.content,
        };
      })
      .filter(
        (item) =>
          (item.role === "user" || item.role === "assistant") &&
          typeof item.content === "string"
      )
      .reverse();

    const answer = await generateAnswer(
      apiKey,
      history,
      message
    );

    const userMessageRef = conversationRef
      .collection("messages")
      .doc();

    const assistantMessageRef = conversationRef
      .collection("messages")
      .doc();

    await db.runTransaction(async (transaction) => {
      const latestSnapshot =
        await transaction.get(conversationRef);

      if (!latestSnapshot.exists) {
        throw new Error("CONVERSATION_NOT_FOUND");
      }

      const latestCount =
        latestSnapshot.data()?.messageCount ?? 0;

      if (
        !Number.isInteger(latestCount) ||
        latestCount < 0 ||
        latestCount > 398
      ) {
        throw new Error("MESSAGE_LIMIT");
      }

      const currentTitle =
        latestSnapshot.data()?.title || "محادثة جديدة";

      const nextTitle =
        latestCount === 0
          ? message.slice(0, 80)
          : currentTitle;

      transaction.create(userMessageRef, {
        role: "user",
        content: message,
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.create(assistantMessageRef, {
        role: "assistant",
        content: answer,
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.update(conversationRef, {
        title: nextTitle,
        messageCount: latestCount + 2,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    await commitToolUsage(uid, reservationId);
    reservationId = null;

    return NextResponse.json(
      {
        success: true,
        answer,
        usage: reservation.usage,
        messages: {
          userId: userMessageRef.id,
          assistantId: assistantMessageRef.id,
        },
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    if (reservationId) {
      try {
        await releaseToolUsage(uid, reservationId);
      } catch {
        // لا نعرض تفاصيل الخادم للطالب.
      }
    }

    const message =
      error instanceof Error ? error.message : "";

    if (message === "GEMINI_QUOTA_EXCEEDED") {
      return errorResponse(
        "الحصة المجانية للذكاء الاصطناعي غير متاحة حاليًا. لم يتم استخدام خدمة مدفوعة.",
        429
      );
    }

    if (message === "GEMINI_ACCESS_DENIED") {
      return errorResponse(
        "الحساب غير مؤهل للوصول المجاني حاليًا. لم يتم تشغيل خدمة مدفوعة.",
        403
      );
    }

    if (message === "GEMINI_EMPTY_RESPONSE") {
      return errorResponse(
        "لم تصل إجابة من الذكاء الاصطناعي.",
        502
      );
    }

    if (message === "GEMINI_REQUEST_FAILED") {
      return errorResponse(
        "تعذر تنفيذ الطلب حاليًا.",
        502
      );
    }

    if (message === "CONVERSATION_NOT_FOUND") {
      return errorResponse("المحادثة غير موجودة.", 404);
    }

    if (message === "MESSAGE_LIMIT") {
      return errorResponse(
        "وصلت المحادثة إلى الحد الأقصى للرسائل.",
        409
      );
    }

    return errorResponse(
      "حدث خطأ أثناء معالجة الرسالة.",
      500
    );
  }
}
