import { NextRequest, NextResponse } from "next/server";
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
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

function toIso(value: unknown): string | null {
  if (
    value &&
    typeof value === "object" &&
    "toDate" in value &&
    typeof value.toDate === "function"
  ) {
    return value.toDate().toISOString();
  }

  return null;
}

function isValidId(value: string) {
  return (
    typeof value === "string" &&
    value.length >= 10 &&
    value.length <= 150 &&
    /^[A-Za-z0-9_-]+$/.test(value)
  );
}

// جلب رسائل محادثة واحدة.
export async function GET(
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

  if (!isValidId(conversationId)) {
    return errorResponse("معرّف المحادثة غير صالح.", 400);
  }

  try {
    const uid = authentication.data.uid;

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

    const messagesSnapshot = await conversationRef
      .collection("messages")
      .orderBy("createdAt", "asc")
      .limit(200)
      .get();

    const messages = messagesSnapshot.docs.map((document) => {
      const data = document.data();

      return {
        id: document.id,
        role: data.role,
        content: data.content,
        createdAt: toIso(data.createdAt),
      };
    });

    return NextResponse.json(
      {
        success: true,
        conversation: {
          id: conversationSnapshot.id,
          title: conversationSnapshot.data()?.title || "محادثة جديدة",
          messageCount:
            conversationSnapshot.data()?.messageCount || 0,
        },
        messages,
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    return errorResponse(
      "تعذر تحميل المحادثة حاليًا.",
      503
    );
  }
}

// حذف محادثة الطالب ورسائلها.
export async function DELETE(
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

  if (!isValidId(conversationId)) {
    return errorResponse("معرّف المحادثة غير صالح.", 400);
  }

  try {
    const uid = authentication.data.uid;

    const db = getAdminDb();

    const conversationRef = db
      .collection("users")
      .doc(uid)
      .collection("aiConversations")
      .doc(conversationId);

    const snapshot = await conversationRef.get();

    if (!snapshot.exists) {
      return errorResponse("المحادثة غير موجودة.", 404);
    }

    const messagesRef = conversationRef.collection("messages");

    while (true) {
      const batchSnapshot = await messagesRef.limit(400).get();

      if (batchSnapshot.empty) {
        break;
      }

      const batch = db.batch();

      for (const document of batchSnapshot.docs) {
        batch.delete(document.ref);
      }

      await batch.commit();
    }

    await conversationRef.delete();

    return NextResponse.json({
      success: true,
      message: "تم حذف المحادثة.",
    });
  } catch {
    return errorResponse(
      "تعذر حذف المحادثة حاليًا.",
      503
    );
  }
}
