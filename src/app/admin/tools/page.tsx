
"use client";

import { useEffect, useState } from "react";
import type { CSSProperties } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { doc, getDoc, setDoc } from "firebase/firestore";
import { useRouter } from "next/navigation";

import { auth, db } from "@/lib/firebase";
import {
  DEFAULT_TOOL_SETTINGS,
  type ToolSetting,
} from "@/lib/tool-settings";

const OWNER_UID = "gxqipptAHOPYKO99vbwfY2Zzfo02";

export default function AdminToolsPage() {
  const router = useRouter();

  const [tools, setTools] = useState<ToolSetting[]>(
    DEFAULT_TOOL_SETTINGS
  );
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [authorized, setAuthorized] = useState(false);
  const [message, setMessage] = useState("");

  useEffect(() => {
    let alive = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      try {
        await user.reload();

        const currentUser = auth.currentUser;

        if (
          !currentUser ||
          currentUser.uid !== OWNER_UID ||
          !currentUser.emailVerified
        ) {
          router.replace("/dashboard");
          return;
        }

        await currentUser.getIdToken(true);

        if (!alive) return;

        setAuthorized(true);

        const snapshot = await getDoc(
          doc(db, "platformSettings", "toolCatalog")
        );

        if (snapshot.exists()) {
          const savedTools = snapshot.data().tools;

          if (Array.isArray(savedTools)) {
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
          }
        }
      } catch {
        if (alive) {
          setMessage(
            "تعذر تحميل إعدادات الأدوات. تحقق من قواعد Firestore والإنترنت."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [router]);

  function updateTool(
    id: string,
    changes: Partial<ToolSetting>
  ) {
    setTools((current) =>
      current.map((tool) =>
        tool.id === id ? { ...tool, ...changes } : tool
      )
    );
  }

  async function saveSettings() {
    if (!authorized || saving) return;

    setSaving(true);
    setMessage("");

    try {
      const currentUser = auth.currentUser;

      if (
        !currentUser ||
        currentUser.uid !== OWNER_UID ||
        !currentUser.emailVerified
      ) {
        throw new Error("Unauthorized");
      }

      const safeTools = tools.map((tool) => ({
        ...tool,
        price:
          Number.isFinite(tool.price) && tool.price >= 0
            ? tool.price
            : 0,
        usageLimit:
          Number.isInteger(tool.usageLimit) &&
          tool.usageLimit >= 0
            ? tool.usageLimit
            : 0,
      }));

      await setDoc(
        doc(db, "platformSettings", "toolCatalog"),
        {
          tools: safeTools,
          updatedAt: new Date(),
          updatedBy: OWNER_UID,
        }
      );

      setTools(safeTools);
      setMessage("تم حفظ إعدادات الأدوات بنجاح.");
    } catch {
      setMessage(
        "لم يتم الحفظ. تأكد من نشر قواعد Firestore الجديدة."
      );
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <main style={styles.center}>
        جاري تحميل إعدادات الأدوات...
      </main>
    );
  }

  if (!authorized) {
    return (
      <main style={styles.center}>
        غير مصرح لك بفتح هذه الصفحة.
      </main>
    );
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <p style={styles.eyebrow}>ACADEON CONTROL CENTER</p>
          <h1 style={styles.title}>إدارة الأدوات</h1>
          <p style={styles.description}>
            تحكم في حالة كل أداة وسعرها وحد الاستخدام اليومي لكل طالب.
          </p>
        </div>

        <button
          type="button"
          style={styles.backButton}
          onClick={() => router.push("/admin")}
        >
          العودة للوحة المالك
        </button>
      </header>

      <section style={styles.notice}>
        <strong>معلومة مهمة عن حدود الاستخدام</strong>
        <p>
          الحد اليومي يُحسب لكل طالب ولكل أداة، ويتجدد بعد منتصف الليل
          بتوقيت مصر. وضع الحد على 0 يعني عدم وجود حد من المنصة.
          قد تظل حصص Gemini المجانية محدودة بصورة مستقلة.
        </p>
        <p>
          إعدادات الأسعار هنا تحفظ بيانات التحكم فقط؛ ولن يتم تحصيل
          أي أموال تلقائيًا.
        </p>
      </section>

      {message && (
        <div style={styles.message} role="status">
          {message}
        </div>
      )}

      <section style={styles.list}>
        {tools.map((tool) => (
          <article key={tool.id} style={styles.card}>
            <div style={styles.cardHeader}>
              <div>
                <h2 style={styles.toolName}>{tool.name}</h2>
                <p style={styles.toolDescription}>
                  {tool.description}
                </p>
              </div>

              <label style={styles.switchLabel}>
                <input
                  type="checkbox"
                  checked={tool.enabled}
                  onChange={(event) =>
                    updateTool(tool.id, {
                      enabled: event.target.checked,
                    })
                  }
                />
                {tool.enabled ? "مفعّلة" : "متوقفة"}
              </label>
            </div>

            <div style={styles.fields}>
              <label style={styles.field}>
                <span>نوع الأداة</span>
                <select
                  value={tool.access}
                  onChange={(event) =>
                    updateTool(tool.id, {
                      access:
                        event.target.value === "paid"
                          ? "paid"
                          : "free",
                    })
                  }
                  style={styles.input}
                >
                  <option value="free">مجانية</option>
                  <option value="paid">مدفوعة</option>
                </select>
              </label>

              <label style={styles.field}>
                <span>السعر بالجنيه المصري</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={tool.price}
                  disabled={tool.access === "free"}
                  onChange={(event) =>
                    updateTool(tool.id, {
                      price: Math.max(
                        0,
                        Number(event.target.value) || 0
                      ),
                    })
                  }
                  style={styles.input}
                />
              </label>

              <label style={styles.field}>
                <span>الحد اليومي لكل طالب (0 = غير محدود)</span>
                <input
                  type="number"
                  min="0"
                  step="1"
                  value={tool.usageLimit}
                  onChange={(event) =>
                    updateTool(tool.id, {
                      usageLimit: Math.max(
                        0,
                        Math.floor(
                          Number(event.target.value) || 0
                        )
                      ),
                    })
                  }
                  style={styles.input}
                />
              </label>
            </div>
          </article>
        ))}
      </section>

      <button
        type="button"
        onClick={saveSettings}
        disabled={saving}
        style={styles.saveButton}
      >
        {saving ? "جاري الحفظ..." : "حفظ جميع الإعدادات"}
      </button>
    </main>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1000,
    margin: "auto",
    padding: "25px 15px 45px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
  },
  center: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#090E1A",
    color: "#00D4FF",
    padding: 20,
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 15,
    borderBottom: "1px solid #26364D",
    paddingBottom: 20,
  },
  eyebrow: {
    color: "#FF4D8D",
    fontSize: 11,
    letterSpacing: 2,
    fontWeight: 800,
  },
  title: {
    color: "#00D4FF",
    fontSize: 27,
    margin: "8px 0",
  },
  description: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.8,
  },
  backButton: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 9,
    padding: "11px 14px",
    cursor: "pointer",
  },
  notice: {
    margin: "20px 0",
    padding: 15,
    background: "#10283A",
    border: "1px solid #176080",
    borderRadius: 12,
    color: "#8DEAFF",
    fontSize: 13,
    lineHeight: 1.9,
  },
  message: {
    marginBottom: 16,
    padding: 13,
    background: "#17364A",
    border: "1px solid #176080",
    borderRadius: 10,
    color: "#8DEAFF",
    fontSize: 13,
  },
  list: {
    display: "grid",
    gap: 14,
  },
  card: {
    padding: 18,
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
  },
  cardHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: 12,
  },
  toolName: {
    margin: "0 0 7px",
    fontSize: 18,
    color: "#E7EDF5",
  },
  toolDescription: {
    margin: 0,
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.8,
  },
  switchLabel: {
    display: "flex",
    alignItems: "center",
    gap: 8,
    color: "#00D4FF",
    fontSize: 12,
    fontWeight: 700,
  },
  fields: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(180px, 1fr))",
    gap: 12,
    marginTop: 18,
    borderTop: "1px solid #26364D",
    paddingTop: 16,
  },
  field: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    color: "#AAB6C8",
    fontSize: 12,
  },
  input: {
    width: "100%",
    minHeight: 42,
    padding: "9px 11px",
    borderRadius: 9,
    border: "1px solid #40516A",
    background: "#090E1A",
    color: "#E7EDF5",
    fontSize: 14,
  },
  saveButton: {
    width: "100%",
    marginTop: 22,
    padding: 15,
    border: 0,
    borderRadius: 11,
    background: "#00D4FF",
    color: "#090E1A",
    fontSize: 15,
    fontWeight: 900,
    cursor: "pointer",
  },
};
