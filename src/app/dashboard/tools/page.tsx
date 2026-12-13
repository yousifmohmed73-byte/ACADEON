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

function validateSavedTools(savedTools: unknown): ToolSetting[] {
  if (!Array.isArray(savedTools)) {
    throw new Error("إعدادات الأدوات غير صالحة.");
  }

  const result: ToolSetting[] = [];

  for (const defaultTool of DEFAULT_TOOL_SETTINGS) {
    const savedTool = savedTools.find(
      (item: unknown) =>
        typeof item === "object" &&
        item !== null &&
        "id" in item &&
        item.id === defaultTool.id
    );

    // الأداة غير الموجودة في الكتالوج لا يتم إظهارها.
    if (!savedTool || typeof savedTool !== "object") {
      continue;
    }

    const item = savedTool as Partial<ToolSetting>;

    if (
      typeof item.enabled !== "boolean" ||
      (item.access !== "free" && item.access !== "paid") ||
      typeof item.price !== "number" ||
      !Number.isFinite(item.price) ||
      item.price < 0 ||
      typeof item.usageLimit !== "number" ||
      !Number.isInteger(item.usageLimit) ||
      item.usageLimit < 0
    ) {
      throw new Error("يوجد إعداد غير صالح لإحدى الأدوات.");
    }

    result.push({
      ...defaultTool,
      name:
        typeof item.name === "string" && item.name.trim()
          ? item.name.trim()
          : defaultTool.name,
      description:
        typeof item.description === "string"
          ? item.description
          : defaultTool.description,
      enabled: item.enabled,
      access: item.access,
      price: item.price,
      usageLimit: item.usageLimit,
    });
  }

  return result;
}

function ToolsContent() {
  const [tools, setTools] = useState<ToolSetting[]>([]);
  const [loading, setLoading] = useState(true);
  const [loadError, setLoadError] = useState("");

  useEffect(() => {
    let alive = true;

    async function loadTools() {
      try {
        const snapshot = await getDoc(
          doc(db, "platformSettings", "toolCatalog")
        );

        let loadedTools: ToolSetting[];

        if (!snapshot.exists()) {
          // الإعدادات الافتراضية تستخدم فقط قبل إنشاء الكتالوج.
          loadedTools = DEFAULT_TOOL_SETTINGS;
        } else {
          loadedTools = validateSavedTools(
            snapshot.data().tools
          );
        }

        if (alive) {
          setTools(loadedTools);
          setLoadError("");
        }
      } catch {
        if (alive) {
          setTools([]);
          setLoadError(
            "تعذر تحميل إعدادات الأدوات من الخادم. لم نعرض أدوات افتراضية حتى لا يظهر للطالب أن أداة متاحة وهي غير متاحة."
          );
        }
      } finally {
        if (alive) {
          setLoading(false);
        }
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
        <span style={styles.eyebrow}>
          ACADEON LEARNING CENTER
        </span>

        <h1 style={styles.title}>مركز الأدوات</h1>

        <p style={styles.description}>
          أدواتك التعليمية الذكية في مكان واحد.
        </p>
      </header>

      <StudentNavigation />

      {loading ? (
        <div style={styles.loading}>
          جاري تحميل الأدوات...
        </div>
      ) : loadError ? (
        <section style={styles.errorCard} role="alert">
          <div style={styles.emptyIcon}>!</div>
          <h2>تعذر تحميل الأدوات</h2>
          <p>{loadError}</p>
          <button
            type="button"
            style={styles.retryButton}
            onClick={() => window.location.reload()}
          >
            إعادة تحميل الصفحة
          </button>
        </section>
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

                {tool.usageLimit > 0 ? (
                  <p style={styles.limit}>
                    الحد اليومي: {tool.usageLimit} طلب لكل طالب
                  </p>
                ) : (
                  <p style={styles.limit}>
                    لا يوجد حد يومي من المنصة، لكن تظل حصص خدمة
                    الذكاء الاصطناعي المجانية سارية.
                  </p>
                )}

                {isPaid ? (
                  <div style={styles.status}>
                    هذه الأداة مدفوعة حاليًا. الوصول إليها من خلال
                    الاشتراكات والشراء غير متاح حتى اكتمال نظام الدفع.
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
    lineHeight: 1.8,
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
  errorCard: {
    textAlign: "center",
    background: "#291B2A",
    border: "1px solid #74354B",
    borderRadius: 15,
    padding: "30px 18px",
    marginTop: 25,
    color: "#FFB0C6",
    lineHeight: 1.9,
  },
  emptyIcon: {
    fontSize: 35,
    color: "#00D4FF",
  },
  retryButton: {
    marginTop: 12,
    padding: "11px 16px",
    borderRadius: 9,
    border: "1px solid #00D4FF",
    background: "#10283A",
    color: "#00D4FF",
    fontWeight: 700,
  },
  footer: {
    textAlign: "center",
    color: "#63748D",
    fontSize: 11,
    marginTop: 40,
  },
};
