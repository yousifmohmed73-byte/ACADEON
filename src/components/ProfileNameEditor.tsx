"use client";

import { useState } from "react";
import { auth } from "@/lib/firebase";
import { updateStudentName } from "@/lib/profile";

type Props = {
  initialName: string;
  onSaved: (name: string) => void;
};

export default function ProfileNameEditor({
  initialName,
  onSaved,
}: Props) {
  const [name, setName] = useState(initialName);
  const [loading, setLoading] = useState(false);
  const [message, setMessage] = useState("");

  async function save() {
    const user = auth.currentUser;

    if (!user) {
      setMessage("يجب تسجيل الدخول أولًا.");
      return;
    }

    setLoading(true);
    setMessage("");

    try {
      await updateStudentName(user.uid, name);
      onSaved(name.trim());
      setMessage("تم تحديث الاسم بنجاح.");
    } catch (error) {
      setMessage(
        error instanceof Error
          ? error.message
          : "تعذر تحديث الاسم."
      );
    } finally {
      setLoading(false);
    }
  }

  return (
    <section style={styles.card}>
      <h2 style={styles.title}>تعديل الاسم</h2>

      <input
        value={name}
        onChange={(event) => setName(event.target.value)}
        maxLength={100}
        placeholder="اكتب اسمك"
        style={styles.input}
      />

      <button
        onClick={save}
        disabled={loading || name.trim() === initialName}
        style={styles.button}
      >
        {loading ? "جاري الحفظ..." : "حفظ الاسم"}
      </button>

      {message && <p style={styles.message}>{message}</p>}
    </section>
  );
}

const styles: Record<string, React.CSSProperties> = {
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 20,
    marginTop: 18,
  },
  title: {
    color: "#00D4FF",
    fontSize: 18,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: 13,
    margin: "10px 0",
    borderRadius: 9,
    border: "1px solid #40516A",
    background: "#090E1A",
    color: "#E7EDF5",
    fontSize: 16,
  },
  button: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: 9,
    padding: "11px 17px",
    fontWeight: 800,
  },
  message: {
    color: "#AAB6C8",
    lineHeight: 1.8,
  },
};
