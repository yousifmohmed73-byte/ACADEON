import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const VALID_STATUSES = [
  "pending",
  "active",
  "suspended",
] as const;

type StudentStatus = (typeof VALID_STATUSES)[number];

function isValidStatus(value: unknown): value is StudentStatus {
  return (
    typeof value === "string" &&
    VALID_STATUSES.includes(value as StudentStatus)
  );
}

export async function PATCH(request: NextRequest) {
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
        { success: false, error: "بيانات الطلب غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, error: "بيانات الطلب غير صالحة." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    if (
      Object.keys(data).some(
        (key) => !["uid", "status"].includes(key)
      )
    ) {
      return NextResponse.json(
        { success: false, error: "توجد حقول غير مسموح بها." },
        { status: 400 }
      );
    }

    if (
      typeof data.uid !== "string" ||
      data.uid.length < 10 ||
      data.uid.length > 128 ||
      data.uid === auth.data.uid
    ) {
      return NextResponse.json(
        { success: false, error: "معرّف الطالب غير صالح." },
        { status: 400 }
      );
    }

    if (!isValidStatus(data.status)) {
      return NextResponse.json(
        { success: false, error: "حالة الحساب غير صالحة." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const studentRef = db.collection("users").doc(data.uid);

    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(studentRef);

      if (!snapshot.exists) {
        throw new Error("STUDENT_NOT_FOUND");
      }

      const student = snapshot.data();

      if (student?.role !== "student") {
        throw new Error("INVALID_STUDENT");
      }

      transaction.update(studentRef, {
        status: data.status,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: auth.data.uid,
      });
    });

    return NextResponse.json({
      success: true,
      message: "تم تحديث حالة الطالب بنجاح.",
      uid: data.uid,
      status: data.status,
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "";

    if (message === "STUDENT_NOT_FOUND") {
      return NextResponse.json(
        { success: false, error: "الطالب غير موجود." },
        { status: 404 }
      );
    }

    if (message === "INVALID_STUDENT") {
      return NextResponse.json(
        { success: false, error: "هذا الحساب ليس حساب طالب." },
        { status: 403 }
      );
    }

    console.error("Admin student status PATCH error:", error);

    return NextResponse.json(
      { success: false, error: "تعذر تحديث حالة الطالب." },
      { status: 500 }
    );
  }
}
