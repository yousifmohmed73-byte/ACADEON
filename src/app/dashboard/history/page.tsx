"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";

import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";
import { auth } from "@/lib/firebase";

import {
  getStudentResults,
  deleteStudentResult,
  type StudentResult,
} from "@/lib/results";

export default function HistoryPage() {
  const [items, setItems] = useState<StudentResult[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadResults = useCallback(async (uid: string) => {
    setLoading(true);
    setError("");

    try {
      const results = await getStudentResults(uid);
      setItems(results);
    } catch {
      setError("تعذر تحميل سجل النتائج. حاول مرة أخرى.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        setItems([]);
        setLoading(false);
        return;
      }

      void loadResults(user.uid);
    });

    return () => unsubscribe();
  }, [loadResults]);

  async function handleDelete(resultId: string) {
    const user = auth.currentUser;
    if (!user) return;

    const confirmed = window.confirm(
      "هل تريد حذف هذه النتيجة نهائيًا؟"
    );

    if (!confirmed) return;

    try {
      await deleteStudentResult(user.uid, resultId);

      setItems((current) =>
        current.filter((item) => item.id !== resultId)
      );
    } catch {
      setError("تعذر حذف النتيجة.");
    }
  }

  return (
    <StudentGate>
      <main style={styles.page}>
        <h1 style={styles.title}>سجل النتائج</h1>

        <p style={styles.description}>
          هنا ستجد النتائج التي تحفظها أدوات ACADEON في حسابك.
        </p>

        <StudentNavigation />

        <button
          style={styles.refresh}
          onClick={() => {
            if (auth.currentUser) {
              void loadResults(auth.currentUser.uid);
            }
          }}
        >
          تحديث السجل
        </button>

        {loading ? (
          <p style={styles.description}>جاري تحميل النتائج...</p>
        ) : error ? (
          <p style={styles.error}>{error}</p>
        ) : items.length === 0 ? (
          <section style={styles.empty}>
            <div style={styles.icon}>▤</div>
            <h2>لا توجد نتائج محفوظة</h2>
            <p style={styles.description}>
              عندما تحفظ نتيجة من إحدى الأدوات، ستظهر هنا.
            </p>
          </section>
        ) : (
          <section>
            <p style={styles.count}>
              عدد النتائج المحفوظة: {items.length}
            </p>

            {items.map((item) => (
              <article key={item.id} style={styles.card}>
                <div style={styles.header}>
                  <h2 style={styles.cardTitle}>
                    {item.title}
                  </h2>

                  <span style={styles.tool}>
                    {item.tool || "أداة ACADEON"}
                  </span>
                </div>

                <p style={styles.content}>
                  {item.content}
                </p>

                <button
                  style={styles.delete}
                  onClick={() => void handleDelete(item.id)}
                >
                  حذف النتيجة
                </button>
              </article>
            ))}
          </section>
        )}
      </main>
    </StudentGate>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 900,
    margin: "auto",
    padding: "25px 16px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
  },
  title: {
    color: "#00D4FF",
    fontSize: 27,
  },
  description: {
    color: "#AAB6C8",
    lineHeight: 1.9,
  },
  empty: {
    marginTop: 25,
    padding: 25,
    borderRadius: 16,
    background: "#111B2B",
    border: "1px solid #26364D",
    textAlign: "center",
  },
  icon: {
    color: "#00D4FF",
    fontSize: 38,
  },
  refresh: {
    background: "#172438",
    color: "#00D4FF",
    border: "1px solid #26364D",
    borderRadius: 9,
    padding: "10px 14px",
    margin: "10px 0 20px",
  },
  count: {
    color: "#00D4FF",
    fontWeight: 700,
  },
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 18,
    marginBottom: 15,
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  cardTitle: {
    color: "#00D4FF",
    fontSize: 18,
  },
  tool: {
    color: "#FFD27A",
    background: "#49351B",
    padding: "6px 10px",
    borderRadius: 20,
    fontSize: 12,
  },
  content: {
    color: "#E7EDF5",
    lineHeight: 1.9,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
  },
  delete: {
    background: "#542B3B",
    color: "#FF9CB9",
    border: 0,
    borderRadius: 9,
    padding: "10px 14px",
    marginTop: 10,
  },
  error: {
    color: "#FF8A8A",
    lineHeight: 1.8,
  },
};
