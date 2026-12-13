
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";
import {
  collection,
  getDocs,
  updateDoc,
  doc,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

const OWNER_UID = "gxqipptAHOPYKO99vbwfY2Zzfo02";

type Student = {
  uid: string;
  name: string;
  email: string;
  grade: string;
  status: string;
};

export default function AdminPage() {
  const router = useRouter();
  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  async function loadStudents() {
    const snapshot = await getDocs(collection(db, "users"));
    setStudents(
      snapshot.docs.map((item) => ({
        uid: item.id,
        ...(item.data() as Omit<Student, "uid">),
      }))
    );
  }

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      if (user.uid !== OWNER_UID || !user.emailVerified) {
        router.replace("/dashboard");
        return;
      }

      try {
        await loadStudents();
      } catch {
        setMessage("تعذر تحميل الطلاب. تأكد من نشر قواعد Firestore.");
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  async function changeStatus(uid: string, status: string) {
    setMessage("");

    try {
      await updateDoc(doc(db, "users", uid), { status });
      await loadStudents();
      setMessage("تم تحديث حالة الحساب بنجاح.");
    } catch {
      setMessage("لم نتمكن من تحديث الحساب.");
    }
  }

  async function logout() {
    await signOut(auth);
    router.replace("/login");
  }

  if (loading) {
    return <main style={styles.center}>جاري تحميل لوحة المالك...</main>;
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <h1 style={styles.logo}>ACADEON CONTROL</h1>
          <p style={styles.muted}>مركز إدارة المنصة</p>
        </div>
        <button style={styles.button} onClick={logout}>
          خروج
        </button>
      </header>

      <section style={styles.summary}>
        <h2>إدارة الطلاب</h2>
        <p style={styles.muted}>
          إجمالي الحسابات: {students.length}
        </p>
        <p style={styles.muted}>
          قيد المراجعة: {students.filter(s => s.status === "pending").length}
        </p>
      </section>

      {message && <p style={styles.message}>{message}</p>}

      {students.length === 0 ? (
        <section style={styles.card}>لا توجد حسابات مسجلة حتى الآن.</section>
      ) : (
        students.map((student) => (
          <section key={student.uid} style={styles.card}>
            <h3>{student.name || "طالب بدون اسم"}</h3>
            <p style={styles.muted}>{student.email}</p>
            <p style={styles.muted}>الصف: {student.grade}</p>
            <p style={styles.status}>
              الحالة: {student.status}
            </p>

            <div style={styles.actions}>
              {student.status !== "active" && (
                <button
                  style={styles.activate}
                  onClick={() => changeStatus(student.uid, "active")}
                >
                  تفعيل الحساب
                </button>
              )}

              {student.status !== "suspended" && (
                <button
                  style={styles.suspend}
                  onClick={() => changeStatus(student.uid, "suspended")}
                >
                  تعليق الحساب
                </button>
              )}

              {student.status !== "pending" && (
                <button
                  style={styles.button}
                  onClick={() => changeStatus(student.uid, "pending")}
                >
                  قيد المراجعة
                </button>
              )}
            </div>
          </section>
        ))
      )}
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#090E1A",
    color: "#E7EDF5",
    padding: "22px 15px",
    fontFamily: "Arial, sans-serif",
    maxWidth: "850px",
    margin: "auto",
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
    gap: "12px",
    borderBottom: "1px solid #26364D",
    paddingBottom: "18px",
  },
  logo: {
    color: "#00D4FF",
    fontSize: "21px",
  },
  muted: {
    color: "#AAB6C8",
    fontSize: "13px",
    overflowWrap: "anywhere",
  },
  summary: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "14px",
    padding: "18px",
    margin: "20px 0",
  },
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "14px",
    padding: "18px",
    marginBottom: "14px",
    overflowWrap: "anywhere",
  },
  status: {
    color: "#00D4FF",
    fontSize: "14px",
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
  },
  activate: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: "9px",
    padding: "10px 13px",
    fontWeight: 700,
    cursor: "pointer",
  },
  suspend: {
    background: "#542B3B",
    color: "#FF9CB9",
    border: 0,
    borderRadius: "9px",
    padding: "10px 13px",
    cursor: "pointer",
  },
  message: {
    color: "#00D4FF",
    lineHeight: 1.8,
  },
};
