import { NextRequest, NextResponse } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

// جلب محادثات الطالب فقط.
export async function GET(request: NextRequest) {
  const authentication = await authenticateStudent(request);

  if (!authentication.success) {
    return errorResponse(
      authentication.error,
      authentication.status
    );
  }

  try {
    const uid = authentication.data.uid;

    const snapshot = await getAdminDb()
      .collection("users")
      .doc(uid)
      .collection("aiConversations")
      .orderBy("updatedAt", "desc")
      .limit(50)
      .get();

    const conversations = snapshot.docs.map((document) => {
      const data = document.data();

      return {
        id: document.id,
        title:
          typeof data.title === "string"
            ? data.title
            : "محادثة جديدة",
        messageCount:
          typeof data.messageCount === "number"
            ? data.messageCount
            : 0,
        createdAt: toIso(data.createdAt),
        updatedAt: toIso(data.updatedAt),
      };
    });

    return NextResponse.json(
      {
        success: true,
        conversations,
      },
      {
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    return errorResponse(
      "تعذر تحميل سجل المحادثات حاليًا.",
      503
    );
  }
}

// إنشاء محادثة جديدة.
export async function POST(request: NextRequest) {
  const authentication = await authenticateStudent(request);

  if (!authentication.success) {
    return errorResponse(
      authentication.error,
      authentication.status
    );
  }

  let body: { title?: unknown };

  try {
    body = await request.json();
  } catch {
    return errorResponse("بيانات الطلب غير صالحة.", 400);
  }

  const title =
    typeof body?.title === "string"
      ? body.title.trim()
      : "محادثة جديدة";

  if (title.length < 1 || title.length > 100) {
    return errorResponse(
      "عنوان المحادثة يجب أن يكون من حرف إلى 100 حرف.",
      400
    );
  }

  try {
    const uid = authentication.data.uid;

    const reference = await getAdminDb()
      .collection("users")
      .doc(uid)
      .collection("aiConversations")
      .add({
        title,
        messageCount: 0,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

    return NextResponse.json(
      {
        success: true,
        conversation: {
          id: reference.id,
          title,
          messageCount: 0,
        },
      },
      {
        status: 201,
        headers: { "Cache-Control": "no-store" },
      }
    );
  } catch {
    return errorResponse(
      "تعذر إنشاء المحادثة حاليًا.",
      503
    );
  }
}
