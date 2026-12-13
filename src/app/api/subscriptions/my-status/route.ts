import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { Timestamp } from "firebase-admin/firestore";

import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function toIsoDate(value: unknown): string | null {
  if (value instanceof Timestamp) {
    return value.toDate().toISOString();
  }

  return null;
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateStudent(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const db = getAdminDb();
    const uid = auth.data.uid;

    const userRef = db.collection("users").doc(uid);

    const [requestsSnapshot, subscriptionsSnapshot] =
      await Promise.all([
        db
          .collection("subscriptionRequests")
          .where("uid", "==", uid)
          .limit(50)
          .get(),

        userRef
          .collection("subscriptions")
          .orderBy("endAt", "desc")
          .limit(100)
          .get(),
      ]);

    const requests = requestsSnapshot.docs
      .map((doc) => {
        const data = doc.data();

        return {
          id: doc.id,
          planName:
            typeof data.plan?.name === "string"
              ? data.plan.name
              : "باقة اشتراك",
          amount:
            typeof data.amount === "number"
              ? data.amount
              : 0,
          currency:
            typeof data.currency === "string"
              ? data.currency
              : "EGP",
          transferReference:
            typeof data.transferReference === "string"
              ? data.transferReference
              : "",
          status:
            data.status === "approved" ||
            data.status === "rejected"
              ? data.status
              : "pending",
          createdAt: toIsoDate(data.createdAt),
          reviewedAt: toIsoDate(data.reviewedAt),
        };
      })
      .sort((a, b) => {
        return (
          new Date(b.createdAt || 0).getTime() -
          new Date(a.createdAt || 0).getTime()
        );
      });

    const subscriptions = subscriptionsSnapshot.docs
      .map((doc) => {
        const data = doc.data();

        return {
          id: doc.id,
          planName:
            typeof data.planName === "string"
              ? data.planName
              : "اشتراك",
          amount:
            typeof data.amount === "number"
              ? data.amount
              : 0,
          currency:
            typeof data.currency === "string"
              ? data.currency
              : "EGP",
          status:
            typeof data.status === "string"
              ? data.status
              : "unknown",
          startAt: toIsoDate(data.startAt),
          endAt: toIsoDate(data.endAt),
        };
      })
      .sort((a, b) => {
        return (
          new Date(b.startAt || 0).getTime() -
          new Date(a.startAt || 0).getTime()
        );
      });

    return NextResponse.json(
      {
        success: true,
        requests,
        subscriptions,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Student subscription status error:", error);

    return NextResponse.json(
      { error: "تعذر تحميل سجل الاشتراكات حاليًا." },
      { status: 500 }
    );
  }
}
