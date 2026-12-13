import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { authenticateStudent } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  DEFAULT_SUBSCRIPTION_SETTINGS,
  isValidSubscriptionPlan,
  type SubscriptionSettings,
} from "@/lib/subscription-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function isValidSettings(value: unknown): value is SubscriptionSettings {
  if (typeof value !== "object" || value === null) return false;

  const settings = value as Record<string, unknown>;

  if (
    settings.paymentMethod !== "vodafone_cash" ||
    typeof settings.paymentNumber !== "string" ||
    !/^01\d{9}$/.test(settings.paymentNumber) ||
    typeof settings.paymentInstructions !== "string" ||
    settings.paymentInstructions.trim().length < 5 ||
    settings.paymentInstructions.length > 1000 ||
    !Array.isArray(settings.plans) ||
    settings.plans.length > 20 ||
    !settings.plans.every(isValidSubscriptionPlan)
  ) {
    return false;
  }

  const ids = settings.plans.map((plan) => plan.id);

  return new Set(ids).size === ids.length;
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

    const settingsSnapshot = await db
      .collection("platformSettings")
      .doc("subscriptionSettings")
      .get();

    let settings: SubscriptionSettings;

    if (!settingsSnapshot.exists) {
      settings = DEFAULT_SUBSCRIPTION_SETTINGS;
    } else {
      const storedSettings = settingsSnapshot.data();

      if (!isValidSettings(storedSettings)) {
        return NextResponse.json(
          {
            error: "إعدادات الاشتراكات غير صالحة. يرجى مراجعة الإدارة.",
          },
          { status: 503 }
        );
      }

      settings = storedSettings;
    }

    const availablePlans = settings.plans
      .filter((plan) => plan.enabled && plan.price > 0)
      .map((plan) => ({
        id: plan.id,
        name: plan.name,
        description: plan.description,
        price: plan.price,
        durationDays: plan.durationDays,
      }));

    return NextResponse.json(
      {
        success: true,
        paymentMethod: settings.paymentMethod,
        paymentNumber: settings.paymentNumber,
        paymentInstructions: settings.paymentInstructions,
        plans: availablePlans,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Subscription plans error:", error);

    return NextResponse.json(
      { error: "تعذر تحميل باقات الاشتراك حاليًا." },
      { status: 500 }
    );
  }
}
