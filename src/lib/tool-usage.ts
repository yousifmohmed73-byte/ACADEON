import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Timestamp } from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/firebase-admin";
import { TOOL_IDS, type ToolId } from "@/lib/tool-settings";

export type { ToolId } from "@/lib/tool-settings";

export type ToolUsageResult = {
  used: number;
  limit: number;
  remaining: number | null;
  date: string;
};

export type ToolReservationResult =
  | {
      success: true;
      reservationId: string;
      usage: ToolUsageResult;
    }
  | {
      success: false;
      reason: "LIMIT_REACHED" | "CREDITS_EXHAUSTED";
      usage: ToolUsageResult;
    };

const RESERVATION_TTL_MS = 10 * 60 * 1000;
const CLEANUP_BATCH_SIZE = 100;

function isValidToolId(value: string): value is ToolId {
  return (TOOL_IDS as readonly string[]).includes(value);
}

export function getCairoDate(): string {
  const parts = new Intl.DateTimeFormat("en-CA", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year =
    parts.find((part) => part.type === "year")?.value ?? "";

  const month =
    parts.find((part) => part.type === "month")?.value ?? "";

  const day =
    parts.find((part) => part.type === "day")?.value ?? "";

  return `${year}-${month}-${day}`;
}

function getUsageReference(
  db: Firestore,
  uid: string,
  toolId: ToolId,
  date: string
) {
  return db
    .collection("users")
    .doc(uid)
    .collection("toolUsage")
    .doc(`${toolId}_${date}`);
}

function getReservationCollection(
  db: Firestore,
  uid: string
) {
  return db
    .collection("users")
    .doc(uid)
    .collection("toolUsageReservations");
}

function createUsageResult(
  used: number,
  limit: number,
  date: string
): ToolUsageResult {
  return {
    used,
    limit,
    remaining:
      limit === 0 ? null : Math.max(0, limit - used),
    date,
  };
}

/**
 * يحجز استخدامًا واحدًا بصورة ذرية.
 *
 * عند consumeCredit=true يتم خصم رصيد واحد داخل
 * نفس المعاملة التي تنشئ الحجز.
 *
 * الحجوزات المنتهية التي سبق خصم رصيد لها
 * تعيد رصيدها تلقائيًا أثناء التنظيف.
 */
export async function reserveToolUsage(
  uid: string,
  toolId: string,
  limit: number,
  consumeCredit = false
): Promise<ToolReservationResult> {
  if (!uid || !isValidToolId(toolId)) {
    throw new Error("بيانات حجز الاستخدام غير صالحة.");
  }

  if (
    !Number.isInteger(limit) ||
    limit < 0 ||
    limit > 100000
  ) {
    throw new Error("حد الاستخدام غير صالح.");
  }

  if (typeof consumeCredit !== "boolean") {
    throw new Error("إعداد استهلاك الرصيد غير صالح.");
  }

  const db = getAdminDb();
  const date = getCairoDate();
  const now = Timestamp.now();
  const reservationId = randomUUID();

  const userRef = db.collection("users").doc(uid);

  const usageRef = getUsageReference(
    db,
    uid,
    toolId,
    date
  );

  const reservationCollection =
    getReservationCollection(db, uid);

  const reservationRef =
    reservationCollection.doc(reservationId);

  const expiredQuery = reservationCollection
    .where("toolId", "==", toolId)
    .where("date", "==", date)
    .where("status", "==", "pending")
    .where("expiresAt", "<=", now)
    .limit(CLEANUP_BATCH_SIZE);

  return db.runTransaction(async (transaction) => {
    // جميع القراءات تسبق الكتابات.
    const usageSnapshot = await transaction.get(usageRef);
    const expiredSnapshot = await transaction.get(expiredQuery);

    const currentCount = usageSnapshot.exists
      ? Number(usageSnapshot.data()?.count ?? 0)
      : 0;

    const safeCount =
      Number.isInteger(currentCount) && currentCount >= 0
        ? currentCount
        : 0;

    const expiredCount = expiredSnapshot.size;

    const expiredCreditCount = expiredSnapshot.docs.filter(
      (doc) => doc.data().creditCharged === true
    ).length;

    const activeCount = Math.max(
      0,
      safeCount - expiredCount
    );

    const currentUsage = createUsageResult(
      activeCount,
      limit,
      date
    );

    let userBalance: number | null = null;

    if (consumeCredit || expiredCreditCount > 0) {
      const userSnapshot = await transaction.get(userRef);

      if (!userSnapshot.exists) {
        throw new Error("حساب الطالب غير موجود.");
      }

      const rawBalance =
        userSnapshot.data()?.creditBalance ?? 0;

      if (
        typeof rawBalance !== "number" ||
        !Number.isSafeInteger(rawBalance) ||
        rawBalance < 0 ||
        rawBalance > 100000000
      ) {
        throw new Error("رصيد الطالب غير صالح.");
      }

      userBalance = rawBalance;
    }

    const restoredCredits = expiredCreditCount;

    const availableAfterRestore =
      (userBalance ?? 0) + restoredCredits;

    const enoughCredits =
      !consumeCredit || availableAfterRestore >= 1;

    // تنظيف الحجوزات المنتهية.
    for (const expiredDoc of expiredSnapshot.docs) {
      transaction.update(expiredDoc.ref, {
        status: "expired",
        expiredAt: now,
      });
    }

    if (
      limit > 0 &&
      activeCount >= limit
    ) {
      if (expiredCount > 0) {
        transaction.set(
          usageRef,
          {
            toolId,
            date,
            count: activeCount,
            updatedAt: now,
          },
          { merge: true }
        );
      }

      if (restoredCredits > 0) {
        transaction.update(userRef, {
          creditBalance: availableAfterRestore,
          updatedAt: now,
        });
      }

      return {
        success: false,
        reason: "LIMIT_REACHED",
        usage: currentUsage,
      };
    }

    if (!enoughCredits) {
      if (restoredCredits > 0) {
        transaction.update(userRef, {
          creditBalance: availableAfterRestore,
          updatedAt: now,
        });
      }

      return {
        success: false,
        reason: "CREDITS_EXHAUSTED",
        usage: currentUsage,
      };
    }

    const nextCount = activeCount + 1;

    transaction.set(
      usageRef,
      {
        toolId,
        date,
        count: nextCount,
        updatedAt: now,
      },
      { merge: true }
    );

    transaction.create(reservationRef, {
      reservationId,
      toolId,
      date,
      status: "pending",
      creditCharged: consumeCredit,
      createdAt: now,
      expiresAt: Timestamp.fromMillis(
        now.toMillis() + RESERVATION_TTL_MS
      ),
    });

    if (consumeCredit || restoredCredits > 0) {
      const nextBalance =
        availableAfterRestore - (consumeCredit ? 1 : 0);

      transaction.update(userRef, {
        creditBalance: nextBalance,
        updatedAt: now,
      });
    }

    return {
      success: true,
      reservationId,
      usage: createUsageResult(
        nextCount,
        limit,
        date
      ),
    };
  });
}

/**
 * يؤكد الحجز بعد نجاح Gemini.
 * لا يسمح بتأكيد حجز انتهت صلاحيته.
 * الرصيد المخصوم يبقى مستهلكًا بعد التأكيد.
 */
export async function commitToolUsage(
  uid: string,
  reservationId: string
): Promise<void> {
  if (!uid || !reservationId) {
    throw new Error("بيانات تأكيد الاستخدام غير صالحة.");
  }

  const db = getAdminDb();

  const reservationRef = getReservationCollection(
    db,
    uid
  ).doc(reservationId);

  await db.runTransaction(async (transaction) => {
    const snapshot = await transaction.get(reservationRef);

    if (!snapshot.exists) {
      throw new Error("حجز الاستخدام غير موجود.");
    }

    const reservation = snapshot.data();

    if (reservation?.status === "committed") {
      return;
    }

    if (reservation?.status !== "pending") {
      throw new Error("حالة حجز الاستخدام غير صالحة.");
    }

    const expiresAt = reservation.expiresAt;

    if (
      !(expiresAt instanceof Timestamp) ||
      expiresAt.toMillis() <= Date.now()
    ) {
      throw new Error("انتهت صلاحية حجز الاستخدام.");
    }

    transaction.update(reservationRef, {
      status: "committed",
      committedAt: Timestamp.now(),
    });
  });
}

/**
 * يلغي الحجز عند فشل الطلب.
 * يعيد العدد والرصيد إذا كان الحجز قد خصم رصيدًا.
 * العملية آمنة عند تكرار استدعائها.
 */
export async function releaseToolUsage(
  uid: string,
  reservationId: string
): Promise<void> {
  if (!uid || !reservationId) {
    return;
  }

  const db = getAdminDb();

  const userRef = db.collection("users").doc(uid);

  const reservationRef = getReservationCollection(
    db,
    uid
  ).doc(reservationId);

  await db.runTransaction(async (transaction) => {
    const reservationSnapshot =
      await transaction.get(reservationRef);

    if (!reservationSnapshot.exists) {
      return;
    }

    const reservation = reservationSnapshot.data();

    if (reservation?.status !== "pending") {
      return;
    }

    const toolId = reservation.toolId;
    const date = reservation.date;
    const creditCharged =
      reservation.creditCharged === true;

    if (
      typeof toolId !== "string" ||
      !isValidToolId(toolId) ||
      typeof date !== "string"
    ) {
      throw new Error("بيانات حجز الاستخدام تالفة.");
    }

    const usageRef = getUsageReference(
      db,
      uid,
      toolId,
      date
    );

    const usageSnapshot =
      await transaction.get(usageRef);

    let currentBalance: number | null = null;

    if (creditCharged) {
      const userSnapshot = await transaction.get(userRef);

      if (!userSnapshot.exists) {
        throw new Error("حساب الطالب غير موجود.");
      }

      const rawBalance =
        userSnapshot.data()?.creditBalance ?? 0;

      if (
        typeof rawBalance !== "number" ||
        !Number.isSafeInteger(rawBalance) ||
        rawBalance < 0 ||
        rawBalance >= Number.MAX_SAFE_INTEGER
      ) {
        throw new Error("رصيد الطالب غير صالح.");
      }

      currentBalance = rawBalance;
    }

    const currentCount = usageSnapshot.exists
      ? Number(usageSnapshot.data()?.count ?? 0)
      : 0;

    const safeCount =
      Number.isInteger(currentCount) && currentCount > 0
        ? currentCount
        : 0;

    // جميع القراءات انتهت قبل الكتابة.
    transaction.update(reservationRef, {
      status: "released",
      releasedAt: Timestamp.now(),
    });

    if (safeCount > 0) {
      transaction.update(usageRef, {
        count: safeCount - 1,
        updatedAt: Timestamp.now(),
      });
    }

    if (creditCharged && currentBalance !== null) {
      transaction.update(userRef, {
        creditBalance: currentBalance + 1,
        updatedAt: Timestamp.now(),
      });
    }
  });
}
