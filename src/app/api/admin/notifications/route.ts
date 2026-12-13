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

type Target = {
  grade: string;
  status: string;
};

function isValidTarget(target: unknown): target is Target {
  if (
    typeof target !== "object" ||
    target === null ||
    Array.isArray(target)
  ) {
    return false;
  }

  const data = target as Record<string, unknown>;

  return (
    Object.keys(data).every((key) =>
      ["grade", "status"].includes(key)
    ) &&
    (
      data.grade === "all" ||
      (
        typeof data.grade === "string" &&
        VALID_GRADES.includes(
          data.grade as (typeof VALID_GRADES)[number]
        )
      )
    ) &&
    (
      data.status === "all" ||
      (
        typeof data.status === "string" &&
        VALID_STATUSES.includes(
          data.status as (typeof VALID_STATUSES)[number]
        )
      )
    )
  );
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
      .collection("adminNotificationCampaigns")
      .orderBy("createdAt", "desc")
      .limit(50)
      .get();

    const campaigns = snapshot.docs.map((item) => {
      const data = item.data();

      return {
        id: item.id,
        title: data.title,
        message: data.message,
        target: data.target,
        recipientCount: data.recipientCount ?? 0,
        deliveredCount: data.deliveredCount ?? 0,
        status: data.status,
        createdAt:
          data.createdAt?.toDate?.()?.toISOString?.() ?? null,
      };
    });

    return NextResponse.json(
      { success: true, campaigns },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Admin notifications GET error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر تحميل سجل الإشعارات.",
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
        { success: false, error: "بيانات الإرسال غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { success: false, error: "بيانات الإرسال غير صالحة." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    if (
      Object.keys(data).some(
        (key) => !["title", "message", "target"].includes(key)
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
      data.title.trim().length > 100
    ) {
      return NextResponse.json(
        { success: false, error: "عنوان الإشعار يجب أن يكون بين حرفين و100 حرف." },
        { status: 400 }
      );
    }

    if (
      typeof data.message !== "string" ||
      data.message.trim().length < 2 ||
      data.message.trim().length > 2000
    ) {
      return NextResponse.json(
        { success: false, error: "نص الإشعار يجب أن يكون بين حرفين و2000 حرف." },
        { status: 400 }
      );
    }

    if (!isValidTarget(data.target)) {
      return NextResponse.json(
        { success: false, error: "الفئة المستهدفة غير صالحة." },
        { status: 400 }
      );
    }

    const target = data.target;
    const db = getAdminDb();

    let studentsQuery: FirebaseFirestore.Query =
      db.collection("users").where("role", "==", "student");

    if (target.grade !== "all") {
      studentsQuery = studentsQuery.where(
        "grade",
        "==",
        target.grade
      );
    }

    if (target.status !== "all") {
      studentsQuery = studentsQuery.where(
        "status",
        "==",
        target.status
      );
    }

    const studentsSnapshot = await studentsQuery.get();

    if (studentsSnapshot.empty) {
      return NextResponse.json(
        {
          success: false,
          error: "لا يوجد طلاب يطابقون الفئة المستهدفة.",
        },
        { status: 404 }
      );
    }

    const MAX_RECIPIENTS = 5000;

    if (studentsSnapshot.size > MAX_RECIPIENTS) {
      return NextResponse.json(
        {
          success: false,
          error:
            "عدد المستلمين أكبر من الحد المسموح للحملة الواحدة. اختر صفًا أو حالة محددة.",
        },
        { status: 413 }
      );
    }

    const campaignRef = db
      .collection("adminNotificationCampaigns")
      .doc();

    await campaignRef.set({
      title: data.title.trim(),
      message: data.message.trim(),
      target,
      recipientCount: studentsSnapshot.size,
      deliveredCount: 0,
      status: "sending",
      createdAt: FieldValue.serverTimestamp(),
      createdBy: auth.data.uid,
    });

    let deliveredCount = 0;

    try {
      const students = studentsSnapshot.docs;

      for (let index = 0; index < students.length; index += 400) {
        const batch = db.batch();
        const chunk = students.slice(index, index + 400);

        for (const student of chunk) {
          const notificationRef = student.ref
            .collection("notifications")
            .doc();

          batch.set(notificationRef, {
            title: data.title.trim(),
            message: data.message.trim(),
            read: false,
            campaignId: campaignRef.id,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        await batch.commit();
        deliveredCount += chunk.length;

        await campaignRef.update({
          deliveredCount,
          updatedAt: FieldValue.serverTimestamp(),
        });
      }

      await campaignRef.update({
        status: "completed",
        completedAt: FieldValue.serverTimestamp(),
      });

      return NextResponse.json({
        success: true,
        campaignId: campaignRef.id,
        recipientCount: studentsSnapshot.size,
        deliveredCount,
        message: "تم إرسال الإشعار بنجاح.",
      });
    } catch (error) {
      console.error("Notification campaign delivery error:", error);

      await campaignRef.update({
        status: "partial",
        deliveredCount,
        failedAt: FieldValue.serverTimestamp(),
      });

      return NextResponse.json(
        {
          success: false,
          campaignId: campaignRef.id,
          deliveredCount,
          error:
            "توقف الإرسال قبل اكتماله. تم حفظ عدد الإشعارات التي أُرسلت بالفعل.",
        },
        { status: 500 }
      );
    }
  } catch (error) {
    console.error("Admin notifications POST error:", error);

    return NextResponse.json(
      {
        success: false,
        error: "تعذر إرسال الإشعار.",
      },
      { status: 500 }
    );
  }
}
