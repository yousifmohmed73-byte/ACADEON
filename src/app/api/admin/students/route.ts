import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_GRADES = [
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

const VALID_STATUSES = [
  "pending",
  "active",
  "suspended",
] as const;

function isValidGrade(value: unknown): boolean {
  return (
    typeof value === "string" &&
    VALID_GRADES.includes(
      value as (typeof VALID_GRADES)[number]
    )
  );
}

function isValidStatus(value: unknown): boolean {
  return (
    typeof value === "string" &&
    VALID_STATUSES.includes(
      value as (typeof VALID_STATUSES)[number]
    )
  );
}

function serializeStudent(
  uid: string,
  data: FirebaseFirestore.DocumentData
) {
  return {
    uid,
    name: typeof data.name === "string" ? data.name : "",
    email: typeof data.email === "string" ? data.email : "",
    grade: typeof data.grade === "string" ? data.grade : "",
    role: data.role,
    status: data.status,
    createdAt:
      data.createdAt?.toDate?.()?.toISOString?.() ?? null,
    updatedAt:
      data.updatedAt?.toDate?.()?.toISOString?.() ?? null,
  };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const db = getAdminDb();

    const snapshot = await db
      .collection("users")
      .where("role", "==", "student")
      .limit(200)
      .get();

    const students = snapshot.docs
      .map((item) =>
        serializeStudent(item.id, item.data())
      )
      .sort((a, b) =>
        a.name.localeCompare(b.name, "ar")
      );

    return NextResponse.json(
      {
        success: true,
        students,
        count: students.length,
        hasMore: snapshot.size === 200,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Admin students GET error:", error);

    return NextResponse.json(
      { error: "تعذر تحميل قائمة الطلاب حاليًا." },
      { status: 500 }
    );
  }
}

export async function PATCH(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "بيانات التعديل غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { error: "بيانات التعديل غير صالحة." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    if (
      typeof data.uid !== "string" ||
      data.uid.length < 10 ||
      data.uid.length > 128 ||
      data.uid === auth.data.uid
    ) {
      return NextResponse.json(
        { error: "معرّف الطالب غير صالح." },
        { status: 400 }
      );
    }

    const allowedKeys = ["uid", "name", "grade", "status"];

    if (
      Object.keys(data).some(
        (key) => !allowedKeys.includes(key)
      )
    ) {
      return NextResponse.json(
        { error: "توجد حقول غير مسموح بتعديلها." },
        { status: 400 }
      );
    }

    const updates: Record<string, unknown> = {};

    if ("name" in data) {
      if (
        typeof data.name !== "string" ||
        data.name.trim().length < 2 ||
        data.name.trim().length > 100
      ) {
        return NextResponse.json(
          { error: "الاسم يجب أن يكون بين حرفين و100 حرف." },
          { status: 400 }
        );
      }

      updates.name = data.name.trim();
    }

    if ("grade" in data) {
      if (!isValidGrade(data.grade)) {
        return NextResponse.json(
          { error: "المرحلة أو الصف الدراسي غير صالح." },
          { status: 400 }
        );
      }

      updates.grade = data.grade;
    }

    if ("status" in data) {
      if (!isValidStatus(data.status)) {
        return NextResponse.json(
          { error: "حالة الحساب غير صالحة." },
          { status: 400 }
        );
      }

      updates.status = data.status;
    }

    if (Object.keys(updates).length === 0) {
      return NextResponse.json(
        { error: "لم يتم تحديد أي بيانات للتعديل." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const studentRef = db
      .collection("users")
      .doc(data.uid);

    const result = await db.runTransaction(
      async (transaction) => {
        const snapshot = await transaction.get(studentRef);

        if (!snapshot.exists) {
          throw new Error("STUDENT_NOT_FOUND");
        }

        const student = snapshot.data();

        if (student?.role !== "student") {
          throw new Error("INVALID_STUDENT");
        }

        transaction.update(studentRef, {
          ...updates,
          updatedAt: FieldValue.serverTimestamp(),
          updatedBy: auth.data.uid,
        });

        return {
          uid: snapshot.id,
          ...student,
          ...updates,
        };
      }
    );

    return NextResponse.json({
      success: true,
      message: "تم تحديث بيانات الطالب بنجاح.",
      student: serializeStudent(
        result.uid,
        result
      ),
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "";

    if (message === "STUDENT_NOT_FOUND") {
      return NextResponse.json(
        { error: "الطالب غير موجود." },
        { status: 404 }
      );
    }

    if (message === "INVALID_STUDENT") {
      return NextResponse.json(
        { error: "هذا الحساب ليس حساب طالب." },
        { status: 403 }
      );
    }

    console.error("Admin students PATCH error:", error);

    return NextResponse.json(
      { error: "تعذر تحديث بيانات الطالب." },
      { status: 500 }
    );
  }
}
