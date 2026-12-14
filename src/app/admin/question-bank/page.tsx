
"use client";

import { useEffect, useMemo, useState } from "react";
import type { CSSProperties, FormEvent } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  serverTimestamp,
  updateDoc,
} from "firebase/firestore";
import { auth, db } from "@/lib/firebase";

const OWNER_UID = "ytqgQ1dJ5zOcuE35AcDGM23F7uq2";

const GRADES = [
  { value: "primary-1", label: "الأول الابتدائي" },
  { value: "primary-2", label: "الثاني الابتدائي" },
  { value: "primary-3", label: "الثالث الابتدائي" },
  { value: "primary-4", label: "الرابع الابتدائي" },
  { value: "primary-5", label: "الخامس الابتدائي" },
  { value: "primary-6", label: "السادس الابتدائي" },
  { value: "preparatory-1", label: "الأول الإعدادي" },
  { value: "preparatory-2", label: "الثاني الإعدادي" },
  { value: "preparatory-3", label: "الثالث الإعدادي" },
  { value: "secondary-1", label: "الأول الثانوي" },
  { value: "secondary-2", label: "الثاني الثانوي" },
  { value: "secondary-3", label: "الثالث الثانوي" },
];

const DIFFICULTIES = [
  { value: "easy", label: "سهل" },
  { value: "medium", label: "متوسط" },
  { value: "hard", label: "صعب" },
];

type Question = {
  id: string;
  text: string;
  options: string[];
  correctOption: number;
  grade: string;
  subject: string;
  unit: string;
  difficulty: string;
};

const emptyQuestion = (): Omit<Question, "id"> => ({
  text: "",
  options: ["", "", "", ""],
  correctOption: 0,
  grade: "primary-1",
  subject: "",
  unit: "",
  difficulty: "medium",
});

export default function QuestionBankPage() {
  const router = useRouter();

  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [questions, setQuestions] = useState<Question[]>([]);
  const [form, setForm] = useState(emptyQuestion());
  const [editingId, setEditingId] = useState<string | null>(null);
  const [search, setSearch] = useState("");
  const [gradeFilter, setGradeFilter] = useState("all");
  const [subjectFilter, setSubjectFilter] = useState("all");
  const [difficultyFilter, setDifficultyFilter] = useState("all");
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadQuestions() {
    const snapshot = await getDocs(collection(db, "questionBank"));

    const items: Question[] = snapshot.docs.map((item) => {
      const data = item.data();

      return {
        id: item.id,
        text: typeof data.text === "string" ? data.text : "",
        options: Array.isArray(data.options)
          ? data.options.slice(0, 4).map((value) =>
              typeof value === "string" ? value : ""
            )
          : ["", "", "", ""],
        correctOption:
          Number.isInteger(data.correctOption) &&
          data.correctOption >= 0 &&
          data.correctOption <= 3
            ? data.correctOption
            : 0,
        grade: typeof data.grade === "string" ? data.grade : "",
        subject: typeof data.subject === "string" ? data.subject : "",
        unit: typeof data.unit === "string" ? data.unit : "",
        difficulty:
          typeof data.difficulty === "string"
            ? data.difficulty
            : "medium",
      };
    });

    setQuestions(items);
  }

  useEffect(() => {
    let alive = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (alive) {
          setLoading(false);
          router.replace("/login");
        }
        return;
      }

      try {
        await user.reload();
        const currentUser = auth.currentUser;

        if (!currentUser || currentUser.uid !== OWNER_UID) {
          if (alive) {
            setLoading(false);
            router.replace("/admin");
          }
          return;
        }

        await currentUser.getIdToken(true);
        if (!alive) return;

        setAuthorized(true);
        await loadQuestions();
      } catch {
        if (alive) {
          setError("تعذر تحميل بنك الأسئلة. تحقق من اتصال الإنترنت.");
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

  function resetForm() {
    setForm(emptyQuestion());
    setEditingId(null);
    setMessage("");
    setError("");
  }

  function updateOption(index: number, value: string) {
    setForm((current) => {
      const options = [...current.options];
      options[index] = value;
      return { ...current, options };
    });
  }

  function validateForm(): string | null {
    if (!form.text.trim()) return "اكتب نص السؤال.";
    if (!form.subject.trim()) return "اكتب اسم المادة.";
    if (!form.unit.trim()) return "اكتب اسم الوحدة أو الدرس.";
    if (form.text.trim().length > 3000) return "نص السؤال طويل جدًا.";
    if (form.subject.trim().length > 80) return "اسم المادة طويل جدًا.";
    if (form.unit.trim().length > 100) return "اسم الوحدة طويل جدًا.";

    if (
      form.options.length !== 4 ||
      form.options.some((option) => !option.trim())
    ) {
      return "اكتب الاختيارات الأربعة كاملة.";
    }

    if (
      !Number.isInteger(form.correctOption) ||
      form.correctOption < 0 ||
      form.correctOption > 3
    ) {
      return "حدد الإجابة الصحيحة.";
    }

    if (!GRADES.some((grade) => grade.value === form.grade)) {
      return "اختر صفًا دراسيًا صحيحًا.";
    }

    if (!DIFFICULTIES.some((item) => item.value === form.difficulty)) {
      return "اختر مستوى صعوبة صحيحًا.";
    }

    return null;
  }

  async function saveQuestion(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!authorized || saving) return;

    setMessage("");
    setError("");

    const validation = validateForm();
    if (validation) {
      setError(validation);
      return;
    }

    setSaving(true);

    try {
      const user = auth.currentUser;

      if (!user || user.uid !== OWNER_UID) {
        throw new Error("UNAUTHORIZED");
      }

      const questionData = {
        text: form.text.trim(),
        options: form.options.map((option) => option.trim()),
        correctOption: form.correctOption,
        grade: form.grade,
        subject: form.subject.trim(),
        unit: form.unit.trim(),
        difficulty: form.difficulty,
        updatedAt: serverTimestamp(),
        updatedBy: OWNER_UID,
      };

      if (editingId) {
        await updateDoc(
          doc(db, "questionBank", editingId),
          questionData
        );
        setMessage("تم تحديث السؤال بنجاح.");
      } else {
        await addDoc(collection(db, "questionBank"), {
          ...questionData,
          createdAt: serverTimestamp(),
          createdBy: OWNER_UID,
        });
        setMessage("تمت إضافة السؤال إلى بنك الأسئلة.");
      }

      setForm(emptyQuestion());
      setEditingId(null);
      await loadQuestions();
    } catch {
      setError("تعذر حفظ السؤال. تحقق من صلاحيات Firestore واتصال الإنترنت.");
    } finally {
      setSaving(false);
    }
  }

  function editQuestion(question: Question) {
    setForm({
      text: question.text,
      options: [
        question.options[0] || "",
        question.options[1] || "",
        question.options[2] || "",
        question.options[3] || "",
      ],
      correctOption: question.correctOption,
      grade: question.grade,
      subject: question.subject,
      unit: question.unit,
      difficulty: question.difficulty,
    });

    setEditingId(question.id);
    setMessage("");
    setError("");
    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  async function removeQuestion(question: Question) {
    if (!authorized) return;

    const user = auth.currentUser;
    if (!user || user.uid !== OWNER_UID) {
      setError("غير مصرح لك بحذف الأسئلة.");
      return;
    }

    const confirmed = window.confirm(
      "هل أنت متأكد من حذف هذا السؤال نهائيًا؟"
    );

    if (!confirmed) return;

    setMessage("");
    setError("");

    try {
      await deleteDoc(doc(db, "questionBank", question.id));
      setQuestions((current) =>
        current.filter((item) => item.id !== question.id)
      );

      if (editingId === question.id) resetForm();

      setMessage("تم حذف السؤال.");
    } catch {
      setError("تعذر حذف السؤال. حاول مرة أخرى.");
    }
  }

  const subjects = useMemo(
    () =>
      Array.from(
        new Set(
          questions
            .map((question) => question.subject.trim())
            .filter(Boolean)
        )
      ).sort(),
    [questions]
  );

  const filteredQuestions = useMemo(() => {
    const term = search.trim().toLowerCase();

    return questions.filter((question) => {
      const matchesSearch =
        !term ||
        question.text.toLowerCase().includes(term) ||
        question.subject.toLowerCase().includes(term) ||
        question.unit.toLowerCase().includes(term);

      const matchesGrade =
        gradeFilter === "all" || question.grade === gradeFilter;

      const matchesSubject =
        subjectFilter === "all" || question.subject === subjectFilter;

      const matchesDifficulty =
        difficultyFilter === "all" ||
        question.difficulty === difficultyFilter;

      return (
        matchesSearch &&
        matchesGrade &&
        matchesSubject &&
        matchesDifficulty
      );
    });
  }, [
    questions,
    search,
    gradeFilter,
    subjectFilter,
    difficultyFilter,
  ]);

  if (loading) {
    return <main style={styles.center}>جاري تحميل بنك الأسئلة...</main>;
  }

  if (!authorized) {
    return <main style={styles.center}>غير مصرح لك بفتح هذه الصفحة.</main>;
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <p style={styles.eyebrow}>ACADEON CONTROL CENTER</p>
          <h1 style={styles.title}>بنك الأسئلة</h1>
          <p style={styles.subtitle}>
            أضف الأسئلة وصنفها حسب الصف والمادة والوحدة ومستوى الصعوبة.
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

      <section style={styles.stats}>
        <div style={styles.statCard}>
          <strong>{questions.length}</strong>
          <span>إجمالي الأسئلة</span>
        </div>
        <div style={styles.statCard}>
          <strong>{subjects.length}</strong>
          <span>المواد المختلفة</span>
        </div>
        <div style={styles.statCard}>
          <strong>{filteredQuestions.length}</strong>
          <span>نتائج البحث</span>
        </div>
      </section>

      {message && <div style={styles.success} role="status">{message}</div>}
      {error && <div style={styles.error} role="alert">{error}</div>}

      <form onSubmit={saveQuestion} style={styles.form}>
        <div style={styles.formHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              {editingId ? "تعديل السؤال" : "إضافة سؤال جديد"}
            </h2>
            <p style={styles.muted}>
              أدخل السؤال والاختيارات وحدد الإجابة الصحيحة.
            </p>
          </div>

          {editingId && (
            <button type="button" style={styles.cancelButton} onClick={resetForm}>
              إلغاء التعديل
            </button>
          )}
        </div>

        <label style={styles.label}>نص السؤال</label>
        <textarea
          style={styles.textarea}
          rows={4}
          maxLength={3000}
          value={form.text}
          onChange={(event) =>
            setForm((current) => ({ ...current, text: event.target.value }))
          }
          placeholder="اكتب السؤال هنا..."
        />

        <label style={styles.label}>الاختيارات الأربعة</label>
        <div style={styles.optionsGrid}>
          {form.options.map((option, index) => (
            <div key={index}>
              <label style={styles.smallLabel}>
                الاختيار {["أ", "ب", "ج", "د"][index]}
              </label>
              <input
                style={styles.input}
                value={option}
                maxLength={500}
                onChange={(event) => updateOption(index, event.target.value)}
                placeholder={`اكتب الاختيار ${index + 1}`}
              />
            </div>
          ))}
        </div>

        <label style={styles.label}>الإجابة الصحيحة</label>
        <select
          style={styles.input}
          value={form.correctOption}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              correctOption: Number(event.target.value),
            }))
          }
        >
          <option value={0}>أ</option>
          <option value={1}>ب</option>
          <option value={2}>ج</option>
          <option value={3}>د</option>
        </select>

        <div style={styles.grid}>
          <div>
            <label style={styles.label}>الصف الدراسي</label>
            <select
              style={styles.input}
              value={form.grade}
              onChange={(event) =>
                setForm((current) => ({ ...current, grade: event.target.value }))
              }
            >
              {GRADES.map((grade) => (
                <option key={grade.value} value={grade.value}>
                  {grade.label}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label style={styles.label}>المادة</label>
            <input
              style={styles.input}
              maxLength={80}
              value={form.subject}
              onChange={(event) =>
                setForm((current) => ({ ...current, subject: event.target.value }))
              }
              placeholder="مثال: الرياضيات"
            />
          </div>

          <div>
            <label style={styles.label}>الوحدة أو الدرس</label>
            <input
              style={styles.input}
              maxLength={100}
              value={form.unit}
              onChange={(event) =>
                setForm((current) => ({ ...current, unit: event.target.value }))
              }
              placeholder="مثال: الوحدة الأولى"
            />
          </div>

          <div>
            <label style={styles.label}>مستوى الصعوبة</label>
            <select
              style={styles.input}
              value={form.difficulty}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  difficulty: event.target.value,
                }))
              }
            >
              {DIFFICULTIES.map((item) => (
                <option key={item.value} value={item.value}>
                  {item.label}
                </option>
              ))}
            </select>
          </div>
        </div>

        <button type="submit" style={styles.saveButton} disabled={saving}>
          {saving
            ? "جاري الحفظ..."
            : editingId
              ? "حفظ التعديلات"
              : "إضافة السؤال إلى البنك"}
        </button>
      </form>

      <section style={styles.listSection}>
        <h2 style={styles.sectionTitle}>الأسئلة المحفوظة</h2>

        <input
          style={styles.input}
          value={search}
          onChange={(event) => setSearch(event.target.value)}
          placeholder="ابحث في نص السؤال أو المادة أو الوحدة..."
        />

        <div style={styles.filters}>
          <select
            style={styles.input}
            value={gradeFilter}
            onChange={(event) => setGradeFilter(event.target.value)}
          >
            <option value="all">كل الصفوف</option>
            {GRADES.map((grade) => (
              <option key={grade.value} value={grade.value}>
                {grade.label}
              </option>
            ))}
          </select>

          <select
            style={styles.input}
            value={subjectFilter}
            onChange={(event) => setSubjectFilter(event.target.value)}
          >
            <option value="all">كل المواد</option>
            {subjects.map((subject) => (
              <option key={subject} value={subject}>{subject}</option>
            ))}
          </select>

          <select
            style={styles.input}
            value={difficultyFilter}
            onChange={(event) => setDifficultyFilter(event.target.value)}
          >
            <option value="all">كل مستويات الصعوبة</option>
            {DIFFICULTIES.map((item) => (
              <option key={item.value} value={item.value}>{item.label}</option>
            ))}
          </select>
        </div>

        {filteredQuestions.length === 0 ? (
          <div style={styles.empty}>لا توجد أسئلة مطابقة للبحث.</div>
        ) : (
          <div style={styles.questionList}>
            {filteredQuestions.map((question, index) => (
              <article key={question.id} style={styles.questionCard}>
                <div style={styles.questionHeader}>
                  <strong>سؤال {index + 1}</strong>
                  <span style={styles.difficulty}>
                    {DIFFICULTIES.find((item) => item.value === question.difficulty)?.label || "متوسط"}
                  </span>
                </div>

                <p style={styles.questionText}>{question.text}</p>

                <div style={styles.meta}>
                  <span>{GRADES.find((item) => item.value === question.grade)?.label || question.grade}</span>
                  <span>{question.subject}</span>
                  <span>{question.unit}</span>
                </div>

                <div style={styles.answerList}>
                  {question.options.map((option, optionIndex) => (
                    <div
                      key={optionIndex}
                      style={{
                        ...styles.answer,
                        ...(optionIndex === question.correctOption
                          ? styles.correctAnswer
                          : {}),
                      }}
                    >
                      <strong>{["أ", "ب", "ج", "د"][optionIndex]}.</strong>
                      <span>{option}</span>
                      {optionIndex === question.correctOption && (
                        <span style={styles.correctMark}>الإجابة الصحيحة</span>
                      )}
                    </div>
                  ))}
                </div>

                <div style={styles.actions}>
                  <button
                    type="button"
                    style={styles.editButton}
                    onClick={() => editQuestion(question)}
                  >
                    تعديل
                  </button>
                  <button
                    type="button"
                    style={styles.deleteButton}
                    onClick={() => void removeQuestion(question)}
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
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1000,
    margin: "0 auto",
    padding: "24px 15px 50px",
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
    direction: "rtl",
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
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 2,
  },
  title: { fontSize: 28, margin: "9px 0" },
  subtitle: { color: "#AAB6C8", lineHeight: 1.8, fontSize: 13 },
  backButton: {
    border: "1px solid #34445D",
    background: "#111B2B",
    color: "#E7EDF5",
    borderRadius: 10,
    padding: "12px 15px",
    cursor: "pointer",
  },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(130px, 1fr))",
    gap: 12,
    margin: "22px 0",
  },
  statCard: {
    display: "grid",
    gap: 7,
    padding: 17,
    borderRadius: 13,
    background: "#101A2B",
    border: "1px solid #26364D",
    color: "#9BAAC0",
    fontSize: 12,
  },
  form: {
    padding: 20,
    borderRadius: 18,
    border: "1px solid #26364D",
    background: "#101A2B",
  },
  formHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 15,
  },
  sectionTitle: { fontSize: 19, margin: "0 0 14px" },
  muted: { color: "#9BAAC0", fontSize: 12, lineHeight: 1.8 },
  label: {
    display: "block",
    margin: "18px 0 8px",
    color: "#DCE7F5",
    fontSize: 13,
    fontWeight: 700,
  },
  smallLabel: {
    display: "block",
    marginBottom: 7,
    color: "#9BAAC0",
    fontSize: 12,
  },
  input: {
    width: "100%",
    minHeight: 46,
    padding: "11px 13px",
    borderRadius: 10,
    border: "1px solid #34445D",
    background: "#091321",
    color: "#E7EDF5",
    outline: "none",
    fontSize: 14,
  },
  textarea: {
    width: "100%",
    minHeight: 100,
    padding: 13,
    borderRadius: 10,
    border: "1px solid #34445D",
    background: "#091321",
    color: "#E7EDF5",
    outline: "none",
    resize: "vertical",
    fontSize: 14,
    lineHeight: 1.8,
  },
  optionsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: 12,
  },
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 14,
  },
  saveButton: {
    width: "100%",
    minHeight: 52,
    marginTop: 22,
    border: 0,
    borderRadius: 11,
    background: "#00D4FF",
    color: "#06121C",
    fontWeight: 900,
    fontSize: 15,
    cursor: "pointer",
  },
  cancelButton: {
    border: "1px solid #52627A",
    borderRadius: 9,
    padding: "9px 12px",
    background: "transparent",
    color: "#E7EDF5",
    cursor: "pointer",
  },
  success: {
    padding: 13,
    marginBottom: 15,
    borderRadius: 10,
    background: "rgba(52,211,153,.1)",
    border: "1px solid rgba(52,211,153,.3)",
    color: "#6EE7B7",
  },
  error: {
    padding: 13,
    marginBottom: 15,
    borderRadius: 10,
    background: "rgba(255,77,141,.1)",
    border: "1px solid rgba(255,77,141,.3)",
    color: "#FF8FB5",
  },
  listSection: { marginTop: 35 },
  filters: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(170px, 1fr))",
    gap: 10,
    marginTop: 12,
  },
  empty: {
    padding: 25,
    marginTop: 15,
    borderRadius: 14,
    border: "1px dashed #34445D",
    color: "#9BAAC0",
    textAlign: "center",
  },
  questionList: { display: "grid", gap: 14, marginTop: 18 },
  questionCard: {
    padding: 17,
    border: "1px solid #26364D",
    borderRadius: 14,
    background: "#101A2B",
  },
  questionHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    color: "#00D4FF",
  },
  difficulty: {
    padding: "6px 10px",
    borderRadius: 20,
    background: "#172A40",
    color: "#AAB6C8",
    fontSize: 11,
  },
  questionText: { lineHeight: 1.9, fontSize: 15, whiteSpace: "pre-wrap" },
  meta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    color: "#9BAAC0",
    fontSize: 11,
    marginBottom: 14,
  },
  answerList: { display: "grid", gap: 8 },
  answer: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 9,
    padding: 10,
    borderRadius: 9,
    background: "#091321",
    color: "#DCE7F5",
    fontSize: 13,
  },
  correctAnswer: {
    border: "1px solid rgba(52,211,153,.4)",
    background: "rgba(52,211,153,.07)",
  },
  correctMark: {
    marginRight: "auto",
    color: "#6EE7B7",
    fontSize: 11,
  },
  actions: {
    display: "flex",
    gap: 9,
    marginTop: 15,
  },
  editButton: {
    padding: "9px 15px",
    border: "1px solid #00AFCF",
    borderRadius: 8,
    background: "transparent",
    color: "#00D4FF",
    cursor: "pointer",
  },
  deleteButton: {
    padding: "9px 15px",
    border: "1px solid #8E3655",
    borderRadius: 8,
    background: "rgba(255,77,141,.08)",
    color: "#FF8FB5",
    cursor: "pointer",
  },
  footer: {
    marginTop: 35,
    paddingTop: 20,
    borderTop: "1px solid #26364D",
    textAlign: "center",
    color: "#64748B",
    fontSize: 11,
  },
};
