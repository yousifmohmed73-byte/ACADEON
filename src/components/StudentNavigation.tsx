"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/dashboard", label: "الرئيسية" },
  { href: "/dashboard/tools", label: "الأدوات" },
  { href: "/dashboard/ai-tutor", label: "AI Tutor ✦" },
  { href: "/dashboard/library", label: "المكتبة التعليمية" },
  { href: "/dashboard/exams", label: "الامتحانات" },
  { href: "/dashboard/exams/history", label: "سجل الامتحانات" },
  { href: "/dashboard/history", label: "سجل النتائج" },
  { href: "/dashboard/subscriptions", label: "الاشتراكات" },
  { href: "/dashboard/activation", label: "تفعيل الأكواد ✦" },
  { href: "/dashboard/profile", label: "ملفي الشخصي" },
  { href: "/dashboard/notifications", label: "الإشعارات" },
];

export default function StudentNavigation() {
  const pathname = usePathname();

  return (
    <nav style={styles.nav}>
      {links.map((link) => {
        const active =
          pathname === link.href ||
          (link.href !== "/dashboard" &&
            pathname.startsWith(`${link.href}/`));

        return (
          <Link
            key={link.href}
            href={link.href}
            style={{
              ...styles.link,
              background: active ? "#00D4FF" : "#172438",
              color: active ? "#090E1A" : "#E7EDF5",
              borderColor: active ? "#00D4FF" : "#26364D",
            }}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}

const styles: Record<string, React.CSSProperties> = {
  nav: {
    display: "flex",
    flexWrap: "wrap",
    gap: 10,
    margin: "20px 0",
  },
  link: {
    padding: "11px 15px",
    borderRadius: 10,
    textDecoration: "none",
    fontWeight: 700,
    border: "1px solid #26364D",
    fontSize: 13,
  },
};
