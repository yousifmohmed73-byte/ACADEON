import { randomUUID } from "node:crypto";
import type { Firestore } from "firebase-admin/firestore";
import { Timestamp } from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/firebase-admin";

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
      reason: "LIMIT_REACHED";
      usage: ToolUsageResult;
    };

const VALID_TOOL_IDS = [
  "questionSolver",
  "aiTutor",
  "summarizer",
  "flashcards",
  "examGenerator",
  "tofas",
] as const;

export type ToolId = (typeof VALID_TOOL_IDS)[number];

function isValidToolId(value: string): value is ToolId {
  return VALID_TOOL_IDS.includes(value as ToolId);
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
 * لا يمكن لطلبين متزامنين تجاوز الحد اليومي.
 */
export async function reserveToolUsage(
  uid: string,
  toolId: string,
  limit: number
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

  const db = getAdminDb();
  const date = getCairoDate();
  const reservationId = randomUUID();

  const usageRef = getUsageReference(
    db,
    uid,
    toolId,
    date
  );

  const reservationRef = getReservationCollection(
    db,
    uid
  ).doc(reservationId);

  return db.runTransaction(async (transaction) => {
    const usageSnapshot = await transaction.get(usageRef);

    const currentCount = usageSnapshot.exists
      ? Number(usageSnapshot.data()?.count ?? 0)
      : 0;

    const safeCount =
      Number.isInteger(currentCount) && currentCount >= 0
        ? currentCount
        : 0;

    const currentUsage = createUsageResult(
      safeCount,
      limit,
      date
    );

    if (limit > 0 && safeCount >= limit) {
      return {
        success: false,
        reason: "LIMIT_REACHED",
        usage: currentUsage,
      };
    }

    const nextCount = safeCount + 1;

    transaction.set(
      usageRef,
      {
        toolId,
        date,
        count: nextCount,
      },
      { merge: true }
    );

    transaction.create(reservationRef, {
      reservationId,
      toolId,
      date,
      status: "pending",
      createdAt: Timestamp.now(),
      expiresAt: Timestamp.fromMillis(
        Date.now() + 10 * 60 * 1000
      ),
    });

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

    transaction.update(reservationRef, {
      status: "committed",
      committedAt: Timestamp.now(),
    });
  });
}

/**
 * يلغي الحجز عند فشل الطلب ويعيد العدد.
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

    const usageSnapshot = await transaction.get(usageRef);

    const currentCount = usageSnapshot.exists
      ? Number(usageSnapshot.data()?.count ?? 0)
      : 0;

    const safeCount =
      Number.isInteger(currentCount) && currentCount > 0
        ? currentCount
        : 0;

    transaction.update(reservationRef, {
      status: "released",
      releasedAt: Timestamp.now(),
    });

    if (safeCount > 0) {
      transaction.update(usageRef, {
        count: safeCount - 1,
      });
    }
  });
}
