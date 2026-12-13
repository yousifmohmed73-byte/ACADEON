
"use client";

import { useCallback, useEffect, useState } from "react";
import { onAuthStateChanged, type User } from "firebase/auth";

import { auth } from "@/lib/firebase";
import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";

type Conversation = {
  id: string;
  title: string;
  messageCount: number;
  updatedAt: string | null;
};

type ChatMessage = {
  id: string;
  role: "user" | "assistant";
  content: string;
  createdAt: string | null;
};

function AiTutorContent() {
  const [user, setUser] = useState<User | null>(null);
  const [conversations, setConversations] = useState<Conversation[]>([]);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [activeId, setActiveId] = useState("");
  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [sending, setSending] = useState(false);
  const [error, setError] = useState("");
  const [notice, setNotice] = useState("");

  const getToken = useCallback(async () => {
    const currentUser = auth.currentUser;

    if (!currentUser) {
      throw new Error("يرجى تسجيل الدخول مرة أخرى.");
    }

    return currentUser.getIdToken();
  }, []);

  const apiRequest = useCallback(
    async (url: string, options: RequestInit = {}) => {
      const token = await getToken();

      const response = await fetch(url, {
        ...options,
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${token}`,
          ...options.headers,
        },
        cache: "no-store",
      });

      const data = await response.json().catch(() => null);

      if (!response.ok) {
        throw new Error(
          typeof data?.error === "string"
            ? data.error
            : "تعذر تنفيذ الطلب."
        );
      }

      return data;
    },
    [getToken]
  );

  const loadConversations = useCallback(async () => {
    const data = await apiRequest("/api/ai/conversations");

    if (!Array.isArray(data.conversations)) {
      throw new Error("بيانات سجل المحادثات غير صالحة.");
    }

    setConversations(data.conversations);
  }, [apiRequest]);

  const openConversation = useCallback(
    async (conversationId: string) => {
      setLoading(true);
      setError("");
      setNotice("");

      try {
        const data = await apiRequest(
          `/api/ai/conversations/${encodeURIComponent(conversationId)}`
        );

        if (!Array.isArray(data.messages)) {
          throw new Error("تعذر قراءة رسائل المحادثة.");
        }

        setMessages(data.messages);
        setActiveId(conversationId);
      } catch (err) {
        setError(
          err instanceof Error
            ? err.message
            : "تعذر تحميل المحادثة."
        );
      } finally {
        setLoading(false);
      }
    },
    [apiRequest]
  );

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, (currentUser) => {
      setUser(currentUser);

      if (!currentUser) {
        setConversations([]);
        setMessages([]);
        setActiveId("");
        return;
      }

      void loadConversations().catch((err) => {
        setError(
          err instanceof Error
            ? err.message
            : "تعذر تحميل المحادثات."
        );
      });
    });

    return () => unsubscribe();
  }, [loadConversations]);

  async function createConversation() {
    setError("");
    setNotice("");
    setLoading(true);

    try {
      const data = await apiRequest("/api/ai/conversations", {
        method: "POST",
        body: JSON.stringify({
          title: "محادثة جديدة",
        }),
      });

      const conversation = data.conversation;

      if (!conversation?.id) {
        throw new Error("لم يتم إنشاء المحادثة.");
      }

      setMessages([]);
      setActiveId(conversation.id);

      await loadConversations();

      setNotice("تم إنشاء محادثة جديدة.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تعذر إنشاء المحادثة."
      );
    } finally {
      setLoading(false);
    }
  }

  async function sendMessage(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();

    const message = input.trim();

    if (!message || sending || loading) return;

    setError("");
    setNotice("");
    setSending(true);

    try {
      let conversationId = activeId;

      if (!conversationId) {
        const created = await apiRequest("/api/ai/conversations", {
          method: "POST",
          body: JSON.stringify({
            title: message.slice(0, 80),
          }),
        });

        conversationId = created.conversation?.id;

        if (!conversationId) {
          throw new Error("تعذر إنشاء المحادثة.");
        }

        setActiveId(conversationId);
      }

      setInput("");

      const data = await apiRequest(
        `/api/ai/conversations/${encodeURIComponent(conversationId)}/reply`,
        {
          method: "POST",
          body: JSON.stringify({ message }),
        }
      );

      if (typeof data.answer !== "string") {
        throw new Error("لم تصل إجابة صالحة.");
      }

      const updated = await apiRequest(
        `/api/ai/conversations/${encodeURIComponent(conversationId)}`
      );

      setMessages(updated.messages);
      await loadConversations();
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تعذر إرسال الرسالة."
      );
    } finally {
      setSending(false);
    }
  }

  async function deleteConversation(conversationId: string) {
    const confirmed = window.confirm(
      "هل تريد حذف هذه المحادثة وجميع رسائلها؟"
    );

    if (!confirmed) return;

    setError("");
    setNotice("");

    try {
      await apiRequest(
        `/api/ai/conversations/${encodeURIComponent(conversationId)}`,
        { method: "DELETE" }
      );

      setConversations((current) =>
        current.filter((item) => item.id !== conversationId)
      );

      if (activeId === conversationId) {
        setActiveId("");
        setMessages([]);
      }

      setNotice("تم حذف المحادثة.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "تعذر حذف المحادثة."
      );
    }
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <span style={styles.eyebrow}>ACADEON INTELLIGENCE</span>
        <h1 style={styles.title}>AI Tutor</h1>
        <p style={styles.subtitle}>
          مساعدك التعليمي الذكي، في محادثة مستمرة تحفظ أسئلتك وإجاباتك.
        </p>
      </header>

      <StudentNavigation />

      <div className="ai-tutor-layout" style={styles.layout}>
        <aside style={styles.sidebar}>
          <button
            type="button"
            style={styles.newButton}
            onClick={() => void createConversation()}
            disabled={loading || sending}
          >
            ＋ محادثة جديدة
          </button>

          <h2 style={styles.sidebarTitle}>محادثاتي السابقة</h2>

          {conversations.length === 0 ? (
            <p style={styles.emptySmall}>
              لا توجد محادثات محفوظة حتى الآن.
            </p>
          ) : (
            <div style={styles.conversationList}>
              {conversations.map((conversation) => (
                <div
                  key={conversation.id}
                  style={{
                    ...styles.conversationItem,
                    borderColor:
                      activeId === conversation.id
                        ? "#00D4FF"
                        : "#26364D",
                  }}
                >
                  <button
                    type="button"
                    style={styles.conversationOpen}
                    onClick={() =>
                      void openConversation(conversation.id)
                    }
                    disabled={loading || sending}
                  >
                    <span style={styles.conversationTitle}>
                      {conversation.title}
                    </span>
                    <span style={styles.conversationCount}>
                      {conversation.messageCount} رسالة
                    </span>
                  </button>

                  <button
                    type="button"
                    style={styles.deleteButton}
                    onClick={() =>
                      void deleteConversation(conversation.id)
                    }
                    disabled={sending}
                    aria-label="حذف المحادثة"
                  >
                    حذف
                  </button>
                </div>
              ))}
            </div>
          )}
        </aside>

        <section style={styles.chat}>
          <div style={styles.chatHeader}>
            <div>
              <h2 style={styles.chatTitle}>المساعد التعليمي</h2>
              <p style={styles.chatSubtitle}>
                اسأل، تابع، وارجع إلى محادثاتك وقتما تريد.
              </p>
            </div>
            <span style={styles.status}>AI</span>
          </div>

          <div style={styles.messages}>
            {!activeId && messages.length === 0 && (
              <div style={styles.welcome}>
                <div style={styles.welcomeIcon}>✦</div>
                <h3>أهلًا بك في AI Tutor</h3>
                <p>
                  اكتب سؤالك الدراسي وسأساعدك في فهمه خطوة بخطوة.
                </p>
                <p style={styles.welcomeHint}>
                  يمكنك بدء محادثة جديدة أو اختيار محادثة سابقة.
                </p>
              </div>
            )}

            {loading && (
              <p style={styles.loadingText}>جاري تحميل المحادثة...</p>
            )}

            {messages.map((message) => (
              <div
                key={message.id}
                style={{
                  ...styles.messageRow,
                  justifyContent:
                    message.role === "user"
                      ? "flex-start"
                      : "flex-end",
                }}
              >
                <div
                  style={{
                    ...styles.messageBubble,
                    background:
                      message.role === "user"
                        ? "#17354A"
                        : "#202B40",
                    borderColor:
                      message.role === "user"
                        ? "#176080"
                        : "#40516A",
                  }}
                >
                  <span style={styles.messageRole}>
                    {message.role === "user" ? "أنت" : "AI Tutor"}
                  </span>
                  <p style={styles.messageContent}>
                    {message.content}
                  </p>
                </div>
              </div>
            ))}

            {sending && (
              <div style={styles.typing}>
                AI Tutor يجهز الإجابة...
              </div>
            )}
          </div>

          {error && (
            <div style={styles.error} role="alert">
              {error}
            </div>
          )}

          {notice && (
            <div style={styles.notice} role="status">
              {notice}
            </div>
          )}

          <form onSubmit={sendMessage} style={styles.composer}>
            <textarea
              value={input}
              onChange={(event) => setInput(event.target.value)}
              placeholder="اكتب سؤالك هنا..."
              maxLength={12000}
              rows={3}
              style={styles.input}
              disabled={sending || loading || !user}
            />

            <div style={styles.composerFooter}>
              <span style={styles.inputHint}>
                {input.length} / 12000
              </span>

              <button
                type="submit"
                style={styles.sendButton}
                disabled={!input.trim() || sending || loading || !user}
              >
                {sending ? "جاري الإرسال..." : "إرسال ✦"}
              </button>
            </div>
          </form>

          <p style={styles.disclaimer}>
            تعتمد الخدمة على الحصة المجانية المتاحة من Gemini، وقد تتوقف
            مؤقتًا عند بلوغ حدود الاستخدام. لا يتم التحويل إلى خدمة مدفوعة.
          </p>
        </section>
      </div>

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>

      <style jsx global>{`
        .ai-tutor-layout {
          width: 100%;
          min-width: 0;
          box-sizing: border-box;
        }

        .ai-tutor-layout > aside,
        .ai-tutor-layout > section {
          min-width: 0;
          box-sizing: border-box;
        }

        @media (max-width: 760px) {
          .ai-tutor-layout {
            grid-template-columns: minmax(0, 1fr) !important;
            gap: 12px !important;
          }

          .ai-tutor-layout > section {
            order: 1;
            width: 100%;
          }

          .ai-tutor-layout > aside {
            order: 2;
            width: 100%;
          }
        }

        @media (max-width: 420px) {
          .ai-tutor-layout > section {
            padding: 11px !important;
          }

          .ai-tutor-layout > aside {
            padding: 11px !important;
          }

          .ai-tutor-layout textarea {
            font-size: 16px !important;
          }

          .ai-tutor-layout button {
            max-width: 100%;
          }
        }
      `}</style>
    </main>
  );
}

export default function AiTutorPage() {
  return (
    <StudentGate>
      <AiTutorContent />
    </StudentGate>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 1200,
    margin: "auto",
    padding: "24px 14px 45px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
    direction: "rtl",
    boxSizing: "border-box",
    width: "100%",
  },
  header: {
    marginBottom: 18,
  },
  eyebrow: {
    color: "#FF4D8D",
    fontSize: 11,
    fontWeight: 800,
    letterSpacing: 2,
  },
  title: {
    color: "#00D4FF",
    fontSize: 30,
    margin: "10px 0",
  },
  subtitle: {
    color: "#AAB6C8",
    fontSize: 14,
    lineHeight: 1.9,
  },
  layout: {
    display: "grid",
    gridTemplateColumns: "minmax(220px, 280px) minmax(0, 1fr)",
    gap: 16,
    marginTop: 22,
    alignItems: "start",
  },
  sidebar: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 14,
  },
  newButton: {
    width: "100%",
    border: 0,
    borderRadius: 10,
    padding: 13,
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 800,
    fontSize: 14,
  },
  sidebarTitle: {
    color: "#00D4FF",
    fontSize: 15,
    margin: "22px 0 12px",
  },
  emptySmall: {
    color: "#8494AA",
    fontSize: 12,
    lineHeight: 1.8,
  },
  conversationList: {
    display: "grid",
    gap: 9,
  },
  conversationItem: {
    display: "flex",
    alignItems: "center",
    gap: 5,
    border: "1px solid #26364D",
    borderRadius: 9,
    padding: 8,
    background: "#0B1422",
  },
  conversationOpen: {
    flex: 1,
    minWidth: 0,
    border: 0,
    background: "transparent",
    color: "#E7EDF5",
    textAlign: "right",
    padding: 5,
  },
  conversationTitle: {
    display: "block",
    fontSize: 12,
    fontWeight: 700,
    overflowWrap: "anywhere",
  },
  conversationCount: {
    display: "block",
    color: "#8494AA",
    fontSize: 10,
    marginTop: 6,
  },
  deleteButton: {
    border: 0,
    borderRadius: 7,
    background: "#542B3B",
    color: "#FF9CB9",
    padding: "7px 9px",
    fontSize: 10,
  },
  chat: {
    minWidth: 0,
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 15,
    padding: 15,
  },
  chatHeader: {
    display: "flex",
    alignItems: "center",
    justifyContent: "space-between",
    gap: 10,
    borderBottom: "1px solid #26364D",
    paddingBottom: 13,
  },
  chatTitle: {
    color: "#00D4FF",
    fontSize: 17,
    margin: "0 0 6px",
  },
  chatSubtitle: {
    color: "#8494AA",
    fontSize: 11,
    margin: 0,
    lineHeight: 1.7,
  },
  status: {
    border: "1px solid #176080",
    borderRadius: 9,
    color: "#00D4FF",
    padding: "8px 11px",
    fontWeight: 800,
  },
  messages: {
    minHeight: 350,
    maxHeight: 600,
    overflowY: "auto",
    padding: "18px 2px",
  },
  welcome: {
    textAlign: "center",
    padding: "65px 12px",
    color: "#E7EDF5",
  },
  welcomeIcon: {
    color: "#00D4FF",
    fontSize: 38,
  },
  welcomeHint: {
    color: "#8494AA",
    fontSize: 12,
    lineHeight: 1.8,
  },
  loadingText: {
    color: "#00D4FF",
    textAlign: "center",
    fontSize: 13,
  },
  messageRow: {
    display: "flex",
    marginBottom: 14,
  },
  messageBubble: {
    maxWidth: "90%",
    minWidth: 100,
    border: "1px solid",
    borderRadius: 13,
    padding: 12,
  },
  messageRole: {
    display: "block",
    color: "#00D4FF",
    fontSize: 10,
    fontWeight: 800,
    marginBottom: 8,
  },
  messageContent: {
    color: "#E7EDF5",
    whiteSpace: "pre-wrap",
    overflowWrap: "anywhere",
    lineHeight: 1.9,
    fontSize: 14,
    margin: 0,
  },
  typing: {
    color: "#FF4D8D",
    fontSize: 12,
    padding: 10,
  },
  error: {
    background: "#3A1E2A",
    color: "#FF9CB9",
    border: "1px solid #74354B",
    padding: 11,
    borderRadius: 9,
    fontSize: 12,
    lineHeight: 1.8,
    marginBottom: 10,
  },
  notice: {
    background: "#123A32",
    color: "#62E6B4",
    border: "1px solid #26765F",
    padding: 11,
    borderRadius: 9,
    fontSize: 12,
    marginBottom: 10,
  },
  composer: {
    border: "1px solid #34465F",
    borderRadius: 12,
    padding: 10,
    background: "#0B1422",
  },
  input: {
    width: "100%",
    boxSizing: "border-box",
    resize: "vertical",
    minHeight: 75,
    border: 0,
    outline: "none",
    background: "transparent",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
    fontSize: 14,
    lineHeight: 1.9,
  },
  composerFooter: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    marginTop: 8,
  },
  inputHint: {
    color: "#71839D",
    fontSize: 10,
  },
  sendButton: {
    border: 0,
    borderRadius: 9,
    padding: "11px 18px",
    background: "#00D4FF",
    color: "#090E1A",
    fontWeight: 800,
  },
  disclaimer: {
    color: "#71839D",
    fontSize: 10,
    lineHeight: 1.8,
    marginTop: 12,
  },
  footer: {
    textAlign: "center",
    color: "#63748D",
    fontSize: 11,
    marginTop: 35,
  },
};
