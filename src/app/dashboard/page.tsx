
"use client";

import { useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import {
  onAuthStateChanged,
  signOut,
  User,
} from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

type StudentProfile = {
  name?: string;
  email?: string;
  grade?: string;
  status?: string;
};

export default function DashboardPage() {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [profile, setProfile] = useState<StudentProfile | null>(null);
  const [error, setError] = useState("");

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user: User | null) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      if (!user.emailVerified) {
        await signOut(auth);
        router.replace("/login");
        return;
      }

      try {
        const userRef = doc(db, "users", user.uid);
        const userSnapshot = await getDoc(userRef);

        if (!userSnapshot.exists()) {
          setError("لم نعثر على بيانات حسابك. يرجى التواصل مع الدعم.");
          setLoading(false);
          return;
        }

        setProfile(userSnapshot.data() as StudentProfile);
        setLoading(false);
      } catch {
        setError("تعذر تحميل بيانات الحساب. حاول مرة أخرى.");
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  async function handleLogout() {
    try {
      await signOut(auth);
      router.replace("/login");
    } catch {
      setError("تعذر تسجيل الخروج. حاول مرة أخرى.");
    }
  }

  if (loading) {
    return (
      <main style={styles.center}>
        <div style={styles.loader} />
        <p>جاري تحميل لوحة التحكم...</p>
      </main>
    );
  }

  if (error) {
    return (
      <main style={styles.center}>
        <div style={styles.error}>{error}</div>
        <button style={styles.button} onClick={handleLogout}>
          تسجيل الخروج
        </button>
      </main>
    );
  }

  const isActive = profile?.status === "active";

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <div style={styles.logo}>ACADEON</div>
          <div style={styles.tagline}>Your Future. Your Knowledge.</div>
        </div>

        <button style={styles.logout} onClick={handleLogout}>
          تسجيل الخروج
        </button>
      </header>

      <section style={styles.welcome}>
        <p style={styles.eyebrow}>STUDENT DASHBOARD</p>
        <h1 style={styles.title}>
          أهلًا، {profile?.name || "طالب ACADEON"} 👋
        </h1>
        <p style={styles.description}>
          مستقبلك يبدأ بخطوة، ونحن هنا لمساعدتك.
        </p>
      </section>

      <section style={styles.card}>
        <h2 style={styles.cardTitle}>حالة حسابك</h2>

        <div
          style={{
            ...styles.status,
            background: isActive ? "#123B35" : "#49351B",
            color: isActive ? "#55E6B0" : "#FFD27A",
          }}
        >
          {isActive ? "حسابك نشط" : "حسابك قيد المراجعة"}
        </div>

        <p style={styles.cardText}>
          {isActive
            ? "تم تفعيل حسابك. يمكنك الاستفادة من خدمات المنصة."
            : "تم تسجيل حسابك بنجاح. انتظر مراجعة المالك وتفعيل حسابك."}
        </p>
      </section>

      <section style={styles.card}>
        <h2 style={styles.cardTitle}>بياناتك الشخصية</h2>

        <div style={styles.infoRow}>
          <span>الاسم</span>
          <strong>{profile?.name || "غير متوفر"}</strong>
        </div>

        <div style={styles.infoRow}>
          <span>البريد الإلكتروني</span>
          <strong style={styles.email}>{profile?.email || "غير متوفر"}</strong>
        </div>

        <div style={styles.infoRow}>
          <span>المرحلة الدراسية</span>
          <strong>{profile?.grade || "غير محدد"}</strong>
        </div>
      </section>

      <section style={styles.card}>
        <h2 style={styles.cardTitle}>منصة ACADEON</h2>
        <p style={styles.cardText}>
          سيتم عرض أدواتك التعليمية ونتائجك واشتراكاتك هنا بعد تجهيز أقسام
          المنصة وربطها.
        </p>
      </section>

      <footer style={styles.footer}>
        ACADEON © 2026 — جميع الحقوق محفوظة
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    padding: "24px 16px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
    maxWidth: "900px",
    margin: "0 auto",
  },
  center: {
    minHeight: "100vh",
    display: "flex",
    flexDirection: "column",
    justifyContent: "center",
    alignItems: "center",
    gap: "18px",
    padding: "24px",
    background: "#090E1A",
    color: "#E7EDF5",
    textAlign: "center",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    paddingBottom: "24px",
    borderBottom: "1px solid #263247",
  },
  logo: {
    color: "#00D4FF",
    fontSize: "25px",
    fontWeight: 900,
    letterSpacing: "2px",
  },
  tagline: {
    color: "#9BAAC0",
    fontSize: "11px",
    marginTop: "5px",
  },
  logout: {
    background: "#202B3D",
    color: "#E7EDF5",
    border: "1px solid #39465B",
    padding: "10px 14px",
    borderRadius: "10px",
    cursor: "pointer",
  },
  welcome: {
    padding: "35px 0 20px",
  },
  eyebrow: {
    color: "#00D4FF",
    fontSize: "12px",
    letterSpacing: "2px",
  },
  title: {
    fontSize: "27px",
    margin: "12px 0",
  },
  description: {
    color: "#AAB6C8",
    lineHeight: 1.8,
  },
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "16px",
    padding: "20px",
    marginBottom: "16px",
  },
  cardTitle: {
    fontSize: "18px",
    marginTop: 0,
    marginBottom: "18px",
    color: "#00D4FF",
  },
  status: {
    display: "inline-block",
    padding: "9px 14px",
    borderRadius: "20px",
    fontWeight: 700,
    fontSize: "13px",
  },
  cardText: {
    color: "#B5C1D2",
    lineHeight: 1.9,
    fontSize: "14px",
  },
  infoRow: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: "12px",
    flexWrap: "wrap",
    padding: "13px 0",
    borderBottom: "1px solid #263247",
    fontSize: "14px",
  },
  email: {
    overflowWrap: "anywhere",
  },
  button: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: "10px",
    padding: "12px 20px",
    fontWeight: 700,
    cursor: "pointer",
  },
  error: {
    color: "#FF8A8A",
    lineHeight: 1.8,
  },
  loader: {
    width: "30px",
    height: "30px",
    border: "3px solid #263247",
    borderTopColor: "#00D4FF",
    borderRadius: "50%",
  },
  footer: {
    textAlign: "center",
    color: "#718096",
    fontSize: "12px",
    padding: "25px 0",
  },
};
