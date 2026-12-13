"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";

const links = [
  { href: "/dashboard", label: "الرئيسية" },
  { href: "/dashboard/tools", label: "الأدوات" },
  { href: "/dashboard/history", label: "سجل النتائج" },
];

export default function StudentNavigation() {
  const pathname = usePathname();

  return (
    <nav
      style={{
        display: "flex",
        flexWrap: "wrap",
        gap: 10,
        margin: "20px 0",
      }}
    >
      {links.map((link) => {
        const active = pathname === link.href;

        return (
          <Link
            key={link.href}
            href={link.href}
            style={{
              padding: "11px 16px",
              borderRadius: 10,
              textDecoration: "none",
              background: active ? "#00D4FF" : "#172438",
              color: active ? "#090E1A" : "#E7EDF5",
              fontWeight: 700,
              border: "1px solid #26364D",
            }}
          >
            {link.label}
          </Link>
        );
      })}
    </nav>
  );
}
