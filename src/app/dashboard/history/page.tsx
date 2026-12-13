"use client";

import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";

export default function HistoryPage() {
  return (
    <StudentGate>
      <main style={styles.page}>
        <h1 style={styles.title}>سجل النتائج</h1>
        <p style={styles.description}>
          ستجد هنا نتائج الأدوات والملخصات التي تحفظها أثناء استخدام المنصة.
        </p>

        <StudentNavigation />

        <section style={styles.card}>
          <div style={styles.icon}>▤</div>
          <h2>لا توجد نتائج محفوظة حتى الآن</h2>
          <p style={styles.description}>
            عند تجهيز الأدوات وربط نظام الحفظ، ستظهر نتائجك هنا.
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
  title: {
    color: "#00D4FF",
    fontSize: 27,
  },
  description: {
    color: "#AAB6C8",
    lineHeight: 1.9,
  },
  card: {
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
};
