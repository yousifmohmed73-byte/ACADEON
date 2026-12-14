
"use client";

import { useEffect, useState } from "react";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { useRouter } from "next/navigation";

import { auth } from "@/lib/firebase";
import {
  getDashboardSummary,
  type DashboardSummary,
} from "@/lib/dashboard-summary";

import StudentNavigation from "@/components/StudentNavigation";
import DashboardStatCard from "@/components/DashboardStatCard";

const OWNER_UID = "ytqgQ1dJ5zOcuE35AcDGM23F7uq2";

export default function DashboardPage() {
  const router = useRouter();

  const [summary, setSummary] =
    useState<DashboardSummary | null>(null);

  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [loggingOut, setLoggingOut] = useState(false);

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        if (!active) return;

        if (!user) {
          router.replace("/login");
          return;
        }

        try {
          await user.reload();

          if (!active) return;

          const currentUser = auth.currentUser;

          if (!currentUser) {
            router.replace("/login");
            return;
          }

          // المدير ينتقل مباشرة إلى لوحة الإدارة.
          // لا يُشترط تأكيد البريد لحساب المدير.
          if (currentUser.uid === OWNER_UID) {
            router.replace("/admin");
            return;
          }

          // تأكيد البريد مطلوب للطلاب فقط.
          if (!currentUser.emailVerified) {
            await signOut(auth);

            if (active) {
              router.replace("/login");
            }

            return;
          }

          const data = await getDashboardSummary(
            currentUser.uid
          );

          if (!active) return;

          // منع أي حساب إداري آخر من استخدام لوحة الطالب.
          if (
            data.role === "owner" ||
            data.role === "admin"
          ) {
            router.replace("/admin");
            return;
          }

          if (data.role !== "student") {
            await signOut(auth);

            if (active) {
              router.replace("/login");
            }

            return;
          }

          setSummary(data);
          setError("");
        } catch {
          if (active) {
            setError(
              "تعذر تحميل بيانات حسابك. تأكد من اتصال الإنترنت وحاول مرة أخرى."
            );
          }
        } finally {
          if (active) {
            setLoading(false);
          }
        }
      }
    );

    return () => {
      active = false;
      unsubscribe();
    };
  }, [router]);

  async function handleLogout() {
    if (loggingOut) return;

    try {
      setLoggingOut(true);
      await signOut(auth);
      router.replace("/login");
    } catch {
      setError("تعذر تسجيل الخروج. حاول مرة أخرى.");
      setLoggingOut(false);
    }
  }

  if (loading) {
    return (
      <main style={styles.center}>
        <div style={styles.loader} />
        <p>جاري تجهيز لوحة الطالب...</p>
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
          onClick={handleLogout}
          disabled={loggingOut}
          style={styles.logoutButton}
        >
          {loggingOut ? "جاري الخروج..." : "تسجيل الخروج"}
        </button>
      </header>

      <StudentNavigation />

      {error ? (
        <section style={styles.errorCard}>
          <h2 style={styles.errorTitle}>
            حدثت مشكلة
          </h2>

          <p style={styles.error}>
            {error}
          </p>

          <button
            type="button"
            onClick={() => window.location.reload()}
            style={styles.retryButton}
          >
            إعادة المحاولة
          </button>
        </section>
      ) : summary ? (
        <>
          <section style={styles.welcome}>
            <div style={styles.welcomeTop}>
              <div>
                <p style={styles.eyebrow}>
                  STUDENT DASHBOARD
                </p>

                <h1 style={styles.title}>
                  أهلًا، {summary.name || "طالب ACADEON"}
                </h1>

                <p style={styles.subtitle}>
                  سعيدون بوجودك معنا. استعد لرحلة تعليمية
                  أكثر ذكاءً.
                </p>
              </div>

              <div style={styles.avatar}>
                {summary.name?.trim()
                  ? summary.name.trim().charAt(0)
                  : "A"}
              </div>
            </div>

            <div style={styles.profileDetails}>
              <div style={styles.detailItem}>
                <span style={styles.detailLabel}>
                  البريد الإلكتروني
                </span>
                <strong style={styles.detailValue}>
                  {summary.email || "غير متوفر"}
                </strong>
              </div>

              <div style={styles.detailItem}>
                <span style={styles.detailLabel}>
                  الصف الدراسي
                </span>
                <strong style={styles.detailValue}>
                  {summary.grade || "غير محدد"}
                </strong>
              </div>
            </div>
          </section>

          {summary.status !== "active" && (
            <section
              style={
                summary.status === "suspended"
                  ? styles.suspendedNotice
                  : styles.pendingNotice
              }
            >
              <div style={styles.noticeIcon}>
                {summary.status === "suspended"
                  ? "!"
                  : "◷"}
              </div>

              <div>
                <h2 style={styles.noticeTitle}>
                  {summary.status === "suspended"
                    ? "الحساب موقوف مؤقتًا"
                    : "حسابك ينتظر موافقة الإدارة"}
                </h2>

                <p style={styles.noticeText}>
                  {summary.status === "suspended"
                    ? "تم تعليق حسابك مؤقتًا. يرجى التواصل مع إدارة ACADEON لمعرفة التفاصيل."
                    : "تم استلام تسجيلك. ستتمكن من استخدام الأدوات التعليمية بعد مراجعة حسابك والموافقة عليه."}
                </p>
              </div>
            </section>
          )}

          <section style={styles.statsSection}>
            <div style={styles.sectionHeading}>
              <div>
                <p style={styles.eyebrow}>
                  YOUR OVERVIEW
                </p>

                <h2 style={styles.sectionTitle}>
                  ملخص حسابك
                </h2>
              </div>

              <span style={styles.sectionMark}>
                ACADEON
              </span>
            </div>

            <div style={styles.grid}>
              <DashboardStatCard
                title="النتائج المحفوظة"
                value={String(summary.resultsCount)}
                description="كل نتائجك السابقة في مكان واحد"
                href="/dashboard/history"
              />

              <DashboardStatCard
                title="الإشعارات الجديدة"
                value={String(
                  summary.unreadNotificationsCount
                )}
                description="تابع آخر إشعارات حسابك"
                href="/dashboard/notifications"
              />

              <DashboardStatCard
                title="الأدوات التعليمية"
                value="ACADEON"
                description="انتقل إلى أدواتك التعليمية"
                href="/dashboard/tools"
              />

              <DashboardStatCard
                title="ملفي الشخصي"
                value="حسابك"
                description="راجع بياناتك الشخصية"
                href="/dashboard/profile"
              />
            </div>
          </section>

          <section style={styles.accountCard}>
            <div style={styles.accountHeader}>
              <h2 style={styles.accountTitle}>
                حالة حسابك
              </h2>

              <span
                style={
                  summary.status === "active"
                    ? styles.activeBadge
                    : summary.status === "suspended"
                    ? styles.suspendedBadge
                    : styles.pendingBadge
                }
              >
                {summary.status === "active"
                  ? "نشط"
                  : summary.status === "suspended"
                  ? "موقوف"
                  : "قيد المراجعة"}
              </span>
            </div>

            <p style={styles.accountDescription}>
              {summary.status === "active"
                ? "حسابك نشط. يمكنك الوصول إلى الأدوات والخدمات المتاحة لحسابك."
                : summary.status === "suspended"
                ? "لا يمكنك استخدام الأدوات حاليًا بسبب إيقاف الحساب."
                : "بعض الخدمات والأدوات لن تكون متاحة حتى توافق الإدارة على حسابك."}
            </p>
          </section>
        </>
      ) : (
        <section style={styles.errorCard}>
          <h2 style={styles.errorTitle}>
            لم يتم العثور على بيانات الحساب
          </h2>

          <p style={styles.error}>
            يرجى تسجيل الدخول مرة أخرى أو التواصل مع الدعم.
          </p>
        </section>
      )}

      <footer style={styles.footer}>
        ACADEON — Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1150,
    margin: "0 auto",
    padding: "24px 18px 35px",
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
    fontFamily: "Cairo, Arial, sans-serif",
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

  logoutButton: {
    padding: "10px 16px",
    borderRadius: 10,
    border: "1px solid rgba(255,77,141,0.4)",
    background: "rgba(255,77,141,0.08)",
    color: "#FF8AB1",
    fontWeight: 800,
    fontSize: 12,
    cursor: "pointer",
  },

  welcome: {
    marginTop: 22,
    padding: 25,
    border: "1px solid #26364D",
    borderRadius: 20,
    background:
      "radial-gradient(circle at 90% 0%, rgba(0,212,255,0.12), transparent 45%), #111B2B",
  },

  welcomeTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 20,
  },

  eyebrow: {
    color: "#00D4FF",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: 2,
    marginBottom: 9,
  },

  title: {
    color: "#FFFFFF",
    fontSize: 27,
    fontWeight: 900,
    overflowWrap: "anywhere",
  },

  subtitle: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 2,
    marginTop: 8,
  },

  avatar: {
    width: 65,
    height: 65,
    minWidth: 65,
    display: "grid",
    placeItems: "center",
    borderRadius: 19,
    border: "1px solid rgba(0,212,255,0.4)",
    background: "rgba(0,212,255,0.1)",
    color: "#00D4FF",
    fontSize: 27,
    fontWeight: 900,
  },

  profileDetails: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 15,
    marginTop: 24,
    paddingTop: 19,
    borderTop: "1px solid #26364D",
  },

  detailItem: {
    display: "flex",
    flexDirection: "column",
    gap: 5,
    minWidth: 0,
  },

  detailLabel: {
    color: "#7F91AA",
    fontSize: 11,
  },

  detailValue: {
    color: "#E7EDF5",
    fontSize: 13,
    overflowWrap: "anywhere",
  },

  pendingNotice: {
    display: "flex",
    alignItems: "flex-start",
    gap: 14,
    marginTop: 18,
    padding: 19,
    borderRadius: 15,
    border: "1px solid #80602D",
    background: "rgba(73,53,27,0.55)",
    color: "#FFD27A",
  },

  suspendedNotice: {
    display: "flex",
    alignItems: "flex-start",
    gap: 14,
    marginTop: 18,
    padding: 19,
    borderRadius: 15,
    border: "1px solid rgba(255,77,141,0.4)",
    background: "rgba(255,77,141,0.08)",
    color: "#FF8AB1",
  },

  noticeIcon: {
    width: 35,
    height: 35,
    minWidth: 35,
    display: "grid",
    placeItems: "center",
    borderRadius: 11,
    background: "rgba(255,255,255,0.07)",
    fontSize: 19,
    fontWeight: 900,
  },

  noticeTitle: {
    fontSize: 15,
    fontWeight: 900,
    marginBottom: 5,
  },

  noticeText: {
    fontSize: 12,
    lineHeight: 2,
  },

  statsSection: {
    marginTop: 32,
  },

  sectionHeading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 12,
    marginBottom: 17,
  },

  sectionTitle: {
    color: "#FFFFFF",
    fontSize: 21,
    fontWeight: 900,
  },

  sectionMark: {
    color: "#53647D",
    fontSize: 10,
    letterSpacing: 2,
    fontWeight: 900,
  },

  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: 14,
  },

  accountCard: {
    marginTop: 22,
    padding: 21,
    border: "1px solid #26364D",
    borderRadius: 16,
    background: "#111B2B",
  },

  accountHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
  },

  accountTitle: {
    color: "#E7EDF5",
    fontSize: 16,
    fontWeight: 900,
  },

  activeBadge: {
    padding: "6px 12px",
    borderRadius: 30,
    background: "rgba(52,211,153,0.12)",
    color: "#34D399",
    fontSize: 11,
    fontWeight: 900,
  },

  pendingBadge: {
    padding: "6px 12px",
    borderRadius: 30,
    background: "rgba(251,191,36,0.12)",
    color: "#FFD27A",
    fontSize: 11,
    fontWeight: 900,
  },

  suspendedBadge: {
    padding: "6px 12px",
    borderRadius: 30,
    background: "rgba(255,77,141,0.12)",
    color: "#FF8AB1",
    fontSize: 11,
    fontWeight: 900,
  },

  accountDescription: {
    marginTop: 12,
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 2,
  },

  errorCard: {
    marginTop: 25,
    padding: 22,
    border: "1px solid rgba(255,77,141,0.35)",
    borderRadius: 16,
    background: "rgba(255,77,141,0.07)",
  },

  errorTitle: {
    color: "#FF8AB1",
    fontSize: 18,
    marginBottom: 8,
  },

  error: {
    color: "#E7EDF5",
    fontSize: 13,
    lineHeight: 2,
  },

  retryButton: {
    marginTop: 15,
    padding: "10px 16px",
    border: 0,
    borderRadius: 10,
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 900,
    cursor: "pointer",
  },

  footer: {
    marginTop: 40,
    paddingTop: 20,
    borderTop: "1px solid #26364D",
    color: "#65758D",
    fontSize: 10,
    textAlign: "center",
    direction: "ltr",
  },
};
