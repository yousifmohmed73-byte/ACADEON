"use client";

import { useCallback, useEffect, useRef, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";
import { useRouter } from "next/navigation";

import { auth } from "@/lib/firebase";
import StudentNavigation from "@/components/StudentNavigation";

type Exam = {
  id: string;
  title: string;
  description: string;
  grade: string;
  durationMinutes: number;
  maxAttempts: number;
  questionCount: number;
};

type Question = {
  id: string;
  text: string;
  options: string[];
};

type ActiveAttempt = {
  attemptId: string;
  title: string;
  deadline: number;
  durationMinutes: number;
  questions: Question[];
  attemptsRemaining: number | null;
};

type ExamResult = {
  correctCount: number;
  totalQuestions: number;
  score: number;
};

export default function StudentExamsPage() {
  const router = useRouter();

  const [user, setUser] = useState<User | null>(null);
  const [exams, setExams] = useState<Exam[]>([]);
  const [attempt, setAttempt] = useState<ActiveAttempt | null>(null);
  const [answers, setAnswers] = useState<Record<string, number>>({});
  const [result, setResult] = useState<ExamResult | null>(null);
  const [remainingSeconds, setRemainingSeconds] = useState(0);
  const [loading, setLoading] = useState(true);
  const [startingId, setStartingId] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const submittingRef = useRef(false);

  const getToken = useCallback(async () => {
    if (!user) throw new Error("يرجى تسجيل الدخول أولًا.");
    return user.getIdToken();
  }, [user]);

  const loadExams = useCallback(async () => {
    if (!user) return;

    setLoading(true);
    setError("");

    try {
      const token = await getToken();

      const response = await fetch("/api/exams", {
        headers: {
          Authorization: `Bearer ${token}`,
        },
        cache: "no-store",
      });

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "تعذر تحميل الامتحانات.");
      }

      setExams(Array.isArray(data.exams) ? data.exams : []);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء تحميل الامتحانات."
      );
    } finally {
      setLoading(false);
    }
  }, [getToken, user]);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (currentUser) => {
      if (!currentUser) {
        router.replace("/login");
        return;
      }

      try {
        await currentUser.reload();

        if (!currentUser.emailVerified) {
          router.replace("/login");
          return;
        }

        setUser(auth.currentUser);
      } catch {
        setError("تعذر التحقق من حسابك. حاول تسجيل الدخول مرة أخرى.");
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, [router]);

  useEffect(() => {
    if (user) loadExams();
  }, [user, loadExams]);

  const submitAttempt = useCallback(
    async (automatic = false) => {
      if (!attempt || !user || submittingRef.current) return;

      submittingRef.current = true;
      setSubmitting(true);
      setError("");
      setNotice("");

      try {
        const token = await getToken();

        const response = await fetch(
          `/api/exams/attempts/${encodeURIComponent(
            attempt.attemptId
          )}/submit`,
          {
            method: "POST",
            headers: {
              "Content-Type": "application/json",
              Authorization: `Bearer ${token}`,
            },
            body: JSON.stringify({ answers }),
          }
        );

        const data = await response.json();

        if (response.status === 409) {
          setAttempt(null);
          setAnswers({});
          setNotice(
            automatic
              ? "انتهى الوقت وتم إغلاق الامتحان. لم يتم اعتماد نتيجة لهذه المحاولة."
              : data.error || "انتهت مدة الامتحان."
          );
          return;
        }

        if (!response.ok) {
          throw new Error(data.error || "تعذر تسليم الامتحان.");
        }

        setResult(data.result);
        setAttempt(null);
        setNotice(
          automatic
            ? "انتهى الوقت وتم تسليم إجاباتك تلقائيًا."
            : "تم تسليم الامتحان بنجاح."
        );
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "تعذر تسليم الامتحان."
        );
      } finally {
        submittingRef.current = false;
        setSubmitting(false);
      }
    },
    [answers, attempt, getToken, user]
  );

  useEffect(() => {
    if (!attempt) return;

    const updateTimer = () => {
      const seconds = Math.max(
        0,
        Math.ceil((attempt.deadline - Date.now()) / 1000)
      );

      setRemainingSeconds(seconds);

      if (seconds <= 0 && !submittingRef.current) {
        void submitAttempt(true);
      }
    };

    updateTimer();

    const interval = window.setInterval(updateTimer, 1000);

    return () => window.clearInterval(interval);
  }, [attempt, submitAttempt]);

  async function startExam(examId: string) {
    if (!user || startingId) return;

    setStartingId(examId);
    setError("");
    setNotice("");
    setResult(null);
    setAnswers({});

    try {
      const token = await getToken();

      const response = await fetch(
        `/api/exams/${encodeURIComponent(examId)}/start`,
        {
          method: "POST",
          headers: {
            Authorization: `Bearer ${token}`,
          },
        }
      );

      const data = await response.json();

      if (!response.ok) {
        throw new Error(data.error || "تعذر بدء الامتحان.");
      }

      const started = data.attempt;

      if (
        !started ||
        typeof started.attemptId !== "string" ||
        !Array.isArray(started.questions) ||
        typeof started.deadline !== "number"
      ) {
        throw new Error("استجابة بدء الامتحان غير مكتملة.");
      }

      submittingRef.current = false;

      setAttempt({
        attemptId: started.attemptId,
        title: started.title || "امتحان",
        deadline: started.deadline,
        durationMinutes: started.durationMinutes,
        questions: started.questions,
        attemptsRemaining:
          typeof started.attemptsRemaining === "number"
            ? started.attemptsRemaining
            : null,
      });

      setRemainingSeconds(
        Math.max(0, Math.ceil((started.deadline - Date.now()) / 1000))
      );
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "تعذر بدء الامتحان."
      );
    } finally {
      setStartingId("");
    }
  }

  function chooseAnswer(questionId: string, optionIndex: number) {
    if (submitting) return;

    setAnswers((current) => ({
      ...current,
      [questionId]: optionIndex,
    }));
  }

  function backToExams() {
    setAttempt(null);
    setResult(null);
    setAnswers({});
    setNotice("");
    setError("");
    void loadExams();
  }

  const timerMinutes = Math.floor(remainingSeconds / 60);
  const timerSeconds = remainingSeconds % 60;
  const answeredCount = Object.keys(answers).length;

  if (loading && !user) {
    return (
      <main style={styles.center}>
        <div style={styles.spinner} />
        <p>جاري التحقق من حسابك...</p>
      </main>
    );
  }

  return (
    <main style={styles.page} dir="rtl">
      <header style={styles.header}>
        <div>
          <div style={styles.logo}>ACADEON</div>
          <p style={styles.tagline}>Your Future. Your Knowledge.</p>
        </div>
        <span style={styles.headerLabel}>مركز الامتحانات</span>
      </header>

      <StudentNavigation />

      <section style={styles.hero}>
        <p style={styles.eyebrow}>ACADEON EXAM CENTER</p>
        <h1 style={styles.title}>الامتحانات والاختبارات</h1>
        <p style={styles.subtitle}>
          اختبر مستواك، وتابع تقدمك، وراجع نتائج محاولاتك.
        </p>
      </section>

      {error && (
        <div style={styles.errorBox}>
          {error}
        </div>
      )}

      {notice && (
        <div style={styles.noticeBox}>
          {notice}
        </div>
      )}

      {attempt ? (
        <section style={styles.examPanel}>
          <div style={styles.examTop}>
            <div>
              <p style={styles.eyebrow}>EXAM IN PROGRESS</p>
              <h2 style={styles.examTitle}>{attempt.title}</h2>
            </div>

            <div
              style={{
                ...styles.timer,
                color: remainingSeconds <= 60 ? "#FF4D8D" : "#00D4FF",
                borderColor:
                  remainingSeconds <= 60 ? "#FF4D8D" : "#176080",
              }}
            >
              <span style={styles.timerLabel}>الوقت المتبقي</span>
              <strong>
                {String(timerMinutes).padStart(2, "0")}:
                {String(timerSeconds).padStart(2, "0")}
              </strong>
            </div>
          </div>

          <div style={styles.progressArea}>
            <div style={styles.progressText}>
              <span>الإجابات المختارة</span>
              <strong>
                {answeredCount} / {attempt.questions.length}
              </strong>
            </div>
            <div style={styles.progressTrack}>
              <div
                style={{
                  ...styles.progressFill,
                  width: `${
                    (answeredCount / Math.max(1, attempt.questions.length)) *
                    100
                  }%`,
                }}
              />
            </div>
          </div>

          {attempt.questions.map((question, index) => (
            <article key={question.id} style={styles.questionCard}>
              <div style={styles.questionNumber}>
                السؤال {index + 1}
              </div>

              <h3 style={styles.questionText}>{question.text}</h3>

              <div style={styles.options}>
                {question.options.map((option, optionIndex) => {
                  const selected = answers[question.id] === optionIndex;

                  return (
                    <button
                      key={`${question.id}-${optionIndex}`}
                      type="button"
                      disabled={submitting}
                      onClick={() =>
                        chooseAnswer(question.id, optionIndex)
                      }
                      style={{
                        ...styles.option,
                        ...(selected ? styles.optionSelected : {}),
                      }}
                    >
                      <span style={styles.optionLetter}>
                        {["أ", "ب", "ج", "د"][optionIndex]}
                      </span>
                      <span>{option}</span>
                    </button>
                  );
                })}
              </div>
            </article>
          ))}

          <div style={styles.submitArea}>
            <p style={styles.muted}>
              راجع اختياراتك قبل التسليم. الأسئلة غير المجاب عنها ستُحسب
              دون إجابة.
            </p>

            <button
              type="button"
              onClick={() => void submitAttempt(false)}
              disabled={submitting}
              style={styles.submitButton}
            >
              {submitting ? "جاري تسليم الامتحان..." : "تسليم الامتحان"}
            </button>
          </div>
        </section>
      ) : result ? (
        <section style={styles.resultCard}>
          <div style={styles.resultIcon}>✓</div>
          <p style={styles.eyebrow}>EXAM RESULT</p>
          <h2 style={styles.resultTitle}>تم تصحيح امتحانك</h2>

          <div style={styles.scoreCircle}>
            <strong>{result.score}%</strong>
            <span>النتيجة</span>
          </div>

          <div style={styles.resultStats}>
            <div>
              <strong>{result.correctCount}</strong>
              <span>إجابات صحيحة</span>
            </div>
            <div>
              <strong>{result.totalQuestions}</strong>
              <span>إجمالي الأسئلة</span>
            </div>
          </div>

          <p style={styles.muted}>
            تم حفظ نتيجة المحاولة في حسابك.
          </p>

          <button
            type="button"
            style={styles.submitButton}
            onClick={backToExams}
          >
            العودة إلى الامتحانات
          </button>
        </section>
      ) : (
        <section style={styles.listSection}>
          <div style={styles.sectionHeading}>
            <h2>الامتحانات المتاحة</h2>
            <button
              type="button"
              style={styles.refreshButton}
              onClick={() => void loadExams()}
              disabled={loading}
            >
              {loading ? "جاري التحديث..." : "تحديث القائمة"}
            </button>
          </div>

          {loading ? (
            <div style={styles.emptyCard}>جاري تحميل الامتحانات...</div>
          ) : exams.length === 0 ? (
            <div style={styles.emptyCard}>
              <div style={styles.emptyIcon}>✦</div>
              <h3>لا توجد امتحانات متاحة حاليًا</h3>
              <p>عندما تنشر الإدارة امتحانًا مناسبًا لصفك سيظهر هنا.</p>
            </div>
          ) : (
            <div style={styles.examGrid}>
              {exams.map((exam) => (
                <article key={exam.id} style={styles.examCard}>
                  <div style={styles.cardTop}>
                    <span style={styles.cardBadge}>امتحان متاح</span>
                    <span style={styles.cardMark}>ACADEON</span>
                  </div>

                  <h3 style={styles.cardTitle}>{exam.title}</h3>

                  {exam.description && (
                    <p style={styles.cardDescription}>
                      {exam.description}
                    </p>
                  )}

                  <div style={styles.metaGrid}>
                    <div>
                      <strong>{exam.questionCount}</strong>
                      <span>سؤال</span>
                    </div>
                    <div>
                      <strong>{exam.durationMinutes}</strong>
                      <span>دقيقة</span>
                    </div>
                    <div>
                      <strong>
                        {exam.maxAttempts === 0
                          ? "∞"
                          : exam.maxAttempts}
                      </strong>
                      <span>حد المحاولات</span>
                    </div>
                  </div>

                  <button
                    type="button"
                    style={styles.startButton}
                    onClick={() => void startExam(exam.id)}
                    disabled={Boolean(startingId)}
                  >
                    {startingId === exam.id
                      ? "جاري تجهيز الامتحان..."
                      : "ابدأ الامتحان"}
                  </button>
                </article>
              ))}
            </div>
          )}
        </section>
      )}

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1150,
    margin: "0 auto",
    padding: "22px 16px 40px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Cairo, Arial, sans-serif",
  },
  center: {
    minHeight: "100vh",
    display: "grid",
    placeContent: "center",
    justifyItems: "center",
    gap: 12,
    background: "#090E1A",
    color: "#00D4FF",
  },
  spinner: {
    width: 34,
    height: 34,
    border: "3px solid #26364D",
    borderTopColor: "#00D4FF",
    borderRadius: "50%",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 12,
    borderBottom: "1px solid #26364D",
    paddingBottom: 18,
  },
  logo: {
    color: "#00D4FF",
    fontSize: 27,
    fontWeight: 900,
    letterSpacing: 2,
  },
  tagline: {
    color: "#AAB6C8",
    fontSize: 12,
    marginTop: 3,
  },
  headerLabel: {
    color: "#00D4FF",
    background: "rgba(0,212,255,0.08)",
    border: "1px solid #176080",
    borderRadius: 30,
    padding: "8px 13px",
    fontSize: 12,
    fontWeight: 800,
  },
  hero: {
    margin: "27px 0 22px",
    padding: 24,
    border: "1px solid #26364D",
    borderRadius: 18,
    background:
      "radial-gradient(circle at 90% 0%, rgba(0,212,255,0.14), transparent 48%), #111B2B",
  },
  eyebrow: {
    color: "#00D4FF",
    fontSize: 10,
    fontWeight: 900,
    letterSpacing: 2,
    marginBottom: 9,
  },
  title: {
    fontSize: 25,
    color: "#FFFFFF",
    fontWeight: 900,
    margin: "5px 0",
  },
  subtitle: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 2,
  },
  errorBox: {
    padding: 14,
    margin: "15px 0",
    border: "1px solid #A63D62",
    borderRadius: 12,
    background: "rgba(255,77,141,0.09)",
    color: "#FF9DBB",
    lineHeight: 1.8,
    fontSize: 13,
  },
  noticeBox: {
    padding: 14,
    margin: "15px 0",
    border: "1px solid #176080",
    borderRadius: 12,
    background: "rgba(0,212,255,0.07)",
    color: "#9CEBFF",
    lineHeight: 1.8,
    fontSize: 13,
  },
  listSection: {
    marginTop: 25,
  },
  sectionHeading: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    marginBottom: 17,
  },
  refreshButton: {
    padding: "9px 13px",
    borderRadius: 9,
    border: "1px solid #26364D",
    background: "#172438",
    color: "#00D4FF",
    cursor: "pointer",
    fontWeight: 700,
  },
  examGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(240px, 1fr))",
    gap: 15,
  },
  examCard: {
    padding: 19,
    border: "1px solid #26364D",
    borderRadius: 16,
    background: "#111B2B",
  },
  cardTop: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 8,
    marginBottom: 16,
  },
  cardBadge: {
    color: "#00D4FF",
    background: "rgba(0,212,255,0.09)",
    border: "1px solid #176080",
    borderRadius: 30,
    padding: "5px 9px",
    fontSize: 10,
    fontWeight: 800,
  },
  cardMark: {
    color: "#64748B",
    fontSize: 9,
    letterSpacing: 1,
  },
  cardTitle: {
    fontSize: 18,
    color: "#FFFFFF",
    marginBottom: 8,
  },
  cardDescription: {
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.9,
    minHeight: 42,
  },
  metaGrid: {
    display: "grid",
    gridTemplateColumns: "repeat(3, 1fr)",
    gap: 8,
    margin: "18px 0",
    padding: "13px 8px",
    borderTop: "1px solid #26364D",
    borderBottom: "1px solid #26364D",
  },
  metaGridItem: {},
  startButton: {
    width: "100%",
    border: 0,
    borderRadius: 10,
    padding: 13,
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 900,
    cursor: "pointer",
  },
  emptyCard: {
    padding: 30,
    textAlign: "center",
    border: "1px dashed #38506B",
    borderRadius: 16,
    background: "#111B2B",
    color: "#AAB6C8",
    lineHeight: 2,
  },
  emptyIcon: {
    color: "#00D4FF",
    fontSize: 30,
  },
  examPanel: {
    marginTop: 22,
  },
  examTop: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 15,
    padding: 19,
    border: "1px solid #26364D",
    borderRadius: 16,
    background: "#111B2B",
  },
  examTitle: {
    fontSize: 20,
    color: "#FFFFFF",
  },
  timer: {
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    gap: 3,
    padding: "9px 17px",
    border: "1px solid",
    borderRadius: 12,
    fontSize: 22,
    fontVariantNumeric: "tabular-nums",
  },
  timerLabel: {
    fontSize: 10,
    color: "#AAB6C8",
  },
  progressArea: {
    margin: "17px 0",
    padding: 15,
    border: "1px solid #26364D",
    borderRadius: 12,
    background: "#111B2B",
  },
  progressText: {
    display: "flex",
    justifyContent: "space-between",
    color: "#AAB6C8",
    fontSize: 12,
    marginBottom: 9,
  },
  progressTrack: {
    height: 7,
    background: "#26364D",
    borderRadius: 10,
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    background: "#00D4FF",
    borderRadius: 10,
    transition: "width 0.2s",
  },
  questionCard: {
    margin: "14px 0",
    padding: 19,
    border: "1px solid #26364D",
    borderRadius: 15,
    background: "#111B2B",
  },
  questionNumber: {
    color: "#00D4FF",
    fontSize: 12,
    fontWeight: 900,
    marginBottom: 12,
  },
  questionText: {
    color: "#FFFFFF",
    fontSize: 16,
    lineHeight: 1.9,
    marginBottom: 16,
    overflowWrap: "anywhere",
  },
  options: {
    display: "grid",
    gap: 9,
  },
  option: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    width: "100%",
    textAlign: "right",
    padding: 13,
    borderRadius: 10,
    border: "1px solid #34445B",
    background: "#172438",
    color: "#E7EDF5",
    cursor: "pointer",
    fontSize: 13,
    lineHeight: 1.8,
  },
  optionSelected: {
    border: "1px solid #00D4FF",
    background: "rgba(0,212,255,0.12)",
    color: "#FFFFFF",
  },
  optionLetter: {
    width: 27,
    height: 27,
    minWidth: 27,
    display: "grid",
    placeItems: "center",
    borderRadius: 8,
    background: "rgba(0,212,255,0.12)",
    color: "#00D4FF",
    fontWeight: 900,
  },
  submitArea: {
    marginTop: 20,
    padding: 18,
    border: "1px solid #26364D",
    borderRadius: 14,
    background: "#111B2B",
  },
  muted: {
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.9,
    marginBottom: 14,
  },
  submitButton: {
    width: "100%",
    border: 0,
    borderRadius: 11,
    padding: 14,
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 900,
    cursor: "pointer",
  },
  resultCard: {
    maxWidth: 520,
    margin: "25px auto",
    padding: 25,
    textAlign: "center",
    border: "1px solid #176080",
    borderRadius: 18,
    background: "#111B2B",
  },
  resultIcon: {
    width: 52,
    height: 52,
    display: "grid",
    placeItems: "center",
    margin: "0 auto 15px",
    borderRadius: "50%",
    background: "rgba(0,212,255,0.12)",
    color: "#00D4FF",
    fontSize: 27,
  },
  resultTitle: {
    fontSize: 22,
    color: "#FFFFFF",
    marginBottom: 18,
  },
  scoreCircle: {
    width: 145,
    height: 145,
    margin: "18px auto",
    display: "flex",
    flexDirection: "column",
    alignItems: "center",
    justifyContent: "center",
    gap: 4,
    borderRadius: "50%",
    border: "5px solid #00D4FF",
    background: "rgba(0,212,255,0.07)",
  },
  resultStats: {
    display: "grid",
    gridTemplateColumns: "1fr 1fr",
    gap: 12,
    margin: "20px 0",
  },
  footer: {
    textAlign: "center",
    color: "#53647D",
    fontSize: 11,
    marginTop: 40,
  },
};
