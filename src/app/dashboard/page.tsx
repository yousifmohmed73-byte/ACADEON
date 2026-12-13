"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { useRouter } from "next/navigation";

import { auth } from "@/lib/firebase";
import { getDashboardSummary, type DashboardSummary } from "@/lib/dashboard-summary";
import StudentNavigation from "@/components/StudentNavigation";
import DashboardStatCard from "@/components/DashboardStatCard";

export default function DashboardPage() {
  const router = useRouter();

  const [summary, setSummary] = useState<DashboardSummary | null>(null);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      try {
        await user.reload();

        if (!user.emailVerified) {
          await signOut(auth);
          router.replace("/login");
          return;
        }

        const data = await getDashboardSummary(user.uid);

        if (active) {
          setSummary(data);
        }
      } catch {
        if (active) {
          setError("تعذر تحميل لوحة الطالب. حاول مرة أخرى.");
        }
      } finally {
        if (active) setLoading(false);
      }
    });

    return () => {
      active = false;
      unsubscribe();
    };
  }, [router]);

  if (loading) {
    return (
      <main style={styles.center}>
        جاري تحميل لوحة الطالب...
      </main>
    );
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div style={styles.logo}>ACADEON</div>
        <p style={styles.tagline}>Your Future. Your Knowledge.</p>
      </header>

      <StudentNavigation />

      {error ? (
        <section style={styles.card}>
          <p style={styles.error}>{error}</p>
        </section>
      ) : summary ? (
        <>
          <section style={styles.welcome}>
            <p style={styles.muted}>مرحبًا بك في ACADEON</p>
            <h1 style={styles.title}>
              {summary.name || "طالب ACADEON"}
            </h1>
            <p style={styles.muted}>
              الصف الدراسي: {summary.grade || "غير محدد"}
            </p>
          </section>

          {summary.status !== "active" && (
            <section style={styles.warning}>
              <h2>حسابك قيد المراجعة</h2>
              <p>
                {summary.status === "suspended"
                  ? "تم تعليق حسابك مؤقتًا. يرجى التواصل مع الإدارة."
                  : "ستتمكن من استخدام الأدوات بعد موافقة إدارة ACADEON."}
              </p>
            </section>
          )}

          <h2 style={styles.sectionTitle}>ملخص حسابك</h2>

          <div style={styles.grid}>
            <DashboardStatCard
              title="النتائج المحفوظة"
              value={String(summary.resultsCount)}
              description="نتائجك في سجل الحساب"
              href="/dashboard/history"
            />

            <DashboardStatCard
              title="الإشعارات الجديدة"
              value={String(summary.unreadNotificationsCount)}
              description="إشعارات لم تقرأها بعد"
              href="/dashboard/notifications"
            />

            <DashboardStatCard
              title="الأدوات التعليمية"
              value="ACADEON"
              description="اكتشف أدوات المنصة"
              href="/dashboard/tools"
            />

            <DashboardStatCard
              title="الملف الشخصي"
              value="حسابك"
              description="عرض بيانات حسابك"
              href="/dashboard/profile"
            />
          </div>

          <section style={styles.card}>
            <h2 style={styles.sectionTitle}>حالة الحساب</h2>
            <p style={styles.muted}>
              {summary.status === "active"
                ? "حسابك نشط ويمكنك استخدام الأدوات المتاحة."
                : summary.status === "suspended"
                ? "حسابك معلق حاليًا."
                : "حسابك ينتظر موافقة الإدارة."}
            </p>
          </section>
        </>
      ) : null}
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1000,
    margin: "auto",
    padding: "25px 16px",
    background: "#090E1A",
    color: "#E7EDF5",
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
    paddingBottom: 18,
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
    fontSize: 13,
  },
  welcome: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 16,
    padding: 22,
    marginTop: 20,
  },
  title: {
    color: "#00D4FF",
    fontSize: 27,
    overflowWrap: "anywhere",
  },
  muted: {
    color: "#AAB6C8",
    lineHeight: 1.9,
  },
  sectionTitle: {
    color: "#E7EDF5",
    fontSize: 19,
    marginTop: 25,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: 14,
    marginTop: 15,
  },
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 20,
    marginTop: 18,
  },
  warning: {
    background: "#49351B",
    border: "1px solid #80602D",
    color: "#FFD27A",
    borderRadius: 14,
    padding: 18,
    marginTop: 18,
    lineHeight: 1.8,
  },
  error: {
    color: "#FF8A8A",
    lineHeight: 1.8,
  },
};
