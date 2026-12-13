"use client";

import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";

const tools = [
  {
    name: "حل الأسئلة",
    description: "حل الأسئلة المكتوبة أو المصورة.",
    icon: "✦",
  },
  {
    name: "AI Tutor",
    description: "مساعد تعليمي للشرح والتدريب.",
    icon: "✧",
  },
  {
    name: "التلخيص الذكي",
    description: "تلخيص المحتوى وتنظيم أهم النقاط.",
    icon: "▤",
  },
  {
    name: "البطاقات التعليمية",
    description: "تحويل المعلومات إلى بطاقات للمراجعة.",
    icon: "▣",
  },
  {
    name: "إنشاء امتحان",
    description: "إنشاء امتحانات تدريبية متنوعة.",
    icon: "⌘",
  },
  {
    name: "TOFAS",
    description: "مساعد لحل الأسئلة فقط دون شرح أو دروس.",
    icon: "◈",
  },
];

export default function ToolsPage() {
  return (
    <StudentGate>
      <main style={styles.page}>
        <h1 style={styles.title}>مركز الأدوات</h1>
        <p style={styles.description}>
          أدوات ACADEON التعليمية في مكان واحد.
        </p>

        <StudentNavigation />

        <div style={styles.grid}>
          {tools.map((tool) => (
            <section key={tool.name} style={styles.card}>
              <div style={styles.icon}>{tool.icon}</div>
              <h2 style={styles.name}>{tool.name}</h2>
              <p style={styles.description}>{tool.description}</p>
              <span style={styles.badge}>قيد التجهيز</span>
            </section>
          ))}
        </div>
      </main>
    </StudentGate>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1000,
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
    lineHeight: 1.8,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(220px, 1fr))",
    gap: 15,
    marginTop: 25,
  },
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 20,
  },
  icon: {
    color: "#00D4FF",
    fontSize: 30,
  },
  name: {
    fontSize: 18,
  },
  badge: {
    display: "inline-block",
    color: "#FFD27A",
    background: "#49351B",
    padding: "7px 11px",
    borderRadius: 20,
    fontSize: 12,
  },
};
