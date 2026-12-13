import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GRADES = [
  "all",
  "primary-1",
  "primary-2",
  "primary-3",
  "primary-4",
  "primary-5",
  "primary-6",
  "preparatory-1",
  "preparatory-2",
  "preparatory-3",
  "secondary-1",
  "secondary-2",
  "secondary-3",
] as const;

const CONTENT_TYPES = ["text", "image", "video"] as const;
const STATUSES = ["draft", "published"] as const;

function isValidHttpsUrl(value: unknown): value is string {
  if (typeof value !== "string" || value.length > 2048) {
    return false;
  }

  try {
    return new URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const db = getAdminDb();

    const snapshot = await db
      .collection("libraryResources")
      .orderBy("updatedAt", "desc")
      .limit(100)
      .get();

    const resources = snapshot.docs.map((item) => {
      const data = item.data();

      return {
        id: item.id,
        title: data.title,
        description: data.description,
        grade: data.grade,
        category: data.category,
        contentType: data.contentType,
        content: data.content ?? "",
        mediaUrl: data.mediaUrl ?? "",
        status: data.status,
        createdAt:
          data.createdAt?.toDate?.()?.toISOString?.() ?? null,
        updatedAt:
          data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
      };
    });

    return NextResponse.json(
      { success: true, resources },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Admin library GET error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر تحميل محتوى المكتبة.",
      },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "بيانات المحتوى غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, error: "بيانات المحتوى غير صالحة." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    const allowedKeys = [
      "title",
      "description",
      "grade",
      "category",
      "contentType",
      "content",
      "mediaUrl",
      "status",
    ];

    if (
      Object.keys(data).some(
        (key) => !allowedKeys.includes(key)
      )
    ) {
      return NextResponse.json(
        { success: false, error: "توجد حقول غير مسموح بها." },
        { status: 400 }
      );
    }

    if (
      typeof data.title !== "string" ||
      data.title.trim().length < 2 ||
      data.title.trim().length > 150
    ) {
      return NextResponse.json(
        { success: false, error: "عنوان المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof data.description !== "string" ||
      data.description.trim().length > 500
    ) {
      return NextResponse.json(
        { success: false, error: "وصف المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof data.grade !== "string" ||
      !GRADES.includes(data.grade as (typeof GRADES)[number])
    ) {
      return NextResponse.json(
        { success: false, error: "الصف الدراسي غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof data.category !== "string" ||
      data.category.trim().length < 2 ||
      data.category.trim().length > 60
    ) {
      return NextResponse.json(
        { success: false, error: "تصنيف المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof data.contentType !== "string" ||
      !CONTENT_TYPES.includes(
        data.contentType as (typeof CONTENT_TYPES)[number]
      )
    ) {
      return NextResponse.json(
        { success: false, error: "نوع المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof data.status !== "string" ||
      !STATUSES.includes(data.status as (typeof STATUSES)[number])
    ) {
      return NextResponse.json(
        { success: false, error: "حالة النشر غير صالحة." },
        { status: 400 }
      );
    }

    const content =
      typeof data.content === "string" ? data.content.trim() : "";

    const mediaUrl =
      typeof data.mediaUrl === "string"
        ? data.mediaUrl.trim()
        : "";

    if (content.length > 20000) {
      return NextResponse.json(
        { success: false, error: "المحتوى النصي طويل جدًا." },
        { status: 400 }
      );
    }

    if (data.contentType === "text" && !content) {
      return NextResponse.json(
        { success: false, error: "اكتب المحتوى النصي أولًا." },
        { status: 400 }
      );
    }

    if (
      data.contentType === "image" &&
      !isValidHttpsUrl(mediaUrl)
    ) {
      return NextResponse.json(
        { success: false, error: "رابط الصورة يجب أن يكون HTTPS صالحًا." },
        { status: 400 }
      );
    }

    if (
      data.contentType === "video" &&
      !isValidHttpsUrl(mediaUrl)
    ) {
      return NextResponse.json(
        { success: false, error: "رابط الفيديو يجب أن يكون HTTPS صالحًا." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    const resourceRef = await db
      .collection("libraryResources")
      .add({
        title: data.title.trim(),
        description: data.description.trim(),
        grade: data.grade,
        category: data.category.trim(),
        contentType: data.contentType,
        content: data.contentType === "text" ? content : "",
        mediaUrl:
          data.contentType === "text" ? "" : mediaUrl,
        status: data.status,
        createdBy: auth.data.uid,
        createdAt: FieldValue.serverTimestamp(),
        updatedAt: FieldValue.serverTimestamp(),
      });

    return NextResponse.json(
      {
        success: true,
        resourceId: resourceRef.id,
        message: "تم إنشاء محتوى المكتبة بنجاح.",
      },
      { status: 201 }
    );
  } catch (error) {
    console.error("Admin library POST error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر إنشاء محتوى المكتبة.",
      },
      { status: 500 }
    );
  }
}
