
"use client";

import { useEffect, useState, type ReactNode } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged, signOut } from "firebase/auth";

import { auth } from "@/lib/firebase";
import { checkStudentAccess } from "@/lib/student-access";

const OWNER_UID = "ytqgQ1dJ5zOcuE35AcDGM23F7uq2";

type StudentGateProps = {
  children: ReactNode;
};

export default function StudentGate({
  children,
}: StudentGateProps) {
  const router = useRouter();

  const [loading, setLoading] = useState(true);
  const [allowed, setAllowed] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let active = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!active) return;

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

        // المدير يدخل الأدوات مباشرة دون المرور بصلاحيات الطالب.
        if (currentUser.uid === OWNER_UID) {
          if (!active) return;

          setAllowed(true);
          setLoading(false);
          return;
        }

        const result = await checkStudentAccess(currentUser);

        if (!active) return;

        if (result.allowed) {
          setAllowed(true);
          setLoading(false);
          return;
        }

        if (
          result.reason === "not-authenticated" ||
          result.reason === "email-not-verified"
        ) {
          await signOut(auth);

          if (active) {
            router.replace("/login");
          }

          return;
        }

        if (result.reason === "not-active") {
          if (result.status === "suspended") {
            setMessage(
              "حسابك موقوف مؤقتًا. لا يمكنك استخدام الأدوات حاليًا. يرجى التواصل مع إدارة ACADEON."
            );
          } else {
            setMessage(
              "حسابك غير مفعّل حاليًا. يرجى التواصل مع إدارة ACADEON."
            );
          }
        } else if (result.reason === "profile-missing") {
          setMessage(
            "لم نعثر على بيانات حسابك. يرجى التواصل مع الدعم."
          );
        } else {
          setMessage(
            "ليس لديك صلاحية استخدام أدوات الطلاب."
          );
        }

        setLoading(false);
      } catch {
        if (!active) return;

        setMessage(
          "تعذر التحقق من صلاحية حسابك. حاول مرة أخرى لاحقًا."
        );

        setLoading(false);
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
        <div style={styles.loader} />
        <p>جاري التحقق من صلاحية حسابك...</p>
      </main>
    );
  }

  if (!allowed) {
    return (
      <main style={styles.center}>
        <div style={styles.card}>
          <div style={styles.logo}>ACADEON</div>

          <h1 style={styles.title}>
            الوصول غير متاح
          </h1>

          <p style={styles.message}>
            {message}
          </p>

          <button
            style={styles.button}
            onClick={() => router.replace("/dashboard")}
          >
            العودة إلى لوحة الطالب
          </button>
        </div>
      </main>
    );
  }

  return <>{children}</>;
}

const styles: Record<string, React.CSSProperties> = {
  center: {
    minHeight: "100vh",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: "24px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
    textAlign: "center",
  },

  card: {
    width: "100%",
    maxWidth: "430px",
    padding: "28px 22px",
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "18px",
  },

  logo: {
    color: "#00D4FF",
    fontSize: "25px",
    fontWeight: 900,
    letterSpacing: "2px",
  },

  title: {
    fontSize: "22px",
    marginTop: "28px",
  },

  message: {
    color: "#B5C1D2",
    lineHeight: 1.9,
    fontSize: "14px",
  },

  button: {
    width: "100%",
    padding: "13px",
    marginTop: "18px",
    border: 0,
    borderRadius: "10px",
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 800,
    cursor: "pointer",
  },

  loader: {
    width: "30px",
    height: "30px",
    border: "3px solid #263247",
    borderTopColor: "#00D4FF",
    borderRadius: "50%",
    animation: "spin 1s linear infinite",
  },
};
