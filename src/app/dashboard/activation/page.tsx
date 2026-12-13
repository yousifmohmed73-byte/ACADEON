"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import {
  doc,
  getDoc,
} from "firebase/firestore";
import { useRouter } from "next/navigation";

import { auth, db } from "@/lib/firebase";
import StudentNavigation from "@/components/StudentNavigation";

type RedeemResult = {
  creditsAdded: number;
  durationDaysAdded: number;
  newCreditBalance: number;
};

export default function ActivationPage() {
  const router = useRouter();

  const [code, setCode] = useState("");
  const [creditBalance, setCreditBalance] = useState(0);
  const [loading, setLoading] = useState(true);
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [success, setSuccess] = useState("");
  const [result, setResult] =
    useState<RedeemResult | null>(null);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        if (!user) {
          router.replace("/login");
          return;
        }

        try {
          await user.reload();

          const currentUser = auth.currentUser;

          if (!currentUser) {
            router.replace("/login");
            return;
          }

          if (!currentUser.emailVerified) {
            router.replace("/login");
            return;
          }

          const snapshot = await getDoc(
            doc(db, "users", currentUser.uid)
          );

          if (!snapshot.exists()) {
            setError("لم يتم العثور على بيانات حسابك.");
            return;
          }

          const data = snapshot.data();

          if (
            data.role !== "student" ||
            data.status !== "active"
          ) {
            setError("حسابك غير نشط حاليًا.");
            return;
          }

          const balance = data.creditBalance ?? 0;

          if (
            typeof balance === "number" &&
            Number.isSafeInteger(balance) &&
            balance >= 0
          ) {
            setCreditBalance(balance);
          }
        } catch {
          setError(
            "تعذر تحميل رصيدك. حاول تحديث الصفحة."
          );
        } finally {
          setLoading(false);
        }
      }
    );

    return () => unsubscribe();
  }, [router]);

  async function handleRedeem(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (submitting) return;

    const cleanCode = code.trim().toUpperCase();

    if (!cleanCode) {
      setError("اكتب كود التفعيل أولًا.");
      return;
    }

    setSubmitting(true);
    setError("");
    setSuccess("");
    setResult(null);

    try {
      const user = auth.currentUser;

      if (!user) {
        router.replace("/login");
        return;
      }

      const token = await user.getIdToken();

      const response = await fetch(
        "/api/activation-codes/redeem",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            code: cleanCode,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || data.success !== true) {
        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "تعذر تفعيل الكود."
        );
      }

      const reward = data.reward as RedeemResult;

      setResult(reward);
      setCreditBalance(reward.newCreditBalance);
      setCode("");
      setSuccess(
        "تم تفعيل الكود وإضافة المكافآت إلى حسابك بنجاح."
      );
    } catch (error) {
      setError(
        error instanceof Error
          ? error.message
          : "حدث خطأ أثناء تفعيل الكود."
      );
    } finally {
      setSubmitting(false);
    }
  }

  if (loading) {
    return (
      <main style={styles.center}>
        <div style={styles.loader} />
        <p>جاري تحميل بيانات حسابك...</p>
      </main>
    );
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <div style={styles.logo}>ACADEON</div>
          <p style={styles.tagline}>
            Your Future. Your Knowledge.
          </p>
        </div>

        <button
          type="button"
          onClick={() => router.push("/dashboard")}
          style={styles.backButton}
        >
          لوحة الطالب
        </button>
      </header>

      <StudentNavigation />

      <section style={styles.hero}>
        <p style={styles.eyebrow}>
          ACTIVATION CENTER
        </p>

        <h1 style={styles.title}>
          فعّل كودك واستمتع بمكافأتك
        </h1>

        <p style={styles.subtitle}>
          أدخل كود التفعيل لتحصل على الرصيد أو مدة الاشتراك
          أو الاثنين معًا حسب المكافأة المخصصة للكود.
        </p>
      </section>

      <section style={styles.balanceCard}>
        <div>
          <p style={styles.balanceLabel}>
            رصيد استخدام الأدوات المدفوعة
          </p>

          <p style={styles.balanceDescription}>
            كل رصيد يسمح باستخدام ناجح واحد لأداة مدفوعة
            عند عدم وجود اشتراك نشط.
          </p>
        </div>

        <div style={styles.balanceNumber}>
          {creditBalance}
        </div>
      </section>

      <section style={styles.formCard}>
        <div style={styles.cardIcon}>✦</div>

        <h2 style={styles.cardTitle}>
          إدخال كود التفعيل
        </h2>

        <p style={styles.cardDescription}>
          تأكد من كتابة الكود بشكل صحيح. كل كود يمكن
          استخدامه مرة واحدة فقط.
        </p>

        <form onSubmit={handleRedeem}>
          <label
            htmlFor="activation-code"
            style={styles.label}
          >
            كود التفعيل
          </label>

          <input
            id="activation-code"
            type="text"
            value={code}
            onChange={(event) =>
              setCode(event.target.value.toUpperCase())
            }
            placeholder="ACD-XXXXXX-XXXXXX-..."
            autoComplete="off"
            maxLength={50}
            disabled={submitting}
            style={styles.input}
            dir="ltr"
          />

          <button
            type="submit"
            disabled={submitting || !code.trim()}
            style={{
              ...styles.submitButton,
              opacity:
                submitting || !code.trim() ? 0.6 : 1,
            }}
          >
            {submitting
              ? "جاري التحقق والتفعيل..."
              : "تفعيل الكود الآن"}
          </button>
        </form>

        {error && (
          <div style={styles.errorBox} role="alert">
            {error}
          </div>
        )}

        {success && (
          <div style={styles.successBox} role="status">
            <strong>{success}</strong>

            {result && (
              <div style={styles.rewardDetails}>
                {result.creditsAdded > 0 && (
                  <p>
                    الرصيد المضاف:{" "}
                    <strong>
                      {result.creditsAdded}
                    </strong>
                  </p>
                )}

                {result.durationDaysAdded > 0 && (
                  <p>
                    مدة الاشتراك المضافة:{" "}
                    <strong>
                      {result.durationDaysAdded} يوم
                    </strong>
                  </p>
                )}

                <p>
                  رصيدك الحالي:{" "}
                  <strong>
                    {result.newCreditBalance}
                  </strong>
                </p>
              </div>
            )}
          </div>
        )}
      </section>

      <section style={styles.infoCard}>
        <h2 style={styles.infoTitle}>
          كيف يعمل رصيد التفعيل؟
        </h2>

        <ul style={styles.infoList}>
          <li>
            الاشتراك النشط يمنحك استخدام الأدوات المدفوعة
            دون استهلاك رصيدك.
          </li>

          <li>
            عند عدم وجود اشتراك نشط، يُستخدم رصيد واحد
            لكل استخدام ناجح لأداة مدفوعة.
          </li>

          <li>
            إذا فشل تنفيذ طلب الأداة بسبب خطأ، يعيد النظام
            الرصيد المحجوز.
          </li>

          <li>
            الأكواد المستخدمة لا يمكن تفعيلها مرة أخرى.
          </li>
        </ul>
      </section>

      <footer style={styles.footer}>
        ACADEON — Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1050,
    margin: "0 auto",
    padding: "24px 18px 40px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Cairo, Arial, sans-serif",
  },

  center: {
    minHeight: "100vh",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 15,
    background: "#090E1A",
    color: "#00D4FF",
  },

  loader: {
    width: 35,
    height: 35,
    border: "3px solid #26364D",
    borderTopColor: "#00D4FF",
    borderRadius: "50%",
    animation: "spin 1s linear infinite",
  },

  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 15,
    paddingBottom: 20,
    borderBottom: "1px solid #26364D",
  },

  logo: {
    color: "#00D4FF",
    fontSize: 28,
    fontWeight: 900,
    letterSpacing: 2,
  },

  tagline: {
    color: "#AAB6C8",
    fontSize: 12,
  },

  backButton: {
    padding: "10px 16px",
    borderRadius: 10,
    border: "1px solid #00D4FF",
    background: "rgba(0,212,255,0.08)",
    color: "#00D4FF",
    fontWeight: 800,
    cursor: "pointer",
  },

  hero: {
    marginTop: 28,
    padding: "28px 24px",
    border: "1px solid #26364D",
    borderRadius: 20,
    background:
      "radial-gradient(circle at 90% 0%, rgba(0,212,255,0.15), transparent 45%), #111B2B",
  },

  eyebrow: {
    color: "#00D4FF",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: 2,
  },

  title: {
    color: "#FFFFFF",
    fontSize: 27,
    fontWeight: 900,
    margin: "10px 0",
  },

  subtitle: {
    color: "#AAB6C8",
    fontSize: 14,
    lineHeight: 2,
    maxWidth: 650,
  },

  balanceCard: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 18,
    marginTop: 18,
    padding: 23,
    border: "1px solid rgba(0,212,255,0.35)",
    borderRadius: 18,
    background: "rgba(0,212,255,0.06)",
  },

  balanceLabel: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: 900,
  },

  balanceDescription: {
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.9,
    marginTop: 7,
  },

  balanceNumber: {
    color: "#00D4FF",
    fontSize: 42,
    fontWeight: 900,
    minWidth: 75,
    textAlign: "center",
  },

  formCard: {
    marginTop: 20,
    padding: 25,
    border: "1px solid #26364D",
    borderRadius: 18,
    background: "#111B2B",
  },

  cardIcon: {
    color: "#FF4D8D",
    fontSize: 28,
  },

  cardTitle: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: 900,
    marginTop: 8,
  },

  cardDescription: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.9,
    margin: "8px 0 22px",
  },

  label: {
    display: "block",
    color: "#E7EDF5",
    fontSize: 13,
    fontWeight: 800,
    marginBottom: 9,
  },

  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: "15px 14px",
    border: "1px solid #344760",
    borderRadius: 11,
    outline: "none",
    background: "#090E1A",
    color: "#FFFFFF",
    fontSize: 15,
    fontWeight: 800,
    letterSpacing: 1,
  },

  submitButton: {
    width: "100%",
    marginTop: 15,
    padding: 15,
    border: "none",
    borderRadius: 11,
    background: "#00D4FF",
    color: "#090E1A",
    fontSize: 14,
    fontWeight: 900,
    cursor: "pointer",
  },

  errorBox: {
    marginTop: 16,
    padding: 13,
    borderRadius: 10,
    border: "1px solid rgba(255,77,141,0.4)",
    background: "rgba(255,77,141,0.08)",
    color: "#FF8AB1",
    fontSize: 13,
    lineHeight: 1.8,
  },

  successBox: {
    marginTop: 16,
    padding: 15,
    borderRadius: 10,
    border: "1px solid rgba(0,212,255,0.4)",
    background: "rgba(0,212,255,0.08)",
    color: "#9BEFFF",
    fontSize: 13,
    lineHeight: 1.9,
  },

  rewardDetails: {
    marginTop: 10,
    paddingTop: 10,
    borderTop: "1px solid rgba(0,212,255,0.2)",
  },

  infoCard: {
    marginTop: 20,
    padding: 23,
    border: "1px solid #26364D",
    borderRadius: 18,
    background: "#111B2B",
  },

  infoTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    fontWeight: 900,
    marginBottom: 13,
  },

  infoList: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 2.2,
    paddingRight: 20,
  },

  footer: {
    marginTop: 35,
    paddingTop: 18,
    borderTop: "1px solid #26364D",
    color: "#718096",
    fontSize: 11,
    textAlign: "center",
  },
};
