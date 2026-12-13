"use client";

import { useCallback, useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  doc,
  getDocs,
  updateDoc,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

const OWNER_UID = "gxqipptAHOPYKO99vbwfY2Zzfo02";

type StudentStatus = "pending" | "active" | "suspended";

type Student = {
  uid: string;
  name: string;
  email: string;
  grade: string;
  role: string;
  status: StudentStatus;
};

function isStudentStatus(value: unknown): value is StudentStatus {
  return (
    value === "pending" || value === "active" || value === "suspended"
  );
}

const statusLabels: Record<StudentStatus, string> = {
  pending: "قيد المراجعة",
  active: "نشط",
  suspended: "معلّق",
};

export default function AdminPage() {
  const router = useRouter();

  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [message, setMessage] = useState("");
  const [updatingUid, setUpdatingUid] = useState<string | null>(null);
  const [refreshing, setRefreshing] = useState(false);
  const [loggingOut, setLoggingOut] = useState(false);

  const loadStudents = useCallback(async () => {
    const snapshot = await getDocs(collection(db, "users"));

    const list: Student[] = snapshot.docs
      .filter((item) => item.id !== OWNER_UID)
      .map((item) => {
        const data = item.data();

        return {
          uid: item.id,
          name: typeof data.name === "string" ? data.name : "",
          email: typeof data.email === "string" ? data.email : "",
          grade: typeof data.grade === "string" ? data.grade : "",
          role: typeof data.role === "string" ? data.role : "",
          status: isStudentStatus(data.status)
            ? data.status
            : "pending",
        };
      })
      .filter((student) => student.role === "student");

    setStudents(list);
  }, []);

  useEffect(() => {
    let alive = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (alive) {
          setLoading(false);
          router.replace("/login");
        }
        return;
      }

      try {
        await user.reload();

        const refreshedUser = auth.currentUser;

        if (!refreshedUser || refreshedUser.uid !== OWNER_UID) {
          if (alive) {
            setLoading(false);
            router.replace("/dashboard");
          }
          return;
        }

        await refreshedUser.getIdToken(true);

        if (!refreshedUser.emailVerified) {
          if (alive) {
            setLoading(false);
            router.replace("/dashboard");
          }
          return;
        }

        if (!alive) return;

        setAuthorized(true);

        try {
          await loadStudents();
        } catch {
          if (alive) {
            setMessage(
              "تعذر تحميل الطلاب. تأكد من اتصال الإنترنت وقواعد Firestore."
            );
          }
        }
      } catch {
        if (alive) {
          setMessage(
            "تعذر التحقق من صلاحيات المالك. حاول تسجيل الدخول مرة أخرى."
          );
        }
      } finally {
        if (alive) {
          setLoading(false);
        }
      }
    });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [router, loadStudents]);

  async function changeStatus(
    uid: string,
    status: StudentStatus
  ) {
    if (uid === OWNER_UID) return;

    if (
      status !== "pending" &&
      status !== "active" &&
      status !== "suspended"
    ) {
      return;
    }

    if (updatingUid) return;

    const student = students.find((item) => item.uid === uid);

    if (!student || student.role !== "student") return;

    setUpdatingUid(uid);
    setMessage("");

    try {
      await updateDoc(doc(db, "users", uid), { status });

      setStudents((previous) =>
        previous.map((item) =>
          item.uid === uid ? { ...item, status } : item
        )
      );

      setMessage("تم تحديث حالة حساب الطالب بنجاح.");
    } catch {
      setMessage(
        "لم نتمكن من تحديث الحساب. راجع اتصال الإنترنت وقواعد Firestore."
      );
    } finally {
      setUpdatingUid(null);
    }
  }

  async function refreshStudents() {
    if (refreshing || !authorized) return;

    setRefreshing(true);
    setMessage("");

    try {
      await loadStudents();
      setMessage("تم تحديث قائمة الطلاب.");
    } catch {
      setMessage("تعذر تحديث قائمة الطلاب.");
    } finally {
      setRefreshing(false);
    }
  }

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

  const pendingCount = students.filter(
    (student) => student.status === "pending"
  ).length;

  const activeCount = students.filter(
    (student) => student.status === "active"
  ).length;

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
          <p>
            {message || "هذا الحساب غير مصرح له بالدخول إلى هذه الصفحة."}
          </p>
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
        <h2 style={styles.welcomeTitle}>مرحبًا بك في مركز التحكم</h2>
        <p style={styles.muted}>
          من هنا تبدأ إدارة حسابات الطلاب ومتابعة المنصة.
        </p>
      </section>

      <section style={styles.managementCard}>
        <div>
          <span style={styles.managementEyebrow}>PLATFORM MANAGEMENT</span>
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
          <span style={styles.managementEyebrow}>EXAM MANAGEMENT</span>
          <h2 style={styles.managementTitle}>إدارة الامتحانات</h2>
          <p style={styles.muted}>
            إنشاء الامتحانات وتعديل الأسئلة وتحديد المدة وعدد المحاولات ونشرها للطلاب.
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
            SUBSCRIPTION MANAGEMENT
          </span>
          <h2 style={styles.managementTitle}>
            إدارة الاشتراكات والمدفوعات
          </h2>
          <p style={styles.muted}>
            مراجعة طلبات الطلاب والتحقق من تحويلات فودافون كاش
            والموافقة على الاشتراكات أو رفضها.
          </p>
        </div>

        <button
          style={styles.toolsButton}
          onClick={() => router.push("/admin/subscriptions")}
        >
          مراجعة طلبات الاشتراك ←
        </button>
      </section>

      <section style={styles.statsGrid}>
        <div style={styles.statCard}>
          <span style={styles.statLabel}>إجمالي الطلاب</span>
          <strong style={styles.statNumber}>{students.length}</strong>
        </div>

        <div style={styles.statCard}>
          <span style={styles.statLabel}>حسابات نشطة</span>
          <strong style={styles.statNumber}>{activeCount}</strong>
        </div>

        <div style={styles.statCard}>
          <span style={styles.statLabel}>قيد المراجعة</span>
          <strong style={styles.statNumber}>{pendingCount}</strong>
        </div>
      </section>

      <section style={styles.sectionHeader}>
        <div>
          <h2 style={styles.sectionTitle}>إدارة الطلاب</h2>
          <p style={styles.muted}>
            مراجعة الحسابات وتغيير حالة كل طالب.
          </p>
        </div>

        <button
          style={styles.button}
          onClick={refreshStudents}
          disabled={refreshing}
        >
          {refreshing ? "جاري التحديث..." : "تحديث"}
        </button>
      </section>

      {message && (
        <div style={styles.message} role="status">
          {message}
        </div>
      )}

      {students.length === 0 ? (
        <section style={styles.empty}>
          <h3>لا يوجد طلاب حتى الآن</h3>
          <p style={styles.muted}>
            ستظهر حسابات الطلاب هنا بعد التسجيل.
          </p>
        </section>
      ) : (
        <section style={styles.studentsList}>
          {students.map((student) => {
            const isUpdating = updatingUid === student.uid;

            return (
              <article key={student.uid} style={styles.studentCard}>
                <div style={styles.studentTop}>
                  <div style={styles.avatar}>
                    {(student.name || "ط").charAt(0)}
                  </div>

                  <div style={styles.studentInfo}>
                    <h3 style={styles.studentName}>
                      {student.name || "طالب بدون اسم"}
                    </h3>
                    <p style={styles.email}>{student.email}</p>
                  </div>

                  <span style={styles.statusBadge(student.status)}>
                    {statusLabels[student.status]}
                  </span>
                </div>

                <div style={styles.studentDetails}>
                  <span>
                    الصف: {student.grade || "غير محدد"}
                  </span>
                  <span>نوع الحساب: طالب</span>
                </div>

                <div style={styles.actions}>
                  {student.status !== "active" && (
                    <button
                      style={styles.activateButton}
                      onClick={() =>
                        changeStatus(student.uid, "active")
                      }
                      disabled={Boolean(updatingUid)}
                    >
                      {isUpdating ? "جاري التحديث..." : "تفعيل الحساب"}
                    </button>
                  )}

                  {student.status !== "suspended" && (
                    <button
                      style={styles.suspendButton}
                      onClick={() =>
                        changeStatus(student.uid, "suspended")
                      }
                      disabled={Boolean(updatingUid)}
                    >
                      تعليق الحساب
                    </button>
                  )}

                  {student.status !== "pending" && (
                    <button
                      style={styles.button}
                      onClick={() =>
                        changeStatus(student.uid, "pending")
                      }
                      disabled={Boolean(updatingUid)}
                    >
                      إعادة للمراجعة
                    </button>
                  )}
                </div>
              </article>
            );
          })}
        </section>
      )}

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles = {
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
    padding: "20px",
    direction: "rtl",
  },
  loader: {
    textAlign: "center",
    color: "#00D4FF",
  },
  spinner: {
    width: "34px",
    height: "34px",
    border: "3px solid #26364D",
    borderTopColor: "#00D4FF",
    borderRadius: "50%",
    margin: "0 auto 15px",
  },
  errorCard: {
    width: "100%",
    maxWidth: "420px",
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "16px",
    padding: "24px",
    textAlign: "center",
    lineHeight: 1.8,
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "14px",
    borderBottom: "1px solid #26364D",
    paddingBottom: "18px",
  },
  logo: {
    color: "#00D4FF",
    fontSize: "21px",
    margin: "0 0 7px",
    letterSpacing: "1px",
  },
  muted: {
    color: "#AAB6C8",
    fontSize: "13px",
    lineHeight: 1.8,
    margin: "5px 0",
    overflowWrap: "anywhere",
  },
  welcome: {
    padding: "27px 0 12px",
  },
  eyebrow: {
    color: "#FF4D8D",
    fontSize: "11px",
    fontWeight: 700,
    letterSpacing: "2px",
  },
  welcomeTitle: {
    fontSize: "23px",
    margin: "10px 0",
    color: "#E7EDF5",
  },
  managementCard: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "18px",
    padding: "20px",
    margin: "18px 0 20px",
    background: "linear-gradient(135deg, #132B40, #111B2B)",
    border: "1px solid #176080",
    borderRadius: "16px",
  },
  managementEyebrow: {
    color: "#FF4D8D",
    fontSize: "10px",
    fontWeight: 800,
    letterSpacing: "2px",
  },
  managementTitle: {
    color: "#00D4FF",
    fontSize: "20px",
    margin: "8px 0",
  },
  toolsButton: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: "10px",
    padding: "13px 17px",
    cursor: "pointer",
    fontWeight: 800,
    fontSize: "13px",
  },
  statsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(145px, 1fr))",
    gap: "12px",
    margin: "20px 0 30px",
  },
  statCard: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "14px",
    padding: "18px",
  },
  statLabel: {
    display: "block",
    color: "#AAB6C8",
    fontSize: "13px",
    marginBottom: "10px",
  },
  statNumber: {
    display: "block",
    color: "#00D4FF",
    fontSize: "27px",
  },
  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: "12px",
    marginBottom: "16px",
  },
  sectionTitle: {
    margin: "0 0 6px",
    fontSize: "20px",
  },
  message: {
    background: "#10283A",
    border: "1px solid #176080",
    borderRadius: "10px",
    color: "#8DEAFF",
    padding: "12px",
    marginBottom: "16px",
    fontSize: "13px",
    lineHeight: 1.8,
    overflowWrap: "anywhere",
  },
  empty: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "14px",
    padding: "25px",
    textAlign: "center",
  },
  studentsList: {
    display: "grid",
    gap: "13px",
  },
  studentCard: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "15px",
    padding: "17px",
    overflow: "hidden",
  },
  studentTop: {
    display: "flex",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
  },
  avatar: {
    width: "43px",
    height: "43px",
    borderRadius: "13px",
    background: "#17364A",
    color: "#00D4FF",
    display: "grid",
    placeItems: "center",
    fontSize: "19px",
    fontWeight: 700,
    flexShrink: 0,
  },
  studentInfo: {
    flex: 1,
    minWidth: "130px",
  },
  studentName: {
    fontSize: "16px",
    margin: "0 0 5px",
  },
  email: {
    color: "#AAB6C8",
    fontSize: "12px",
    margin: 0,
    overflowWrap: "anywhere",
  },
  statusBadge: (status: StudentStatus): CSSProperties => ({
    background:
      status === "active"
        ? "#123A32"
        : status === "suspended"
          ? "#482535"
          : "#40351D",
    color:
      status === "active"
        ? "#62E6B4"
        : status === "suspended"
          ? "#FF9CB9"
          : "#FFD477",
    padding: "6px 10px",
    borderRadius: "20px",
    fontSize: "11px",
    fontWeight: 700,
  }),
  studentDetails: {
    display: "flex",
    flexWrap: "wrap",
    gap: "10px 20px",
    color: "#AAB6C8",
    fontSize: "12px",
    borderTop: "1px solid #26364D",
    paddingTop: "13px",
    marginTop: "15px",
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: "9px",
    marginTop: "15px",
  },
  button: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: "9px",
    padding: "10px 13px",
    cursor: "pointer",
    fontSize: "12px",
  },
  logoutButton: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: "9px",
    padding: "10px 13px",
    cursor: "pointer",
  },
  activateButton: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: "9px",
    padding: "10px 13px",
    fontWeight: 700,
    cursor: "pointer",
    fontSize: "12px",
  },
  suspendButton: {
    background: "#542B3B",
    color: "#FF9CB9",
    border: 0,
    borderRadius: "9px",
    padding: "10px 13px",
    cursor: "pointer",
    fontSize: "12px",
  },
  footer: {
    textAlign: "center",
    color: "#63748D",
    fontSize: "11px",
    marginTop: "35px",
  },
} satisfies Record<
  string,
  CSSProperties | ((status: StudentStatus) => CSSProperties)
>;
