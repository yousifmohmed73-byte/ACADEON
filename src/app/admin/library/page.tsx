
"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { useRouter } from "next/navigation";
import { auth } from "@/lib/firebase";

type Resource = {
  id: string;
  title: string;
  description: string;
  grade: string;
  category: string;
  contentType: "text" | "image" | "video";
  content: string;
  mediaUrl: string;
  status: "draft" | "published";
  updatedAt?: string | null;
};

const GRADES = [
  ["all", "جميع الصفوف"],
  ["primary-1", "الأول الابتدائي"],
  ["primary-2", "الثاني الابتدائي"],
  ["primary-3", "الثالث الابتدائي"],
  ["primary-4", "الرابع الابتدائي"],
  ["primary-5", "الخامس الابتدائي"],
  ["primary-6", "السادس الابتدائي"],
  ["preparatory-1", "الأول الإعدادي"],
  ["preparatory-2", "الثاني الإعدادي"],
  ["preparatory-3", "الثالث الإعدادي"],
  ["secondary-1", "الأول الثانوي"],
  ["secondary-2", "الثاني الثانوي"],
  ["secondary-3", "الثالث الثانوي"],
];

const EMPTY_FORM = {
  title: "",
  description: "",
  grade: "all",
  category: "",
  contentType: "text" as "text" | "image" | "video",
  content: "",
  mediaUrl: "",
  status: "draft" as "draft" | "published",
};

const OWNER_UID = "ytqgQ1dJ5zOcuE35AcDGM23F7uq2";

export default function AdminLibraryPage() {
  const router = useRouter();

  const [resources, setResources] = useState<Resource[]>([]);
  const [form, setForm] = useState(EMPTY_FORM);
  const [editingId, setEditingId] = useState("");
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [error, setError] = useState("");
  const [message, setMessage] = useState("");

  const getToken = useCallback(async () => {
    const user = auth.currentUser;

    if (!user || user.uid !== OWNER_UID) {
      router.replace("/login");
      throw new Error("غير مصرح لك بتنفيذ هذا الإجراء.");
    }

    return user.getIdToken(true);
  }, [router]);

  const loadResources = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const token = await getToken();

      const response = await fetch("/api/admin/library", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "تعذر تحميل محتوى المكتبة.");
      }

      setResources(
        Array.isArray(result.resources) ? result.resources : []
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء التحميل."
      );
    } finally {
      setLoading(false);
    }
  }, [getToken]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      await user.reload();

      const currentUser = auth.currentUser;

      if (!currentUser || currentUser.uid !== OWNER_UID) {
        router.replace("/admin");
        return;
      }

      await loadResources();
    });

    return () => unsubscribe();
  }, [router, loadResources]);

  function updateField(
    field: keyof typeof EMPTY_FORM,
    value: string
  ) {
    setForm((current) => ({
      ...current,
      [field]: value,
    }));
  }

  function resetForm() {
    setForm(EMPTY_FORM);
    setEditingId("");
  }

  function startEditing(item: Resource) {
    setEditingId(item.id);

    setForm({
      title: item.title,
      description: item.description || "",
      grade: item.grade,
      category: item.category,
      contentType: item.contentType,
      content: item.content || "",
      mediaUrl: item.mediaUrl || "",
      status: item.status,
    });

    window.scrollTo({
      top: 0,
      behavior: "smooth",
    });
  }

  async function saveResource(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const token = await getToken();

      const endpoint = editingId
        ? `/api/admin/library/${encodeURIComponent(editingId)}`
        : "/api/admin/library";

      const response = await fetch(endpoint, {
        method: editingId ? "PATCH" : "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
        },
        body: JSON.stringify(form),
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "تعذر حفظ المحتوى.");
      }

      setMessage(
        editingId
          ? "تم تحديث المحتوى بنجاح."
          : "تمت إضافة المحتوى بنجاح."
      );

      resetForm();
      await loadResources();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء الحفظ."
      );
    } finally {
      setSaving(false);
    }
  }

  async function deleteResource(id: string) {
    const confirmed = window.confirm(
      "هل أنت متأكد من حذف هذا المحتوى نهائيًا؟"
    );

    if (!confirmed) return;

    setError("");
    setMessage("");

    try {
      const token = await getToken();

      const response = await fetch(
        `/api/admin/library/${encodeURIComponent(id)}`,
        {
          method: "DELETE",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(result.error || "تعذر حذف المحتوى.");
      }

      setMessage("تم حذف المحتوى.");
      if (editingId === id) resetForm();

      await loadResources();
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "حدث خطأ أثناء الحذف."
      );
    }
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <p style={styles.eyebrow}>ACADEON CONTROL CENTER</p>
          <h1 style={styles.title}>إدارة المكتبة التعليمية</h1>
          <p style={styles.subtitle}>
            أضف المحتوى التعليمي ونظّمه وتحكم في ظهوره للطلاب.
          </p>
        </div>

        <button
          type="button"
          style={styles.backButton}
          onClick={() => router.push("/admin")}
        >
          لوحة المالك
        </button>
      </header>

      {error && <div style={styles.error}>{error}</div>}
      {message && <div style={styles.success}>{message}</div>}

      <section style={styles.formCard}>
        <h2 style={styles.sectionTitle}>
          {editingId ? "تعديل المحتوى" : "إضافة محتوى جديد"}
        </h2>

        <form onSubmit={saveResource} style={styles.form}>
          <label style={styles.label}>
            عنوان المحتوى
            <input
              required
              minLength={2}
              maxLength={120}
              value={form.title}
              onChange={(e) => updateField("title", e.target.value)}
              style={styles.input}
              placeholder="مثال: مراجعة الوحدة الأولى"
            />
          </label>

          <label style={styles.label}>
            وصف مختصر
            <textarea
              value={form.description}
              maxLength={500}
              onChange={(e) =>
                updateField("description", e.target.value)
              }
              style={styles.textarea}
              placeholder="اكتب وصفًا للمحتوى..."
            />
          </label>

          <div style={styles.twoColumns}>
            <label style={styles.label}>
              الصف الدراسي
              <select
                value={form.grade}
                onChange={(e) => updateField("grade", e.target.value)}
                style={styles.input}
              >
                {GRADES.map(([value, label]) => (
                  <option key={value} value={value}>
                    {label}
                  </option>
                ))}
              </select>
            </label>

            <label style={styles.label}>
              التصنيف
              <input
                required
                minLength={2}
                maxLength={60}
                value={form.category}
                onChange={(e) =>
                  updateField("category", e.target.value)
                }
                style={styles.input}
                placeholder="مثال: رياضيات"
              />
            </label>
          </div>

          <div style={styles.twoColumns}>
            <label style={styles.label}>
              نوع المحتوى
              <select
                value={form.contentType}
                onChange={(e) => {
                  updateField("contentType", e.target.value);
                  updateField("content", "");
                  updateField("mediaUrl", "");
                }}
                style={styles.input}
              >
                <option value="text">محتوى نصي</option>
                <option value="image">صورة</option>
                <option value="video">رابط فيديو</option>
              </select>
            </label>

            <label style={styles.label}>
              حالة المحتوى
              <select
                value={form.status}
                onChange={(e) => updateField("status", e.target.value)}
                style={styles.input}
              >
                <option value="draft">مسودة — غير ظاهرة للطلاب</option>
                <option value="published">منشور — ظاهر للطلاب</option>
              </select>
            </label>
          </div>

          {form.contentType === "text" ? (
            <label style={styles.label}>
              النص التعليمي
              <textarea
                required
                minLength={1}
                maxLength={30000}
                value={form.content}
                onChange={(e) =>
                  updateField("content", e.target.value)
                }
                style={{ ...styles.textarea, minHeight: 180 }}
                placeholder="اكتب المحتوى التعليمي هنا..."
              />
            </label>
          ) : (
            <label style={styles.label}>
              رابط {form.contentType === "image" ? "الصورة" : "الفيديو"}
              <input
                required
                type="url"
                value={form.mediaUrl}
                onChange={(e) =>
                  updateField("mediaUrl", e.target.value)
                }
                style={styles.input}
                placeholder="https://..."
              />
              <span style={styles.hint}>
                يجب أن يبدأ الرابط بـ HTTPS.
              </span>
            </label>
          )}

          <div style={styles.actions}>
            <button
              type="submit"
              disabled={saving}
              style={styles.saveButton}
            >
              {saving
                ? "جاري الحفظ..."
                : editingId
                ? "حفظ التعديلات"
                : "إضافة المحتوى"}
            </button>

            {editingId && (
              <button
                type="button"
                onClick={resetForm}
                style={styles.cancelButton}
              >
                إلغاء التعديل
              </button>
            )}
          </div>
        </form>
      </section>

      <section style={styles.listSection}>
        <div style={styles.listHeader}>
          <h2 style={styles.sectionTitle}>المحتوى المضاف</h2>
          <button
            type="button"
            onClick={() => void loadResources()}
            disabled={loading}
            style={styles.refreshButton}
          >
            تحديث القائمة
          </button>
        </div>

        {loading ? (
          <div style={styles.empty}>جاري تحميل المحتوى...</div>
        ) : resources.length === 0 ? (
          <div style={styles.empty}>
            لم تتم إضافة أي محتويات حتى الآن.
          </div>
        ) : (
          <div style={styles.grid}>
            {resources.map((item) => (
              <article key={item.id} style={styles.card}>
                <div style={styles.cardTop}>
                  <span style={styles.category}>{item.category}</span>
                  <span
                    style={{
                      ...styles.status,
                      color:
                        item.status === "published"
                          ? "#62E6AE"
                          : "#FFB86B",
                    }}
                  >
                    {item.status === "published" ? "منشور" : "مسودة"}
                  </span>
                </div>

                <h3 style={styles.cardTitle}>{item.title}</h3>

                <p style={styles.cardDescription}>
                  {item.description || "بدون وصف"}
                </p>

                <p style={styles.meta}>
                  الصف:{" "}
                  {GRADES.find(([value]) => value === item.grade)?.[1] ||
                    item.grade}
                </p>

                <p style={styles.meta}>
                  النوع:{" "}
                  {item.contentType === "text"
                    ? "نصي"
                    : item.contentType === "image"
                    ? "صورة"
                    : "فيديو"}
                </p>

                <div style={styles.cardActions}>
                  <button
                    type="button"
                    style={styles.editButton}
                    onClick={() => startEditing(item)}
                  >
                    تعديل
                  </button>

                  <button
                    type="button"
                    style={styles.deleteButton}
                    onClick={() => void deleteResource(item.id)}
                  >
                    حذف
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      <footer style={styles.footer}>
        ACADEON — Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1100,
    margin: "0 auto",
    padding: "24px 16px 45px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Cairo, Arial, sans-serif",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 15,
    paddingBottom: 22,
    borderBottom: "1px solid #26364D",
  },
  eyebrow: {
    color: "#00D4FF",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: 2,
  },
  title: {
    color: "#FFFFFF",
    fontSize: 27,
    fontWeight: 900,
    margin: "8px 0",
  },
  subtitle: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 2,
  },
  backButton: {
    padding: "11px 16px",
    borderRadius: 10,
    border: "1px solid #00D4FF",
    background: "transparent",
    color: "#00D4FF",
    fontWeight: 800,
    cursor: "pointer",
  },
  formCard: {
    marginTop: 25,
    padding: 20,
    borderRadius: 16,
    border: "1px solid #26364D",
    background: "#111B2B",
  },
  sectionTitle: {
    color: "#00D4FF",
    fontSize: 19,
    margin: "0 0 20px",
  },
  form: {
    display: "flex",
    flexDirection: "column",
    gap: 16,
  },
  label: {
    display: "flex",
    flexDirection: "column",
    gap: 8,
    color: "#E7EDF5",
    fontSize: 13,
    fontWeight: 700,
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    padding: 13,
    borderRadius: 10,
    border: "1px solid #34445B",
    background: "#090E1A",
    color: "#FFFFFF",
    outline: "none",
  },
  textarea: {
    width: "100%",
    boxSizing: "border-box",
    minHeight: 90,
    resize: "vertical",
    padding: 13,
    borderRadius: 10,
    border: "1px solid #34445B",
    background: "#090E1A",
    color: "#FFFFFF",
    outline: "none",
    lineHeight: 1.9,
  },
  twoColumns: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(200px, 1fr))",
    gap: 14,
  },
  hint: {
    color: "#8193AA",
    fontSize: 11,
  },
  actions: {
    display: "flex",
    flexWrap: "wrap",
    gap: 10,
  },
  saveButton: {
    padding: "13px 20px",
    border: 0,
    borderRadius: 10,
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 900,
    cursor: "pointer",
  },
  cancelButton: {
    padding: "13px 20px",
    border: "1px solid #52627A",
    borderRadius: 10,
    background: "#26364D",
    color: "#FFFFFF",
    cursor: "pointer",
  },
  error: {
    marginTop: 18,
    padding: 13,
    borderRadius: 10,
    background: "#351B2B",
    border: "1px solid #8D365E",
    color: "#FF9FC2",
  },
  success: {
    marginTop: 18,
    padding: 13,
    borderRadius: 10,
    background: "#123329",
    border: "1px solid #267A5A",
    color: "#83E8BA",
  },
  listSection: {
    marginTop: 35,
  },
  listHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 18,
  },
  refreshButton: {
    padding: "10px 14px",
    borderRadius: 9,
    border: "1px solid #00D4FF",
    background: "transparent",
    color: "#00D4FF",
    cursor: "pointer",
  },
  empty: {
    padding: 25,
    borderRadius: 13,
    background: "#111B2B",
    border: "1px solid #26364D",
    color: "#AAB6C8",
    textAlign: "center",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(230px, 1fr))",
    gap: 14,
  },
  card: {
    padding: 17,
    borderRadius: 14,
    border: "1px solid #26364D",
    background: "#111B2B",
    minWidth: 0,
  },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    gap: 8,
  },
  category: {
    color: "#00D4FF",
    fontSize: 11,
  },
  status: {
    fontSize: 11,
    fontWeight: 800,
  },
  cardTitle: {
    color: "#FFFFFF",
    fontSize: 17,
    margin: "14px 0 8px",
  },
  cardDescription: {
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.8,
  },
  meta: {
    color: "#8193AA",
    fontSize: 11,
  },
  cardActions: {
    display: "flex",
    gap: 9,
    marginTop: 16,
  },
  editButton: {
    flex: 1,
    padding: 10,
    border: 0,
    borderRadius: 8,
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 800,
    cursor: "pointer",
  },
  deleteButton: {
    flex: 1,
    padding: 10,
    border: "1px solid #A83D61",
    borderRadius: 8,
    background: "#351B2B",
    color: "#FF9FC2",
    fontWeight: 800,
    cursor: "pointer",
  },
  footer: {
    marginTop: 40,
    paddingTop: 20,
    borderTop: "1px solid #26364D",
    textAlign: "center",
    color: "#8193AA",
    fontSize: 11,
  },
};
