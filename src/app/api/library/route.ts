
import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const GRADES = [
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

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateStudent(request);

    if (!auth.success) {
      return NextResponse.json(
        { success: false, error: auth.error },
        { status: auth.status }
      );
    }

    // الصف الدراسي موجود داخل profile في نتيجة التحقق.
    const grade = auth.data.profile.grade;

    if (
      typeof grade !== "string" ||
      !GRADES.includes(grade as (typeof GRADES)[number])
    ) {
      return NextResponse.json(
        {
          success: false,
          error: "يجب تحديد صفك الدراسي قبل تصفح المكتبة.",
        },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    const snapshot = await db
      .collection("libraryResources")
      .where("status", "==", "published")
      .where("grade", "in", ["all", grade])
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
        updatedAt:
          data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
      };
    });

    resources.sort((a, b) => {
      const first = a.updatedAt
        ? new Date(a.updatedAt).getTime()
        : 0;

      const second = b.updatedAt
        ? new Date(b.updatedAt).getTime()
        : 0;

      return second - first;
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
    console.error("Student library GET error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر تحميل المكتبة التعليمية.",
      },
      { status: 500 }
    );
  }
}
