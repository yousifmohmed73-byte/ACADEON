const features = [
  {
    icon: "🤖",
    title: "مساعد ذكي",
    description: "احصل على مساعدة ذكية لحل أسئلتك باستخدام أدوات الذكاء الاصطناعي."
  },
  {
    icon: "📚",
    title: "مكتبة تعليمية",
    description: "اكتشف محتوى تعليميًا منظمًا يساعدك على تطوير مستواك."
  },
  {
    icon: "🎯",
    title: "اختبارات وتدريب",
    description: "تدرب على الأسئلة والاختبارات وتابع تقدمك باستمرار."
  }
];

export default function HomePage() {
  return (
    <main>
      <header className="site-header">
        <a className="logo" href="/">
          ACADEON
        </a>

        <a className="header-link" href="/login">
          تسجيل الدخول
        </a>
      </header>

      <section className="hero">
        <div className="hero-content">
          <span className="eyebrow">مستقبلك يبدأ من هنا</span>

          <h1>
            تعلم بذكاء.
            <br />
            اصنع <span>مستقبلك.</span>
          </h1>

          <p>
            مرحبًا بك في ACADEON، منصتك التعليمية الذكية التي تجمع
            بين أدوات الذكاء الاصطناعي والتدريب والاختبارات في مكان واحد.
          </p>

          <div className="hero-actions">
            <a className="primary-button" href="/register">
              ابدأ رحلتك الآن
            </a>

            <a className="secondary-button" href="#features">
              اكتشف المنصة
            </a>
          </div>
        </div>
      </section>

      <section className="features" id="features">
        <div className="section-heading">
          <h2>اكتشف عالم ACADEON</h2>
          <p>أدوات تساعدك على التعلم والتدريب وتحقيق أهدافك.</p>
        </div>

        <div className="feature-grid">
          {features.map((feature) => (
            <article className="feature-card" key={feature.title}>
              <div className="feature-icon">{feature.icon}</div>
              <h3>{feature.title}</h3>
              <p>{feature.description}</p>
            </article>
          ))}
        </div>
      </section>

      <footer className="site-footer">
        ACADEON © {new Date().getFullYear()} — Your Future. Your Knowledge.
      </footer>
    </main>
  );
}
