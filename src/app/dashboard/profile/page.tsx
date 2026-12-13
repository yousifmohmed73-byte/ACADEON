
"use client";

import { useEffect, useState } from "react";
import { doc, getDoc } from "firebase/firestore";
import { onAuthStateChanged } from "firebase/auth";
import StudentGate from "@/components/StudentGate";
import StudentNavigation from "@/components/StudentNavigation";
import ProfileNameEditor from "@/components/ProfileNameEditor";
import { auth, db } from "@/lib/firebase";

type Profile = {
  name?: string;
  email?: string;
  grade?: string;
  status?: string;
};

export default function ProfilePage() {
  const [profile, setProfile] = useState<Profile | null>(null);
  const [loading, setLoading] = useState(true);

  useEffect(() => {
    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setLoading(false);
        return;
      }

      try {
        const snapshot = await getDoc(doc(db, "users", user.uid));

        if (snapshot.exists()) {
          setProfile(snapshot.data() as Profile);
        } else {
          setProfile(null);
        }
      } catch {
        setProfile(null);
      } finally {
        setLoading(false);
      }
    });

    return () => unsubscribe();
  }, []);

  return (
    <StudentGate>
      <main style={styles.page}>
        <h1 style={styles.title}>ملفي الشخصي</h1>
        <p style={styles.muted}>بيانات حسابك في ACADEON.</p>

        <StudentNavigation />

        {loading ? (
          <p>جاري تحميل بياناتك...</p>
        ) : (
          <>
            <section style={styles.card}>
              <div style={styles.avatar}>👤</div>
              <h2>{profile?.name || "طالب ACADEON"}</h2>

              <div style={styles.row}>
                <span>الاسم</span>
                <strong>{profile?.name || "غير متوفر"}</strong>
              </div>

              <div style={styles.row}>
                <span>البريد الإلكتروني</span>
                <strong style={styles.email}>
                  {profile?.email || "غير متوفر"}
                </strong>
              </div>

              <div style={styles.row}>
                <span>الصف الدراسي</span>
                <strong>{profile?.grade || "غير محدد"}</strong>
              </div>

              <div style={styles.row}>
                <span>حالة الحساب</span>
                <strong>
                  {profile?.status === "active"
                    ? "نشط"
                    : profile?.status === "suspended"
                    ? "موقوف"
                    : "قيد المراجعة"}
                </strong>
              </div>
            </section>

            {profile && (
              <ProfileNameEditor
                initialName={profile.name || ""}
                onSaved={(name) =>
                  setProfile((current) =>
                    current ? { ...current, name } : current
                  )
                }
              />
            )}
          </>
        )}
      </main>
    </StudentGate>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    maxWidth: 900,
    margin: "auto",
    padding: "25px 16px",
    background: "#090E1A",
    color: "#E7EDF5",
    fontFamily: "Arial, sans-serif",
  },
  title: { color: "#00D4FF", fontSize: 27 },
  muted: { color: "#AAB6C8", lineHeight: 1.8 },
  card: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 16,
    padding: 22,
    marginTop: 20,
  },
  avatar: { fontSize: 42 },
  row: {
    display: "flex",
    justifyContent: "space-between",
    flexWrap: "wrap",
    gap: 12,
    padding: "15px 0",
    borderBottom: "1px solid #26364D",
  },
  email: { overflowWrap: "anywhere" },
};
