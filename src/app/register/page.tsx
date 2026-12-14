
"use client";

import { useState } from "react";
import {
  createUserWithEmailAndPassword,
  sendEmailVerification,
  signOut,
  deleteUser,
} from "firebase/auth";
import { doc, setDoc, serverTimestamp } from "firebase/firestore";
import { auth, db } from "@/lib/firebase";
import Link from "next/link";

export default function RegisterPage() {
  const [name, setName] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [grade, setGrade] = useState("");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [loading, setLoading] = useState(false);

  async function handleRegister(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError("");
    setMessage("");

    const cleanName = name.trim();
    const cleanEmail = email.trim().toLowerCase();

    if (!cleanName || cleanName.length > 100) {
      setError("اكتب اسمًا صحيحًا لا يزيد عن 100 حرف.");
      return;
    }

    if (password.length < 8) {
      setError("كلمة المرور يجب أن تكون 8 أحرف على الأقل.");
      return;
    }

    const allowedGrades = [
      "primary-1", "primary-2", "primary-3",
      "primary-4", "primary-5", "primary-6",
      "preparatory-1", "preparatory-2", "preparatory-3",
      "secondary-1", "secondary-2", "secondary-3",
    ];

    if (!allowedGrades.includes(grade)) {
      setError("اختر صفك الدراسي من القائمة.");
      return;
    }

    setLoading(true);

    let createdUser: typeof auth.currentUser = null;

    try {
      const result = await createUserWithEmailAndPassword(
        auth,
        cleanEmail,
        password
      );

      createdUser = result.user;

      try {
        await setDoc(doc(db, "users", result.user.uid), {
          uid: result.user.uid,
          name: cleanName,
          email: cleanEmail,
          grade,
          role: "student",

          // التسجيل أصبح نشطًا دون انتظار موافقة المدير.
          status: "active",

          // تأكيد البريد ما زال مطلوبًا.
          emailVerified: false,
          createdAt: serverTimestamp(),
        });
      } catch {
        try {
          await deleteUser(result.user);
          createdUser = null;
        } catch {
          // قد يظل الحساب موجودًا إذا تعذر حذفه.
        }

        throw new Error(
          "تعذر حفظ بيانات الحساب في قاعدة البيانات. لم نكمل التسجيل؛ حاول مرة أخرى أو تواصل مع الدعم."
        );
      }

      let verificationSent = false;

      try {
        await sendEmailVerification(result.user);
        verificationSent = true;
      } catch {
        verificationSent = false;
      }

      await signOut(auth);
      createdUser = null;

      if (verificationSent) {
        setMessage(
          "تم إنشاء حسابك بنجاح! حسابك نشط ولا يحتاج موافقة الإدارة. افتح بريدك الإلكتروني واضغط على رابط التأكيد قبل تسجيل الدخول."
        );
      } else {
        setMessage(
          "تم إنشاء حسابك وتفعيله، لكن تعذر إرسال رسالة التأكيد. حاول لاحقًا من صفحة تسجيل الدخول."
        );
      }
    } catch (err: unknown) {
      if (createdUser && auth.currentUser) {
        try {
          await signOut(auth);
        } catch {
          // لا نوقف عرض رسالة الخطأ.
        }
      }

      const code =
        typeof err === "object" && err !== null && "code" in err
          ? String(err.code)
          : "";

      const errorMessage =
        err instanceof Error ? err.message : "";

      if (errorMessage.startsWith("تعذر حفظ بيانات الحساب")) {
        setError(errorMessage);
      } else if (code === "auth/email-already-in-use") {
        setError("هذا البريد الإلكتروني مسجل بالفعل.");
      } else if (code === "auth/invalid-email") {
        setError("البريد الإلكتروني غير صحيح.");
      } else if (code === "auth/weak-password") {
        setError("كلمة المرور ضعيفة.");
      } else if (code === "auth/network-request-failed") {
        setError("تحقق من اتصال الإنترنت وحاول مرة أخرى.");
      } else {
        setError("تعذر إنشاء الحساب. حاول مرة أخرى.");
      }
    } finally {
      setLoading(false);
    }
  }

  return (
    <main
      className="hero"
      style={{
        minHeight: "100vh",
        display: "flex",
        alignItems: "center",
        padding: 16,
      }}
    >
      <form
        onSubmit={handleRegister}
        style={{
          width: "100%",
          maxWidth: 460,
          margin: "auto",
          padding: 30,
          background: "#101a2b",
          border: "1px solid rgba(255,255,255,.1)",
          borderRadius: 22,
        }}
      >
        <h1 style={{ color: "#00d4ff", marginBottom: 10 }}>
          ACADEON
        </h1>

        <h2 style={{ marginBottom: 25 }}>إنشاء حساب جديد</h2>

        <label>الاسم بالكامل</label>
        <input
          required
          maxLength={100}
          value={name}
          onChange={(e) => setName(e.target.value)}
          placeholder="اكتب اسمك"
          autoComplete="name"
          style={inputStyle}
        />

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

        <label>المرحلة الدراسية</label>
        <select
          required
          value={grade}
          onChange={(e) => setGrade(e.target.value)}
          style={inputStyle}
        >
          <option value="">اختر المرحلة والصف</option>
          <option value="primary-1">الابتدائي الأول</option>
          <option value="primary-2">الابتدائي الثاني</option>
          <option value="primary-3">الابتدائي الثالث</option>
          <option value="primary-4">الابتدائي الرابع</option>
          <option value="primary-5">الابتدائي الخامس</option>
          <option value="primary-6">الابتدائي السادس</option>
          <option value="preparatory-1">الإعدادي الأول</option>
          <option value="preparatory-2">الإعدادي الثاني</option>
          <option value="preparatory-3">الإعدادي الثالث</option>
          <option value="secondary-1">الثانوي الأول</option>
          <option value="secondary-2">الثانوي الثاني</option>
          <option value="secondary-3">الثانوي الثالث</option>
        </select>

        <label>كلمة المرور</label>
        <input
          type="password"
          required
          minLength={8}
          value={password}
          onChange={(e) => setPassword(e.target.value)}
          placeholder="8 أحرف على الأقل"
          autoComplete="new-password"
          style={inputStyle}
        />

        {error && (
          <p style={{ color: "#ff4d8d", marginBottom: 15 }}>
            {error}
          </p>
        )}

        {message && (
          <p style={{ color: "#00d4ff", marginBottom: 15 }}>
            {message}
          </p>
        )}

        <button
          type="submit"
          disabled={loading}
          className="primary-button"
          style={{
            width: "100%",
            border: 0,
            opacity: loading ? 0.7 : 1,
          }}
        >
          {loading ? "جارٍ إنشاء الحساب..." : "إنشاء الحساب"}
        </button>

        <p style={{ marginTop: 22, color: "#9aa9bd" }}>
          لديك حساب بالفعل؟{" "}
          <Link href="/login" style={{ color: "#00d4ff" }}>
            تسجيل الدخول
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
  outline: "none",
};
