"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { useRouter } from "next/navigation";

import { auth } from "@/lib/firebase";

const OWNER_UID = "gxqipptAHOPYKO99vbwfY2Zzfo02";

type ActivationCode = {
  id: string;
  credits: number;
  durationDays: number;
  status: "unused" | "used" | "revoked" | string;
  createdAt: string | null;
  usedAt: string | null;
  redeemedBy: string | null;
  revokedAt: string | null;
};

type GeneratedReward = {
  credits: number;
  durationDays: number;
};

export default function AdminActivationCodesPage() {
  const router = useRouter();

  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [refreshing, setRefreshing] = useState(false);
  const [creating, setCreating] = useState(false);
  const [revokingId, setRevokingId] = useState("");

  const [codes, setCodes] = useState<ActivationCode[]>([]);
  const [generatedCodes, setGeneratedCodes] = useState<string[]>([]);

  const [quantity, setQuantity] = useState("5");
  const [credits, setCredits] = useState("10");
  const [durationDays, setDurationDays] = useState("0");

  const [filter, setFilter] = useState("all");
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const getToken = useCallback(async () => {
    const user = auth.currentUser;

    if (!user || user.uid !== OWNER_UID) {
      throw new Error("OWNER_REQUIRED");
    }

    return user.getIdToken();
  }, []);

  const loadCodes = useCallback(async () => {
    const token = await getToken();

    const response = await fetch(
      "/api/admin/activation-codes",
      {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      }
    );

    const data = await response.json();

    if (!response.ok || data.success !== true) {
      throw new Error(
        data.error || "تعذر تحميل أكواد التفعيل."
      );
    }

    setCodes(
      Array.isArray(data.codes) ? data.codes : []
    );
  }, [getToken]);

  useEffect(() => {
    let alive = true;

    const unsubscribe = onAuthStateChanged(
      auth,
      async (user) => {
        if (!user) {
          router.replace("/login");
          return;
        }

        try {
          await user.reload();

          const current = auth.currentUser;

          if (
            !current ||
            current.uid !== OWNER_UID ||
            !current.emailVerified
          ) {
            router.replace("/dashboard");
            return;
          }

          if (!alive) return;

          setAuthorized(true);

          const token = await current.getIdToken(true);

          const response = await fetch(
            "/api/admin/activation-codes",
            {
              headers: {
                Authorization: `Bearer ${token}`,
              },
              cache: "no-store",
            }
          );

          const data = await response.json();

          if (!response.ok || data.success !== true) {
            throw new Error(
              data.error || "تعذر تحميل أكواد التفعيل."
            );
          }

          if (alive) {
            setCodes(
              Array.isArray(data.codes) ? data.codes : []
            );
          }
        } catch (err) {
          if (alive) {
            setError(
              err instanceof Error &&
                err.message === "OWNER_REQUIRED"
                ? "غير مصرح لك بفتح هذه الصفحة."
                : "تعذر تحميل أكواد التفعيل. حاول تحديث الصفحة."
            );
          }
        } finally {
          if (alive) setLoading(false);
        }
      }
    );

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [router]);

  async function refreshCodes() {
    if (refreshing) return;

    setRefreshing(true);
    setError("");
    setMessage("");

    try {
      await loadCodes();
      setMessage("تم تحديث قائمة الأكواد.");
    } catch {
      setError("تعذر تحديث قائمة الأكواد.");
    } finally {
      setRefreshing(false);
    }
  }

  async function createCodes(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (creating) return;

    setError("");
    setMessage("");
    setGeneratedCodes([]);

    const parsedQuantity = Number(quantity);
    const parsedCredits = Number(credits);
    const parsedDays = Number(durationDays);

    if (
      !Number.isInteger(parsedQuantity) ||
      parsedQuantity < 1 ||
      parsedQuantity > 100
    ) {
      setError("عدد الأكواد يجب أن يكون من 1 إلى 100.");
      return;
    }

    if (
      !Number.isInteger(parsedCredits) ||
      parsedCredits < 0 ||
      parsedCredits > 100000
    ) {
      setError("عدد الرصيد غير صالح.");
      return;
    }

    if (
      !Number.isInteger(parsedDays) ||
      parsedDays < 0 ||
      parsedDays > 3650
    ) {
      setError("مدة الاشتراك غير صالحة.");
      return;
    }

    if (parsedCredits === 0 && parsedDays === 0) {
      setError(
        "يجب تحديد رصيد أو مدة اشتراك أو الاثنين معًا."
      );
      return;
    }

    setCreating(true);

    try {
      const token = await getToken();

      const response = await fetch(
        "/api/admin/activation-codes",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            quantity: parsedQuantity,
            credits: parsedCredits,
            durationDays: parsedDays,
          }),
        }
      );

      const data = await response.json();

      if (!response.ok || data.success !== true) {
        throw new Error(
          data.error || "تعذر إنشاء الأكواد."
        );
      }

      const newCodes = Array.isArray(data.codes)
        ? data.codes.filter(
            (code: unknown) => typeof code === "string"
          )
        : [];

      setGeneratedCodes(newCodes);

      setMessage(
        `تم إنشاء ${newCodes.length} كود بنجاح. احتفظ بالأكواد الآن.`
      );

      await loadCodes();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء إنشاء الأكواد."
      );
    } finally {
      setCreating(false);
    }
  }

  async function revokeCode(code: ActivationCode) {
    if (revokingId) return;

    if (code.status !== "unused") {
      setError("يمكن إلغاء الأكواد غير المستخدمة فقط.");
      return;
    }

    const confirmed = window.confirm(
      "هل تريد إلغاء كود التفعيل؟ لن يتمكن الطالب من استخدامه بعد الإلغاء."
    );

    if (!confirmed) return;

    setRevokingId(code.id);
    setError("");
    setMessage("");

    try {
      const token = await getToken();

      const response = await fetch(
        `/api/admin/activation-codes/${encodeURIComponent(code.id)}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok || data.success !== true) {
        throw new Error(
          data.error || "تعذر إلغاء الكود."
        );
      }

      setMessage("تم إلغاء الكود بنجاح.");
      await loadCodes();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء إلغاء الكود."
      );
    } finally {
      setRevokingId("");
    }
  }

  async function copyGeneratedCodes() {
    if (generatedCodes.length === 0) return;

    try {
      await navigator.clipboard.writeText(
        generatedCodes.join("\n")
      );

      setMessage("تم نسخ الأكواد. احتفظ بها في مكان آمن.");
    } catch {
      setError(
        "تعذر النسخ التلقائي. يمكنك تحديد الأكواد ونسخها يدويًا."
      );
    }
  }

  function statusLabel(status: string) {
    if (status === "unused") return "غير مستخدم";
    if (status === "used") return "تم استخدامه";
    if (status === "revoked") return "ملغي";
    return "غير معروف";
  }

  function rewardLabel(code: ActivationCode) {
    const parts: string[] = [];

    if (code.credits > 0) {
      parts.push(`${code.credits} رصيد`);
    }

    if (code.durationDays > 0) {
      parts.push(`${code.durationDays} يوم اشتراك`);
    }

    return parts.join(" + ") || "بدون مكافأة";
  }

  function dateLabel(value: string | null) {
    if (!value) return "—";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "—";
    }

    return date.toLocaleString("ar-EG");
  }

  const unusedCount = codes.filter(
    (code) => code.status === "unused"
  ).length;

  const usedCount = codes.filter(
    (code) => code.status === "used"
  ).length;

  const revokedCount = codes.filter(
    (code) => code.status === "revoked"
  ).length;

  const filteredCodes = codes.filter((code) => {
    return filter === "all" || code.status === filter;
  });

  if (loading) {
    return (
      <main style={styles.center}>
        <div style={styles.spinner} />
        <p>جاري تحميل مركز أكواد التفعيل...</p>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main style={styles.center}>
        <section style={styles.panel}>
          <h2>تعذر فتح الصفحة</h2>
          <p>
            {error || "هذه الصفحة مخصصة لمالك المنصة فقط."}
          </p>
          <button
            style={styles.secondaryButton}
            onClick={() => router.replace("/dashboard")}
          >
            العودة
          </button>
        </section>
      </main>
    );
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <div style={styles.brand}>ACADEON CONTROL</div>
          <h1 style={styles.heading}>إدارة أكواد التفعيل</h1>
          <p style={styles.muted}>
            إنشاء الأكواد ومتابعة استخدامها وإلغاء الأكواد غير المستخدمة.
          </p>
        </div>

        <button
          style={styles.secondaryButton}
          onClick={() => router.push("/admin")}
        >
          العودة للوحة المالك
        </button>
      </header>

      <section style={styles.stats}>
        <div style={styles.stat}>
          <span>إجمالي الأكواد المعروضة</span>
          <strong>{codes.length}</strong>
        </div>

        <div style={styles.stat}>
          <span>غير مستخدم</span>
          <strong style={{ color: "#62E6B4" }}>
            {unusedCount}
          </strong>
        </div>

        <div style={styles.stat}>
          <span>مستخدم</span>
          <strong style={{ color: "#00D4FF" }}>
            {usedCount}
          </strong>
        </div>

        <div style={styles.stat}>
          <span>ملغي</span>
          <strong style={{ color: "#FF9CB9" }}>
            {revokedCount}
          </strong>
        </div>
      </section>

      {message && (
        <div style={styles.success} role="status">
          {message}
        </div>
      )}

      {error && (
        <div style={styles.error} role="alert">
          {error}
        </div>
      )}

      <section style={styles.panel}>
        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              إنشاء أكواد جديدة
            </h2>
            <p style={styles.muted}>
              يمكنك منح الطالب رصيدًا أو مدة اشتراك أو الاثنين معًا.
            </p>
          </div>
        </div>

        <form onSubmit={createCodes}>
          <div style={styles.formGrid}>
            <div>
              <label style={styles.label}>
                عدد الأكواد
              </label>

              <input
                type="number"
                min="1"
                max="100"
                step="1"
                value={quantity}
                onChange={(event) =>
                  setQuantity(event.target.value)
                }
                style={styles.input}
                disabled={creating}
                required
              />
            </div>

            <div>
              <label style={styles.label}>
                الرصيد المضاف لكل كود
              </label>

              <input
                type="number"
                min="0"
                max="100000"
                step="1"
                value={credits}
                onChange={(event) =>
                  setCredits(event.target.value)
                }
                style={styles.input}
                disabled={creating}
                required
              />
            </div>

            <div>
              <label style={styles.label}>
                أيام الاشتراك المضافة لكل كود
              </label>

              <input
                type="number"
                min="0"
                max="3650"
                step="1"
                value={durationDays}
                onChange={(event) =>
                  setDurationDays(event.target.value)
                }
                style={styles.input}
                disabled={creating}
                required
              />
            </div>
          </div>

          <p style={styles.hint}>
            اكتب صفرًا في نوع المكافأة الذي لا تريد إضافته.
            يجب أن تكون قيمة واحدة على الأقل أكبر من صفر.
          </p>

          <button
            type="submit"
            disabled={creating}
            style={{
              ...styles.primaryButton,
              opacity: creating ? 0.6 : 1,
            }}
          >
            {creating
              ? "جاري إنشاء الأكواد..."
              : "إنشاء الأكواد"}
          </button>
        </form>
      </section>

      {generatedCodes.length > 0 && (
        <section style={styles.generatedPanel}>
          <h2 style={styles.sectionTitle}>
            الأكواد التي تم إنشاؤها
          </h2>

          <p style={styles.warning}>
            مهم: الأكواد الأصلية تظهر هنا مرة واحدة فقط.
            انسخها واحتفظ بها في مكان آمن قبل مغادرة الصفحة.
            لن نستطيع عرض نص الكود مرة أخرى.
          </p>

          <textarea
            readOnly
            value={generatedCodes.join("\n")}
            style={styles.generatedText}
            rows={Math.min(generatedCodes.length + 1, 12)}
            dir="ltr"
          />

          <button
            type="button"
            onClick={copyGeneratedCodes}
            style={styles.primaryButton}
          >
            نسخ جميع الأكواد
          </button>
        </section>
      )}

      <section style={styles.panel}>
        <div style={styles.sectionHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              سجل الأكواد
            </h2>
            <p style={styles.muted}>
              آخر 200 كود بحد أقصى حسب تاريخ الإنشاء.
            </p>
          </div>

          <button
            onClick={refreshCodes}
            disabled={refreshing}
            style={styles.secondaryButton}
          >
            {refreshing ? "جاري التحديث..." : "تحديث القائمة"}
          </button>
        </div>

        <div style={styles.toolbar}>
          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            style={styles.select}
          >
            <option value="all">كل الأكواد</option>
            <option value="unused">غير مستخدم</option>
            <option value="used">مستخدم</option>
            <option value="revoked">ملغي</option>
          </select>
        </div>

        {filteredCodes.length === 0 ? (
          <div style={styles.empty}>
            لا توجد أكواد في هذه القائمة حاليًا.
          </div>
        ) : (
          <div style={styles.codeList}>
            {filteredCodes.map((code) => (
              <article key={code.id} style={styles.codeCard}>
                <div style={styles.codeInfo}>
                  <strong style={styles.codeId} dir="ltr">
                    {code.id.slice(0, 12)}...
                  </strong>

                  <span style={styles.reward}>
                    {rewardLabel(code)}
                  </span>

                  <span style={styles.date}>
                    تاريخ الإنشاء: {dateLabel(code.createdAt)}
                  </span>

                  {code.usedAt && (
                    <span style={styles.date}>
                      تاريخ الاستخدام: {dateLabel(code.usedAt)}
                    </span>
                  )}

                  {code.redeemedBy && (
                    <span style={styles.date} dir="ltr">
                      Student UID: {code.redeemedBy}
                    </span>
                  )}
                </div>

                <div style={styles.codeActions}>
                  <span
                    style={{
                      ...styles.status,
                      ...(code.status === "unused"
                        ? styles.unused
                        : code.status === "used"
                          ? styles.used
                          : styles.revoked),
                    }}
                  >
                    {statusLabel(code.status)}
                  </span>

                  {code.status === "unused" && (
                    <button
                      onClick={() => revokeCode(code)}
                      disabled={Boolean(revokingId)}
                      style={styles.revokeButton}
                    >
                      {revokingId === code.id
                        ? "جاري الإلغاء..."
                        : "إلغاء الكود"}
                    </button>
                  )}
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1100,
    margin: "0 auto",
    padding: "22px 15px 40px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
  },

  center: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    alignContent: "center",
    gap: 14,
    background: "#090E1A",
    color: "#E7EDF5",
    padding: 20,
  },

  spinner: {
    width: 35,
    height: 35,
    border: "3px solid #26364D",
    borderTopColor: "#00D4FF",
    borderRadius: "50%",
  },

  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 15,
    borderBottom: "1px solid #26364D",
    paddingBottom: 20,
    marginBottom: 22,
  },

  brand: {
    color: "#00D4FF",
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: 2,
  },

  heading: {
    fontSize: 27,
    margin: "10px 0 5px",
  },

  muted: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.8,
    margin: "6px 0",
  },

  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
    gap: 12,
    marginBottom: 20,
  },

  stat: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 14,
    padding: 17,
    display: "grid",
    gap: 10,
    color: "#AAB6C8",
    fontSize: 13,
  },

  panel: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
  },

  sectionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 18,
  },

  sectionTitle: {
    color: "#00D4FF",
    fontSize: 19,
    margin: "0 0 8px",
  },

  formGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 14,
  },

  label: {
    display: "block",
    color: "#AAB6C8",
    fontSize: 13,
    marginBottom: 8,
  },

  input: {
    width: "100%",
    boxSizing: "border-box",
    background: "#090E1A",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: 13,
    outline: "none",
  },

  hint: {
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.8,
    margin: "14px 0",
  },

  primaryButton: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: 10,
    padding: "13px 18px",
    fontWeight: 800,
    cursor: "pointer",
    marginTop: 8,
  },

  secondaryButton: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: "11px 14px",
    cursor: "pointer",
  },

  success: {
    background: "#123A32",
    color: "#62E6B4",
    border: "1px solid #276A59",
    padding: 12,
    borderRadius: 10,
    marginBottom: 15,
    fontSize: 13,
    lineHeight: 1.8,
  },

  error: {
    background: "#482535",
    color: "#FF9CB9",
    border: "1px solid #87435C",
    padding: 12,
    borderRadius: 10,
    marginBottom: 15,
    fontSize: 13,
    lineHeight: 1.8,
  },

  generatedPanel: {
    background: "#10283A",
    border: "1px solid #176080",
    borderRadius: 16,
    padding: 18,
    marginBottom: 20,
  },

  warning: {
    color: "#FFD477",
    fontSize: 13,
    lineHeight: 1.9,
  },

  generatedText: {
    width: "100%",
    boxSizing: "border-box",
    background: "#090E1A",
    color: "#62E6B4",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: 13,
    margin: "10px 0",
    resize: "vertical",
    fontFamily: "monospace",
    fontSize: 13,
    lineHeight: 1.8,
  },

  toolbar: {
    display: "flex",
    gap: 10,
    marginBottom: 16,
  },

  select: {
    minWidth: 180,
    maxWidth: "100%",
    background: "#090E1A",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: 12,
  },

  codeList: {
    display: "grid",
    gap: 12,
  },

  codeCard: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 14,
    background: "#0D1726",
    border: "1px solid #26364D",
    borderRadius: 13,
    padding: 15,
  },

  codeInfo: {
    display: "grid",
    gap: 7,
    minWidth: 0,
    flex: "1 1 240px",
  },

  codeId: {
    color: "#00D4FF",
    fontFamily: "monospace",
    overflowWrap: "anywhere",
  },

  reward: {
    color: "#E7EDF5",
    fontSize: 13,
  },

  date: {
    color: "#8293AA",
    fontSize: 11,
    overflowWrap: "anywhere",
  },

  codeActions: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 9,
  },

  status: {
    borderRadius: 30,
    padding: "7px 11px",
    fontSize: 11,
    fontWeight: 700,
  },

  unused: {
    color: "#62E6B4",
    background: "#123A32",
  },

  used: {
    color: "#8DEAFF",
    background: "#102F43",
  },

  revoked: {
    color: "#FF9CB9",
    background: "#482535",
  },

  revokeButton: {
    background: "#482535",
    color: "#FFB2C8",
    border: "1px solid #87435C",
    borderRadius: 9,
    padding: "9px 12px",
    cursor: "pointer",
  },

  empty: {
    padding: 25,
    textAlign: "center",
    color: "#AAB6C8",
  },

  footer: {
    textAlign: "center",
    color: "#65758C",
    fontSize: 11,
    marginTop: 30,
  },
};
