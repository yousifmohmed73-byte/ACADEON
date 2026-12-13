"use client";

import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";

export default function NotificationsPage() {
  return (
    <StudentGate>
      <main style={styles.page}>
        <h1 style={styles.title}>الإشعارات</h1>
        <p style={styles.muted}>
          تابع أخبار حسابك وتحديثات منصة ACADEON.
        </p>

        <StudentNavigation />

        <section style={styles.card}>
          <div style={styles.icon}>♢</div>
          <h2>لا توجد إشعارات حاليًا</h2>
          <p style={styles.muted}>
            ستظهر هنا إشعارات تفعيل الحساب والاشتراكات والتحديثات
            عندما يتم ربط نظام الإشعارات.
          </p>
        </section>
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
  title: { color: "#00D4FF", fontSize: 27 },
  muted: { color: "#AAB6C8", lineHeight: 1.9 },
  card: {
    marginTop: 25,
    padding: 25,
    borderRadius: 16,
    background: "#111B2B",
    border: "1px solid #26364D",
    textAlign: "center",
  },
  icon: { color: "#00D4FF", fontSize: 40 },
};
