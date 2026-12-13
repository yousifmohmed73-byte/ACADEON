import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;

type BodyResult =
  | { success: true; data: unknown }
  | { success: false; tooLarge: boolean };

async function readLimitedJson(
  request: NextRequest
): Promise<BodyResult> {
  const contentLength = request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { success: false, tooLarge: false };
    }

    if (Number(contentLength) > MAX_BODY_BYTES) {
      return { success: false, tooLarge: true };
    }
  }

  if (!request.body) {
    return { success: false, tooLarge: false };
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        await reader.cancel();
        return { success: false, tooLarge: true };
      }

      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const decoded = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(combined);

    return {
      success: true,
      data: JSON.parse(decoded),
    };
  } catch {
    try {
      await reader.cancel();
    } catch {
      // تجاهل خطأ إغلاق القارئ.
    }

    return { success: false, tooLarge: false };
  } finally {
    reader.releaseLock();
  }
}

function serializeRequest(
  id: string,
  data: FirebaseFirestore.DocumentData
) {
  const createdAt = data.createdAt;
  const reviewedAt = data.reviewedAt;

  return {
    id,
    uid: data.uid,
    studentName: data.studentName ?? "",
    studentEmail: data.studentEmail ?? "",
    grade: data.grade ?? "",
    plan: data.plan ?? null,
    amount: data.amount ?? 0,
    currency: data.currency ?? "EGP",
    transferReference: data.transferReference ?? "",
    status: data.status,
    createdAt:
      createdAt instanceof Timestamp
        ? createdAt.toDate().toISOString()
        : null,
    reviewedAt:
      reviewedAt instanceof Timestamp
        ? reviewedAt.toDate().toISOString()
        : null,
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
      .collection("subscriptionRequests")
      .orderBy("createdAt", "desc")
      .limit(100)
      .get();

    const requests = snapshot.docs.map((doc) =>
      serializeRequest(doc.id, doc.data())
    );

    return NextResponse.json(
      {
        success: true,
        requests,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Admin subscription requests error:", error);

    return NextResponse.json(
      { error: "تعذر تحميل طلبات الاشتراك." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const parsed = await readLimitedJson(request);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.tooLarge
            ? "حجم البيانات أكبر من الحد المسموح."
            : "بيانات القرار غير صالحة.",
        },
        {
          status: parsed.tooLarge ? 413 : 400,
        }
      );
    }

    const body = parsed.data;

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { error: "بيانات القرار غير صالحة." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    if (
      typeof data.requestId !== "string" ||
      !/^[a-zA-Z0-9_-]{10,150}$/.test(data.requestId) ||
      (data.decision !== "approve" &&
        data.decision !== "reject")
    ) {
      return NextResponse.json(
        { error: "حدد الطلب والقرار بشكل صحيح." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    const requestRef = db
      .collection("subscriptionRequests")
      .doc(data.requestId);

    await db.runTransaction(async (transaction) => {
      const requestSnapshot = await transaction.get(requestRef);

      if (!requestSnapshot.exists) {
        throw new Error("REQUEST_NOT_FOUND");
      }

      const requestData = requestSnapshot.data();

      if (requestData?.status !== "pending") {
        throw new Error("REQUEST_ALREADY_REVIEWED");
      }

      if (
        typeof requestData.uid !== "string" ||
        typeof requestData.plan?.id !== "string" ||
        !/^[a-zA-Z0-9_-]{2,40}$/.test(requestData.plan.id) ||
        typeof requestData.plan?.durationDays !== "number" ||
        !Number.isInteger(requestData.plan.durationDays) ||
        requestData.plan.durationDays < 1 ||
        requestData.plan.durationDays > 3650 ||
        typeof requestData.amount !== "number" ||
        !Number.isFinite(requestData.amount) ||
        requestData.amount <= 0 ||
        requestData.plan.price !== requestData.amount ||
        typeof requestData.plan.name !== "string" ||
        requestData.plan.name.trim().length < 2
      ) {
        throw new Error("INVALID_REQUEST_DATA");
      }

      const userRef = db
        .collection("users")
        .doc(requestData.uid);

      const userSnapshot = await transaction.get(userRef);

      if (!userSnapshot.exists) {
        throw new Error("USER_NOT_FOUND");
      }

      const userData = userSnapshot.data();

      if (userData?.role !== "student") {
        throw new Error("INVALID_STUDENT");
      }

      const now = new Date();
      const reviewedAt = Timestamp.fromDate(now);

      if (data.decision === "reject") {
        transaction.update(requestRef, {
          status: "rejected",
          reviewedAt,
          reviewedBy: auth.data.uid,
        });

        if (
          userData.pendingSubscriptionRequestId === requestRef.id
        ) {
          transaction.update(userRef, {
            pendingSubscriptionRequestId: FieldValue.delete(),
            updatedAt: FieldValue.serverTimestamp(),
          });
        }

        return;
      }

      if (userData.status !== "active") {
        throw new Error("STUDENT_NOT_ACTIVE");
      }

      if (
        userData.pendingSubscriptionRequestId !== requestRef.id
      ) {
        throw new Error("REQUEST_NOT_CURRENT");
      }

      const subscriptionRef = userRef
        .collection("subscriptions")
        .doc(requestRef.id);

      const existingSubscription = await transaction.get(
        subscriptionRef
      );

      if (existingSubscription.exists) {
        throw new Error("SUBSCRIPTION_ALREADY_EXISTS");
      }

      const subscriptionsQuery = userRef
        .collection("subscriptions")
        .where("status", "==", "active");

      const subscriptionsSnapshot = await transaction.get(
        subscriptionsQuery
      );

      let startDate = now;

      for (const subscriptionDoc of subscriptionsSnapshot.docs) {
        const subscriptionData = subscriptionDoc.data();
        const currentEndAt = subscriptionData.endAt;

        if (
          currentEndAt instanceof Timestamp &&
          currentEndAt.toMillis() > startDate.getTime()
        ) {
          startDate = currentEndAt.toDate();
        }
      }

      const durationDays = requestData.plan.durationDays;

      const endAt = new Date(
        startDate.getTime() +
          durationDays * 24 * 60 * 60 * 1000
      );

      transaction.create(subscriptionRef, {
        uid: requestData.uid,
        requestId: requestRef.id,
        planId: requestData.plan.id,
        planName: requestData.plan.name.trim(),
        amount: requestData.amount,
        currency: "EGP",
        durationDays,
        status: "active",
        startAt: Timestamp.fromDate(startDate),
        endAt: Timestamp.fromDate(endAt),
        createdAt: FieldValue.serverTimestamp(),
      });

      transaction.update(requestRef, {
        status: "approved",
        reviewedAt,
        reviewedBy: auth.data.uid,
        subscriptionId: subscriptionRef.id,
      });

      transaction.update(userRef, {
        pendingSubscriptionRequestId: FieldValue.delete(),
        subscriptionRevision: FieldValue.increment(1),
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({
      success: true,
      message:
        data.decision === "approve"
          ? "تمت الموافقة وتفعيل الاشتراك أو تمديده."
          : "تم رفض طلب الاشتراك.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "";

    const knownErrors: Record<
      string,
      { status: number; error: string }
    > = {
      REQUEST_NOT_FOUND: {
        status: 404,
        error: "طلب الاشتراك غير موجود.",
      },
      REQUEST_ALREADY_REVIEWED: {
        status: 409,
        error: "تمت مراجعة هذا الطلب من قبل.",
      },
      REQUEST_NOT_CURRENT: {
        status: 409,
        error: "هذا الطلب لم يعد الطلب المعلّق الحالي للطالب.",
      },
      INVALID_REQUEST_DATA: {
        status: 400,
        error: "بيانات الطلب غير سليمة.",
      },
      USER_NOT_FOUND: {
        status: 404,
        error: "حساب الطالب غير موجود.",
      },
      INVALID_STUDENT: {
        status: 403,
        error: "الحساب المرتبط بالطلب ليس حساب طالب.",
      },
      STUDENT_NOT_ACTIVE: {
        status: 403,
        error: "لا يمكن الموافقة لأن حساب الطالب غير نشط.",
      },
      SUBSCRIPTION_ALREADY_EXISTS: {
        status: 409,
        error: "هذا الاشتراك موجود بالفعل.",
      },
    };

    if (knownErrors[message]) {
      return NextResponse.json(
        { error: knownErrors[message].error },
        { status: knownErrors[message].status }
      );
    }

    console.error("Review subscription error:", error);

    return NextResponse.json(
      { error: "تعذر تنفيذ قرار الاشتراك." },
      { status: 500 }
    );
  }
}
