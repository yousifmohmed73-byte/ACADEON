
import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    conversationId: string;
  }>;
};

function errorResponse(error: string, status: number) {
  return NextResponse.json(
    { success: false, error },
    { status, headers: { "Cache-Control": "no-store" } }
  );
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

  const { conversationId } = await context.params;

  if (!/^[A-Za-z0-9_-]{10,150}$/.test(conversationId)) {
    return errorResponse("معرّف المحادثة غير صالح.", 400);
  }

  let body: {
    role?: unknown;
    content?: unknown;
  };

  try {
    body = await request.json();
  } catch {
    return errorResponse("بيانات الرسالة غير صالحة.", 400);
  }

  // الطالب يستطيع إضافة رسائله فقط.
  // رسائل المساعد ينشئها الخادم بعد استجابة Gemini.
  if (body?.role !== "user") {
    return errorResponse(
      "غير مسموح بإضافة رسالة بهذا النوع.",
      403
    );
  }

  const content =
    typeof body?.content === "string"
      ? body.content.trim()
      : "";

  if (!content || content.length > 20000) {
    return errorResponse(
      "الرسالة مطلوبة ويجب ألا تتجاوز 20000 حرف.",
      400
    );
  }

  try {
    const uid = authentication.data.uid;
    const db = getAdminDb();

    const conversationRef = db
      .collection("users")
      .doc(uid)
      .collection("aiConversations")
      .doc(conversationId);

    const messageRef = conversationRef
      .collection("messages")
      .doc();

    const result = await db.runTransaction(async (transaction) => {
      const conversationSnapshot =
        await transaction.get(conversationRef);

      if (!conversationSnapshot.exists) {
        return null;
      }

      const conversation = conversationSnapshot.data();

      const currentCount =
        typeof conversation?.messageCount === "number"
          ? conversation.messageCount
          : 0;

      if (
        !Number.isInteger(currentCount) ||
        currentCount < 0 ||
        currentCount >= 400
      ) {
        throw new Error("MESSAGE_LIMIT");
      }

      const currentTitle =
        typeof conversation?.title === "string"
          ? conversation.title
          : "محادثة جديدة";

      const nextTitle =
        currentCount === 0
          ? content.slice(0, 80)
          : currentTitle;

      transaction.create(messageRef, {
        role: "user",
        content,
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.update(conversationRef, {
        title: nextTitle,
        messageCount: currentCount + 1,
        updatedAt: FieldValue.serverTimestamp(),
      });

      return {
        id: messageRef.id,
        title: nextTitle,
        messageCount: currentCount + 1,
      };
    });

    if (!result) {
      return errorResponse("المحادثة غير موجودة.", 404);
    }

    return NextResponse.json(
      {
        success: true,
        message: result,
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch (error) {
    if (
      error instanceof Error &&
      error.message === "MESSAGE_LIMIT"
    ) {
      return errorResponse(
        "وصلت المحادثة إلى الحد الأقصى للرسائل.",
        409
      );
    }

    return errorResponse(
      "تعذر حفظ الرسالة حاليًا.",
      503
    );
  }
}
