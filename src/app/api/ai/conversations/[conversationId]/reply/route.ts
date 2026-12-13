
import { randomUUID } from "node:crypto";
import { NextRequest, NextResponse } from "next/server";
import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import { DEFAULT_TOOL_SETTINGS } from "@/lib/tool-settings";
import { hasActiveSubscription } from "@/lib/subscription-access";
import {
  reserveToolUsage,
  releaseToolUsage,
} from "@/lib/tool-usage";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GEMINI_MODEL = "gemini-3.1-flash-lite";
const MAX_MESSAGE_LENGTH = 12000;
const MAX_HISTORY = 20;
const REPLY_LOCK_MS = 5 * 60 * 1000;

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

type AiTutorSettings = {
  enabled: boolean;
  access: "free" | "paid";
  usageLimit: number;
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

async function getAiTutorSettings(): Promise<AiTutorSettings | null> {
  const snapshot = await getAdminDb()
    .collection("platformSettings")
    .doc("toolCatalog")
    .get();

  if (!snapshot.exists) {
    const defaults = DEFAULT_TOOL_SETTINGS.find(
      (tool) => tool.id === "aiTutor"
    );

    if (!defaults) return null;

    return {
      enabled: defaults.enabled,
      access: defaults.access,
      usageLimit: defaults.usageLimit,
    };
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
    typeof item.enabled !== "boolean" ||
    (item.access !== "free" && item.access !== "paid") ||
    typeof item.usageLimit !== "number" ||
    !Number.isSafeInteger(item.usageLimit) ||
    item.usageLimit < 1 ||
    item.usageLimit > 100000
  ) {
    return null;
  }

  return {
    enabled: item.enabled,
    access: item.access,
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
    `https://generativelanguage.googleapis.com/v1beta/models/${GEMINI_MODEL}:generateContent`,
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
      signal: AbortSignal.timeout(90000),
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

async function releaseConversationLock(
  conversationRef: FirebaseFirestore.DocumentReference,
  lockId: string
) {
  const db = getAdminDb();

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(conversationRef);

    if (!snapshot.exists) {
      return;
    }

    if (snapshot.data()?.replyLockId !== lockId) {
      return;
    }

    transaction.update(conversationRef, {
      replyLockId: FieldValue.delete(),
      replyLockExpiresAt: FieldValue.delete(),
    });
  });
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

  if (
    Number.isFinite(contentLength) &&
    contentLength > 100000
  ) {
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

  const db = getAdminDb();

  const conversationRef = db
    .collection("users")
    .doc(uid)
    .collection("aiConversations")
    .doc(conversationId);

  const lockId = randomUUID();

  let lockAcquired = false;
  let reservationId: string | null = null;

  try {
    // قفل المحادثة لمنع تداخل طلبين في الوقت نفسه.
    const lockResult = await db.runTransaction(
      async (transaction) => {
        const snapshot = await transaction.get(conversationRef);

        if (!snapshot.exists) {
          throw new Error("CONVERSATION_NOT_FOUND");
        }

        const data = snapshot.data() || {};
        const currentCount = data.messageCount ?? 0;

        if (
          !Number.isInteger(currentCount) ||
          currentCount < 0 ||
          currentCount > 398
        ) {
          throw new Error("MESSAGE_LIMIT");
        }

        const existingLockId = data.replyLockId;
        const existingExpiry = data.replyLockExpiresAt;

        if (
          typeof existingLockId === "string" &&
          existingExpiry instanceof Timestamp &&
          existingExpiry.toMillis() > Date.now()
        ) {
          throw new Error("CONVERSATION_BUSY");
        }

        transaction.update(conversationRef, {
          replyLockId: lockId,
          replyLockExpiresAt: Timestamp.fromMillis(
            Date.now() + REPLY_LOCK_MS
          ),
        });

        return true;
      }
    );

    lockAcquired = lockResult;

    const settings = await getAiTutorSettings();

    if (!settings) {
      throw new Error("AI_TUTOR_SETTINGS_INVALID");
    }

    if (!settings.enabled) {
      throw new Error("AI_TUTOR_DISABLED");
    }

    let consumeCredit = false;

    if (settings.access === "paid") {
      const eligible = await hasActiveSubscription(uid);

      // إذا لم يوجد اشتراك، يُستخدم رصيد الطالب.
      consumeCredit = !eligible;
    }

    const apiKey = process.env.GEMINI_API_KEY;

    if (!apiKey) {
      throw new Error("GEMINI_NOT_CONFIGURED");
    }

    const reservation = await reserveToolUsage(
      uid,
      "aiTutor",
      settings.usageLimit,
      consumeCredit
    );

    if (!reservation.success) {
      if (reservation.reason === "CREDITS_EXHAUSTED") {
        throw new Error("CREDITS_EXHAUSTED");
      }

      throw new Error("DAILY_LIMIT_REACHED");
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
          (item.role === "user" ||
            item.role === "assistant") &&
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

    const reservationRef = db
      .collection("users")
      .doc(uid)
      .collection("toolUsageReservations")
      .doc(reservationId);

    // حفظ الرسائل وتأكيد الاستخدام وإزالة القفل
    // داخل معاملة واحدة.
    await db.runTransaction(async (transaction) => {
      const latestSnapshot =
        await transaction.get(conversationRef);

      const reservationSnapshot =
        await transaction.get(reservationRef);

      if (!latestSnapshot.exists) {
        throw new Error("CONVERSATION_NOT_FOUND");
      }

      if (
        latestSnapshot.data()?.replyLockId !== lockId
      ) {
        throw new Error("CONVERSATION_LOCK_LOST");
      }

      if (!reservationSnapshot.exists) {
        throw new Error("RESERVATION_NOT_FOUND");
      }

      const reservationData = reservationSnapshot.data();

      if (reservationData?.status !== "pending") {
        throw new Error("RESERVATION_NOT_PENDING");
      }

      const expiresAt = reservationData.expiresAt;

      if (
        !(expiresAt instanceof Timestamp) ||
        expiresAt.toMillis() <= Date.now()
      ) {
        throw new Error("RESERVATION_EXPIRED");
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
        replyLockId: FieldValue.delete(),
        replyLockExpiresAt: FieldValue.delete(),
      });

      transaction.update(reservationRef, {
        status: "committed",
        committedAt: FieldValue.serverTimestamp(),
      });
    });

    // المعاملة السابقة أكدت الحجز بالفعل.
    reservationId = null;
    lockAcquired = false;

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

    if (lockAcquired) {
      try {
        await releaseConversationLock(
          conversationRef,
          lockId
        );
      } catch {
        // ينتهي القفل تلقائيًا بعد انتهاء مدته.
      }
    }

    const message =
      error instanceof Error ? error.message : "";

    if (message === "CONVERSATION_NOT_FOUND") {
      return errorResponse("المحادثة غير موجودة.", 404);
    }

    if (message === "CONVERSATION_BUSY") {
      return errorResponse(
        "يوجد طلب آخر قيد المعالجة في هذه المحادثة. انتظر قليلًا ثم حاول مرة أخرى.",
        409
      );
    }

    if (message === "MESSAGE_LIMIT") {
      return errorResponse(
        "وصلت المحادثة إلى الحد الأقصى للرسائل.",
        409
      );
    }

    if (message === "AI_TUTOR_SETTINGS_INVALID") {
      return errorResponse(
        "إعدادات AI Tutor غير صحيحة. راجع لوحة تحكم الأدوات.",
        503
      );
    }

    if (message === "AI_TUTOR_DISABLED") {
      return errorResponse(
        "AI Tutor غير متاح حاليًا.",
        403
      );
    }

    if (message === "CREDITS_EXHAUSTED") {
      return errorResponse(
        "رصيدك غير كافٍ لاستخدام هذه الأداة. يمكنك طلب تجديد الاشتراك أو إضافة رصيد.",
        402
      );
    }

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

    if (message === "DAILY_LIMIT_REACHED") {
      return errorResponse(
        "وصلت إلى حد الاستخدام اليومي المسموح.",
        429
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

    if (message === "GEMINI_NOT_CONFIGURED") {
      return errorResponse(
        "خدمة الذكاء الاصطناعي غير مهيأة.",
        503
      );
    }

    if (message === "CONVERSATION_LOCK_LOST") {
      return errorResponse(
        "انتهت صلاحية جلسة المحادثة. أعد المحاولة.",
        409
      );
    }

    return errorResponse(
      "حدث خطأ أثناء معالجة الرسالة. حاول مرة أخرى.",
      500
    );
  }
}
