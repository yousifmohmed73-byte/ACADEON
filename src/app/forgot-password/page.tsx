
"use client";

import { useState } from "react";
import Link from "next/link";
import { sendPasswordResetEmail } from "firebase/auth";
import { auth } from "@/lib/firebase";

export default function ForgotPasswordPage() {
  const [email, setEmail] = useState("");
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setMessage("");
    setError("");

    const cleanEmail = email.trim();

    if (!cleanEmail) {
      setError("اكتب البريد الإلكتروني أولاً.");
      return;
    }

    setLoading(true);

    try {
      await sendPasswordResetEmail(auth, cleanEmail);
      setMessage(
        "لو البريد مسجل لدينا، هتوصلك رسالة لاستعادة كلمة المرور. راجع صندوق الوارد والرسائل غير المرغوب فيها."
      );
    } catch (err: unknown) {
      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String(err.code)
          : "";

      if (
        code === "auth/invalid-email" ||
        code === "auth/missing-email"
      ) {
        setError("صيغة البريد الإلكتروني غير صحيحة.");
      } else if (code === "auth/too-many-requests") {
        setError("محاولات كثيرة. انتظر قليلاً ثم حاول مرة أخرى.");
      } else {
        setError("تعذر إرسال الطلب حالياً. حاول مرة أخرى.");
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

        <h1 style={styles.title}>استعادة كلمة المرور</h1>

        <p style={styles.description}>
          اكتب البريد الإلكتروني المرتبط بحسابك، وسنرسل لك رابط إعادة تعيين
          كلمة المرور.
        </p>

        <form onSubmit={handleSubmit}>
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
            style={styles.input}
            dir="ltr"
          />

          {error && <p style={styles.error}>{error}</p>}
          {message && <p style={styles.success}>{message}</p>}

          <button
            type="submit"
            disabled={loading}
            style={{
              ...styles.button,
              opacity: loading ? 0.6 : 1,
            }}
          >
            {loading ? "جاري الإرسال..." : "إرسال رابط الاستعادة"}
          </button>
        </form>

        <Link href="/login" style={styles.link}>
          العودة إلى تسجيل الدخول
        </Link>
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
    fontSize: "23px",
    textAlign: "center",
    marginTop: "32px",
  },
  description: {
    color: "#AAB6C8",
    fontSize: "14px",
    lineHeight: 1.9,
    textAlign: "center",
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
    marginBottom: "15px",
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
    marginTop: "10px",
  },
  error: {
    color: "#FF8A8A",
    fontSize: "13px",
    lineHeight: 1.7,
  },
  success: {
    color: "#55E6B0",
    fontSize: "13px",
    lineHeight: 1.8,
  },
  link: {
    display: "block",
    color: "#00D4FF",
    textAlign: "center",
    marginTop: "24px",
    textDecoration: "none",
    fontSize: "14px",
  },
};
