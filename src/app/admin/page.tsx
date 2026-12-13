"use client";

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import { auth } from "@/lib/firebase";

const OWNER_UID = "gxqipptAHOPYKO99vbwfY2Zzfo02";

export default function AdminPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);
  const [message, setMessage] = useState("");
  const [studentCount, setStudentCount] = useState<number | null>(null);
  const [pendingCount, setPendingCount] = useState<number | null>(null);
  const [activeCount, setActiveCount] = useState<number | null>(null);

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

        const token = await current.getIdToken(true);

        const response = await fetch("/api/admin/students", {
          headers: {
            Authorization: `Bearer ${token}`,
          },
          cache: "no-store",
        });

        const result = await response.json();

        if (!response.ok || result.success !== true) {
          throw new Error("تعذر تحميل إحصائيات الطلاب.");
        }

        const students = Array.isArray(result.students)
          ? result.students
          : [];

        if (!alive) return;

        setStudentCount(students.length);
        setPendingCount(
          students.filter(
            (student: { status: string }) =>
              student.status === "pending"
          ).length
        );
        setActiveCount(
          students.filter(
            (student: { status: string }) =>
              student.status === "active"
          ).length
        );

        if (result.hasMore) {
          setMessage(
            "الإحصائيات تعرض أول 200 طالب فقط حاليًا."
          );
        }
      } catch {
        if (alive) {
          setMessage(
            "تعذر تحميل بعض الإحصائيات. يمكنك فتح إدارة الطلاب للتحديث."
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
  }, [router]);

  async function logout() {
    if (loggingOut) return;

    setLoggingOut(true);

    try {
      await signOut(auth);
      router.replace("/login");
    } catch {
      setMessage("تعذر تسجيل الخروج. حاول مرة أخرى.");
      setLoggingOut(false);
    }
  }

  if (loading) {
    return (
      <main style={styles.center}>
        <div style={styles.loader}>
          <div style={styles.spinner} />
          <p>جاري التحقق وتحميل لوحة المالك...</p>
        </div>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main style={styles.center}>
        <section style={styles.errorCard}>
          <h2>تعذر فتح لوحة المالك</h2>
          <p>هذا الحساب غير مصرح له بالدخول إلى هذه الصفحة.</p>
          <button
            style={styles.button}
            onClick={() => router.replace("/dashboard")}
          >
            العودة
          </button>
        </section>
      </main>
    );
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1 style={styles.logo}>ACADEON CONTROL</h1>
          <p style={styles.muted}>مركز إدارة المنصة</p>
        </div>

        <button
          style={styles.logoutButton}
          onClick={logout}
          disabled={loggingOut}
        >
          {loggingOut ? "جاري الخروج..." : "تسجيل الخروج"}
        </button>
      </header>

      <section style={styles.welcome}>
        <span style={styles.eyebrow}>OWNER DASHBOARD</span>
        <h2 style={styles.welcomeTitle}>
          مرحبًا بك في مركز التحكم
        </h2>
        <p style={styles.muted}>
          تحكم في الطلاب والأدوات والامتحانات والاشتراكات وأكواد التفعيل من مكان واحد.
        </p>
      </section>

      {message && (
        <div style={styles.message} role="status">
          {message}
        </div>
      )}

      <section style={styles.statsGrid}>
        <div style={styles.statCard}>
          <span style={styles.statLabel}>إجمالي الطلاب</span>
          <strong style={styles.statNumber}>
            {studentCount ?? "—"}
          </strong>
        </div>

        <div style={styles.statCard}>
          <span style={styles.statLabel}>حسابات نشطة</span>
          <strong style={styles.statNumber}>
            {activeCount ?? "—"}
          </strong>
        </div>

        <div style={styles.statCard}>
          <span style={styles.statLabel}>قيد المراجعة</span>
          <strong style={styles.statNumber}>
            {pendingCount ?? "—"}
          </strong>
        </div>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            STUDENT MANAGEMENT
          </span>
          <h2 style={styles.managementTitle}>إدارة الطلاب</h2>
          <p style={styles.muted}>
            البحث عن الطلاب وتعديل الاسم والصف الدراسي وتفعيل الحسابات أو تعليقها.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/students")}
        >
          فتح إدارة الطلاب ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            PLATFORM MANAGEMENT
          </span>
          <h2 style={styles.managementTitle}>إدارة أدوات المنصة</h2>
          <p style={styles.muted}>
            تشغيل الأدوات وإيقافها وتحديد المجاني والمدفوع والأسعار وحدود الاستخدام.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/tools")}
        >
          فتح إدارة الأدوات ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            EXAM MANAGEMENT
          </span>
          <h2 style={styles.managementTitle}>إدارة الامتحانات</h2>
          <p style={styles.muted}>
            إنشاء الامتحانات وتعديل الأسئلة وتحديد المدة والمحاولات ونشرها للطلاب.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/exams")}
        >
          فتح إدارة الامتحانات ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            QUESTION BANK
          </span>
          <h2 style={styles.managementTitle}>بنك الأسئلة</h2>
          <p style={styles.muted}>
            إضافة الأسئلة وتعديلها وحذفها وتصنيفها حسب الصف والمادة والوحدة ومستوى الصعوبة.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/question-bank")}
        >
          فتح بنك الأسئلة ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            SUBSCRIPTION MANAGEMENT
          </span>
          <h2 style={styles.managementTitle}>
            إدارة الاشتراكات والمدفوعات
          </h2>
          <p style={styles.muted}>
            مراجعة طلبات الطلاب والتحقق من تحويلات فودافون كاش والموافقة أو الرفض.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/subscriptions")}
        >
          مراجعة طلبات الاشتراك ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            SUBSCRIPTION SETTINGS
          </span>
          <h2 style={styles.managementTitle}>
            إعدادات الباقات والدفع
          </h2>
          <p style={styles.muted}>
            تعديل رقم فودافون كاش والتعليمات وأسعار ومدد الباقات.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() =>
            router.push("/admin/subscriptions/settings")
          }
        >
          فتح إعدادات الاشتراكات ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            ACTIVATION CODE MANAGEMENT
          </span>
          <h2 style={styles.managementTitle}>
            إدارة أكواد التفعيل والأرصدة
          </h2>
          <p style={styles.muted}>
            إنشاء أكواد تمنح رصيد استخدام أو مدة اشتراك أو الاثنين معًا،
            ومتابعة الأكواد المستخدمة وإلغاء غير المستخدم منها.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/activation-codes")}
        >
          فتح إدارة أكواد التفعيل ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            NOTIFICATION MANAGEMENT
          </span>
          <h2 style={styles.managementTitle}>
            إدارة إشعارات الطلاب
          </h2>
          <p style={styles.muted}>
            إرسال إشعارات جماعية لكل الطلاب أو لصف وحالة محددين،
            ومعاينة العدد ومراجعة سجل الحملات.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/notifications")}
        >
          فتح إدارة الإشعارات ←
        </button>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>
            EDUCATIONAL LIBRARY
          </span>
          <h2 style={styles.managementTitle}>
            إدارة المكتبة التعليمية
          </h2>
          <p style={styles.muted}>
            إضافة وتعديل وحذف المحتوى التعليمي النصي والصور وروابط الفيديو،
            وتنظيمه حسب الصف والتصنيف والتحكم في نشره للطلاب.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/library")}
        >
          فتح إدارة المكتبة ←
        </button>
      </section>

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#090E1A",
    color: "#E7EDF5",
    padding: "22px 15px 40px",
    fontFamily: "Arial, sans-serif",
    maxWidth: "950px",
    margin: "auto",
    direction: "rtl",
  },
  center: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#090E1A",
    color: "#E7EDF5",
    padding: 20,
    direction: "rtl",
  },
  loader: {
    textAlign: "center",
    color: "#00D4FF",
  },
  spinner: {
    width: 34,
    height: 34,
    border: "3px solid #26364D",
    borderTopColor: "#00D4FF",
    borderRadius: "50%",
    margin: "0 auto 15px",
  },
  errorCard: {
    width: "100%",
    maxWidth: 420,
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 16,
    padding: 24,
    textAlign: "center",
    lineHeight: 1.8,
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 14,
    borderBottom: "1px solid #26364D",
    paddingBottom: 18,
  },
  logo: {
    color: "#00D4FF",
    fontSize: 21,
    margin: "0 0 7px",
    letterSpacing: 1,
  },
  muted: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.8,
    margin: "5px 0",
    overflowWrap: "anywhere",
  },
  welcome: {
    padding: "27px 0 12px",
  },
  eyebrow: {
    color: "#FF4D8D",
    fontSize: 11,
    fontWeight: 700,
    letterSpacing: 2,
  },
  welcomeTitle: {
    fontSize: 23,
    margin: "10px 0",
    color: "#E7EDF5",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
    gap: 12,
    margin: "20px 0 30px",
  },
  statCard: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 14,
    padding: 18,
  },
  statLabel: {
    display: "block",
    color: "#AAB6C8",
    fontSize: 13,
    marginBottom: 10,
  },
  statNumber: {
    display: "block",
    color: "#00D4FF",
    fontSize: 27,
  },
  managementCard: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 18,
    padding: 20,
    margin: "18px 0 20px",
    background: "linear-gradient(135deg, #132B40, #111B2B)",
    border: "1px solid #176080",
    borderRadius: 16,
  },
  managementEyebrow: {
    color: "#FF4D8D",
    fontSize: 10,
    fontWeight: 800,
    letterSpacing: 2,
  },
  managementTitle: {
    color: "#00D4FF",
    fontSize: 20,
    margin: "8px 0",
  },
  toolsButton: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: 10,
    padding: "13px 17px",
    cursor: "pointer",
    fontWeight: 800,
    fontSize: 13,
  },
  button: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 9,
    padding: "10px 13px",
    cursor: "pointer",
  },
  logoutButton: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 9,
    padding: "10px 13px",
    cursor: "pointer",
  },
  message: {
    background: "#10283A",
    border: "1px solid #176080",
    borderRadius: 10,
    color: "#8DEAFF",
    padding: 12,
    marginBottom: 16,
    fontSize: 13,
    lineHeight: 1.8,
  },
  footer: {
    textAlign: "center",
    color: "#63748D",
    fontSize: 11,
    marginTop: 35,
  },
};
