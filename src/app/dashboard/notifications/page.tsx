"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";

import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";
import { auth } from "@/lib/firebase";

import {
  getStudentNotifications,
  markNotificationAsRead,
  type StudentNotification,
} from "@/lib/notifications";

export default function NotificationsPage() {
  const [items, setItems] = useState<StudentNotification[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");

  const loadNotifications = useCallback(async (uid: string) => {
    setLoading(true);
    setError("");

    try {
      const results = await getStudentNotifications(uid);
      setItems(results);
    } catch {
      setError("تعذر تحميل الإشعارات. حاول مرة أخرى.");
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

      void loadNotifications(user.uid);
    });

    return () => unsubscribe();
  }, [loadNotifications]);

  async function handleRead(notificationId: string) {
    const user = auth.currentUser;
    if (!user) return;

    try {
      await markNotificationAsRead(user.uid, notificationId);

      setItems((current) =>
        current.map((item) =>
          item.id === notificationId
            ? { ...item, read: true }
            : item
        )
      );
    } catch {
      setError("تعذر تحديث حالة الإشعار.");
    }
  }

  return (
    <StudentGate>
      <main style={styles.page}>
        <h1 style={styles.title}>الإشعارات</h1>

        <p style={styles.muted}>
          تابع أخبار حسابك وتحديثات منصة ACADEON.
        </p>

        <StudentNavigation />

        <button
          style={styles.refresh}
          onClick={() => {
            if (auth.currentUser) {
              void loadNotifications(auth.currentUser.uid);
            }
          }}
        >
          تحديث الإشعارات
        </button>

        {loading ? (
          <p style={styles.muted}>جاري تحميل الإشعارات...</p>
        ) : error ? (
          <p style={styles.error}>{error}</p>
        ) : items.length === 0 ? (
          <section style={styles.card}>
            <div style={styles.icon}>♢</div>
            <h2>لا توجد إشعارات حاليًا</h2>
            <p style={styles.muted}>
              ستظهر إشعارات حسابك هنا عند وصولها.
            </p>
          </section>
        ) : (
          items.map((item) => (
            <section key={item.id} style={styles.card}>
              <div style={styles.notificationHeader}>
                <h2 style={styles.notificationTitle}>
                  {item.title || "إشعار من ACADEON"}
                </h2>

                <span style={item.read ? styles.read : styles.unread}>
                  {item.read ? "مقروء" : "جديد"}
                </span>
              </div>

              <p style={styles.message}>
                {item.message}
              </p>

              {!item.read && (
                <button
                  style={styles.readButton}
                  onClick={() => void handleRead(item.id)}
                >
                  تحديد كمقروء
                </button>
              )}
            </section>
          ))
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
  muted: {
    color: "#AAB6C8",
    lineHeight: 1.9,
  },
  card: {
    marginTop: 16,
    padding: 22,
    borderRadius: 16,
    background: "#111B2B",
    border: "1px solid #26364D",
  },
  icon: {
    color: "#00D4FF",
    fontSize: 40,
    textAlign: "center",
  },
  notificationHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 10,
  },
  notificationTitle: {
    color: "#00D4FF",
    fontSize: 18,
  },
  message: {
    color: "#E7EDF5",
    lineHeight: 1.9,
    overflowWrap: "anywhere",
  },
  unread: {
    color: "#FFD27A",
    background: "#49351B",
    padding: "6px 10px",
    borderRadius: 20,
    fontSize: 12,
  },
  read: {
    color: "#55E6B0",
    background: "#123B35",
    padding: "6px 10px",
    borderRadius: 20,
    fontSize: 12,
  },
  refresh: {
    background: "#172438",
    color: "#00D4FF",
    border: "1px solid #26364D",
    borderRadius: 9,
    padding: "10px 14px",
    margin: "10px 0",
  },
  readButton: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: 9,
    padding: "10px 14px",
    fontWeight: 700,
  },
  error: {
    color: "#FF8A8A",
    lineHeight: 1.8,
  },
};
