import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  hashActivationCode,
  isValidActivationReward,
  normalizeActivationCode,
} from "@/lib/activation-codes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 2048;
const MAX_CREDIT_BALANCE = 100000000;
const DAY_MS = 24 * 60 * 60 * 1000;

async function readLimitedJson(
  request: NextRequest
): Promise<unknown | null> {
  const contentLength = request.headers.get("content-length");

  if (
    contentLength !== null &&
    (!/^\d+$/.test(contentLength) ||
      Number(contentLength) > MAX_BODY_BYTES)
  ) {
    throw new Error("INVALID_BODY_SIZE");
  }

  if (!request.body) {
    throw new Error("INVALID_BODY");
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
        throw new Error("INVALID_BODY_SIZE");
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

    return JSON.parse(decoded);
  } catch (error) {
    try {
      await reader.cancel();
    } catch {
      // تجاهل خطأ إغلاق القارئ.
    }

    if (
      error instanceof Error &&
      error.message === "INVALID_BODY_SIZE"
    ) {
      throw error;
    }

    throw new Error("INVALID_BODY");
  } finally {
    reader.releaseLock();
  }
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

    let body: unknown;

    try {
      body = await readLimitedJson(request);
    } catch (error) {
      const tooLarge =
        error instanceof Error &&
        error.message === "INVALID_BODY_SIZE";

      return NextResponse.json(
        {
          error: tooLarge
            ? "حجم البيانات أكبر من الحد المسموح."
            : "بيانات كود التفعيل غير صالحة.",
        },
        { status: tooLarge ? 413 : 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { error: "أدخل كود تفعيل صحيحًا." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    if (
      Object.keys(data).some((key) => key !== "code")
    ) {
      return NextResponse.json(
        { error: "توجد حقول غير مسموح بها." },
        { status: 400 }
      );
    }

    const normalizedCode = normalizeActivationCode(
      data.code
    );

    if (!normalizedCode) {
      return NextResponse.json(
        { error: "صيغة كود التفعيل غير صحيحة." },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const uid = auth.data.uid;

    const codeHash = hashActivationCode(normalizedCode);

    const codeRef = db
      .collection("activationCodes")
      .doc(codeHash);

    const userRef = db
      .collection("users")
      .doc(uid);

    const subscriptionRef = userRef
      .collection("subscriptions")
      .doc();

    const result = await db.runTransaction(
      async (transaction) => {
        const codeSnapshot = await transaction.get(codeRef);

        if (!codeSnapshot.exists) {
          throw new Error("CODE_NOT_FOUND");
        }

        const codeData = codeSnapshot.data();

        if (codeData?.status !== "unused") {
          throw new Error("CODE_NOT_AVAILABLE");
        }

        const credits = codeData.credits;
        const durationDays = codeData.durationDays;

        if (
          !isValidActivationReward(
            credits,
            durationDays
          )
        ) {
          throw new Error("INVALID_CODE_REWARD");
        }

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

        const currentCredits =
          userData.creditBalance ?? 0;

        if (
          typeof currentCredits !== "number" ||
          !Number.isSafeInteger(currentCredits) ||
          currentCredits < 0 ||
          currentCredits > MAX_CREDIT_BALANCE
        ) {
          throw new Error("INVALID_CREDIT_BALANCE");
        }

        // منع تجاوز الحد الذي يقبله نظام استخدام الأدوات.
        if (
          credits > MAX_CREDIT_BALANCE - currentCredits
        ) {
          throw new Error("CREDIT_BALANCE_LIMIT");
        }

        const now = new Date();

        let subscriptionData:
          | {
              startAt: Timestamp;
              endAt: Timestamp;
            }
          | null = null;

        if (durationDays > 0) {
          const subscriptionsQuery = userRef
            .collection("subscriptions")
            .where("status", "==", "active");

          const subscriptionsSnapshot =
            await transaction.get(subscriptionsQuery);

          let startDate = now;

          for (const subscriptionDoc of subscriptionsSnapshot.docs) {
            const existing = subscriptionDoc.data();
            const existingEndAt = existing.endAt;

            if (
              existingEndAt instanceof Timestamp &&
              existingEndAt.toMillis() >
                startDate.getTime()
            ) {
              startDate = existingEndAt.toDate();
            }
          }

          const endDate = new Date(
            startDate.getTime() +
              durationDays * DAY_MS
          );

          if (!Number.isFinite(endDate.getTime())) {
            throw new Error("INVALID_SUBSCRIPTION_DATE");
          }

          subscriptionData = {
            startAt: Timestamp.fromDate(startDate),
            endAt: Timestamp.fromDate(endDate),
          };
        }

        // جميع القراءات انتهت قبل بدء الكتابة.
        transaction.update(codeRef, {
          status: "used",
          redeemedBy: uid,
          usedAt: Timestamp.fromDate(now),
          updatedAt: FieldValue.serverTimestamp(),
        });

        transaction.update(userRef, {
          creditBalance: currentCredits + credits,
          ...(durationDays > 0
            ? {
                subscriptionRevision:
                  FieldValue.increment(1),
              }
            : {}),
          updatedAt: FieldValue.serverTimestamp(),
        });

        if (subscriptionData) {
          transaction.create(subscriptionRef, {
            uid,
            planId: "activation-code",
            planName: "اشتراك بكود تفعيل",
            source: "activation_code",
            activationCodeId: codeHash,
            amount: 0,
            currency: "EGP",
            durationDays,
            status: "active",
            startAt: subscriptionData.startAt,
            endAt: subscriptionData.endAt,
            createdAt: FieldValue.serverTimestamp(),
          });
        }

        return {
          creditsAdded: credits,
          durationDaysAdded: durationDays,
          newCreditBalance: currentCredits + credits,
        };
      }
    );

    return NextResponse.json(
      {
        success: true,
        message: "تم تفعيل الكود وإضافة المكافآت لحسابك.",
        reward: result,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "";

    const knownErrors: Record<
      string,
      { status: number; error: string }
    > = {
      CODE_NOT_FOUND: {
        status: 404,
        error: "كود التفعيل غير صحيح أو غير موجود.",
      },
      CODE_NOT_AVAILABLE: {
        status: 409,
        error: "هذا الكود مستخدم أو ملغي بالفعل.",
      },
      INVALID_CODE_REWARD: {
        status: 409,
        error: "بيانات مكافأة الكود غير سليمة.",
      },
      USER_NOT_FOUND: {
        status: 404,
        error: "لم يتم العثور على حساب الطالب.",
      },
      STUDENT_NOT_ACTIVE: {
        status: 403,
        error: "الحساب غير نشط ولا يمكن تفعيل الكود.",
      },
      INVALID_CREDIT_BALANCE: {
        status: 409,
        error: "رصيد الحساب غير سليم. تواصل مع الدعم.",
      },
      CREDIT_BALANCE_LIMIT: {
        status: 409,
        error:
          "لا يمكن إضافة هذا الرصيد لأن حسابك وصل إلى الحد الأقصى المسموح.",
      },
      INVALID_SUBSCRIPTION_DATE: {
        status: 409,
        error: "تعذر حساب مدة الاشتراك.",
      },
    };

    if (knownErrors[message]) {
      return NextResponse.json(
        { error: knownErrors[message].error },
        { status: knownErrors[message].status }
      );
    }

    console.error("Activation code redeem error:", error);

    return NextResponse.json(
      { error: "حدث خطأ أثناء تفعيل الكود. حاول مرة أخرى." },
      { status: 500 }
    );
  }
}
