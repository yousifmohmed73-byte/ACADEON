"use client";

import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
} from "react";
import type { CSSProperties } from "react";
import { useParams } from "next/navigation";
import { doc, getDoc } from "firebase/firestore";

import { auth, db } from "@/lib/firebase";
import { saveStudentResult } from "@/lib/results";
import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";

const TOOL_INFO: Record<
  string,
  { name: string; description: string }
> = {
  questionSolver: {
    name: "حل الأسئلة",
    description: "اكتب سؤالك أو أرفق صورة واضحة للحصول على الحل.",
  },
  aiTutor: {
    name: "AI Tutor",
    description: "اسأل عن موضوع دراسي واحصل على شرح تدريجي.",
  },
  summarizer: {
    name: "التلخيص الذكي",
    description: "أرسل المحتوى الذي تريد تلخيصه وتنظيمه.",
  },
  flashcards: {
    name: "البطاقات التعليمية",
    description: "حوّل المحتوى إلى أسئلة وأجوبة للمراجعة.",
  },
  examGenerator: {
    name: "إنشاء امتحان",
    description: "أرسل المحتوى وأنشئ امتحانًا تدريبيًا.",
  },
  tofas: {
    name: "TOFAS",
    description: "مساعد لحل الأسئلة فقط، دون شرح أو دروس.",
  },
};

type SelectedImage = {
  name: string;
  mimeType: string;
  data: string;
};

type UsageState = {
  used: number;
  limit: number;
  remaining: number | null;
  date: string;
  loading: boolean;
  error: string;
};

function getCairoDate(): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year =
    parts.find((part) => part.type === "year")?.value || "";
  const month =
    parts.find((part) => part.type === "month")?.value || "";
  const day =
    parts.find((part) => part.type === "day")?.value || "";

  return `${year}-${month}-${day}`;
}

function ToolRunner() {
  const params = useParams<{ toolId: string }>();
  const toolId = params.toolId;
  const tool = TOOL_INFO[toolId];

  const fileInput = useRef<HTMLInputElement>(null);

  const [prompt, setPrompt] = useState("");
  const [images, setImages] = useState<SelectedImage[]>([]);
  const [answer, setAnswer] = useState("");
  const [loading, setLoading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [toolUnavailable, setToolUnavailable] = useState(false);

  const [usage, setUsage] = useState<UsageState>({
    used: 0,
    limit: 0,
    remaining: null,
    date: getCairoDate(),
    loading: true,
    error: "",
  });

  const canSubmit = useMemo(
    () => Boolean(prompt.trim() || images.length > 0),
    [prompt, images]
  );

  const refreshUsage = useCallback(async () => {
    const user = auth.currentUser;

    if (!user || !toolId || !TOOL_INFO[toolId]) {
      setUsage((current) => ({
        ...current,
        loading: false,
        error: "تعذر تحديد الأداة أو المستخدم.",
      }));
      return;
    }

    const date = getCairoDate();

    setUsage((current) => ({
      ...current,
      loading: true,
      error: "",
    }));

    try {
      const settingsSnapshot = await getDoc(
        doc(db, "platformSettings", "toolCatalog")
      );

      let limit = 0;

      if (settingsSnapshot.exists()) {
        const savedTools = settingsSnapshot.data().tools;

        if (!Array.isArray(savedTools)) {
          throw new Error("إعدادات الأدوات غير صالحة.");
        }

        const savedTool = savedTools.find(
          (item: unknown) =>
            typeof item === "object" &&
            item !== null &&
            "id" in item &&
            item.id === toolId
        );

        if (!savedTool) {
          setToolUnavailable(true);
          setUsage((current) => ({
            ...current,
            loading: false,
            error: "هذه الأداة لم تعد متاحة.",
          }));
          return;
        }

        if (
          !("enabled" in savedTool) ||
          savedTool.enabled !== true
        ) {
          setToolUnavailable(true);
          setUsage((current) => ({
            ...current,
            loading: false,
            error: "هذه الأداة متوقفة حاليًا من الإدارة.",
          }));
          return;
        }

        if (
          !("usageLimit" in savedTool) ||
          typeof savedTool.usageLimit !== "number" ||
          !Number.isInteger(savedTool.usageLimit) ||
          savedTool.usageLimit < 0
        ) {
          throw new Error("حد استخدام الأداة غير صالح.");
        }

        limit = savedTool.usageLimit;
      }

      // نقرأ العداد حتى لو كان الحد غير محدود.
      const usageSnapshot = await getDoc(
        doc(
          db,
          "users",
          user.uid,
          "toolUsage",
          `${toolId}_${date}`
        )
      );

      let used = 0;

      if (usageSnapshot.exists()) {
        const savedCount = usageSnapshot.data().count;

        if (
          typeof savedCount === "number" &&
          Number.isInteger(savedCount) &&
          savedCount >= 0
        ) {
          used = savedCount;
        }
      }

      setToolUnavailable(false);

      setUsage({
        used,
        limit,
        remaining:
          limit === 0 ? null : Math.max(0, limit - used),
        date,
        loading: false,
        error: "",
      });
    } catch {
      setUsage((current) => ({
        ...current,
        loading: false,
        error: "تعذر تحميل إعدادات الأداة أو عداد الاستخدام.",
      }));
    }
  }, [toolId]);

  useEffect(() => {
    void refreshUsage();
  }, [refreshUsage]);

  function applyServerUsage(serverUsage: unknown) {
    if (
      !serverUsage ||
      typeof serverUsage !== "object"
    ) {
      return false;
    }

    const value = serverUsage as {
      used?: unknown;
      limit?: unknown;
      remaining?: unknown;
      date?: unknown;
    };

    if (
      typeof value.used !== "number" ||
      typeof value.limit !== "number" ||
      typeof value.date !== "string" ||
      !Number.isInteger(value.used) ||
      !Number.isInteger(value.limit) ||
      value.used < 0 ||
      value.limit < 0
    ) {
      return false;
    }

    const limit = value.limit;
    const used = value.used;

    setUsage({
      used,
      limit,
      remaining:
        limit === 0
          ? null
          : typeof value.remaining === "number"
            ? Math.max(0, value.remaining)
            : Math.max(0, limit - used),
      date: value.date,
      loading: false,
      error: "",
    });

    return true;
  }

  async function handleImageSelection(
    event: React.ChangeEvent<HTMLInputElement>
  ) {
    const files = Array.from(event.target.files || []);
    event.target.value = "";

    setError("");
    setMessage("");

    if (images.length + files.length > 3) {
      setError("يمكنك إرفاق 3 صور كحد أقصى.");
      return;
    }

    const allowedTypes = [
      "image/jpeg",
      "image/png",
      "image/webp",
    ];

    try {
      const converted = await Promise.all(
        files.map(
          (file) =>
            new Promise<SelectedImage>((resolve, reject) => {
              if (!allowedTypes.includes(file.type)) {
                reject(
                  new Error("استخدم صور JPG أو PNG أو WEBP فقط.")
                );
                return;
              }

              if (file.size > 900 * 1024) {
                reject(
                  new Error(
                    "حجم الصورة الواحدة يجب ألا يتجاوز 900 كيلوبايت."
                  )
                );
                return;
              }

              const reader = new FileReader();

              reader.onload = () => {
                const result = String(reader.result || "");
                const data = result.split(",")[1];

                if (!data) {
                  reject(new Error("تعذرت قراءة إحدى الصور."));
                  return;
                }

                resolve({
                  name: file.name,
                  mimeType: file.type,
                  data,
                });
              };

              reader.onerror = () =>
                reject(new Error("تعذرت قراءة إحدى الصور."));

              reader.readAsDataURL(file);
            })
        )
      );

      setImages((current) => [...current, ...converted]);
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تعذرت إضافة الصور."
      );
    }
  }

  function removeImage(index: number) {
    setImages((current) =>
      current.filter((_, imageIndex) => imageIndex !== index)
    );
  }

  async function handleSubmit(
    event: React.FormEvent<HTMLFormElement>
  ) {
    event.preventDefault();

    if (!tool || toolUnavailable) return;

    if (!canSubmit) {
      setError("اكتب السؤال أو أرفق صورة أولًا.");
      return;
    }

    const user = auth.currentUser;

    if (!user) {
      setError("سجل الدخول مرة أخرى.");
      return;
    }

    setLoading(true);
    setError("");
    setMessage("");
    setAnswer("");

    try {
      const idToken = await user.getIdToken();

      const response = await fetch("/api/ai", {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${idToken}`,
        },
        body: JSON.stringify({
          toolId,
          prompt: prompt.trim(),
          images: images.map((image) => ({
            mimeType: image.mimeType,
            data: image.data,
          })),
        }),
      });

      let data: {
        answer?: unknown;
        error?: unknown;
        usage?: unknown;
      };

      try {
        data = await response.json();
      } catch {
        throw new Error(
          "وصل رد غير صالح من الخادم. حاول مرة أخرى."
        );
      }

      const receivedUsage = applyServerUsage(data.usage);

      if (!response.ok) {
        if (!receivedUsage) {
          void refreshUsage();
        }

        throw new Error(
          typeof data.error === "string"
            ? data.error
            : "تعذر تنفيذ الطلب. حاول مرة أخرى."
        );
      }

      if (
        typeof data.answer !== "string" ||
        !data.answer.trim()
      ) {
        if (!receivedUsage) {
          void refreshUsage();
        }

        throw new Error(
          "لم تصل إجابة صالحة من خدمة الذكاء الاصطناعي."
        );
      }

      if (!receivedUsage) {
        void refreshUsage();
      }

      setAnswer(data.answer);
      setMessage(
        "تم إنشاء الإجابة بنجاح. يمكنك حفظها في سجل النتائج."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء تنفيذ الطلب."
      );
    } finally {
      setLoading(false);
    }
  }

  async function handleSave() {
    const user = auth.currentUser;

    if (!user || !answer.trim() || !tool) return;

    setSaving(true);
    setError("");
    setMessage("");

    try {
      const title =
        prompt.trim().slice(0, 120) ||
        `نتيجة ${tool.name}`;

      await saveStudentResult(user.uid, {
        title,
        tool: tool.name,
        content: answer,
      });

      setMessage("تم حفظ النتيجة في سجل النتائج بنجاح.");
    } catch {
      setError(
        "تعذر حفظ النتيجة. تأكد من نشر قواعد Firestore الصحيحة."
      );
    } finally {
      setSaving(false);
    }
  }

  if (!tool) {
    return (
      <main style={styles.page}>
        <h1 style={styles.title}>الأداة غير موجودة</h1>
        <a href="/dashboard/tools" style={styles.back}>
          العودة إلى مركز الأدوات
        </a>
      </main>
    );
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <span style={styles.eyebrow}>ACADEON AI TOOLS</span>
        <h1 style={styles.title}>{tool.name}</h1>
        <p style={styles.description}>{tool.description}</p>
      </header>

      <StudentNavigation />

      <section style={styles.usageCard}>
        <div style={styles.usageHeader}>
          <div>
            <h2 style={styles.usageTitle}>استهلاكك اليومي</h2>
            <p style={styles.usageSubtitle}>
              يتم حساب الاستخدام لكل أداة بشكل منفصل.
            </p>
          </div>
          <span style={styles.usageIcon}>◷</span>
        </div>

        {usage.loading ? (
          <p style={styles.usageText}>
            جاري تحميل عداد الاستخدام...
          </p>
        ) : usage.error ? (
          <div>
            <p style={styles.usageWarning}>{usage.error}</p>
            <button
              type="button"
              style={styles.retryButton}
              onClick={() => void refreshUsage()}
            >
              إعادة المحاولة
            </button>
          </div>
        ) : usage.limit === 0 ? (
          <>
            <p style={styles.usageNumber}>
              الاستخدام اليوم: {usage.used}
            </p>
            <p style={styles.usageText}>
              حد المنصة غير محدود، لكن حصة Gemini المجانية قد تكون محدودة.
            </p>
          </>
        ) : (
          <>
            <p style={styles.usageNumber}>
              استخدمت {usage.used} من {usage.limit} اليوم
            </p>

            <div
              style={styles.progressTrack}
              role="progressbar"
              aria-valuenow={Math.min(
                usage.used,
                usage.limit
              )}
              aria-valuemin={0}
              aria-valuemax={usage.limit}
              aria-label="استهلاك الطلبات اليومية"
            >
              <div
                style={{
                  ...styles.progressFill,
                  width: `${Math.min(
                    100,
                    (usage.used / usage.limit) * 100
                  )}%`,
                }}
              />
            </div>

            <p style={styles.remaining}>
              {usage.remaining === 0
                ? "استهلكت جميع طلباتك المتاحة اليوم."
                : `متبقي لك ${usage.remaining} طلبات اليوم.`}
            </p>

            <p style={styles.usageText}>
              يتجدد الحد بعد منتصف الليل بتوقيت مصر.
            </p>
          </>
        )}
      </section>

      {toolUnavailable ? (
        <section style={styles.unavailableCard}>
          <h2>الأداة غير متاحة حاليًا</h2>
          <p>
            تم إيقاف الأداة أو إزالتها من لوحة الإدارة.
          </p>
          <a href="/dashboard/tools" style={styles.back}>
            العودة إلى مركز الأدوات
          </a>
        </section>
      ) : (
        <form onSubmit={handleSubmit} style={styles.form}>
          <label htmlFor="prompt" style={styles.label}>
            {toolId === "tofas"
              ? "اكتب السؤال"
              : "اكتب المحتوى أو السؤال"}
          </label>

          <textarea
            id="prompt"
            value={prompt}
            onChange={(event) => setPrompt(event.target.value)}
            placeholder="اكتب هنا..."
            maxLength={10000}
            rows={7}
            style={styles.textarea}
            disabled={loading}
          />

          <div style={styles.counter}>
            {prompt.length} / 10000
          </div>

          <div style={styles.uploadArea}>
            <button
              type="button"
              style={styles.uploadButton}
              onClick={() => fileInput.current?.click()}
              disabled={loading || images.length >= 3}
            >
              ＋ إرفاق صورة
            </button>

            <input
              ref={fileInput}
              type="file"
              accept="image/jpeg,image/png,image/webp"
              multiple
              onChange={handleImageSelection}
              style={{ display: "none" }}
            />

            <p style={styles.hint}>
              حتى 3 صور · JPG أو PNG أو WEBP · 900 كيلوبايت للصورة
            </p>
          </div>

          {images.length > 0 && (
            <div style={styles.imageList}>
              {images.map((image, index) => (
                <div
                  key={`${image.name}-${index}`}
                  style={styles.imageItem}
                >
                  <span>{image.name}</span>
                  <button
                    type="button"
                    onClick={() => removeImage(index)}
                    style={styles.removeImage}
                    disabled={loading}
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          )}

          <button
            type="submit"
            style={{
              ...styles.submit,
              opacity: loading || !canSubmit ? 0.6 : 1,
            }}
            disabled={loading || !canSubmit}
          >
            {loading ? "جاري معالجة طلبك..." : "✦ ابدأ الحل"}
          </button>
        </form>
      )}

      {error && (
        <div style={styles.error} role="alert">
          {error}
        </div>
      )}

      {message && (
        <div style={styles.success} role="status">
          {message}
        </div>
      )}

      {answer && (
        <section style={styles.answerCard}>
          <div style={styles.answerHeader}>
            <h2 style={styles.answerTitle}>النتيجة</h2>
            <span style={styles.answerMark}>ACADEON AI</span>
          </div>

          <div style={styles.answerText}>{answer}</div>

          <button
            type="button"
            style={styles.saveButton}
            onClick={() => void handleSave()}
            disabled={saving}
          >
            {saving ? "جاري الحفظ..." : "حفظ النتيجة في سجلي"}
          </button>
        </section>
      )}

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

export default function ToolPage() {
  return (
    <StudentGate>
      <ToolRunner />
    </StudentGate>
  );
}

const styles: Record<string, CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 900,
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
  usageCard: {
    marginTop: 22,
    padding: 18,
    borderRadius: 15,
    border: "1px solid #176080",
    background: "#10283A",
  },
  usageHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 12,
  },
  usageTitle: {
    color: "#00D4FF",
    fontSize: 17,
    margin: "0 0 7px",
  },
  usageSubtitle: {
    color: "#AAB6C8",
    fontSize: 11,
    margin: 0,
  },
  usageIcon: {
    color: "#00D4FF",
    fontSize: 30,
  },
  usageNumber: {
    color: "#E7EDF5",
    fontSize: 19,
    fontWeight: 800,
    margin: "18px 0 12px",
  },
  usageText: {
    color: "#AAB6C8",
    fontSize: 12,
    lineHeight: 1.8,
    marginBottom: 0,
  },
  usageWarning: {
    color: "#FF9CB9",
    fontSize: 12,
    lineHeight: 1.8,
  },
  remaining: {
    color: "#62E6B4",
    fontSize: 13,
    fontWeight: 700,
    margin: "12px 0 0",
  },
  progressTrack: {
    height: 9,
    borderRadius: 20,
    background: "#26364D",
    overflow: "hidden",
  },
  progressFill: {
    height: "100%",
    borderRadius: 20,
    background: "#00D4FF",
    transition: "width 0.25s ease",
  },
  retryButton: {
    background: "#26364D",
    border: "1px solid #40516A",
    color: "#00D4FF",
    padding: "9px 13px",
    borderRadius: 8,
  },
  unavailableCard: {
    marginTop: 22,
    padding: 20,
    borderRadius: 15,
    border: "1px solid #74354B",
    background: "#291B2A",
    color: "#FFB0C6",
    lineHeight: 1.9,
  },
  form: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 16,
    padding: 18,
    marginTop: 22,
  },
  label: {
    display: "block",
    color: "#E7EDF5",
    fontWeight: 700,
    marginBottom: 12,
  },
  textarea: {
    width: "100%",
    boxSizing: "border-box",
    resize: "vertical",
    minHeight: 150,
    borderRadius: 12,
    border: "1px solid #34465F",
    background: "#0B1422",
    color: "#E7EDF5",
    padding: 14,
    fontSize: 15,
    lineHeight: 1.9,
    outline: "none",
    fontFamily: "Arial, sans-serif",
  },
  counter: {
    color: "#71839D",
    fontSize: 11,
    marginTop: 7,
    textAlign: "left",
  },
  uploadArea: {
    marginTop: 20,
  },
  uploadButton: {
    border: "1px solid #00D4FF",
    background: "#10283A",
    color: "#00D4FF",
    padding: "11px 15px",
    borderRadius: 10,
    fontWeight: 700,
  },
  hint: {
    color: "#8494AA",
    fontSize: 11,
    lineHeight: 1.8,
  },
  imageList: {
    marginTop: 12,
    display: "grid",
    gap: 8,
  },
  imageItem: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    padding: 11,
    background: "#19283B",
    borderRadius: 9,
    color: "#DCE7F5",
    fontSize: 12,
    overflowWrap: "anywhere",
  },
  removeImage: {
    border: 0,
    borderRadius: 7,
    padding: "7px 10px",
    background: "#542B3B",
    color: "#FF9CB9",
    flexShrink: 0,
  },
  submit: {
    width: "100%",
    marginTop: 22,
    border: 0,
    borderRadius: 11,
    padding: 15,
    background: "#00D4FF",
    color: "#090E1A",
    fontSize: 15,
    fontWeight: 800,
  },
  error: {
    marginTop: 18,
    padding: 13,
    borderRadius: 10,
    background: "#3A1E2A",
    border: "1px solid #74354B",
    color: "#FF9CB9",
    lineHeight: 1.8,
    fontSize: 13,
  },
  success: {
    marginTop: 18,
    padding: 13,
    borderRadius: 10,
    background: "#123A32",
    border: "1px solid #26765F",
    color: "#62E6B4",
    lineHeight: 1.8,
    fontSize: 13,
  },
  answerCard: {
    marginTop: 22,
    padding: 18,
    borderRadius: 16,
    border: "1px solid #176080",
    background: "#101F30",
  },
  answerHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
  },
  answerTitle: {
    color: "#00D4FF",
    fontSize: 20,
  },
  answerMark: {
    color: "#FF4D8D",
    fontSize: 10,
    fontWeight: 800,
  },
  answerText: {
    color: "#E7EDF5",
    lineHeight: 2,
    fontSize: 15,
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    marginTop: 12,
  },
  saveButton: {
    width: "100%",
    marginTop: 20,
    padding: 13,
    border: "1px solid #00D4FF",
    borderRadius: 10,
    background: "#10283A",
    color: "#00D4FF",
    fontWeight: 800,
  },
  back: {
    color: "#00D4FF",
  },
  footer: {
    textAlign: "center",
    color: "#63748D",
    fontSize: 11,
    marginTop: 40,
  },
};
