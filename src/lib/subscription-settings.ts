export type SubscriptionPlan = {
  id: string;
  name: string;
  description: string;
  price: number;
  durationDays: number;
  enabled: boolean;
};

export type SubscriptionSettings = {
  paymentMethod: "vodafone_cash";
  paymentNumber: string;
  paymentInstructions: string;
  plans: SubscriptionPlan[];
};

export const DEFAULT_SUBSCRIPTION_SETTINGS: SubscriptionSettings = {
  paymentMethod: "vodafone_cash",
  paymentNumber: "01035649512",
  paymentInstructions:
    "حوّل قيمة الباقة إلى رقم فودافون كاش الموضح، ثم اكتب رقم مرجع التحويل. لن يتم تفعيل الاشتراك إلا بعد مراجعة الإدارة.",
  plans: [
    {
      id: "weekly",
      name: "الباقة الأسبوعية",
      description: "اشتراك لمدة 7 أيام.",
      price: 0,
      durationDays: 7,
      enabled: true,
    },
    {
      id: "monthly",
      name: "الباقة الشهرية",
      description: "اشتراك لمدة 30 يومًا.",
      price: 0,
      durationDays: 30,
      enabled: true,
    },
    {
      id: "yearly",
      name: "الباقة السنوية",
      description: "اشتراك لمدة 365 يومًا.",
      price: 0,
      durationDays: 365,
      enabled: true,
    },
  ],
};

export function isValidSubscriptionPlan(
  value: unknown
): value is SubscriptionPlan {
  if (typeof value !== "object" || value === null) {
    return false;
  }

  const plan = value as Record<string, unknown>;

  return (
    typeof plan.id === "string" &&
    /^[a-zA-Z0-9_-]{2,40}$/.test(plan.id) &&
    typeof plan.name === "string" &&
    plan.name.trim().length >= 2 &&
    plan.name.length <= 80 &&
    typeof plan.description === "string" &&
    plan.description.length <= 300 &&
    typeof plan.price === "number" &&
    Number.isFinite(plan.price) &&
    plan.price >= 0 &&
    plan.price <= 1_000_000 &&
    typeof plan.durationDays === "number" &&
    Number.isInteger(plan.durationDays) &&
    plan.durationDays >= 1 &&
    plan.durationDays <= 3650 &&
    typeof plan.enabled === "boolean"
  );
}
