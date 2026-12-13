
import Link from "next/link";

const features = [
  {
    icon: "✦",
    title: "حل الأسئلة بالذكاء الاصطناعي",
    description: "احصل على إجابات ذكية لأسئلتك من النصوص والصور."
  },
  {
    icon: "◈",
    title: "التلخيص الذكي",
    description: "حوّل المحتوى الطويل إلى ملخصات منظمة."
  },
  {
    icon: "▣",
    title: "البطاقات التعليمية",
    description: "راجع معلوماتك باستخدام بطاقات تفاعلية."
  },
  {
    icon: "◎",
    title: "الامتحانات التجريبية",
    description: "اختبر مستواك وتابع تطورك باستمرار."
  }
];

export default function HomePage() {
  return (
    <main dir="rtl" style={{ minHeight: "100vh" }}>
      <header style={{
        padding: "20px 6%",
        display: "flex",
        justifyContent: "space-between",
        alignItems: "center",
        flexWrap: "wrap",
        gap: 16,
        borderBottom: "1px solid rgba(255,255,255,.08)"
      }}>
        <h2 style={{ color: "#00d4ff", letterSpacing: 2 }}>
          ACADEON
        </h2>

        <nav style={{ display: "flex", gap: 12, flexWrap: "wrap" }}>
          <Link href="/login" className="secondary-button">
            تسجيل الدخول
          </Link>
          <Link href="/register" className="primary-button">
            إنشاء حساب
          </Link>
        </nav>
      </header>

      <section style={{
        padding: "90px 7% 75px",
        textAlign: "center",
        maxWidth: 950,
        margin: "auto"
      }}>
        <div style={{
          color: "#00d4ff",
          border: "1px solid rgba(0,212,255,.3)",
          display: "inline-block",
          padding: "8px 18px",
          borderRadius: 30,
          marginBottom: 24
        }}>
          مستقبلك يبدأ من هنا
        </div>

        <h1 style={{
          fontSize: "clamp(36px, 7vw, 66px)",
          lineHeight: 1.25,
          marginBottom: 22
        }}>
          تعلّم بذكاء.
          <span style={{ color: "#00d4ff" }}> تقدّم بثقة.</span>
        </h1>

        <p style={{
          color: "#aab8ca",
          fontSize: 18,
          lineHeight: 1.9,
          maxWidth: 700,
          margin: "0 auto 32px"
        }}>
          ACADEON منصتك التعليمية الذكية التي تجمع أدوات
          الذكاء الاصطناعي والاختبارات والمراجعة في مكان واحد.
        </p>

        <Link
          href="/register"
          className="primary-button"
          style={{ display: "inline-block", padding: "15px 30px" }}
        >
          ابدأ رحلتك الآن ←
        </Link>

        <p style={{
          color: "#718198",
          marginTop: 22,
          fontSize: 13
        }}>
          Your Future. Your Knowledge.
        </p>
      </section>

      <section style={{ padding: "35px 6% 90px" }}>
        <div style={{ textAlign: "center", marginBottom: 38 }}>
          <h2 style={{ fontSize: 30, marginBottom: 12 }}>
            أدوات تساعدك على التفوق
          </h2>
          <p style={{ color: "#9aa9bd" }}>
            كل ما تحتاجه لتنظيم رحلتك التعليمية
          </p>
        </div>

        <div style={{
          display: "grid",
          gridTemplateColumns: "repeat(auto-fit, minmax(min(100%, 230px), 1fr))",
          gap: 18,
          maxWidth: 1100,
          margin: "auto"
        }}>
          {features.map((feature) => (
            <article key={feature.title} style={{
              padding: 25,
              borderRadius: 18,
              background: "#101a2b",
              border: "1px solid rgba(255,255,255,.09)"
            }}>
              <div style={{
                color: "#00d4ff",
                fontSize: 30,
                marginBottom: 16
              }}>
                {feature.icon}
              </div>

              <h3 style={{ marginBottom: 12 }}>
                {feature.title}
              </h3>

              <p style={{
                color: "#9aa9bd",
                lineHeight: 1.8,
                fontSize: 14
              }}>
                {feature.description}
              </p>
            </article>
          ))}
        </div>
      </section>

      <footer style={{
        textAlign: "center",
        padding: 25,
        color: "#718198",
        borderTop: "1px solid rgba(255,255,255,.08)"
      }}>
        © {new Date().getFullYear()} ACADEON — Your Future. Your Knowledge.
      </footer>
    </main>
  );
}
