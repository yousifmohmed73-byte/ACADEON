
"use client";

import Link from "next/link";

export default function AdminHomeLink() {
  return (
    <Link href="/login" className="landing-login">
      لوحة التحكم
    </Link>
  );
}
