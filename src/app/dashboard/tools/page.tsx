"use client";

import Link from "next/link";
import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { doc, getDoc } from "firebase/firestore";

import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";
import { db } from "@/lib/firebase";
import {
  DEFAULT_TOOL_SETTINGS,
  type ToolSetting,
} from "@/lib/tool-settings";

const toolIcons: Record<string, string> = {
  questionSolver: "✦",
  aiTutor: "✧",
  summarizer: "▤",
  flashcards: "▣",
  examGenerator: "⌘",
  tofas: "◈",
};

function ToolsContent() {
  const [tools, setTools] = useState<ToolSetting[]>(
    DEFAULT_TOOL_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;

    async function loadTools() {
      try {
        const settingsRef = doc(
          db,
          "platformSettings",
          "toolCatalog"
        );

        const snapshot = await getDoc(settingsRef);

        if (!snapshot.exists()) {
          if (alive) setTools(DEFAULT_TOOL_SETTINGS);
          return;
        }

        const savedTools = snapshot.data().tools;

        if (!Array.isArray(savedTools)) {
          if (alive) setTools(DEFAULT_TOOL_SETTINGS);
          return;
        }

        const mergedTools = DEFAULT_TOOL_SETTINGS.map(
          (defaultTool) => {
            const savedTool = savedTools.find(
              (item: unknown) =>
                typeof item === "object" &&
                item !== null &&
                "id" in item &&
                item.id === defaultTool.id
            );

            if (!savedTool || typeof savedTool !== "object") {
              return defaultTool;
            }

            const item = savedTool as Partial<ToolSetting>;

            return {
              ...defaultTool,
              enabled:
                typeof item.enabled === "boolean"
                  ? item.enabled
                  : defaultTool.enabled,
              access:
                item.access === "paid" || item.access === "free"
                  ? item.access
                  : defaultTool.access,
              price:
                typeof item.price === "number" &&
                Number.isFinite(item.price) &&
                item.price >= 0
                  ? item.price
                  : defaultTool.price,
              usageLimit:
                typeof item.usageLimit === "number" &&
                Number.isInteger(item.usageLimit) &&
                item.usageLimit >= 0
                  ? item.usageLimit
                  : defaultTool.usageLimit,
            };
          }
        );

        if (alive) setTools(mergedTools);
      } catch {
        if (alive) {
          setMessage(
            "تعذر تحميل إعدادات الأدوات. يتم عرض الإعدادات الافتراضية حاليًا."
          );
          setTools(DEFAULT_TOOL_SETTINGS);
        }
      } finally {
        if (alive) setLoading(false);
      }
    }

    void loadTools();

    return () => {
      alive = false;
    };
  }, []);

  const visibleTools = tools.filter((tool) => tool.enabled);

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <span style={styles.eyebrow}>ACADEON LEARNING CENTER</span>
        <h1 style={styles.title}>مركز الأدوات</h1>
        <p style={styles.description}>
          أدواتك التعليمية الذكية في مكان واحد.
        </p>
      </header>

      <StudentNavigation />

      {message && (
        <div style={styles.message} role="status">
          {message}
        </div>
      )}

      {loading ? (
        <div style={styles.loading}>جاري تحميل الأدوات...</div>
      ) : visibleTools.length === 0 ? (
        <section style={styles.empty}>
          <div style={styles.emptyIcon}>✧</div>
          <h2>لا توجد أدوات متاحة حاليًا</h2>
          <p>
            لم يتم تفعيل أي أدوات حتى الآن. يرجى العودة لاحقًا.
          </p>
        </section>
      ) : (
        <section style={styles.grid}>
          {visibleTools.map((tool) => {
            const isPaid = tool.access === "paid";

            return (
              <article key={tool.id} style={styles.card}>
                <div style={styles.cardTop}>
                  <div style={styles.icon}>
                    {toolIcons[tool.id] || "✧"}
                  </div>

                  <span
                    style={
                      isPaid
                        ? styles.paidBadge
                        : styles.freeBadge
                    }
                  >
                    {isPaid ? "مدفوعة" : "مجانية"}
                  </span>
                </div>

                <h2 style={styles.name}>{tool.name}</h2>

                <p style={styles.toolDescription}>
                  {tool.description}
                </p>

                {isPaid && (
                  <div style={styles.price}>
                    {tool.price > 0
                      ? `${tool.price} جنيه مصري`
                      : "السعر لم يحدد بعد"}
                  </div>
                )}

                {tool.usageLimit > 0 && (
                  <p style={styles.limit}>
                    حد الاستخدام: {tool.usageLimit} مرة لكل فترة
                  </p>
                )}

                {tool.usageLimit === 0 && (
                  <p style={styles.limit}>
                    الاستخدام: غير محدود حاليًا
                  </p>
                )}

                {isPaid ? (
                  <div style={styles.status}>
                    تحتاج إلى اشتراك أو شراء للوصول.
                    نظام الاشتراكات لم يكتمل بعد.
                  </div>
                ) : (
                  <Link
                    href={`/dashboard/tools/${tool.id}`}
                    style={styles.startButton}
                  >
                    ابدأ الاستخدام ←
                  </Link>
                )}
              </article>
            );
          })}
        </section>
      )}

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

export default function ToolsPage() {
  return (
    <StudentGate>
      <ToolsContent />
    </StudentGate>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1000,
    margin: "auto",
    padding: "25px 16px 45px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
    direction: "rtl",
  },
  header: {
    marginBottom: 20,
  },
  eyebrow: {
    color: "#FF4D8D",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 2,
  },
  title: {
    color: "#00D4FF",
    fontSize: 28,
    margin: "10px 0",
  },
  description: {
    color: "#AAB6C8",
    lineHeight: 1.9,
    fontSize: 14,
  },
  message: {
    background: "#10283A",
    border: "1px solid #176080",
    borderRadius: 11,
    padding: 13,
    color: "#8DEAFF",
    fontSize: 13,
    lineHeight: 1.8,
    marginTop: 18,
  },
  loading: {
    textAlign: "center",
    padding: "50px 15px",
    color: "#00D4FF",
    fontSize: 15,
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
    borderRadius: 16,
    padding: 20,
    display: "flex",
    flexDirection: "column",
    minWidth: 0,
  },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  icon: {
    color: "#00D4FF",
    fontSize: 32,
  },
  freeBadge: {
    background: "#123A32",
    color: "#62E6B4",
    padding: "6px 11px",
    borderRadius: 20,
    fontSize: 11,
    fontWeight: 700,
  },
  paidBadge: {
    background: "#482535",
    color: "#FF9CB9",
    padding: "6px 11px",
    borderRadius: 20,
    fontSize: 11,
    fontWeight: 700,
  },
  name: {
    color: "#E7EDF5",
    fontSize: 19,
    margin: "17px 0 8px",
  },
  toolDescription: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.9,
    minHeight: 48,
    margin: 0,
  },
  price: {
    color: "#00D4FF",
    fontSize: 15,
    fontWeight: 800,
    marginTop: 15,
  },
  limit: {
    color: "#8F9FB5",
    fontSize: 11,
    marginTop: 12,
  },
  status: {
    marginTop: 15,
    padding: "10px 11px",
    background: "#19283B",
    borderRadius: 9,
    color: "#AAB6C8",
    fontSize: 11,
    lineHeight: 1.8,
  },
  startButton: {
    display: "block",
    textAlign: "center",
    textDecoration: "none",
    marginTop: 15,
    padding: "12px 10px",
    background: "#00D4FF",
    color: "#090E1A",
    borderRadius: 10,
    fontWeight: 800,
    fontSize: 13,
  },
  empty: {
    textAlign: "center",
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: "35px 18px",
    marginTop: 25,
    color: "#AAB6C8",
  },
  emptyIcon: {
    fontSize: 35,
    color: "#00D4FF",
  },
  footer: {
    textAlign: "center",
    color: "#63748D",
    fontSize: 11,
    marginTop: 40,
  },
};
