
import Link from "next/link";
import AdminHomeLink from "@/components/AdminHomeLink";

const tools = [
  {
    number: "01",
    icon: "✦",
    title: "حل الأسئلة الذكي",
    description:
      "أرسل سؤالك نصًا أو صورة واحصل على مساعدة ذكية في الوصول إلى الحل.",
    color: "cyan",
  },
  {
    number: "02",
    icon: "◈",
    title: "AI Tutor",
    description:
      "مساعد تعليمي يساعدك على الفهم والتدريب خطوة بخطوة.",
    color: "pink",
  },
  {
    number: "03",
    icon: "▤",
    title: "التلخيص الذكي",
    description:
      "حوّل المحتوى الدراسي إلى ملخصات منظمة تسهّل عليك المراجعة.",
    color: "purple",
  },
  {
    number: "04",
    icon: "▣",
    title: "البطاقات التعليمية",
    description:
      "أنشئ بطاقات للمراجعة واسترجع المعلومات بطريقة تفاعلية.",
    color: "blue",
  },
  {
    number: "05",
    icon: "⌘",
    title: "الامتحانات التجريبية",
    description:
      "تدرّب على امتحانات متنوعة وتابع مستواك ونقاط قوتك.",
    color: "orange",
  },
  {
    number: "06",
    icon: "◎",
    title: "TOFAS",
    description:
      "مساعد ذكي مخصص لحل الأسئلة فقط، دون شرح أو دروس.",
    color: "green",
  },
];

const stages = [
  {
    title: "المرحلة الابتدائية",
    subtitle: "من الصف الأول إلى السادس",
    number: "01",
  },
  {
    title: "المرحلة الإعدادية",
    subtitle: "من الصف الأول إلى الثالث",
    number: "02",
  },
  {
    title: "المرحلة الثانوية",
    subtitle: "من الصف الأول إلى الثالث",
    number: "03",
  },
];

export default function HomePage() {
  return (
    <main className="landing" dir="rtl">
      <header className="landing-header">
        <Link href="/" className="landing-logo">
          <span className="logo-symbol">A</span>
          <span>
            ACADEON
            <small>Your Future. Your Knowledge.</small>
          </span>
        </Link>

        <nav className="landing-nav">
          <a href="#features">الأدوات</a>
          <a href="#stages">المراحل الدراسية</a>
          <a href="#about">عن المنصة</a>
        </nav>

        <div className="landing-header-actions">
          <AdminHomeLink />

          <Link href="/login" className="landing-login">
            تسجيل الدخول
          </Link>

          <Link href="/register" className="landing-register">
            إنشاء حساب
            <span>←</span>
          </Link>
        </div>
      </header>

      <section className="landing-hero">
        <div className="hero-glow hero-glow-one" />
        <div className="hero-glow hero-glow-two" />

        <div className="hero-content">
          <div className="hero-badge">
            <span className="live-dot" />
            مستقبل التعليم يبدأ هنا
          </div>

          <h1>
            تعلّم بذكاء،
            <br />
            <span>وتقدّم بلا حدود.</span>
          </h1>

          <p className="hero-description">
            اكتشف تجربة تعليمية مختلفة مع ACADEON.
            أدوات ذكية، ومراجعة منظمة، وامتحانات تدريبية
            تساعدك على تطوير مستواك في كل مرحلة دراسية.
          </p>

          <div className="hero-actions">
            <Link href="/register" className="hero-primary">
              ابدأ رحلتك الآن
              <span>←</span>
            </Link>

            <a href="#features" className="hero-secondary">
              اكتشف المنصة
              <span>↓</span>
            </a>
          </div>

          <div className="hero-note">
            <span>✦</span>
            منصة تعليمية مصممة لترافق رحلتك الدراسية
          </div>
        </div>

        <div className="hero-visual" aria-hidden="true">
          <div className="visual-orbit orbit-one" />
          <div className="visual-orbit orbit-two" />

          <div className="visual-main-card">
            <div className="visual-card-top">
              <span className="visual-mini-logo">A</span>
              <span className="visual-status">
                <i />
                ACADEON
              </span>
            </div>

            <div className="visual-star">✦</div>

            <div className="visual-card-title">
              Your Future.
              <br />
              <span>Your Knowledge.</span>
            </div>

            <div className="visual-card-line" />

            <div className="visual-card-bottom">
              <span>LEARN</span>
              <span>•</span>
              <span>GROW</span>
              <span>•</span>
              <span>ACHIEVE</span>
            </div>
          </div>

          <div className="floating-card floating-card-top">
            <span className="floating-icon">✧</span>
            <div>
              <strong>AI POWERED</strong>
              <small>تعلم بطرق أذكى</small>
            </div>
          </div>

          <div className="floating-card floating-card-bottom">
            <span className="floating-icon pink-icon">◈</span>
            <div>
              <strong>YOUR JOURNEY</strong>
              <small>خطوتك القادمة تبدأ الآن</small>
            </div>
          </div>
        </div>

        <div className="hero-bottom-label">
          <span>01</span>
          <span className="hero-bottom-line" />
          <span>اكتشف إمكانياتك</span>
        </div>
      </section>

      <section className="landing-features" id="features">
        <div className="section-intro">
          <span className="section-kicker">ACADEON EXPERIENCE</span>
          <h2>
            كل أدواتك التعليمية
            <br />
            <span>في مكان واحد.</span>
          </h2>
          <p>
            مجموعة من الأدوات المصممة لتسهيل المذاكرة
            وتنظيم المراجعة ومساعدتك على التقدم.
          </p>
        </div>

        <div className="landing-tools-grid">
          {tools.map((tool) => (
            <article
              className={`landing-tool-card ${tool.color}`}
              key={tool.number}
            >
              <div className="tool-card-top">
                <span className="tool-number">{tool.number}</span>
                <span className="tool-icon">{tool.icon}</span>
              </div>

              <h3>{tool.title}</h3>
              <p>{tool.description}</p>

              <div className="tool-card-decoration">
                ACADEON
              </div>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-stages" id="stages">
        <div className="section-intro">
          <span className="section-kicker">YOUR ACADEMIC JOURNEY</span>
          <h2>
            رحلتك الدراسية،
            <br />
            <span>نرافقك في كل مرحلة.</span>
          </h2>
          <p>
            اختر مرحلتك الدراسية وابدأ رحلتك التعليمية
            مع الأدوات المناسبة لمستواك.
          </p>
        </div>

        <div className="landing-stages-grid">
          {stages.map((stage) => (
            <article className="stage-card" key={stage.number}>
              <span className="stage-number">{stage.number}</span>
              <div className="stage-decoration">✧</div>
              <h3>{stage.title}</h3>
              <p>{stage.subtitle}</p>
              <span className="stage-arrow">←</span>
            </article>
          ))}
        </div>
      </section>

      <section className="landing-about" id="about">
        <div className="about-decoration">A</div>

        <div className="about-content">
          <span className="section-kicker">WHY ACADEON?</span>
          <h2>
            المعرفة هي البداية،
            <br />
            <span>ومستقبلك هو الهدف.</span>
          </h2>

          <p>
            نؤمن أن كل طالب لديه القدرة على تحقيق الأفضل.
            لذلك نبني تجربة تجمع التكنولوجيا والتنظيم
            والأدوات التعليمية في مساحة واحدة تساعدك
            على التركيز والتطور.
          </p>

          <Link href="/register" className="hero-primary">
            انضم إلى ACADEON
            <span>←</span>
          </Link>
        </div>
      </section>

      <section className="landing-final-cta">
        <span className="section-kicker">THE NEXT STEP IS YOURS</span>
        <h2>
          مستقبلك يستحق
          <br />
          <span>بداية مختلفة.</span>
        </h2>
        <p>ابدأ رحلتك التعليمية مع ACADEON اليوم.</p>

        <Link href="/register" className="hero-primary">
          إنشاء حساب جديد
          <span>←</span>
        </Link>
      </section>

      <footer className="landing-footer">
        <Link href="/" className="landing-logo footer-logo">
          <span className="logo-symbol">A</span>
          <span>
            ACADEON
            <small>Your Future. Your Knowledge.</small>
          </span>
        </Link>

        <p>منصة تعليمية لطموح بلا حدود.</p>

        <div className="footer-links">
          <Link href="/login">تسجيل الدخول</Link>
          <Link href="/register">إنشاء حساب</Link>
        </div>

        <div className="footer-copy">
          © {new Date().getFullYear()} ACADEON. All rights reserved.
        </div>
      </footer>
    </main>
  );
}
