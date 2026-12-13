import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import { FieldValue } from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  DEFAULT_SUBSCRIPTION_SETTINGS,
  isValidSubscriptionPlan,
  type SubscriptionSettings,
} from "@/lib/subscription-settings";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function validateSettings(value: unknown): value is SubscriptionSettings {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const settings = value as Record<string, unknown>;

  if (
    settings.paymentMethod !== "vodafone_cash" ||
    typeof settings.paymentNumber !== "string" ||
    !/^01\d{9}$/.test(settings.paymentNumber) ||
    typeof settings.paymentInstructions !== "string" ||
    settings.paymentInstructions.trim().length < 5 ||
    settings.paymentInstructions.length > 1000 ||
    !Array.isArray(settings.plans) ||
    settings.plans.length < 1 ||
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
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const db = getAdminDb();

    const snapshot = await db
      .collection("platformSettings")
      .doc("subscriptionSettings")
      .get();

    let settings: SubscriptionSettings;

    if (!snapshot.exists) {
      settings = DEFAULT_SUBSCRIPTION_SETTINGS;
    } else {
      const stored = snapshot.data();

      if (!validateSettings(stored)) {
        return NextResponse.json(
          { error: "إعدادات الاشتراكات المحفوظة غير صالحة." },
          { status: 503 }
        );
      }

      settings = stored;
    }

    return NextResponse.json(
      {
        success: true,
        settings,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Load subscription settings error:", error);

    return NextResponse.json(
      { error: "تعذر تحميل إعدادات الاشتراكات." },
      { status: 500 }
    );
  }
}

export async function PUT(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    let body: unknown;

    try {
      body = await request.json();
    } catch {
      return NextResponse.json(
        { error: "بيانات الإعدادات غير صالحة." },
        { status: 400 }
      );
    }

    if (
      typeof body !== "object" ||
      body === null ||
      !("settings" in body)
    ) {
      return NextResponse.json(
        { error: "لم يتم إرسال إعدادات الاشتراكات." },
        { status: 400 }
      );
    }

    const settings = (body as { settings: unknown }).settings;

    if (!validateSettings(settings)) {
      return NextResponse.json(
        {
          error:
            "تحقق من رقم فودافون كاش والتعليمات والأسعار ومدد الباقات.",
        },
        { status: 400 }
      );
    }

    const safeSettings: SubscriptionSettings = {
      paymentMethod: "vodafone_cash",
      paymentNumber: settings.paymentNumber,
      paymentInstructions: settings.paymentInstructions.trim(),
      plans: settings.plans.map((plan) => ({
        id: plan.id,
        name: plan.name.trim(),
        description: plan.description.trim(),
        price: plan.price,
        durationDays: plan.durationDays,
        enabled: plan.enabled,
      })),
    };

    const db = getAdminDb();

    await db
      .collection("platformSettings")
      .doc("subscriptionSettings")
      .set({
        ...safeSettings,
        updatedAt: FieldValue.serverTimestamp(),
        updatedBy: auth.data.uid,
      });

    return NextResponse.json({
      success: true,
      message: "تم حفظ إعدادات الاشتراكات بنجاح.",
    });
  } catch (error) {
    console.error("Save subscription settings error:", error);

    return NextResponse.json(
      { error: "تعذر حفظ إعدادات الاشتراكات." },
      { status: 500 }
    );
  }
}
