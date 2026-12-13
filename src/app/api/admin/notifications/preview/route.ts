import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { authenticateOwner } from "@/lib/server-auth";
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
];

const STATUSES = ["pending", "active", "suspended"];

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
        { success: false, error: "بيانات المعاينة غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, error: "بيانات المعاينة غير صالحة." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    if (
      Object.keys(data).some(
        (key) => !["grade", "status"].includes(key)
      )
    ) {
      return NextResponse.json(
        { success: false, error: "حقول المعاينة غير صحيحة." },
        { status: 400 }
      );
    }

    const grade = data.grade;
    const status = data.status;

    if (
      !(
        grade === "all" ||
        (typeof grade === "string" && GRADES.includes(grade))
      ) ||
      !(
        status === "all" ||
        (typeof status === "string" && STATUSES.includes(status))
      )
    ) {
      return NextResponse.json(
        { success: false, error: "المرحلة أو الحالة غير صالحة." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    let query: FirebaseFirestore.Query = db
      .collection("users")
      .where("role", "==", "student");

    if (grade !== "all") {
      query = query.where("grade", "==", grade);
    }

    if (status !== "all") {
      query = query.where("status", "==", status);
    }

    const snapshot = await query.get();

    return NextResponse.json(
      {
        success: true,
        recipientCount: snapshot.size,
        target: { grade, status },
        canSend: snapshot.size > 0 && snapshot.size <= 5000,
        maximumRecipients: 5000,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Notification preview error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر حساب عدد المستلمين.",
      },
      { status: 500 }
    );
  }
}
