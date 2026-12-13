"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

type SubscriptionRequest = {
  id: string;
  uid: string;
  studentName: string;
  studentEmail: string;
  grade: string;
  plan: {
    id?: string;
    name: string;
    durationDays: number;
    price: number;
  } | null;
  amount: number;
  currency: string;
  transferReference: string;
  status: "pending" | "approved" | "rejected";
  createdAt: string | null;
  reviewedAt: string | null;
};

export default function AdminSubscriptionsPage() {
  const [requests, setRequests] = useState<SubscriptionRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState("");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");
  const [filter, setFilter] = useState("pending");

  const getToken = useCallback(async () => {
    const user = auth.currentUser;
    if (!user) throw new Error("يرجى تسجيل الدخول بحساب المالك.");
    return user.getIdToken();
  }, []);

  const loadRequests = useCallback(async () => {
    setError("");

    try {
      const token = await getToken();

      const response = await fetch(
        "/api/admin/subscriptions/requests",
        {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "تعذر تحميل الطلبات.");
      }

      setRequests(result.requests || []);
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء تحميل الطلبات."
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (user) {
        void loadRequests();
      } else {
        setError("يرجى تسجيل الدخول بحساب المالك.");
        setLoading(false);
      }
    });

    return unsubscribe;
  }, [loadRequests]);

  async function reviewRequest(
    requestId: string,
    decision: "approve" | "reject"
  ) {
    const confirmed = window.confirm(
      decision === "approve"
        ? "هل تأكدت من التحويل وتريد تفعيل الاشتراك؟"
        : "هل تريد رفض طلب الاشتراك؟"
    );

    if (!confirmed) return;

    setBusyId(requestId);
    setError("");
    setMessage("");

    try {
      const token = await getToken();

      const response = await fetch(
        "/api/admin/subscriptions/requests",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            requestId,
            decision,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok) {
        throw new Error(result.error || "تعذر تنفيذ القرار.");
      }

      setMessage(result.message || "تم تحديث الطلب.");
      await loadRequests();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء مراجعة الطلب."
      );
    } finally {
      setBusyId("");
    }
  }

  const filteredRequests = requests.filter((item) => {
    if (filter === "all") return true;
    return item.status === filter;
  });

  function formatDate(value: string | null) {
    if (!value) return "غير متاح";

    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Cairo",
    }).format(new Date(value));
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-[#090E1A] px-4 py-8 text-[#E7EDF5]"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="space-y-5">
          <div>
            <p className="text-sm font-semibold text-[#00D4FF]">
              ACADEON CONTROL CENTER
            </p>

            <h1 className="mt-2 text-3xl font-bold">
              مراجعة طلبات الاشتراك
            </h1>

            <p className="mt-2 text-sm text-slate-400">
              راجع بيانات التحويل قبل الموافقة على تفعيل أي اشتراك.
            </p>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            <a
              href="/admin"
              className="flex items-center justify-center rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold transition hover:bg-white/10"
            >
              <span className="ml-2">←</span>
              لوحة المالك الرئيسية
            </a>

            <a
              href="/admin/subscriptions/settings"
              className="flex items-center justify-center rounded-xl border border-[#00D4FF]/30 bg-[#00D4FF]/10 px-4 py-3 text-sm font-bold text-[#00D4FF] transition hover:bg-[#00D4FF]/20"
            >
              <span className="ml-2">⚙️</span>
              إعدادات الاشتراكات والباقات
            </a>
          </div>
        </header>

        <div className="flex flex-wrap gap-2">
          {[
            { id: "pending", label: "قيد المراجعة" },
            { id: "approved", label: "مقبولة" },
            { id: "rejected", label: "مرفوضة" },
            { id: "all", label: "الكل" },
          ].map((item) => (
            <button
              type="button"
              key={item.id}
              onClick={() => setFilter(item.id)}
              className={`rounded-xl border px-4 py-2 text-sm ${
                filter === item.id
                  ? "border-[#00D4FF] bg-[#00D4FF]/10 text-[#00D4FF]"
                  : "border-white/10 bg-white/5 text-slate-300"
              }`}
            >
              {item.label}
            </button>
          ))}

          <button
            type="button"
            onClick={() => {
              setLoading(true);
              void loadRequests();
            }}
            className="mr-auto rounded-xl border border-white/10 px-4 py-2 text-sm"
          >
            تحديث القائمة
          </button>
        </div>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-red-200"
          >
            {error}
          </div>
        )}

        {message && (
          <div
            role="status"
            className="rounded-xl border border-green-400/30 bg-green-400/10 p-4 text-green-200"
          >
            {message}
          </div>
        )}

        {loading ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
            جارٍ تحميل الطلبات...
          </div>
        ) : filteredRequests.length === 0 ? (
          <div className="rounded-2xl border border-white/10 bg-white/5 p-8 text-center text-slate-400">
            لا توجد طلبات في هذا القسم.
          </div>
        ) : (
          <div className="space-y-4">
            {filteredRequests.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-white/10 bg-white/5 p-5"
              >
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <h2 className="text-lg font-bold">
                    {item.studentName || "طالب بدون اسم"}
                  </h2>

                  <span
                    className={`rounded-full px-3 py-1 text-xs ${
                      item.status === "pending"
                        ? "bg-yellow-400/10 text-yellow-300"
                        : item.status === "approved"
                          ? "bg-green-400/10 text-green-300"
                          : "bg-red-400/10 text-red-300"
                    }`}
                  >
                    {item.status === "pending"
                      ? "قيد المراجعة"
                      : item.status === "approved"
                        ? "مقبول"
                        : "مرفوض"}
                  </span>
                </div>

                <div className="mt-4 grid gap-3 text-sm sm:grid-cols-2">
                  <p>
                    <span className="text-slate-400">البريد: </span>
                    {item.studentEmail || "غير متاح"}
                  </p>

                  <p>
                    <span className="text-slate-400">الصف: </span>
                    {item.grade || "غير محدد"}
                  </p>

                  <p>
                    <span className="text-slate-400">الباقة: </span>
                    {item.plan?.name || "غير متاحة"}
                  </p>

                  <p>
                    <span className="text-slate-400">المدة: </span>
                    {item.plan?.durationDays ?? 0} يوم
                  </p>

                  <p>
                    <span className="text-slate-400">المبلغ: </span>
                    {item.amount} جنيه
                  </p>

                  <p>
                    <span className="text-slate-400">مرجع التحويل: </span>
                    <strong dir="ltr" className="inline-block">
                      {item.transferReference}
                    </strong>
                  </p>

                  <p>
                    <span className="text-slate-400">تاريخ الطلب: </span>
                    {formatDate(item.createdAt)}
                  </p>

                  {item.reviewedAt && (
                    <p>
                      <span className="text-slate-400">تاريخ المراجعة: </span>
                      {formatDate(item.reviewedAt)}
                    </p>
                  )}
                </div>

                <p className="mt-3 break-all text-xs text-slate-500">
                  رقم الطلب: {item.id}
                </p>

                {item.status === "pending" && (
                  <div className="mt-5 flex flex-wrap gap-3">
                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        void reviewRequest(item.id, "approve")
                      }
                      className="rounded-xl bg-green-500 px-5 py-3 font-bold text-white disabled:opacity-50"
                    >
                      {busyId === item.id
                        ? "جارٍ التنفيذ..."
                        : "موافقة وتفعيل"}
                    </button>

                    <button
                      type="button"
                      disabled={busyId === item.id}
                      onClick={() =>
                        void reviewRequest(item.id, "reject")
                      }
                      className="rounded-xl border border-red-400/40 px-5 py-3 font-bold text-red-300 disabled:opacity-50"
                    >
                      رفض الطلب
                    </button>
                  </div>
                )}
              </article>
            ))}
          </div>
        )}
      </div>
    </main>
  );
}
