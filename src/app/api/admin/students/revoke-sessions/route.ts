import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";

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
      Object.keys(data).some((key) => key !== "uid")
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

    const db = getAdminDb();
    const studentRef = db.collection("users").doc(data.uid);
    const studentSnapshot = await studentRef.get();

    if (!studentSnapshot.exists) {
      return NextResponse.json(
        { success: false, error: "الطالب غير موجود." },
        { status: 404 }
      );
    }

    if (studentSnapshot.data()?.role !== "student") {
      return NextResponse.json(
        { success: false, error: "هذا الحساب ليس حساب طالب." },
        { status: 403 }
      );
    }

    const adminAuth = getAdminAuth();

    await adminAuth.revokeRefreshTokens(data.uid);

    return NextResponse.json({
      success: true,
      message: "تم إبطال جلسات الطالب بنجاح.",
      uid: data.uid,
    });
  } catch (error) {
    console.error("Admin revoke student sessions error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر إنهاء جلسات الطالب. حاول مرة أخرى.",
      },
      { status: 500 }
    );
  }
}
