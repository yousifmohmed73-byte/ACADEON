import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  DEFAULT_SUBSCRIPTION_SETTINGS,
  isValidSubscriptionPlan,
  type SubscriptionSettings,
} from "@/lib/subscription-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_REQUEST_BYTES = 8 * 1024;

type ParsedBody =
  | { success: true; data: unknown }
  | { success: false; reason: "TOO_LARGE" | "INVALID" };

async function readLimitedJson(
  request: NextRequest
): Promise<ParsedBody> {
  const contentLength = request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { success: false, reason: "INVALID" };
    }

    if (Number(contentLength) > MAX_REQUEST_BYTES) {
      return { success: false, reason: "TOO_LARGE" };
    }
  }

  if (!request.body) {
    return { success: false, reason: "INVALID" };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_REQUEST_BYTES) {
        await reader.cancel();
        return { success: false, reason: "TOO_LARGE" };
      }

      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const text = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(combined);

    return {
      success: true,
      data: JSON.parse(text),
    };
  } catch {
    try {
      await reader.cancel();
    } catch {
      // تجاهل خطأ إغلاق القارئ.
    }

    return { success: false, reason: "INVALID" };
  } finally {
    reader.releaseLock();
  }
}

function isValidSettings(
  value: unknown
): value is SubscriptionSettings {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const settings = value as Record<string, unknown>;

  if (
    settings.paymentMethod !== "vodafone_cash" ||
    typeof settings.paymentNumber !== "string" ||
    !/^01\d{9}$/.test(settings.paymentNumber) ||
    typeof settings.paymentInstructions !== "string" ||
    settings.paymentInstructions.length > 1000 ||
    !Array.isArray(settings.plans) ||
    settings.plans.length > 50 ||
    !settings.plans.every(isValidSubscriptionPlan)
  ) {
    return false;
  }

  const ids = settings.plans.map((plan) => plan.id);
  return new Set(ids).size === ids.length;
}

async function loadSettings(): Promise<SubscriptionSettings | null> {
  const db = getAdminDb();

  const snapshot = await db
    .collection("platformSettings")
    .doc("subscriptionSettings")
    .get();

  if (!snapshot.exists) {
    return DEFAULT_SUBSCRIPTION_SETTINGS;
  }

  const data = snapshot.data();

  return isValidSettings(data) ? data : null;
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateStudent(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const parsed = await readLimitedJson(request);

    if (!parsed.success) {
      if (parsed.reason === "TOO_LARGE") {
        return NextResponse.json(
          { error: "حجم بيانات الطلب أكبر من الحد المسموح." },
          { status: 413 }
        );
      }

      return NextResponse.json(
        { error: "بيانات الطلب غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof parsed.data !== "object" ||
      parsed.data === null ||
      Array.isArray(parsed.data)
    ) {
      return NextResponse.json(
        { error: "بيانات الطلب غير صالحة." },
        { status: 400 }
      );
    }

    const data = parsed.data as Record<string, unknown>;

    if (
      typeof data.planId !== "string" ||
      typeof data.transferReference !== "string"
    ) {
      return NextResponse.json(
        { error: "اختر الباقة واكتب رقم مرجع التحويل." },
        { status: 400 }
      );
    }

    const planId = data.planId.trim();
    const transferReference = data.transferReference.trim();

    if (
      !/^[a-zA-Z0-9_-]{2,40}$/.test(planId) ||
      transferReference.length < 3 ||
      transferReference.length > 100
    ) {
      return NextResponse.json(
        { error: "راجع بيانات الطلب ورقم مرجع التحويل." },
        { status: 400 }
      );
    }

    const settings = await loadSettings();

    if (!settings) {
      return NextResponse.json(
        {
          error:
            "إعدادات الاشتراك غير صالحة. تواصل مع الإدارة.",
        },
        { status: 503 }
      );
    }

    const plan = settings.plans.find(
      (item) => item.id === planId && item.enabled
    );

    if (!plan) {
      return NextResponse.json(
        { error: "هذه الباقة غير متاحة حاليًا." },
        { status: 404 }
      );
    }

    if (plan.price <= 0) {
      return NextResponse.json(
        { error: "لم تحدد الإدارة سعر هذه الباقة بعد." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const userRef = db.collection("users").doc(auth.data.uid);
    const requestRef = db.collection("subscriptionRequests").doc();

    await db.runTransaction(async (transaction) => {
      const userSnapshot = await transaction.get(userRef);

      if (!userSnapshot.exists) {
        throw new Error("USER_NOT_FOUND");
      }

      const userData = userSnapshot.data();

      if (
        userData?.role !== "student" ||
        userData?.status !== "active"
      ) {
        throw new Error("STUDENT_NOT_ACTIVE");
      }

      const pendingId = userData.pendingSubscriptionRequestId;

      if (
        typeof pendingId === "string" &&
        pendingId.length > 0
      ) {
        const pendingRef = db
          .collection("subscriptionRequests")
          .doc(pendingId);

        const pendingSnapshot = await transaction.get(pendingRef);

        if (
          pendingSnapshot.exists &&
          pendingSnapshot.data()?.status === "pending"
        ) {
          throw new Error("PENDING_REQUEST_EXISTS");
        }
      }

      transaction.create(requestRef, {
        uid: auth.data.uid,
        studentName:
          typeof userData.name === "string" ? userData.name : "",
        studentEmail:
          typeof userData.email === "string" ? userData.email : "",
        grade:
          typeof userData.grade === "string" ? userData.grade : "",
        plan: {
          id: plan.id,
          name: plan.name,
          durationDays: plan.durationDays,
          price: plan.price,
        },
        amount: plan.price,
        currency: "EGP",
        transferReference,
        status: "pending",
        createdAt: FieldValue.serverTimestamp(),
        reviewedAt: null,
        reviewedBy: null,
        subscriptionId: null,
      });

      transaction.update(userRef, {
        pendingSubscriptionRequestId: requestRef.id,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json(
      {
        success: true,
        requestId: requestRef.id,
        message:
          "تم استلام طلبك، وهو الآن قيد مراجعة الإدارة.",
      },
      { status: 201 }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "";

    if (message === "USER_NOT_FOUND") {
      return NextResponse.json(
        { error: "حساب الطالب غير موجود." },
        { status: 404 }
      );
    }

    if (message === "STUDENT_NOT_ACTIVE") {
      return NextResponse.json(
        { error: "الحساب غير نشط ولا يمكنه طلب اشتراك." },
        { status: 403 }
      );
    }

    if (message === "PENDING_REQUEST_EXISTS") {
      return NextResponse.json(
        {
          error:
            "لديك طلب اشتراك قيد المراجعة بالفعل.",
        },
        { status: 409 }
      );
    }

    console.error("Create subscription request error:", error);

    return NextResponse.json(
      { error: "تعذر إرسال طلب الاشتراك حاليًا." },
      { status: 500 }
    );
  }
}
