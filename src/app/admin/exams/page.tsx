
"use client";

import { useEffect, useState } from "react";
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
  { value: "all", label: "جميع المراحل" },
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

type Question = {
  id: string;
  text: string;
  options: string[];
  correctOption: number;
};

type Exam = {
  id: string;
  title: string;
  description: string;
  grade: string;
  durationMinutes: number;
  maxAttempts: number;
  status: "draft" | "published";
  questions: Question[];
};

const emptyQuestion = (): Question => ({
  id: `q-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`,
  text: "",
  options: ["", "", "", ""],
  correctOption: 0,
});

const emptyExam = (): Omit<Exam, "id"> => ({
  title: "",
  description: "",
  grade: "all",
  durationMinutes: 30,
  maxAttempts: 0,
  status: "draft",
  questions: [emptyQuestion()],
});

export default function AdminExamsPage() {
  const router = useRouter();

  const [authorized, setAuthorized] = useState(false);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);
  const [exams, setExams] = useState<Exam[]>([]);
  const [form, setForm] = useState<Omit<Exam, "id">>(
    emptyExam()
  );
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");

  async function loadExams() {
    const snapshot = await getDocs(collection(db, "exams"));

    const items: Exam[] = snapshot.docs.map((item) => {
      const data = item.data();

      return {
        id: item.id,
        title: typeof data.title === "string" ? data.title : "",
        description:
          typeof data.description === "string"
            ? data.description
            : "",
        grade: typeof data.grade === "string" ? data.grade : "all",
        durationMinutes:
          typeof data.durationMinutes === "number"
            ? data.durationMinutes
            : 30,
        maxAttempts:
          typeof data.maxAttempts === "number"
            ? data.maxAttempts
            : 0,
        status:
          data.status === "published" ? "published" : "draft",
        questions: Array.isArray(data.questions)
          ? data.questions
          : [],
      };
    });

    setExams(items);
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
        await loadExams();
      } catch {
        if (alive) {
          setError(
            "تعذر تحميل الامتحانات. تحقق من اتصال الإنترنت وقواعد Firestore."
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

  function updateQuestion(
    questionId: string,
    changes: Partial<Question>
  ) {
    setForm((current) => ({
      ...current,
      questions: current.questions.map((question) =>
        question.id === questionId
          ? { ...question, ...changes }
          : question
      ),
    }));
  }

  function updateOption(
    questionId: string,
    optionIndex: number,
    value: string
  ) {
    setForm((current) => ({
      ...current,
      questions: current.questions.map((question) => {
        if (question.id !== questionId) return question;

        const options = [...question.options];
        options[optionIndex] = value;

        return { ...question, options };
      }),
    }));
  }

  function addQuestion() {
    setForm((current) => ({
      ...current,
      questions: [...current.questions, emptyQuestion()],
    }));
  }

  function removeQuestion(questionId: string) {
    setForm((current) => ({
      ...current,
      questions:
        current.questions.length <= 1
          ? current.questions
          : current.questions.filter(
              (question) => question.id !== questionId
            ),
    }));
  }

  function resetForm() {
    setForm(emptyExam());
    setEditingId(null);
    setMessage("");
    setError("");
  }

  function editExam(exam: Exam) {
    setForm({
      title: exam.title,
      description: exam.description,
      grade: exam.grade,
      durationMinutes: exam.durationMinutes,
      maxAttempts: exam.maxAttempts,
      status: exam.status,
      questions:
        exam.questions.length > 0
          ? exam.questions.map((question) => ({
              id: question.id,
              text: question.text || "",
              options: Array.isArray(question.options)
                ? [
                    question.options[0] || "",
                    question.options[1] || "",
                    question.options[2] || "",
                    question.options[3] || "",
                  ]
                : ["", "", "", ""],
              correctOption:
                Number.isInteger(question.correctOption) &&
                question.correctOption >= 0 &&
                question.correctOption <= 3
                  ? question.correctOption
                  : 0,
            }))
          : [emptyQuestion()],
    });

    setEditingId(exam.id);
    setMessage("");
    setError("");

    window.scrollTo({ top: 0, behavior: "smooth" });
  }

  function validateForm(): string | null {
    if (!form.title.trim()) {
      return "اكتب اسم الامتحان أولًا.";
    }

    if (form.questions.length > 100) {
      return "الحد الأقصى لعدد أسئلة الامتحان هو 100 سؤال.";
    }

    if (form.title.trim().length > 120) {
      return "اسم الامتحان طويل جدًا.";
    }

    if (
      !Number.isInteger(form.durationMinutes) ||
      form.durationMinutes < 1 ||
      form.durationMinutes > 600
    ) {
      return "مدة الامتحان يجب أن تكون بين دقيقة و600 دقيقة.";
    }

    if (
      !Number.isInteger(form.maxAttempts) ||
      form.maxAttempts < 0 ||
      form.maxAttempts > 100
    ) {
      return "عدد المحاولات يجب أن يكون بين 0 و100.";
    }

    if (form.questions.length < 1) {
      return "أضف سؤالًا واحدًا على الأقل.";
    }

    for (let index = 0; index < form.questions.length; index++) {
      const question = form.questions[index];

      if (!question.text.trim()) {
        return `اكتب نص السؤال رقم ${index + 1}.`;
      }

      if (
        question.options.length !== 4 ||
        question.options.some((option) => !option.trim())
      ) {
        return `أكمل الاختيارات الأربعة للسؤال رقم ${index + 1}.`;
      }

      if (
        !Number.isInteger(question.correctOption) ||
        question.correctOption < 0 ||
        question.correctOption > 3
      ) {
        return `حدد الإجابة الصحيحة للسؤال رقم ${index + 1}.`;
      }
    }

    return null;
  }

  async function saveExam(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();

    if (!authorized || saving) return;

    setMessage("");
    setError("");

    const validationError = validateForm();

    if (validationError) {
      setError(validationError);
      return;
    }

    setSaving(true);

    try {
      const currentUser = auth.currentUser;

      if (!currentUser || currentUser.uid !== OWNER_UID) {
        throw new Error("UNAUTHORIZED");
      }

      const safeQuestions = form.questions.map((question) => ({
        id: question.id,
        text: question.text.trim(),
        options: question.options.map((option) => option.trim()),
        correctOption: question.correctOption,
      }));

      const examData = {
        title: form.title.trim(),
        description: form.description.trim(),
        grade: form.grade,
        durationMinutes: form.durationMinutes,
        maxAttempts: form.maxAttempts,
        status: form.status,
        questions: safeQuestions,
        questionCount: safeQuestions.length,
        updatedAt: serverTimestamp(),
        updatedBy: OWNER_UID,
      };

      if (editingId) {
        await updateDoc(doc(db, "exams", editingId), examData);
        setMessage("تم تحديث الامتحان بنجاح.");
      } else {
        await addDoc(collection(db, "exams"), {
          ...examData,
          createdAt: serverTimestamp(),
          createdBy: OWNER_UID,
        });

        setMessage("تم إنشاء الامتحان بنجاح.");
      }

      resetForm();
      await loadExams();
    } catch {
      setError(
        "تعذر حفظ الامتحان. تأكد من اتصال الإنترنت وصلاحيات Firestore."
      );
    } finally {
      setSaving(false);
    }
  }

  async function removeExam(exam: Exam) {
    if (!authorized) return;

    const confirmed = window.confirm(
      `هل أنت متأكد من حذف امتحان "${exam.title}"؟ لا يمكن التراجع عن هذا الحذف.`
    );

    if (!confirmed) return;

    setMessage("");
    setError("");

    try {
      const currentUser = auth.currentUser;

      if (!currentUser || currentUser.uid !== OWNER_UID) {
        throw new Error("UNAUTHORIZED");
      }

      await deleteDoc(doc(db, "exams", exam.id));

      setExams((current) =>
        current.filter((item) => item.id !== exam.id)
      );

      if (editingId === exam.id) resetForm();

      setMessage("تم حذف الامتحان.");
    } catch {
      setError("تعذر حذف الامتحان. حاول مرة أخرى.");
    }
  }

  if (loading) {
    return (
      <main style={styles.center}>
        جاري التحقق وتحميل إدارة الامتحانات...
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
          <h1 style={styles.title}>إدارة الامتحانات</h1>
          <p style={styles.subtitle}>
            إنشاء الامتحانات التدريبية وإدارة أسئلتها وإعداداتها.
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
        <strong>ملاحظات مهمة</strong>
        <p>
          عدد المحاولات 0 يعني السماح بمحاولات غير محدودة.
          الامتحان المنشور سيصبح جاهزًا للربط بواجهة الطالب بعد
          تجهيز نظام أداء الامتحانات.
        </p>
        <p>
          نوع الأسئلة في هذه المرحلة: اختيار من متعدد بأربعة اختيارات.
        </p>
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

      <form onSubmit={saveExam} style={styles.form}>
        <div style={styles.formHeader}>
          <div>
            <h2 style={styles.sectionTitle}>
              {editingId ? "تعديل الامتحان" : "إنشاء امتحان جديد"}
            </h2>
            <p style={styles.muted}>
              أدخل بيانات الامتحان ثم أضف الأسئلة والإجابات.
            </p>
          </div>

          {editingId && (
            <button
              type="button"
              style={styles.cancelButton}
              onClick={resetForm}
            >
              إلغاء التعديل
            </button>
          )}
        </div>

        <label style={styles.label}>اسم الامتحان</label>
        <input
          style={styles.input}
          value={form.title}
          maxLength={120}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              title: event.target.value,
            }))
          }
          placeholder="مثال: امتحان الرياضيات - الوحدة الأولى"
        />

        <label style={styles.label}>وصف الامتحان</label>
        <textarea
          style={styles.textarea}
          value={form.description}
          maxLength={1000}
          onChange={(event) =>
            setForm((current) => ({
              ...current,
              description: event.target.value,
            }))
          }
          placeholder="اكتب وصفًا مختصرًا للامتحان..."
          rows={3}
        />

        <div style={styles.grid}>
          <div>
            <label style={styles.label}>المرحلة والصف</label>
            <select
              style={styles.input}
              value={form.grade}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  grade: event.target.value,
                }))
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
            <label style={styles.label}>مدة الامتحان بالدقائق</label>
            <input
              style={styles.input}
              type="number"
              min={1}
              max={600}
              value={form.durationMinutes}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  durationMinutes: Number(event.target.value),
                }))
              }
            />
          </div>

          <div>
            <label style={styles.label}>عدد المحاولات</label>
            <input
              style={styles.input}
              type="number"
              min={0}
              max={100}
              value={form.maxAttempts}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  maxAttempts: Number(event.target.value),
                }))
              }
            />
            <small style={styles.hint}>
              صفر = محاولات غير محدودة.
            </small>
          </div>

          <div>
            <label style={styles.label}>حالة الامتحان</label>
            <select
              style={styles.input}
              value={form.status}
              onChange={(event) =>
                setForm((current) => ({
                  ...current,
                  status: event.target.value as "draft" | "published",
                }))
              }
            >
              <option value="draft">مسودة - غير منشور</option>
              <option value="published">منشور</option>
            </select>
          </div>
        </div>

        <div style={styles.questionsHeader}>
          <div>
            <h2 style={styles.sectionTitle}>أسئلة الامتحان</h2>
            <p style={styles.muted}>
              حدد نص السؤال وأربعة اختيارات ثم اختر الإجابة الصحيحة.
            </p>
          </div>

          <span style={styles.count}>
            {form.questions.length} سؤال
          </span>
        </div>

        {form.questions.map((question, questionIndex) => (
          <article key={question.id} style={styles.questionCard}>
            <div style={styles.questionTop}>
              <h3 style={styles.questionTitle}>
                السؤال {questionIndex + 1}
              </h3>

              {form.questions.length > 1 && (
                <button
                  type="button"
                  style={styles.deleteButton}
                  onClick={() => removeQuestion(question.id)}
                >
                  حذف السؤال
                </button>
              )}
            </div>

            <label style={styles.label}>نص السؤال</label>
            <textarea
              style={styles.textarea}
              rows={3}
              value={question.text}
              onChange={(event) =>
                updateQuestion(question.id, {
                  text: event.target.value,
                })
              }
              placeholder="اكتب السؤال هنا..."
            />

            <label style={styles.label}>الاختيارات</label>

            <div style={styles.optionsGrid}>
              {question.options.map((option, optionIndex) => (
                <div key={optionIndex} style={styles.optionRow}>
                  <span style={styles.optionLetter}>
                    {["أ", "ب", "ج", "د"][optionIndex]}
                  </span>

                  <input
                    style={styles.optionInput}
                    value={option}
                    onChange={(event) =>
                      updateOption(
                        question.id,
                        optionIndex,
                        event.target.value
                      )
                    }
                    placeholder={`الاختيار ${optionIndex + 1}`}
                  />
                </div>
              ))}
            </div>

            <label style={styles.label}>الإجابة الصحيحة</label>
            <select
              style={styles.input}
              value={question.correctOption}
              onChange={(event) =>
                updateQuestion(question.id, {
                  correctOption: Number(event.target.value),
                })
              }
            >
              <option value={0}>الاختيار الأول (أ)</option>
              <option value={1}>الاختيار الثاني (ب)</option>
              <option value={2}>الاختيار الثالث (ج)</option>
              <option value={3}>الاختيار الرابع (د)</option>
            </select>
          </article>
        ))}

        <button
          type="button"
          style={styles.addQuestionButton}
          onClick={addQuestion}
        >
          + إضافة سؤال جديد
        </button>

        <button
          type="submit"
          style={styles.saveButton}
          disabled={saving}
        >
          {saving
            ? "جاري الحفظ..."
            : editingId
              ? "حفظ تعديلات الامتحان"
              : "إنشاء وحفظ الامتحان"}
        </button>
      </form>

      <section style={styles.examListSection}>
        <div style={styles.questionsHeader}>
          <div>
            <h2 style={styles.sectionTitle}>الامتحانات المحفوظة</h2>
            <p style={styles.muted}>
              يمكنك تعديل أي امتحان أو حذفه.
            </p>
          </div>

          <span style={styles.count}>{exams.length} امتحان</span>
        </div>

        {exams.length === 0 ? (
          <div style={styles.empty}>
            لا توجد امتحانات محفوظة حتى الآن.
          </div>
        ) : (
          <div style={styles.examList}>
            {exams.map((exam) => (
              <article key={exam.id} style={styles.examCard}>
                <div style={styles.examInfo}>
                  <h3>{exam.title}</h3>
                  <p>{exam.description || "بدون وصف"}</p>

                  <div style={styles.examMeta}>
                    <span>
                      {GRADES.find(
                        (grade) => grade.value === exam.grade
                      )?.label || "مرحلة غير محددة"}
                    </span>
                    <span>{exam.durationMinutes} دقيقة</span>
                    <span>{exam.questions.length} سؤال</span>
                    <span>
                      {exam.maxAttempts === 0
                        ? "محاولات غير محدودة"
                        : `${exam.maxAttempts} محاولات`}
                    </span>
                  </div>
                </div>

                <div style={styles.examActions}>
                  <span
                    style={{
                      ...styles.status,
                      ...(exam.status === "published"
                        ? styles.published
                        : styles.draft),
                    }}
                  >
                    {exam.status === "published"
                      ? "منشور"
                      : "مسودة"}
                  </span>

                  <button
                    type="button"
                    style={styles.editButton}
                    onClick={() => editExam(exam)}
                  >
                    تعديل
                  </button>

                  <button
                    type="button"
                    style={styles.deleteButton}
                    onClick={() => void removeExam(exam)}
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
    maxWidth: "1000px",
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
    alignItems: "center",
    justifyContent: "space-between",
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
  title: {
    fontSize: 28,
    margin: "9px 0",
  },
  subtitle: {
    color: "#AAB6C8",
    lineHeight: 1.8,
    fontSize: 13,
  },
  backButton: {
    border: "1px solid #34445D",
    background: "#111B2B",
    color: "#E7EDF5",
    borderRadius: 10,
    padding: "12px 15px",
    cursor: "pointer",
  },
  notice: {
    margin: "22px 0",
    padding: 17,
    borderRadius: 14,
    border: "1px solid rgba(0,212,255,.25)",
    background: "rgba(0,212,255,.06)",
    lineHeight: 1.9,
    color: "#C9D7E8",
    fontSize: 13,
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
    marginBottom: 20,
  },
  sectionTitle: {
    fontSize: 19,
    margin: "0 0 8px",
  },
  muted: {
    color: "#9BAAC0",
    fontSize: 12,
    lineHeight: 1.8,
  },
  label: {
    display: "block",
    margin: "18px 0 8px",
    color: "#DCE7F5",
    fontSize: 13,
    fontWeight: 700,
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
    minHeight: 85,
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
  grid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(190px, 1fr))",
    gap: 14,
    marginTop: 8,
  },
  hint: {
    display: "block",
    color: "#8292A9",
    fontSize: 11,
    marginTop: 7,
  },
  questionsHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    margin: "30px 0 17px",
  },
  count: {
    color: "#00D4FF",
    border: "1px solid rgba(0,212,255,.3)",
    background: "rgba(0,212,255,.08)",
    padding: "8px 12px",
    borderRadius: 20,
    fontSize: 12,
    whiteSpace: "nowrap",
  },
  questionCard: {
    padding: 16,
    marginBottom: 15,
    borderRadius: 14,
    border: "1px solid #34445D",
    background: "#0C1626",
  },
  questionTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  questionTitle: {
    color: "#00D4FF",
    fontSize: 15,
  },
  optionsGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(210px, 1fr))",
    gap: 10,
  },
  optionRow: {
    display: "flex",
    alignItems: "center",
    gap: 8,
  },
  optionLetter: {
    minWidth: 30,
    height: 30,
    display: "grid",
    placeItems: "center",
    borderRadius: 8,
    background: "#172A40",
    color: "#00D4FF",
    fontWeight: 800,
  },
  optionInput: {
    width: "100%",
    minWidth: 0,
    minHeight: 42,
    padding: "9px 11px",
    borderRadius: 9,
    border: "1px solid #34445D",
    background: "#091321",
    color: "#E7EDF5",
    fontSize: 13,
  },
  addQuestionButton: {
    width: "100%",
    minHeight: 47,
    marginTop: 5,
    borderRadius: 10,
    border: "1px dashed #00AFCF",
    background: "rgba(0,212,255,.05)",
    color: "#00D4FF",
    fontWeight: 800,
    cursor: "pointer",
  },
  saveButton: {
    width: "100%",
    minHeight: 52,
    marginTop: 17,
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
  examListSection: {
    marginTop: 35,
  },
  empty: {
    padding: 25,
    borderRadius: 14,
    border: "1px dashed #34445D",
    color: "#9BAAC0",
    textAlign: "center",
  },
  examList: {
    display: "grid",
    gap: 13,
  },
  examCard: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "flex-start",
    flexWrap: "wrap",
    gap: 15,
    padding: 17,
    border: "1px solid #26364D",
    borderRadius: 14,
    background: "#101A2B",
  },
  examInfo: {
    flex: "1 1 260px",
    minWidth: 0,
  },
  examMeta: {
    display: "flex",
    flexWrap: "wrap",
    gap: 8,
    marginTop: 13,
    color: "#9BAAC0",
    fontSize: 11,
  },
  examActions: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 8,
  },
  status: {
    padding: "7px 10px",
    borderRadius: 20,
    fontSize: 11,
  },
  published: {
    color: "#6EE7B7",
    background: "rgba(52,211,153,.1)",
  },
  draft: {
    color: "#FCD34D",
    background: "rgba(251,191,36,.1)",
  },
  editButton: {
    padding: "9px 13px",
    border: "1px solid #00AFCF",
    borderRadius: 8,
    background: "transparent",
    color: "#00D4FF",
    cursor: "pointer",
  },
  deleteButton: {
    padding: "9px 13px",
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
