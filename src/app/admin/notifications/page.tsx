"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

const OWNER_UID = "gxqipptAHOPYKO99vbwfY2Zzfo02";

const GRADES = [
  { value: "all", label: "كل الصفوف" },
  { value: "primary-1", label: "الأول الابتدائي" },
  { value: "primary-2", label: "الثاني الابتدائي" },
  { value: "primary-3", label: "الثالث الابتدائي" },
  { value: "primary-4", label: "الرابع الابتدائي" },
  { value: "primary-5", label: "الخامس الابتدائي" },
  { value: "primary-6", label: "السادس الابتدائي" },
  { value: "preparatory-1", label: "الأول الإعدادي" },
  { value: "preparatory-2", label: "الثاني الإعدادي" },
  { value: "preparatory-3", label: "الثالث الإعدادي" },
  { value: "secondary-1", label: "الأول الثانوي" },
  { value: "secondary-2", label: "الثاني الثانوي" },
  { value: "secondary-3", label: "الثالث الثانوي" },
];

const STATUSES = [
  { value: "all", label: "كل الحالات" },
  { value: "active", label: "الحسابات النشطة" },
  { value: "pending", label: "قيد المراجعة" },
  { value: "suspended", label: "الحسابات المعلقة" },
];

type Campaign = {
  id: string;
  title: string;
  message: string;
  target: {
    grade: string;
    status: string;
  };
  recipientCount: number;
  deliveredCount: number;
  status: string;
  createdAt: string | null;
};

type Preview = {
  recipientCount: number;
  canSend: boolean;
  maximumRecipients: number;
};

export default function AdminNotificationsPage() {
  const router = useRouter();

  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [sending, setSending] = useState(false);

  const [title, setTitle] = useState("");
  const [messageText, setMessageText] = useState("");
  const [grade, setGrade] = useState("all");
  const [status, setStatus] = useState("active");

  const [preview, setPreview] = useState<Preview | null>(null);
  const [previewLoading, setPreviewLoading] = useState(false);

  const [campaigns, setCampaigns] = useState<Campaign[]>([]);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");

  const getToken = useCallback(async () => {
    const user = auth.currentUser;

    if (!user || user.uid !== OWNER_UID) {
      throw new Error("غير مصرح لك باستخدام إدارة الإشعارات.");
    }

    await user.reload();

    const current = auth.currentUser;

    if (
      !current ||
      current.uid !== OWNER_UID ||
      !current.emailVerified
    ) {
      throw new Error("يجب الدخول بحساب المالك المؤكد.");
    }

    return current.getIdToken(true);
  }, []);

  const loadCampaigns = useCallback(async () => {
    const token = await getToken();

    const response = await fetch("/api/admin/notifications", {
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const result = await response.json();

    if (!response.ok || result.success !== true) {
      throw new Error(result.error || "تعذر تحميل سجل الإشعارات.");
    }

    setCampaigns(
      Array.isArray(result.campaigns) ? result.campaigns : []
    );
  }, [getToken]);

  const loadPreview = useCallback(async () => {
    setPreviewLoading(true);
    setPreview(null);
    setError("");

    try {
      const token = await getToken();

      const response = await fetch(
        "/api/admin/notifications/preview",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({ grade, status }),
          cache: "no-store",
        }
      );

      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(result.error || "تعذرت معاينة المستلمين.");
      }

      setPreview({
        recipientCount: result.recipientCount,
        canSend: result.canSend,
        maximumRecipients: result.maximumRecipients,
      });
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تعذرت معاينة المستلمين."
      );
    } finally {
      setPreviewLoading(false);
    }
  }, [getToken, grade, status]);

  useEffect(() => {
    let alive = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      try {
        await user.reload();

        const current = auth.currentUser;

        if (
          !current ||
          current.uid !== OWNER_UID ||
          !current.emailVerified
        ) {
          router.replace("/dashboard");
          return;
        }

        if (!alive) return;

        setAuthorized(true);
        await loadCampaigns();
      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error
              ? err.message
              : "تعذر فتح إدارة الإشعارات."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [router, loadCampaigns]);

  async function refreshAll() {
    if (refreshing) return;

    setRefreshing(true);
    setError("");
    setSuccess("");

    try {
      await Promise.all([loadCampaigns(), loadPreview()]);
      setSuccess("تم تحديث سجل الحملات وعدد المستلمين.");
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر تحديث البيانات."
      );
    } finally {
      setRefreshing(false);
    }
  }

  async function sendCampaign() {
    if (sending) return;

    if (!title.trim() || !messageText.trim()) {
      setError("اكتب عنوان الإشعار ونص الرسالة أولًا.");
      return;
    }

    if (!preview || !preview.canSend) {
      setError("راجع عدد المستلمين قبل الإرسال.");
      return;
    }

    const confirmed = window.confirm(
      `سيتم إرسال هذا الإشعار إلى ${preview.recipientCount} طالب. هل تريد المتابعة؟`
    );

    if (!confirmed) return;

    setSending(true);
    setError("");
    setSuccess("");

    try {
      const token = await getToken();

      const response = await fetch("/api/admin/notifications", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify({
          title: title.trim(),
          message: messageText.trim(),
          target: { grade, status },
        }),
      });

      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(
          result.error ||
            `تعذر إكمال الإرسال. تم تسليم ${result.deliveredCount ?? 0} إشعار.`
        );
      }

      setSuccess(
        `تم إرسال الإشعار إلى ${result.deliveredCount} من ${result.recipientCount} طالب.`
      );

      setTitle("");
      setMessageText("");

      await Promise.all([loadCampaigns(), loadPreview()]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء إرسال الحملة."
      );

      try {
        await loadCampaigns();
      } catch {
        // نحتفظ برسالة الخطأ الأساسية.
      }
    } finally {
      setSending(false);
    }
  }

  function formatDate(value: string | null) {
    if (!value) return "غير متاح";

    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
      timeZone: "Africa/Cairo",
    }).format(new Date(value));
  }

  function gradeLabel(value: string) {
    return (
      GRADES.find((item) => item.value === value)?.label ||
      "غير محدد"
    );
  }

  function statusLabel(value: string) {
    return (
      STATUSES.find((item) => item.value === value)?.label ||
      value
    );
  }

  function campaignStatusLabel(value: string) {
    if (value === "completed") return "مكتملة";
    if (value === "partial") return "إرسال جزئي";
    if (value === "sending") return "جاري الإرسال";
    return value || "غير معروف";
  }

  if (loading) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#090E1A] p-5 text-[#E7EDF5]">
        جاري التحقق وتحميل إدارة الإشعارات...
      </main>
    );
  }

  if (!authorized) {
    return (
      <main className="grid min-h-screen place-items-center bg-[#090E1A] p-5 text-[#E7EDF5]">
        <div className="max-w-md rounded-2xl border border-white/10 bg-white/5 p-6 text-center">
          <h1 className="text-xl font-bold">تعذر فتح الصفحة</h1>
          <p className="mt-3 text-sm text-slate-400">
            {error || "هذه الصفحة مخصصة للمالك فقط."}
          </p>
          <button
            onClick={() => router.replace("/dashboard")}
            className="mt-5 rounded-xl bg-[#00D4FF] px-5 py-3 font-bold text-[#090E1A]"
          >
            العودة
          </button>
        </div>
      </main>
    );
  }

  return (
    <main
      dir="rtl"
      className="min-h-screen bg-[#090E1A] px-4 py-8 text-[#E7EDF5]"
    >
      <div className="mx-auto max-w-5xl space-y-6">
        <header className="flex flex-wrap items-center justify-between gap-4">
          <div>
            <p className="text-sm font-bold tracking-wider text-[#00D4FF]">
              ACADEON CONTROL CENTER
            </p>

            <h1 className="mt-2 text-3xl font-bold">
              إدارة إشعارات الطلاب
            </h1>

            <p className="mt-2 text-sm leading-7 text-slate-400">
              أرسل تنبيهات وإعلانات للطلاب وتابع سجل الحملات.
            </p>
          </div>

          <button
            onClick={() => router.push("/admin")}
            className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold hover:bg-white/10"
          >
            العودة للوحة المالك
          </button>
        </header>

        {error && (
          <div
            role="alert"
            className="rounded-xl border border-red-400/30 bg-red-400/10 p-4 text-sm leading-7 text-red-200"
          >
            {error}
          </div>
        )}

        {success && (
          <div
            role="status"
            className="rounded-xl border border-green-400/30 bg-green-400/10 p-4 text-sm leading-7 text-green-200"
          >
            {success}
          </div>
        )}

        <section className="space-y-5 rounded-2xl border border-[#176080] bg-[#111B2B] p-5 sm:p-7">
          <div>
            <span className="text-xs font-bold tracking-widest text-[#FF4D8D]">
              NEW NOTIFICATION
            </span>
            <h2 className="mt-2 text-xl font-bold text-[#00D4FF]">
              إنشاء حملة إشعارات
            </h2>
            <p className="mt-2 text-sm leading-7 text-slate-400">
              اختر الصف والحالة، ثم عاين عدد المستلمين قبل الإرسال.
            </p>
          </div>

          <div className="grid gap-4 sm:grid-cols-2">
            <label className="block space-y-2">
              <span className="text-sm font-semibold">الصف الدراسي</span>
              <select
                value={grade}
                onChange={(event) => {
                  setGrade(event.target.value);
                  setPreview(null);
                }}
                disabled={sending}
                className="w-full rounded-xl border border-white/10 bg-[#090E1A] px-4 py-3 text-sm text-white outline-none focus:border-[#00D4FF]"
              >
                {GRADES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>

            <label className="block space-y-2">
              <span className="text-sm font-semibold">حالة الحساب</span>
              <select
                value={status}
                onChange={(event) => {
                  setStatus(event.target.value);
                  setPreview(null);
                }}
                disabled={sending}
                className="w-full rounded-xl border border-white/10 bg-[#090E1A] px-4 py-3 text-sm text-white outline-none focus:border-[#00D4FF]"
              >
                {STATUSES.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </label>
          </div>

          <div className="flex flex-wrap items-center gap-3">
            <button
              type="button"
              onClick={() => void loadPreview()}
              disabled={previewLoading || sending}
              className="rounded-xl border border-[#00D4FF]/40 bg-[#00D4FF]/10 px-5 py-3 text-sm font-bold text-[#00D4FF] disabled:opacity-50"
            >
              {previewLoading
                ? "جارٍ حساب العدد..."
                : "معاينة عدد المستلمين"}
            </button>

            {preview && (
              <div className="rounded-xl border border-white/10 bg-[#090E1A] px-4 py-3 text-sm">
                العدد المستهدف:
                <strong className="mr-2 text-[#00D4FF]">
                  {preview.recipientCount}
                </strong>
                طالب
              </div>
            )}
          </div>

          {preview && !preview.canSend && (
            <p className="text-sm leading-7 text-amber-300">
              {preview.recipientCount === 0
                ? "لا يوجد طلاب بهذه المواصفات."
                : `تجاوز العدد الحد المسموح (${preview.maximumRecipients} طالب). حدد صفًا أو حالة أكثر دقة.`}
            </p>
          )}

          <div className="space-y-2">
            <label className="block text-sm font-semibold">
              عنوان الإشعار
            </label>
            <input
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              maxLength={100}
              disabled={sending}
              placeholder="مثال: إعلان مهم لطلاب الصف..."
              className="w-full rounded-xl border border-white/10 bg-[#090E1A] px-4 py-3 text-sm text-white outline-none focus:border-[#00D4FF]"
            />
            <p className="text-left text-xs text-slate-500">
              {title.length}/100
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-sm font-semibold">
              نص الإشعار
            </label>
            <textarea
              value={messageText}
              onChange={(event) => setMessageText(event.target.value)}
              maxLength={2000}
              rows={5}
              disabled={sending}
              placeholder="اكتب تفاصيل الإشعار الذي سيظهر للطلاب..."
              className="w-full resize-y rounded-xl border border-white/10 bg-[#090E1A] px-4 py-3 text-sm leading-7 text-white outline-none focus:border-[#00D4FF]"
            />
            <p className="text-left text-xs text-slate-500">
              {messageText.length}/2000
            </p>
          </div>

          <div className="rounded-xl border border-amber-400/20 bg-amber-400/5 p-4 text-sm leading-7 text-amber-200">
            تنبيه: الإشعار سيظهر داخل حسابات الطلاب المستهدفين. راجع الصف والحالة والعدد قبل التأكيد.
          </div>

          <button
            type="button"
            onClick={() => void sendCampaign()}
            disabled={
              sending ||
              previewLoading ||
              !preview ||
              !preview.canSend ||
              title.trim().length < 2 ||
              messageText.trim().length < 2
            }
            className="w-full rounded-xl bg-[#00D4FF] px-5 py-4 font-extrabold text-[#090E1A] transition hover:brightness-110 disabled:cursor-not-allowed disabled:opacity-40"
          >
            {sending ? "جارٍ إرسال الإشعارات..." : "إرسال الإشعار الآن"}
          </button>
        </section>

        <section className="space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div>
              <h2 className="text-xl font-bold">سجل الحملات السابقة</h2>
              <p className="mt-1 text-sm text-slate-400">
                آخر 50 حملة إشعارات.
              </p>
            </div>

            <button
              type="button"
              onClick={() => void refreshAll()}
              disabled={refreshing}
              className="rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-sm font-semibold disabled:opacity-50"
            >
              {refreshing ? "جارٍ التحديث..." : "تحديث السجل"}
            </button>
          </div>

          {campaigns.length === 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/5 p-7 text-center text-sm text-slate-400">
              لا توجد حملات إشعارات مسجلة حتى الآن.
            </div>
          ) : (
            <div className="space-y-3">
              {campaigns.map((campaign) => (
                <article
                  key={campaign.id}
                  className="space-y-3 rounded-2xl border border-white/10 bg-white/5 p-5"
                >
                  <div className="flex flex-wrap items-center justify-between gap-3">
                    <h3 className="text-lg font-bold text-[#00D4FF]">
                      {campaign.title}
                    </h3>

                    <span className="rounded-full border border-white/10 bg-[#090E1A] px-3 py-1 text-xs">
                      {campaignStatusLabel(campaign.status)}
                    </span>
                  </div>

                  <p className="whitespace-pre-wrap break-words text-sm leading-7 text-slate-300">
                    {campaign.message}
                  </p>

                  <div className="grid gap-2 text-sm text-slate-400 sm:grid-cols-2">
                    <p>
                      الصف: {gradeLabel(campaign.target?.grade || "")}
                    </p>
                    <p>
                      الحالة: {statusLabel(campaign.target?.status || "")}
                    </p>
                    <p>
                      عدد المستلمين: {campaign.recipientCount}
                    </p>
                    <p>
                      تم التسليم: {campaign.deliveredCount}
                    </p>
                    <p className="sm:col-span-2">
                      التاريخ: {formatDate(campaign.createdAt)}
                    </p>
                  </div>
                </article>
              ))}
            </div>
          )}
        </section>

        <footer className="pb-5 pt-4 text-center text-xs text-slate-600">
          ACADEON · Your Future. Your Knowledge.
        </footer>
      </div>
    </main>
  );
}
