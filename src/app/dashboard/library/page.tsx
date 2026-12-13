"use client";

import { useCallback, useEffect, useMemo, useState } from "react";
import { onAuthStateChanged } from "firebase/auth";
import { useRouter } from "next/navigation";

import { auth } from "@/lib/firebase";
import StudentNavigation from "@/components/StudentNavigation";

type Resource = {
  id: string;
  title: string;
  description: string;
  grade: string;
  category: string;
  contentType: "text" | "image" | "video";
  content: string;
  mediaUrl: string;
  updatedAt: string | null;
};

const GRADE_LABELS: Record<string, string> = {
  "primary-1": "الأول الابتدائي",
  "primary-2": "الثاني الابتدائي",
  "primary-3": "الثالث الابتدائي",
  "primary-4": "الرابع الابتدائي",
  "primary-5": "الخامس الابتدائي",
  "primary-6": "السادس الابتدائي",
  "preparatory-1": "الأول الإعدادي",
  "preparatory-2": "الثاني الإعدادي",
  "preparatory-3": "الثالث الإعدادي",
  "secondary-1": "الأول الثانوي",
  "secondary-2": "الثاني الثانوي",
  "secondary-3": "الثالث الثانوي",
  all: "جميع الصفوف",
};

export default function StudentLibraryPage() {
  const router = useRouter();

  const [resources, setResources] = useState<Resource[]>([]);
  const [loading, setLoading] = useState(true);
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [category, setCategory] = useState("all");
  const [selected, setSelected] = useState<Resource | null>(null);

  const loadResources = useCallback(async () => {
    setLoading(true);
    setError("");

    try {
      const user = auth.currentUser;

      if (!user) {
        router.replace("/login");
        return;
      }

      const token = await user.getIdToken();

      const response = await fetch("/api/library", {
        method: "GET",
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const result = await response.json();

      if (!response.ok || !result.success) {
        throw new Error(
          result.error || "تعذر تحميل المكتبة التعليمية."
        );
      }

      setResources(
        Array.isArray(result.resources)
          ? result.resources
          : []
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء تحميل المكتبة."
      );
    } finally {
      setLoading(false);
    }
  }, [router]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      void loadResources();
    });

    return () => unsubscribe();
  }, [router, loadResources]);

  const categories = useMemo(() => {
    const values = Array.from(
      new Set(resources.map((item) => item.category))
    );

    return values.sort((a, b) => a.localeCompare(b, "ar"));
  }, [resources]);

  const filteredResources = useMemo(() => {
    const term = search.trim().toLocaleLowerCase("ar");

    return resources.filter((item) => {
      const matchesCategory =
        category === "all" || item.category === category;

      const searchable =
        `${item.title} ${item.description} ${item.category}`
          .toLocaleLowerCase("ar");

      return (
        matchesCategory &&
        (!term || searchable.includes(term))
      );
    });
  }, [resources, search, category]);

  function formatDate(value: string | null) {
    if (!value) return "غير محدد";

    const date = new Date(value);

    if (Number.isNaN(date.getTime())) {
      return "غير محدد";
    }

    return new Intl.DateTimeFormat("ar-EG", {
      dateStyle: "medium",
      timeZone: "Africa/Cairo",
    }).format(date);
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <p style={styles.eyebrow}>ACADEON LEARNING LIBRARY</p>
          <h1 style={styles.title}>المكتبة التعليمية</h1>
          <p style={styles.subtitle}>
            محتوى تعليمي منظم يساعدك في الوصول إلى المواد المناسبة لصفك.
          </p>
        </div>

        <button
          type="button"
          style={styles.backButton}
          onClick={() => router.push("/dashboard")}
        >
          لوحة الطالب
        </button>
      </header>

      <StudentNavigation />

      <section style={styles.controls}>
        <input
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="ابحث عن محتوى أو موضوع..."
          aria-label="البحث في المكتبة"
          style={styles.search}
        />

        <select
          value={category}
          onChange={(event) => setCategory(event.target.value)}
          aria-label="تصفية حسب التصنيف"
          style={styles.select}
        >
          <option value="all">كل التصنيفات</option>
          {categories.map((item) => (
            <option key={item} value={item}>
              {item}
            </option>
          ))}
        </select>

        <button
          type="button"
          onClick={() => void loadResources()}
          style={styles.refresh}
          disabled={loading}
        >
          تحديث
        </button>
      </section>

      {loading ? (
        <section style={styles.stateCard}>
          جاري تحميل المكتبة التعليمية...
        </section>
      ) : error ? (
        <section style={styles.stateCard}>
          <h2 style={styles.stateTitle}>تعذر تحميل المكتبة</h2>
          <p style={styles.error}>{error}</p>
          <button
            type="button"
            onClick={() => void loadResources()}
            style={styles.refresh}
          >
            إعادة المحاولة
          </button>
        </section>
      ) : filteredResources.length === 0 ? (
        <section style={styles.stateCard}>
          <h2 style={styles.stateTitle}>لا يوجد محتوى مطابق</h2>
          <p style={styles.subtitle}>
            جرّب تغيير كلمات البحث أو التصنيف.
          </p>
        </section>
      ) : (
        <section style={styles.grid}>
          {filteredResources.map((item) => (
            <article key={item.id} style={styles.card}>
              <div style={styles.cardTop}>
                <span style={styles.typeBadge}>
                  {item.contentType === "text"
                    ? "محتوى نصي"
                    : item.contentType === "image"
                    ? "صورة"
                    : "فيديو"}
                </span>
                <span style={styles.categoryBadge}>
                  {item.category}
                </span>
              </div>

              <h2 style={styles.cardTitle}>{item.title}</h2>

              <p style={styles.cardDescription}>
                {item.description || "لا يوجد وصف إضافي."}
              </p>

              <p style={styles.grade}>
                {GRADE_LABELS[item.grade] || "محتوى تعليمي"}
              </p>

              <p style={styles.date}>
                آخر تحديث: {formatDate(item.updatedAt)}
              </p>

              <button
                type="button"
                onClick={() => setSelected(item)}
                style={styles.openButton}
              >
                عرض المحتوى
              </button>
            </article>
          ))}
        </section>
      )}

      {selected && (
        <div
          style={styles.overlay}
          role="presentation"
          onClick={(event) => {
            if (event.target === event.currentTarget) {
              setSelected(null);
            }
          }}
        >
          <section
            style={styles.modal}
            role="dialog"
            aria-modal="true"
            aria-labelledby="resource-title"
          >
            <button
              type="button"
              style={styles.closeButton}
              onClick={() => setSelected(null)}
              aria-label="إغلاق المحتوى"
            >
              ×
            </button>

            <p style={styles.eyebrow}>{selected.category}</p>
            <h2 id="resource-title" style={styles.modalTitle}>
              {selected.title}
            </h2>

            {selected.description && (
              <p style={styles.modalDescription}>
                {selected.description}
              </p>
            )}

            {selected.contentType === "text" ? (
              <article style={styles.textContent}>
                {selected.content}
              </article>
            ) : selected.contentType === "image" ? (
              <img
                src={selected.mediaUrl}
                alt={selected.title}
                style={styles.media}
                loading="lazy"
                referrerPolicy="no-referrer"
              />
            ) : (
              <a
                href={selected.mediaUrl}
                target="_blank"
                rel="noopener noreferrer"
                style={styles.videoLink}
              >
                فتح رابط الفيديو
              </a>
            )}
          </section>
        </div>
      )}

      <footer style={styles.footer}>
        ACADEON — Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1150,
    margin: "0 auto",
    padding: "24px 18px 40px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Cairo, Arial, sans-serif",
  },
  header: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 16,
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
    fontSize: 29,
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
    borderRadius: 11,
    border: "1px solid #00D4FF",
    background: "rgba(0,212,255,0.08)",
    color: "#00D4FF",
    fontWeight: 800,
    cursor: "pointer",
  },
  controls: {
    display: "grid",
    gridTemplateColumns: "minmax(180px, 1fr) minmax(150px, 220px) auto",
    gap: 10,
    margin: "25px 0",
  },
  search: {
    minWidth: 0,
    padding: 13,
    borderRadius: 11,
    border: "1px solid #34445B",
    background: "#111B2B",
    color: "#FFFFFF",
    outline: "none",
  },
  select: {
    minWidth: 0,
    padding: 13,
    borderRadius: 11,
    border: "1px solid #34445B",
    background: "#111B2B",
    color: "#E7EDF5",
  },
  refresh: {
    padding: "11px 16px",
    borderRadius: 11,
    border: "1px solid #00D4FF",
    background: "rgba(0,212,255,0.1)",
    color: "#00D4FF",
    fontWeight: 800,
    cursor: "pointer",
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: 16,
  },
  card: {
    display: "flex",
    flexDirection: "column",
    alignItems: "stretch",
    padding: 19,
    borderRadius: 17,
    border: "1px solid #26364D",
    background: "#111B2B",
    minWidth: 0,
  },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 8,
  },
  typeBadge: {
    color: "#00D4FF",
    background: "rgba(0,212,255,0.1)",
    padding: "5px 9px",
    borderRadius: 20,
    fontSize: 10,
  },
  categoryBadge: {
    color: "#FF8AB1",
    background: "rgba(255,77,141,0.1)",
    padding: "5px 9px",
    borderRadius: 20,
    fontSize: 10,
  },
  cardTitle: {
    color: "#FFFFFF",
    fontSize: 18,
    margin: "17px 0 8px",
  },
  cardDescription: {
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.9,
    minHeight: 42,
  },
  grade: {
    color: "#7F91AA",
    fontSize: 11,
    marginTop: 12,
  },
  date: {
    color: "#7F91AA",
    fontSize: 10,
    marginTop: 5,
  },
  openButton: {
    marginTop: 17,
    padding: 12,
    borderRadius: 10,
    border: "none",
    background: "#00D4FF",
    color: "#07111D",
    fontWeight: 900,
    cursor: "pointer",
  },
  stateCard: {
    padding: 25,
    borderRadius: 16,
    border: "1px solid #26364D",
    background: "#111B2B",
    textAlign: "center",
    lineHeight: 2,
  },
  stateTitle: {
    color: "#FFFFFF",
    fontSize: 19,
  },
  error: {
    color: "#FF8AB1",
    margin: "10px 0",
  },
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 100,
    display: "grid",
    placeItems: "center",
    padding: 16,
    background: "rgba(0,0,0,0.78)",
  },
  modal: {
    position: "relative",
    width: "100%",
    maxWidth: 760,
    maxHeight: "85vh",
    overflowY: "auto",
    padding: 25,
    borderRadius: 18,
    border: "1px solid #34445B",
    background: "#111B2B",
  },
  closeButton: {
    position: "absolute",
    top: 12,
    left: 14,
    width: 36,
    height: 36,
    borderRadius: 10,
    border: "1px solid #34445B",
    background: "#172438",
    color: "#FFFFFF",
    fontSize: 24,
    cursor: "pointer",
  },
  modalTitle: {
    color: "#FFFFFF",
    fontSize: 23,
    margin: "12px 0",
    paddingLeft: 35,
  },
  modalDescription: {
    color: "#AAB6C8",
    lineHeight: 2,
    marginBottom: 18,
  },
  textContent: {
    color: "#E7EDF5",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    lineHeight: 2.1,
    padding: 17,
    borderRadius: 12,
    background: "#090E1A",
  },
  media: {
    display: "block",
    width: "100%",
    maxHeight: "65vh",
    objectFit: "contain",
    borderRadius: 12,
    background: "#090E1A",
  },
  videoLink: {
    display: "inline-block",
    padding: "12px 18px",
    borderRadius: 10,
    background: "#00D4FF",
    color: "#07111D",
    fontWeight: 900,
    textDecoration: "none",
  },
  footer: {
    marginTop: 40,
    paddingTop: 20,
    borderTop: "1px solid #26364D",
    textAlign: "center",
    color: "#7F91AA",
    fontSize: 11,
  },
};
