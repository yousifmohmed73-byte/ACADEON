import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{ resourceId: string }>;
};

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
];

const CONTENT_TYPES = ["text", "image", "video"];
const STATUSES = ["draft", "published"];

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

export async function PATCH(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const { resourceId } = await context.params;

    if (
      !resourceId ||
      resourceId.length > 150 ||
      resourceId.includes("/")
    ) {
      return NextResponse.json(
        { success: false, error: "معرّف المحتوى غير صالح." },
        { status: 400 }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { success: false, error: "بيانات التعديل غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, error: "بيانات التعديل غير صالحة." },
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
      Object.keys(data).length === 0 ||
      Object.keys(data).some(
        (key) => !allowedKeys.includes(key)
      )
    ) {
      return NextResponse.json(
        { success: false, error: "حقول التعديل غير صالحة." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const resourceRef = db
      .collection("libraryResources")
      .doc(resourceId);

    const existing = await resourceRef.get();

    if (!existing.exists) {
      return NextResponse.json(
        { success: false, error: "المحتوى غير موجود." },
        { status: 404 }
      );
    }

    const current = existing.data() ?? {};

    const title = data.title ?? current.title;
    const description = data.description ?? current.description;
    const grade = data.grade ?? current.grade;
    const category = data.category ?? current.category;
    const contentType = data.contentType ?? current.contentType;
    const content = data.content ?? current.content ?? "";
    const mediaUrl = data.mediaUrl ?? current.mediaUrl ?? "";
    const status = data.status ?? current.status;

    if (
      typeof title !== "string" ||
      title.trim().length < 2 ||
      title.trim().length > 150
    ) {
      return NextResponse.json(
        { success: false, error: "عنوان المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof description !== "string" ||
      description.trim().length > 500
    ) {
      return NextResponse.json(
        { success: false, error: "وصف المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof grade !== "string" ||
      !GRADES.includes(grade)
    ) {
      return NextResponse.json(
        { success: false, error: "الصف الدراسي غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof category !== "string" ||
      category.trim().length < 2 ||
      category.trim().length > 60
    ) {
      return NextResponse.json(
        { success: false, error: "تصنيف المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof contentType !== "string" ||
      !CONTENT_TYPES.includes(contentType)
    ) {
      return NextResponse.json(
        { success: false, error: "نوع المحتوى غير صالح." },
        { status: 400 }
      );
    }

    if (
      typeof status !== "string" ||
      !STATUSES.includes(status)
    ) {
      return NextResponse.json(
        { success: false, error: "حالة النشر غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof content !== "string" ||
      content.length > 20000
    ) {
      return NextResponse.json(
        { success: false, error: "المحتوى النصي طويل جدًا." },
        { status: 400 }
      );
    }

    if (contentType === "text" && !content.trim()) {
      return NextResponse.json(
        { success: false, error: "اكتب المحتوى النصي أولًا." },
        { status: 400 }
      );
    }

    if (
      contentType !== "text" &&
      !isValidHttpsUrl(mediaUrl)
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "رابط الصورة أو الفيديو يجب أن يكون HTTPS صالحًا.",
        },
        { status: 400 }
      );
    }

    await resourceRef.update({
      title: title.trim(),
      description: description.trim(),
      grade,
      category: category.trim(),
      contentType,
      content: contentType === "text" ? content.trim() : "",
      mediaUrl: contentType === "text" ? "" : mediaUrl,
      status,
      updatedAt: FieldValue.serverTimestamp(),
      updatedBy: auth.data.uid,
    });

    return NextResponse.json({
      success: true,
      message: "تم تحديث محتوى المكتبة.",
    });
  } catch (error) {
    console.error("Admin library PATCH error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر تعديل محتوى المكتبة.",
      },
      { status: 500 }
    );
  }
}

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    const { resourceId } = await context.params;

    if (
      !resourceId ||
      resourceId.length > 150 ||
      resourceId.includes("/")
    ) {
      return NextResponse.json(
        { success: false, error: "معرّف المحتوى غير صالح." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const resourceRef = db
      .collection("libraryResources")
      .doc(resourceId);

    const existing = await resourceRef.get();

    if (!existing.exists) {
      return NextResponse.json(
        { success: false, error: "المحتوى غير موجود." },
        { status: 404 }
      );
    }

    await resourceRef.delete();

    return NextResponse.json({
      success: true,
      message: "تم حذف محتوى المكتبة.",
    });
  } catch (error) {
    console.error("Admin library DELETE error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر حذف محتوى المكتبة.",
      },
      { status: 500 }
    );
  }
}
