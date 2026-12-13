import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import type { Query } from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  isValidNotificationTarget,
} from "@/lib/admin-notification-targets";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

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

    if (!isValidNotificationTarget(body)) {
      return NextResponse.json(
        { success: false, error: "المرحلة أو الحالة غير صالحة." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    let query: Query = db
      .collection("users")
      .where("role", "==", "student");

    if (body.grade !== "all") {
      query = query.where("grade", "==", body.grade);
    }

    if (body.status !== "all") {
      query = query.where("status", "==", body.status);
    }

    const snapshot = await query.count().get();
    const recipientCount = snapshot.data().count;

    return NextResponse.json(
      {
        success: true,
        recipientCount,
        target: body,
        canSend:
          recipientCount > 0 && recipientCount <= 5000,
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
