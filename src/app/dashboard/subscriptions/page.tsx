"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";
import { auth } from "@/lib/firebase";

type Plan = {
  id: string;
  name: string;
  description: string;
  price: number;
  durationDays: number;
};

type SubscriptionData = {
  paymentNumber: string;
  paymentInstructions: string;
  plans: Plan[];
};

export default function SubscriptionsPage() {
  const [data, setData] = useState<SubscriptionData | null>(null);
  const [selectedPlan, setSelectedPlan] = useState("");
  const [reference, setReference] = useState("");
  const [loading, setLoading] = useState(true);
  const [sending, setSending] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  const getToken = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) throw new Error("يرجى تسجيل الدخول أولًا.");
    return user.getIdToken();
  }, []);

  useEffect(() => {
    let active = true;

    async function loadPlans() {
      try {
        const user = auth.currentUser;

        if (!user) {
          throw new Error("يرجى تسجيل الدخول أولًا.");
        }

        const token = await user.getIdToken();

        const response = await fetch("/api/subscriptions/plans", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok) {
          throw new Error(result.error || "تعذر تحميل الباقات.");
        }

        if (!active) return;

        setData({
          paymentNumber: result.paymentNumber,
          paymentInstructions: result.paymentInstructions,
          plans: result.plans,
        });

        if (result.plans?.length) {
          setSelectedPlan(result.plans[0].id);
        }
      } catch (err) {
        if (active) {
          setError(
            err instanceof Error
              ? err.message
              : "حدث خطأ أثناء تحميل الباقات."
          );
        }
      } finally {
        if (active) setLoading(false);
      }
    }

    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        void loadPlans();
      } else {
        setLoading(false);
        setError("يرجى تسجيل الدخول أولًا.");
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, []);

  async function submitRequest() {
    setError("");
    setMessage("");

    if (!selectedPlan) {
      setError("اختر الباقة أولًا.");
      return;
    }

    if (reference.trim().length < 3) {
      setError("اكتب رقم مرجع التحويل بشكل صحيح.");
      return;
    }

    setSending(true);

    try {
      const token = await getToken();

      const response = await fetch("/api/subscriptions/requests", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          planId: selectedPlan,
          transferReference: reference.trim(),
        }),
      });

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "تعذر إرسال الطلب.");
      }

      setMessage(
        "تم إرسال طلبك بنجاح. طلبك الآن قيد مراجعة الإدارة، ولن يتفعّل الاشتراك قبل الموافقة."
      );
      setReference("");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء إرسال الطلب."
      );
    } finally {
      setSending(false);
    }
  }

  return (
    <StudentGate>
      <main className="min-h-screen bg-[#090E1A] text-[#E7EDF5]">
        <StudentNavigation />

        <div className="mx-auto max-w-5xl space-y-6 px-4 py-8">
          <header>
            <p className="text-sm font-semibold text-[#00D4FF]">
              ACADEON MEMBERSHIP
            </p>
            <h1 className="mt-2 text-3xl font-bold">
              الاشتراكات والباقات
            </h1>
            <p className="mt-2 text-sm text-slate-400">
              اختر الباقة المناسبة وأرسل بيانات التحويل لمراجعتها من الإدارة.
            </p>
          </header>

          {loading ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
              جارٍ تحميل الباقات...
            </div>
          ) : error && !data ? (
            <div className="rounded-2xl border border-red-400/30 bg-red-400/10 p-4 text-red-200">
              {error}
            </div>
          ) : (
            <>
              <section className="rounded-2xl border border-[#00D4FF]/30 bg-[#00D4FF]/5 p-5">
                <h2 className="text-lg font-bold text-[#00D4FF]">
                  طريقة الدفع
                </h2>

                <p className="mt-3 text-sm text-slate-300">
                  حوّل قيمة الباقة إلى رقم فودافون كاش التالي:
                </p>

                <div className="mt-3 flex flex-wrap items-center justify-between gap-3 rounded-xl bg-black/30 p-4">
                  <strong
                    dir="ltr"
                    className="text-2xl font-bold tracking-wider text-white"
                  >
                    {data?.paymentNumber}
                  </strong>

                  <button
                    type="button"
                    onClick={() => {
                      if (data?.paymentNumber) {
                        void navigator.clipboard?.writeText(
                          data.paymentNumber
                        );
                      }
                    }}
                    className="rounded-lg border border-[#00D4FF]/40 px-4 py-2 text-sm text-[#00D4FF]"
                  >
                    نسخ الرقم
                  </button>
                </div>

                <p className="mt-4 whitespace-pre-wrap text-sm leading-7 text-slate-300">
                  {data?.paymentInstructions}
                </p>
              </section>

              <section>
                <h2 className="mb-4 text-xl font-bold">
                  اختر باقتك
                </h2>

                {data?.plans.length ? (
                  <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
                    {data.plans.map((plan) => (
                      <button
                        type="button"
                        key={plan.id}
                        onClick={() => setSelectedPlan(plan.id)}
                        className={`rounded-2xl border p-5 text-right transition ${
                          selectedPlan === plan.id
                            ? "border-[#00D4FF] bg-[#00D4FF]/10"
                            : "border-white/10 bg-white/5 hover:border-white/30"
                        }`}
                      >
                        <div className="flex items-center justify-between gap-2">
                          <h3 className="font-bold">{plan.name}</h3>
                          <span className="text-xs text-[#00D4FF]">
                            {selectedPlan === plan.id ? "محددة" : "اختيار"}
                          </span>
                        </div>

                        <p className="mt-3 text-3xl font-bold">
                          {plan.price}{" "}
                          <span className="text-sm text-slate-400">
                            جنيه
                          </span>
                        </p>

                        <p className="mt-2 text-sm text-slate-400">
                          {plan.description}
                        </p>

                        <p className="mt-3 text-xs text-slate-500">
                          المدة: {plan.durationDays} يوم
                        </p>
                      </button>
                    ))}
                  </div>
                ) : (
                  <p className="rounded-xl border border-white/10 p-5 text-slate-400">
                    لا توجد باقات متاحة حاليًا. يرجى مراجعة الإدارة.
                  </p>
                )}
              </section>

              <section className="rounded-2xl border border-white/10 bg-white/5 p-5">
                <h2 className="text-xl font-bold">
                  تأكيد التحويل
                </h2>

                <label
                  htmlFor="transfer-reference"
                  className="mt-4 block text-sm text-slate-300"
                >
                  رقم مرجع التحويل
                </label>

                <input
                  id="transfer-reference"
                  value={reference}
                  onChange={(event) => setReference(event.target.value)}
                  maxLength={100}
                  placeholder="اكتب رقم العملية كما يظهر في رسالة التحويل"
                  className="mt-2 w-full rounded-xl border border-white/15 bg-black/30 px-4 py-3 text-white outline-none focus:border-[#00D4FF]"
                />

                <p className="mt-2 text-xs text-slate-500">
                  تأكد من إدخال رقم العملية الصحيح قبل إرسال الطلب.
                </p>

                {error && (
                  <p className="mt-4 rounded-xl bg-red-400/10 p-3 text-sm text-red-200">
                    {error}
                  </p>
                )}

                {message && (
                  <p className="mt-4 rounded-xl border border-green-400/30 bg-green-400/10 p-3 text-sm text-green-200">
                    {message}
                  </p>
                )}

                <button
                  type="button"
                  onClick={submitRequest}
                  disabled={sending || !data?.plans.length}
                  className="mt-5 w-full rounded-xl bg-[#00D4FF] px-5 py-3 font-bold text-[#090E1A] transition hover:opacity-90 disabled:cursor-not-allowed disabled:opacity-50"
                >
                  {sending ? "جارٍ إرسال الطلب..." : "إرسال طلب الاشتراك"}
                </button>
              </section>
            </>
          )}
        </div>
      </main>
    </StudentGate>
  );
}
