
"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import {
  signInWithEmailAndPassword,
  signOut,
} from "firebase/auth";
import { auth } from "@/lib/firebase";

const OWNER_UID = "ytqgQ1dJ5zOcuE35AcDGM23F7uq2";

export default function LoginPage() {
  const router = useRouter();

  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");

    if (!email.trim() || !password) {
      setError("اكتب البريد الإلكتروني وكلمة المرور.");
      return;
    }

    setLoading(true);

    try {
      const result = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      // المدير: لا يشترط تأكيد البريد
      if (result.user.uid === OWNER_UID) {
        router.replace("/admin");
        return;
      }

      // الطلاب: يجب تأكيد البريد الإلكتروني
      await result.user.reload();

      if (!auth.currentUser?.emailVerified) {
        await signOut(auth);
        setError(
          "لازم تأكد بريدك الإلكتروني أولاً من رسالة التفعيل."
        );
        return;
      }

      router.replace("/dashboard");
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String(err.code)
          : "";

      if (
        code === "auth/invalid-credential" ||
        code === "auth/wrong-password" ||
        code === "auth/user-not-found"
      ) {
        setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
      } else if (code === "auth/invalid-email") {
        setError("صيغة البريد الإلكتروني غير صحيحة.");
      } else if (code === "auth/too-many-requests") {
        setError("محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.");
      } else {
        setError("تعذر تسجيل الدخول. حاول مرة أخرى.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main style={styles.page}>
      <section style={styles.card}>
        <div style={styles.logo}>ACADEON</div>
        <p style={styles.tagline}>Your Future. Your Knowledge.</p>

        <h1 style={styles.title}>تسجيل الدخول</h1>
        <p style={styles.description}>
          أهلاً بعودتك إلى عالم المعرفة والمستقبل.
        </p>

        <form onSubmit={handleLogin}>
          <label htmlFor="email" style={styles.label}>
            البريد الإلكتروني
          </label>

          <input
            id="email"
            type="email"
            value={email}
            onChange={(e) => setEmail(e.target.value)}
            placeholder="example@email.com"
            autoComplete="email"
            required
            dir="ltr"
            style={styles.input}
          />

          <label htmlFor="password" style={styles.label}>
            كلمة المرور
          </label>

          <input
            id="password"
            type="password"
            value={password}
            onChange={(e) => setPassword(e.target.value)}
            placeholder="كلمة المرور"
            autoComplete="current-password"
            required
            style={styles.input}
          />

          <div style={styles.forgot}>
            <Link href="/forgot-password" style={styles.link}>
              نسيت كلمة المرور؟
            </Link>
          </div>

          {error && <p style={styles.error}>{error}</p>}

          <button
            type="submit"
            disabled={loading}
            style={{
              ...styles.button,
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? "جاري تسجيل الدخول..." : "دخول إلى حسابي"}
          </button>
        </form>

        <p style={styles.registerText}>
          ليس لديك حساب؟{" "}
          <Link href="/register" style={styles.link}>
            إنشاء حساب جديد
          </Link>
        </p>
      </section>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#090E1A",
    color: "#E7EDF5",
    display: "flex",
    justifyContent: "center",
    alignItems: "center",
    padding: "20px",
    fontFamily: "Arial, sans-serif",
  },
  card: {
    width: "100%",
    maxWidth: "440px",
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: "18px",
    padding: "28px 22px",
    boxSizing: "border-box",
  },
  logo: {
    color: "#00D4FF",
    fontSize: "28px",
    fontWeight: 900,
    letterSpacing: "2px",
    textAlign: "center",
  },
  tagline: {
    color: "#9BAAC0",
    fontSize: "12px",
    textAlign: "center",
    marginTop: "7px",
  },
  title: {
    fontSize: "24px",
    textAlign: "center",
    marginTop: "30px",
  },
  description: {
    color: "#AAB6C8",
    fontSize: "14px",
    textAlign: "center",
    lineHeight: 1.8,
    marginBottom: "25px",
  },
  label: {
    display: "block",
    marginBottom: "9px",
    fontSize: "14px",
  },
  input: {
    width: "100%",
    padding: "14px",
    boxSizing: "border-box",
    borderRadius: "10px",
    border: "1px solid #394B63",
    background: "#090E1A",
    color: "#FFFFFF",
    fontSize: "16px",
    outline: "none",
    marginBottom: "18px",
  },
  forgot: {
    textAlign: "left",
    marginBottom: "18px",
  },
  link: {
    color: "#00D4FF",
    textDecoration: "none",
    fontSize: "14px",
  },
  button: {
    width: "100%",
    padding: "14px",
    border: 0,
    borderRadius: "10px",
    background: "#00D4FF",
    color: "#090E1A",
    fontSize: "15px",
    fontWeight: 800,
    cursor: "pointer",
  },
  error: {
    color: "#FF8A8A",
    fontSize: "13px",
    lineHeight: 1.8,
  },
  registerText: {
    color: "#AAB6C8",
    textAlign: "center",
    marginTop: "25px",
    fontSize: "14px",
  },
};
