"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

type Plan = {
  id: string;
  name: string;
  description: string;
  price: number;
  durationDays: number;
  enabled: boolean;
};

type Settings = {
  paymentMethod: "vodafone_cash";
  paymentNumber: string;
  paymentInstructions: string;
  plans: Plan[];
};

const EMPTY_SETTINGS: Settings = {
  paymentMethod: "vodafone_cash",
  paymentNumber: "01035649512",
  paymentInstructions:
    "حوّل قيمة الباقة إلى رقم فودافون كاش الموضح، ثم اكتب رقم مرجع التحويل في طلب الاشتراك. لن يتم تفعيل الاشتراك إلا بعد مراجعة الإدارة.",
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

function createPlanId() {
  return `plan_${Date.now().toString(36)}`;
}

export default function SubscriptionSettingsPage() {
  const [settings, setSettings] = useState<Settings>(EMPTY_SETTINGS);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [authorized, setAuthorized] = useState(false);

  const getToken = useCallback(async () => {
    const user = auth.currentUser;

    if (!user) {
      throw new Error("يجب تسجيل الدخول أولًا.");
    }

    return user.getIdToken();
  }, []);

  const loadSettings = useCallback(async (): Promise<boolean> => {
    setLoading(true);
    setError("");
    setSuccess("");

    try {
      const token = await getToken();

      const response = await fetch(
        "/api/admin/subscriptions/settings",
        {
          method: "GET",
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "تعذر تحميل الإعدادات."
        );
      }

      if (
        typeof result.settings !== "object" ||
        result.settings === null ||
        !Array.isArray(result.settings.plans)
      ) {
        throw new Error("الإعدادات المستلمة غير صالحة.");
      }

      setSettings(result.settings);
      return true;
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء تحميل الإعدادات."
      );

      return false;
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setAuthorized(false);
        setLoading(false);
        setError("يجب تسجيل الدخول بحساب المالك.");
        return;
      }

      const loaded = await loadSettings();

      // لا نسمح بتعديل أو حفظ الإعدادات
      // إلا بعد نجاح تحميل البيانات الأصلية.
      setAuthorized(loaded);
    });

    return () => unsubscribe();
  }, [loadSettings]);

  function updateSetting<K extends keyof Settings>(
    key: K,
    value: Settings[K]
  ) {
    setSettings((current) => ({
      ...current,
      [key]: value,
    }));

    setSuccess("");
  }

  function updatePlan(
    index: number,
    changes: Partial<Plan>
  ) {
    setSettings((current) => ({
      ...current,
      plans: current.plans.map((plan, i) =>
        i === index ? { ...plan, ...changes } : plan
      ),
    }));

    setSuccess("");
  }

  function addPlan() {
    if (settings.plans.length >= 20) {
      setError("لا يمكن إضافة أكثر من 20 باقة.");
      return;
    }

    setSettings((current) => ({
      ...current,
      plans: [
        ...current.plans,
        {
          id: createPlanId(),
          name: "باقة جديدة",
          description: "وصف الباقة",
          price: 0,
          durationDays: 30,
          enabled: false,
        },
      ],
    }));

    setError("");
    setSuccess("");
  }

  function removePlan(index: number) {
    const plan = settings.plans[index];

    if (
      !window.confirm(
        `هل تريد حذف "${plan.name}" من الباقات المتاحة؟`
      )
    ) {
      return;
    }

    setSettings((current) => ({
      ...current,
      plans: current.plans.filter((_, i) => i !== index),
    }));

    setSuccess("");
  }

  async function saveSettings() {
    if (!authorized) {
      setError("لا يمكن الحفظ قبل تحميل الإعدادات بنجاح.");
      return;
    }

    setSaving(true);
    setError("");
    setSuccess("");

    try {
      if (!/^01\d{9}$/.test(settings.paymentNumber)) {
        throw new Error(
          "رقم فودافون كاش يجب أن يتكون من 11 رقمًا ويبدأ بـ 01."
        );
      }

      if (
        settings.paymentInstructions.trim().length < 5 ||
        settings.paymentInstructions.length > 1000
      ) {
        throw new Error("تحقق من تعليمات الدفع.");
      }

      if (
        settings.plans.length === 0 ||
        settings.plans.length > 20
      ) {
        throw new Error("يجب أن تحتوي الإعدادات على باقة واحدة إلى 20 باقة.");
      }

      const ids = settings.plans.map((plan) => plan.id);

      if (new Set(ids).size !== ids.length) {
        throw new Error("يوجد أكثر من باقة لها نفس المعرّف.");
      }

      for (const plan of settings.plans) {
        if (
          !/^[a-zA-Z0-9_-]{2,40}$/.test(plan.id) ||
          !plan.name.trim() ||
          plan.name.trim().length < 2 ||
          plan.name.length > 80
        ) {
          throw new Error("تحقق من أسماء ومعرّفات الباقات.");
        }

        if (
          plan.description.length > 300 ||
          typeof plan.enabled !== "boolean"
        ) {
          throw new Error("تحقق من وصف الباقة وحالة إتاحتها.");
        }

        if (
          !Number.isFinite(plan.price) ||
          plan.price < 0 ||
          plan.price > 1000000
        ) {
          throw new Error("تحقق من أسعار الباقات.");
        }

        if (
          !Number.isInteger(plan.durationDays) ||
          plan.durationDays < 1 ||
          plan.durationDays > 3650
        ) {
          throw new Error(
            "مدة الباقة يجب أن تكون من يوم إلى 3650 يومًا."
          );
        }
      }

      const token = await getToken();

      const response = await fetch(
        "/api/admin/subscriptions/settings",
        {
          method: "PUT",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ settings }),
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "تعذر حفظ الإعدادات."
        );
      }

      setSuccess("تم حفظ إعدادات الاشتراكات بنجاح.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء حفظ الإعدادات."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main className="min-h-screen bg-[#090E1A] p-6 text-white">
        <div className="mx-auto max-w-4xl rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
          جارٍ تحميل إعدادات الاشتراكات...
        </div>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main
        dir="rtl"
        className="min-h-screen bg-[#090E1A] p-6 text-white"
      >
        <div className="mx-auto max-w-xl rounded-2xl border border-red-400/30 bg-red-400/10 p-6 text-center">
          <h1 className="mb-3 text-xl font-bold">
            تعذر فتح إعدادات الاشتراكات
          </h1>

          <p className="text-sm text-slate-300">
            {error || "هذه الصفحة مخصصة للمالك فقط."}
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            className="mt-5 rounded-xl bg-cyan-400 px-5 py-3 font-bold text-slate-950"
          >
            إعادة المحاولة
          </button>

          <a
            href="/admin"
            className="mr-2 mt-5 inline-block rounded-xl border border-white/20 px-5 py-3 font-bold"
          >
            العودة للوحة المالك
          </a>
        </div>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-[#090E1A] px-4 py-6 text-white sm:px-6"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-semibold text-cyan-400">
              ACADEON CONTROL CENTER
            </p>

            <h1 className="mt-2 text-2xl font-black sm:text-3xl">
              إعدادات الاشتراكات
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              تحكم في أسعار الباقات ووسيلة الدفع ومدد الاشتراك.
            </p>
          </div>

          <a
            href="/admin"
            className="rounded-xl border border-white/15 px-4 py-3 text-sm transition hover:bg-white/10"
          >
            العودة للوحة المالك
          </a>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm text-red-200"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="rounded-xl border border-green-400/30 bg-green-400/10 p-4 text-sm text-green-200"
          >
            {success}
          </div>
        )}

        <section className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5">
          <div>
            <h2 className="text-xl font-bold">
              إعدادات الدفع
            </h2>

            <p className="mt-1 text-sm text-slate-400">
              وسيلة الدفع الحالية هي فودافون كاش.
            </p>
          </div>

          <div>
            <label
              htmlFor="paymentNumber"
              className="mb-2 block text-sm font-semibold"
            >
              رقم فودافون كاش
            </label>

            <input
              id="paymentNumber"
              dir="ltr"
              inputMode="numeric"
              maxLength={11}
              value={settings.paymentNumber}
              onChange={(event) =>
                updateSetting(
                  "paymentNumber",
                  event.target.value.replace(/\D/g, "")
                )
              }
              className="w-full rounded-xl border border-white/15 bg-[#111C2E] px-4 py-3 text-left outline-none focus:border-cyan-400"
              placeholder="01000000000"
            />
          </div>

          <div>
            <label
              htmlFor="paymentInstructions"
              className="mb-2 block text-sm font-semibold"
            >
              تعليمات التحويل للطالب
            </label>

            <textarea
              id="paymentInstructions"
              rows={4}
              maxLength={1000}
              value={settings.paymentInstructions}
              onChange={(event) =>
                updateSetting(
                  "paymentInstructions",
                  event.target.value
                )
              }
              className="w-full resize-y rounded-xl border border-white/15 bg-[#111C2E] px-4 py-3 outline-none focus:border-cyan-400"
            />

            <p className="mt-1 text-xs text-slate-500">
              {settings.paymentInstructions.length}/1000
            </p>
          </div>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">
                إدارة الباقات
              </h2>

              <p className="mt-1 text-sm text-slate-400">
                عدّل السعر والمدة، أو أوقف باقة مؤقتًا.
              </p>
            </div>

            <button
              type="button"
              onClick={addPlan}
              disabled={settings.plans.length >= 20}
              className="rounded-xl bg-cyan-400 px-4 py-3 text-sm font-bold text-slate-950 transition hover:bg-cyan-300 disabled:opacity-50"
            >
              + إضافة باقة
            </button>
          </div>

          {settings.plans.map((plan, index) => (
            <article
              key={plan.id}
              className="space-y-4 rounded-2xl border border-white/10 bg-white/[0.04] p-5"
            >
              <div className="flex flex-wrap items-center justify-between gap-3">
                <h3 className="font-bold text-cyan-300">
                  الباقة {index + 1}
                </h3>

                <button
                  type="button"
                  onClick={() => removePlan(index)}
                  className="rounded-lg border border-red-400/30 px-3 py-2 text-xs text-red-300 transition hover:bg-red-400/10"
                >
                  حذف الباقة
                </button>
              </div>

              <div className="grid gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor={`plan-name-${index}`}
                    className="mb-2 block text-sm"
                  >
                    اسم الباقة
                  </label>

                  <input
                    id={`plan-name-${index}`}
                    value={plan.name}
                    maxLength={80}
                    onChange={(event) =>
                      updatePlan(index, {
                        name: event.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#111C2E] px-4 py-3 outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`plan-price-${index}`}
                    className="mb-2 block text-sm"
                  >
                    السعر بالجنيه المصري
                  </label>

                  <input
                    id={`plan-price-${index}`}
                    type="number"
                    min="0"
                    max="1000000"
                    step="0.01"
                    value={plan.price}
                    onChange={(event) =>
                      updatePlan(index, {
                        price:
                          event.target.value === ""
                            ? 0
                            : Number(event.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#111C2E] px-4 py-3 outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`plan-duration-${index}`}
                    className="mb-2 block text-sm"
                  >
                    مدة الاشتراك بالأيام
                  </label>

                  <input
                    id={`plan-duration-${index}`}
                    type="number"
                    min="1"
                    max="3650"
                    step="1"
                    value={plan.durationDays}
                    onChange={(event) =>
                      updatePlan(index, {
                        durationDays:
                          event.target.value === ""
                            ? 0
                            : Number(event.target.value),
                      })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#111C2E] px-4 py-3 outline-none focus:border-cyan-400"
                  />
                </div>

                <div>
                  <label
                    htmlFor={`plan-description-${index}`}
                    className="mb-2 block text-sm"
                  >
                    وصف الباقة
                  </label>

                  <input
                    id={`plan-description-${index}`}
                    value={plan.description}
                    maxLength={300}
                    onChange={(event) =>
                      updatePlan(index, {
                        description: event.target.value,
                      })
                    }
                    className="w-full rounded-xl border border-white/15 bg-[#111C2E] px-4 py-3 outline-none focus:border-cyan-400"
                  />
                </div>
              </div>

              <label className="flex cursor-pointer items-center gap-3 rounded-xl border border-white/10 bg-white/[0.03] p-3">
                <input
                  type="checkbox"
                  checked={plan.enabled}
                  onChange={(event) =>
                    updatePlan(index, {
                      enabled: event.target.checked,
                    })
                  }
                  className="h-5 w-5 accent-cyan-400"
                />

                <span className="text-sm font-semibold">
                  الباقة متاحة للطلاب
                </span>
              </label>
            </article>
          ))}
        </section>

        <section className="rounded-2xl border border-amber-300/20 bg-amber-300/[0.06] p-4">
          <h3 className="font-bold text-amber-200">
            تنبيه مهم
          </h3>

          <p className="mt-2 text-sm leading-7 text-slate-300">
            حفظ السعر لا يعني تفعيل الاشتراك تلقائيًا. الطالب
            يرسل طلب الدفع، والمالك يراجع التحويل ويوافق أو يرفض.
            لا يوجد خصم أو تجديد تلقائي.
          </p>

          <p className="mt-2 text-sm leading-7 text-slate-300">
            لا تجعل سعر الباقة صفرًا إذا كنت تريد استقبال طلبات
            دفع عليها؛ الطلبات المجانية لا تُفعّل من خلال نظام
            التحويل الحالي.
          </p>
        </section>

        <button
          type="button"
          onClick={saveSettings}
          disabled={saving || !authorized}
          className="w-full rounded-xl bg-cyan-400 px-5 py-4 font-black text-slate-950 transition hover:bg-cyan-300 disabled:cursor-not-allowed disabled:opacity-50"
        >
          {saving ? "جارٍ حفظ الإعدادات..." : "حفظ جميع الإعدادات"}
        </button>
      </div>
    </main>
  );
}
