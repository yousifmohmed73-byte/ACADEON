
"use client";

import { useEffect, useState } from "react";
import Link from "next/link";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

const OWNER_UID = "ytqgQ1dJ5zOcuE35AcDGM23F7uq2";

export default function AdminHomeLink() {
  const [isOwner, setIsOwner] = useState(false);

  useEffect(() => {
    let alive = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        if (alive) setIsOwner(false);
        return;
      }

      try {
        await user.reload();

        if (alive) {
          setIsOwner(auth.currentUser?.uid === OWNER_UID);
        }
      } catch {
        if (alive) setIsOwner(false);
      }
    });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, []);

  if (!isOwner) return null;

  return (
    <Link href="/admin" className="landing-login">
      لوحة التحكم
    </Link>
  );
}
