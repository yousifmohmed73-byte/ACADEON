"use client";

import { useState } from "react";
import { signInWithEmailAndPassword } from "firebase/auth";
import { auth } from "@/lib/firebase";
import { useRouter } from "next/navigation";
import Link from "next/link";

export default function LoginPage() {
  const router = useRouter();
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleLogin(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setLoading(true);

    try {
      const result = await signInWithEmailAndPassword(
        auth,
        email.trim(),
        password
      );

      if (!result.user.emailVerified) {
        setError("يرجى تأكيد بريدك الإلكتروني أولاً.");
        return;
      }

      router.push("/dashboard");
    } catch {
      setError("البريد الإلكتروني أو كلمة المرور غير صحيحة.");
    } finally {
      setLoading(false);
    }
  }

  return (
    <main className="hero" style={{ minHeight: "100vh" }}>
      <form
        onSubmit={handleLogin}
        style={{
          width: "100%",
          maxWidth: 430,
          margin: "auto",
          padding: 30,
          background: "#101a2b",
          border: "1px solid rgba(255,255,255,.1)",
          borderRadius: 22
        }}
      >
        <h1 style={{ color: "#00d4ff", marginBottom: 10 }}>
          ACADEON
        </h1>

        <h2 style={{ marginBottom: 25 }}>تسجيل الدخول</h2>

        <label>البريد الإلكتروني</label>
        <input
          type="email"
          required
          value={email}
          onChange={(e) => setEmail(e.target.value)}
          placeholder="example@email.com"
          autoComplete="email"
          style={inputStyle}
        />

        <label>كلمة المرور</label>
        <input
          type="password"
          required
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="كلمة المرور"
          autoComplete="current-password"
          style={inputStyle}
        />

        {error && (
          <p style={{ color: "#ff4d8d", marginBottom: 15 }}>
            {error}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="primary-button"
          style={{ width: "100%", border: 0 }}
        >
          {loading ? "جارٍ تسجيل الدخول..." : "دخول"}
        </button>

        <p style={{ marginTop: 22, color: "#9aa9bd" }}>
          ليس لديك حساب؟{" "}
          <Link href="/register" style={{ color: "#00d4ff" }}>
            إنشاء حساب جديد
          </Link>
        </p>
      </form>
    </main>
  );
}

const inputStyle: React.CSSProperties = {
  display: "block",
  width: "100%",
  padding: 14,
  marginTop: 8,
  marginBottom: 20,
  borderRadius: 10,
  border: "1px solid rgba(255,255,255,.15)",
  background: "#090e1a",
  color: "#e7edf5",
  fontSize: 16,
  outline: "none"
};
