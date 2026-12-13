"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useRouter } from "next/navigation";

import { auth } from "@/lib/firebase";
import StudentNavigation from "@/components/StudentNavigation";

type ExamAttempt = {
  id: string;
  examId: string;
  title: string;
  status: "submitted" | "timed_out" | "in_progress" | "unknown";
  score: number | null;
  correctCount: number | null;
  totalQuestions: number | null;
  durationMinutes: number | null;
  startedAt: number | null;
  submittedAt: number | null;
};

export default function ExamHistoryPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [attempts, setAttempts] = useState<ExamAttempt[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadHistory = useCallback(async () => {
    if (!user) return;

    setLoading(true);
    setError("");

    try {
      const token = await user.getIdToken();

      const response = await fetch("/api/exams/history", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "تعذر تحميل السجل.");
      }

      setAttempts(
        Array.isArray(data.attempts) ? data.attempts : []
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء تحميل سجل الامتحانات."
      );
    } finally {
      setLoading(false);
    }
  }, [user]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        router.replace("/login");
        return;
      }

      try {
        await currentUser.reload();

        if (!currentUser.emailVerified) {
          router.replace("/login");
          return;
        }

        setUser(auth.currentUser);
      } catch {
        setError("تعذر التحقق من الحساب.");
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (user) {
      void loadHistory();
    }
  }, [user, loadHistory]);

  function formatDate(value: number | null) {
    if (!value) return "غير متاح";

    return new Date(value).toLocaleString("ar-EG", {
      dateStyle: "medium",
      timeStyle: "short",
    });
  }

  function statusLabel(status: ExamAttempt["status"]) {
    if (status === "submitted") return "تم التسليم";
    if (status === "timed_out") return "انتهى الوقت";
    if (status === "in_progress") return "محاولة غير مكتملة";
    return "حالة غير معروفة";
  }

  function statusColor(status: ExamAttempt["status"]) {
    if (status === "submitted") return "#62E6B4";
    if (status === "timed_out") return "#FF9CB9";
    if (status === "in_progress") return "#FFD477";
    return "#AAB6C8";
  }

  if (!user && loading) {
    return (
      <main style={styles.center}>
        جاري التحقق من حسابك...
      </main>
    );
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <div style={styles.logo}>ACADEON</div>
          <p style={styles.muted}>EXAM HISTORY</p>
        </div>

        <button
          style={styles.backButton}
          onClick={() => router.push("/dashboard/exams")}
        >
          العودة للامتحانات
        </button>
      </header>

      <StudentNavigation />

      <section style={styles.hero}>
        <span style={styles.eyebrow}>YOUR PROGRESS</span>
        <h1 style={styles.title}>سجل محاولات الامتحانات</h1>
        <p style={styles.muted}>
          تابع نتائجك السابقة وحالة كل محاولة.
        </p>
      </section>

      {error && (
        <div style={styles.error}>
          {error}
        </div>
      )}

      <div style={styles.toolbar}>
        <strong>آخر 50 محاولة</strong>

        <button
          style={styles.refreshButton}
          onClick={() => void loadHistory()}
          disabled={loading || !user}
        >
          {loading ? "جاري التحديث..." : "تحديث السجل"}
        </button>
      </div>

      {loading ? (
        <div style={styles.empty}>
          جاري تحميل سجل الامتحانات...
        </div>
      ) : attempts.length === 0 ? (
        <div style={styles.empty}>
          <div style={styles.emptyIcon}>✦</div>
          <h2>لا توجد محاولات سابقة</h2>
          <p style={styles.muted}>
            عندما تبدأ امتحانًا ستظهر محاولتك هنا.
          </p>
          <button
            style={styles.primaryButton}
            onClick={() => router.push("/dashboard/exams")}
          >
            تصفح الامتحانات
          </button>
        </div>
      ) : (
        <section style={styles.list}>
          {attempts.map((attempt) => (
            <article key={attempt.id} style={styles.card}>
              <div style={styles.cardHeader}>
                <div>
                  <h2 style={styles.examTitle}>
                    {attempt.title}
                  </h2>
                  <p style={styles.date}>
                    بدأ: {formatDate(attempt.startedAt)}
                  </p>
                </div>

                <span
                  style={{
                    ...styles.status,
                    color: statusColor(attempt.status),
                  }}
                >
                  {statusLabel(attempt.status)}
                </span>
              </div>

              <div style={styles.stats}>
                <div style={styles.stat}>
                  <span>النتيجة</span>
                  <strong>
                    {attempt.score === null
                      ? "—"
                      : `${attempt.score}%`}
                  </strong>
                </div>

                <div style={styles.stat}>
                  <span>الإجابات الصحيحة</span>
                  <strong>
                    {attempt.correctCount === null
                      ? "—"
                      : attempt.correctCount}
                  </strong>
                </div>

                <div style={styles.stat}>
                  <span>عدد الأسئلة</span>
                  <strong>
                    {attempt.totalQuestions ?? "—"}
                  </strong>
                </div>
              </div>

              <div style={styles.footer}>
                <span>
                  مدة الامتحان:{" "}
                  {attempt.durationMinutes
                    ? `${attempt.durationMinutes} دقيقة`
                    : "غير محددة"}
                </span>

                <span>
                  التسليم: {formatDate(attempt.submittedAt)}
                </span>
              </div>
            </article>
          ))}
        </section>
      )}
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#090E1A",
    color: "#E7EDF5",
    padding: "22px 15px 45px",
    maxWidth: 950,
    margin: "auto",
    fontFamily: "Arial, sans-serif",
  },
  center: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#090E1A",
    color: "#00D4FF",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    borderBottom: "1px solid #26364D",
    paddingBottom: 17,
  },
  logo: {
    color: "#00D4FF",
    fontSize: 22,
    fontWeight: 900,
  },
  muted: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.8,
  },
  backButton: {
    background: "#172438",
    color: "#E7EDF5",
    border: "1px solid #26364D",
    padding: "11px 14px",
    borderRadius: 10,
    cursor: "pointer",
  },
  hero: {
    padding: "27px 0 15px",
  },
  eyebrow: {
    color: "#FF4D8D",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 2,
  },
  title: {
    fontSize: 25,
    margin: "10px 0",
  },
  toolbar: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    margin: "15px 0",
  },
  refreshButton: {
    background: "#172438",
    color: "#00D4FF",
    border: "1px solid #176080",
    padding: "10px 14px",
    borderRadius: 9,
    cursor: "pointer",
  },
  error: {
    background: "#482535",
    color: "#FFB1C7",
    padding: 13,
    borderRadius: 10,
    margin: "15px 0",
  },
  empty: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 25,
    textAlign: "center",
    marginTop: 15,
    lineHeight: 1.8,
  },
  emptyIcon: {
    color: "#00D4FF",
    fontSize: 30,
  },
  primaryButton: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    padding: "12px 18px",
    borderRadius: 10,
    fontWeight: 800,
    cursor: "pointer",
  },
  list: {
    display: "grid",
    gap: 13,
  },
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 17,
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: 12,
  },
  examTitle: {
    fontSize: 17,
    margin: "0 0 7px",
  },
  date: {
    color: "#AAB6C8",
    fontSize: 12,
    margin: 0,
  },
  status: {
    fontSize: 12,
    fontWeight: 800,
  },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(3, minmax(0, 1fr))",
    gap: 10,
    margin: "17px 0",
  },
  stat: {
    background: "#172438",
    borderRadius: 10,
    padding: 12,
    display: "grid",
    gap: 8,
    textAlign: "center",
  },
  footer: {
    borderTop: "1px solid #26364D",
    paddingTop: 12,
    display: "flex",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 10,
    color: "#AAB6C8",
    fontSize: 11,
  },
};
