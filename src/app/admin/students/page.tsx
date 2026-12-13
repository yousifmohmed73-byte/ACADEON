"use client";

import { useCallback, useEffect, useState } from "react";
import { useRouter } from "next/navigation";
import { onAuthStateChanged } from "firebase/auth";
import { auth } from "@/lib/firebase";

const OWNER_UID = "gxqipptAHOPYKO99vbwfY2Zzfo02";

const GRADES = [
  { value: "primary-1", label: "الصف الأول الابتدائي" },
  { value: "primary-2", label: "الصف الثاني الابتدائي" },
  { value: "primary-3", label: "الصف الثالث الابتدائي" },
  { value: "primary-4", label: "الصف الرابع الابتدائي" },
  { value: "primary-5", label: "الصف الخامس الابتدائي" },
  { value: "primary-6", label: "الصف السادس الابتدائي" },
  { value: "preparatory-1", label: "الصف الأول الإعدادي" },
  { value: "preparatory-2", label: "الصف الثاني الإعدادي" },
  { value: "preparatory-3", label: "الصف الثالث الإعدادي" },
  { value: "secondary-1", label: "الصف الأول الثانوي" },
  { value: "secondary-2", label: "الصف الثاني الثانوي" },
  { value: "secondary-3", label: "الصف الثالث الثانوي" },
];

const STATUSES = [
  { value: "pending", label: "قيد المراجعة" },
  { value: "active", label: "نشط" },
  { value: "suspended", label: "معلّق" },
];

type Student = {
  uid: string;
  name: string;
  email: string;
  grade: string;
  role: string;
  status: string;
  createdAt: string | null;
  updatedAt: string | null;
};

function gradeLabel(value: string) {
  return GRADES.find((item) => item.value === value)?.label || "غير محدد";
}

function statusLabel(value: string) {
  return STATUSES.find((item) => item.value === value)?.label || value;
}

export default function AdminStudentsPage() {
  const router = useRouter();

  const [students, setStudents] = useState<Student[]>([]);
  const [loading, setLoading] = useState(true);
  const [authorized, setAuthorized] = useState(false);
  const [refreshing, setRefreshing] = useState(false);
  const [savingUid, setSavingUid] = useState<string | null>(null);
  const [revokingUid, setRevokingUid] = useState<string | null>(null);
  const [message, setMessage] = useState("");
  const [error, setError] = useState("");
  const [search, setSearch] = useState("");
  const [filter, setFilter] = useState("all");
  const [selected, setSelected] = useState<Student | null>(null);
  const [editName, setEditName] = useState("");
  const [editGrade, setEditGrade] = useState("");
  const [editStatus, setEditStatus] = useState("");

  const getToken = useCallback(async () => {
    const user = auth.currentUser;

    if (!user || user.uid !== OWNER_UID) {
      throw new Error("OWNER_REQUIRED");
    }

    await user.reload();

    const refreshedUser = auth.currentUser;

    if (
      !refreshedUser ||
      refreshedUser.uid !== OWNER_UID ||
      !refreshedUser.emailVerified
    ) {
      throw new Error("OWNER_REQUIRED");
    }

    return refreshedUser.getIdToken(true);
  }, []);

  const loadStudents = useCallback(async () => {
    const token = await getToken();

    const response = await fetch("/api/admin/students", {
      method: "GET",
      headers: {
        Authorization: `Bearer ${token}`,
      },
      cache: "no-store",
    });

    const result = await response.json();

    if (!response.ok || result.success !== true) {
      throw new Error(result.error || "تعذر تحميل الطلاب.");
    }

    setStudents(
      Array.isArray(result.students) ? result.students : []
    );

    if (result.hasMore) {
      setMessage(
        "يتم عرض أول 200 طالب حاليًا. سنضيف تحميل باقي النتائج في مرحلة التوسعة."
      );
    }
  }, [getToken]);

  useEffect(() => {
    let alive = true;

    const unsubscribe = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        router.replace("/login");
        return;
      }

      try {
        await user.reload();

        const current = auth.currentUser;

        if (
          !current ||
          current.uid !== OWNER_UID ||
          !current.emailVerified
        ) {
          router.replace("/dashboard");
          return;
        }

        if (!alive) return;

        setAuthorized(true);
        await loadStudents();
      } catch (err) {
        if (alive) {
          setError(
            err instanceof Error && err.message === "OWNER_REQUIRED"
              ? "غير مصرح لك بفتح هذه الصفحة."
              : "تعذر تحميل بيانات الطلاب. حاول مرة أخرى."
          );
        }
      } finally {
        if (alive) setLoading(false);
      }
    });

    return () => {
      alive = false;
      unsubscribe();
    };
  }, [router, loadStudents]);

  async function refresh() {
    if (refreshing) return;

    setRefreshing(true);
    setError("");
    setMessage("");

    try {
      await loadStudents();
      setMessage("تم تحديث قائمة الطلاب.");
    } catch {
      setError("تعذر تحديث القائمة.");
    } finally {
      setRefreshing(false);
    }
  }

  function openEditor(student: Student) {
    setSelected(student);
    setEditName(student.name);
    setEditGrade(student.grade);
    setEditStatus(student.status);
    setError("");
    setMessage("");
  }

  async function saveStudent() {
    if (!selected || savingUid) return;

    setSavingUid(selected.uid);
    setError("");
    setMessage("");

    try {
      const token = await getToken();

      const nameChanged = editName.trim() !== selected.name;
      const gradeChanged = editGrade !== selected.grade;
      const statusChanged = editStatus !== selected.status;

      // أولًا: تحديث الاسم والصف فقط.
      if (nameChanged || gradeChanged) {
        const response = await fetch("/api/admin/students", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            uid: selected.uid,
            ...(nameChanged ? { name: editName.trim() } : {}),
            ...(gradeChanged ? { grade: editGrade } : {}),
          }),
        });

        const result = await response.json();

        if (!response.ok || result.success !== true) {
          throw new Error(result.error || "تعذر تحديث بيانات الطالب.");
        }
      }

      // ثانيًا: تحديث الحالة عبر المسار المتخصص.
      if (statusChanged) {
        const response = await fetch("/api/admin/students/status", {
          method: "PATCH",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            uid: selected.uid,
            status: editStatus,
          }),
        });

        const result = await response.json();

        if (!response.ok || result.success !== true) {
          throw new Error(
            result.error ||
              "تم تحديث بعض البيانات، لكن تعذر تغيير حالة الحساب."
          );
        }
      }

      await loadStudents();

      setSelected(null);
      setMessage("تم حفظ تعديلات الطالب بنجاح.");
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء الحفظ."
      );

      // نعيد تحميل البيانات حتى تظهر الحالة الفعلية بعد أي تحديث جزئي.
      try {
        await loadStudents();
      } catch {
        // نحتفظ برسالة الخطأ الأصلية.
      }
    } finally {
      setSavingUid(null);
    }
  }

  async function revokeStudentSessions(student: Student) {
    if (revokingUid || savingUid) return;

    const confirmed = window.confirm(
      `هل تريد إنهاء جلسات الطالب ${student.name} من جميع الأجهزة؟ سيحتاج إلى تسجيل الدخول مرة أخرى.`
    );

    if (!confirmed) return;

    setRevokingUid(student.uid);
    setError("");
    setMessage("");

    try {
      const token = await getToken();

      const response = await fetch(
        "/api/admin/students/revoke-sessions",
        {
          method: "POST",
          headers: {
            "Content-Type": "application/json",
            Authorization: `Bearer ${token}`,
          },
          body: JSON.stringify({
            uid: student.uid,
          }),
        }
      );

      const result = await response.json();

      if (!response.ok || result.success !== true) {
        throw new Error(
          result.error || "تعذر إنهاء جلسات الطالب."
        );
      }

      setMessage(
        "تم إبطال رموز تحديث الجلسات. قد يستغرق انتهاء صلاحية الرموز الحالية وقتًا قصيرًا."
      );
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : "حدث خطأ أثناء إنهاء الجلسات."
      );
    } finally {
      setRevokingUid(null);
    }
  }

  const filteredStudents = students.filter((student) => {
    const term = search.trim().toLowerCase();

    const matchesSearch =
      !term ||
      student.name.toLowerCase().includes(term) ||
      student.email.toLowerCase().includes(term) ||
      student.uid.toLowerCase().includes(term);

    const matchesStatus =
      filter === "all" || student.status === filter;

    return matchesSearch && matchesStatus;
  });

  const activeCount = students.filter(
    (student) => student.status === "active"
  ).length;

  const pendingCount = students.filter(
    (student) => student.status === "pending"
  ).length;

  const suspendedCount = students.filter(
    (student) => student.status === "suspended"
  ).length;

  if (loading) {
    return (
      <main style={styles.center}>
        <p>جاري تحميل إدارة الطلاب...</p>
      </main>
    );
  }

  if (!authorized) {
    return (
      <main style={styles.center}>
        <section style={styles.panel}>
          <h2>تعذر فتح الصفحة</h2>
          <p>{error || "هذه الصفحة مخصصة للمالك فقط."}</p>
          <button
            onClick={() => router.replace("/dashboard")}
            style={styles.button}
          >
            العودة
          </button>
        </section>
      </main>
    );
  }

  return (
    <main style={styles.page}>
      <header style={styles.header}>
        <div>
          <div style={styles.brand}>ACADEON CONTROL</div>
          <h1 style={styles.heading}>إدارة الطلاب</h1>
          <p style={styles.muted}>
            مراجعة الحسابات وتعديل بيانات الطلاب والتحكم في حالتهم وجلساتهم.
          </p>
        </div>

        <button
          style={styles.secondaryButton}
          onClick={() => router.push("/admin")}
        >
          العودة للوحة المالك
        </button>
      </header>

      <section style={styles.stats}>
        <div style={styles.stat}>
          <span>إجمالي الطلاب</span>
          <strong>{students.length}</strong>
        </div>

        <div style={styles.stat}>
          <span>نشط</span>
          <strong style={{ color: "#62E6B4" }}>{activeCount}</strong>
        </div>

        <div style={styles.stat}>
          <span>قيد المراجعة</span>
          <strong style={{ color: "#FFD477" }}>{pendingCount}</strong>
        </div>

        <div style={styles.stat}>
          <span>معلّق</span>
          <strong style={{ color: "#FF9CB9" }}>{suspendedCount}</strong>
        </div>
      </section>

      {message && <div style={styles.success}>{message}</div>}
      {error && <div style={styles.error}>{error}</div>}

      <section style={styles.panel}>
        <div style={styles.toolbar}>
          <input
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder="ابحث بالاسم أو البريد أو UID..."
            style={styles.search}
          />

          <select
            value={filter}
            onChange={(event) => setFilter(event.target.value)}
            style={styles.select}
          >
            <option value="all">كل الحالات</option>
            <option value="pending">قيد المراجعة</option>
            <option value="active">نشط</option>
            <option value="suspended">معلّق</option>
          </select>

          <button
            onClick={refresh}
            disabled={refreshing}
            style={styles.button}
          >
            {refreshing ? "جاري التحديث..." : "تحديث القائمة"}
          </button>
        </div>

        <div style={styles.listHeader}>
          <h2>قائمة الطلاب</h2>
          <span>{filteredStudents.length} نتيجة</span>
        </div>

        {filteredStudents.length === 0 ? (
          <div style={styles.empty}>
            لا توجد حسابات تطابق البحث الحالي.
          </div>
        ) : (
          <div style={styles.list}>
            {filteredStudents.map((student) => (
              <article key={student.uid} style={styles.student}>
                <div style={styles.studentInfo}>
                  <div style={styles.avatar}>
                    {(student.name || "ط").charAt(0)}
                  </div>

                  <div style={{ minWidth: 0, flex: 1 }}>
                    <h3 style={styles.studentName}>
                      {student.name || "بدون اسم"}
                    </h3>

                    <p style={styles.email}>{student.email}</p>

                    <p style={styles.detail}>
                      {gradeLabel(student.grade)}
                    </p>
                  </div>
                </div>

                <div style={styles.studentActions}>
                  <span
                    style={{
                      ...styles.status,
                      ...(student.status === "active"
                        ? styles.active
                        : student.status === "suspended"
                          ? styles.suspended
                          : styles.pending),
                    }}
                  >
                    {statusLabel(student.status)}
                  </span>

                  <button
                    style={styles.editButton}
                    onClick={() => openEditor(student)}
                  >
                    إدارة الطالب
                  </button>
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {selected && (
        <div style={styles.overlay}>
          <section style={styles.modal}>
            <div style={styles.modalHeader}>
              <h2>إدارة حساب الطالب</h2>

              <button
                style={styles.closeButton}
                onClick={() => setSelected(null)}
                disabled={Boolean(savingUid || revokingUid)}
              >
                ×
              </button>
            </div>

            <label style={styles.label}>اسم الطالب</label>

            <input
              value={editName}
              onChange={(event) => setEditName(event.target.value)}
              style={styles.field}
              maxLength={100}
            />

            <label style={styles.label}>المرحلة والصف</label>

            <select
              value={editGrade}
              onChange={(event) => setEditGrade(event.target.value)}
              style={styles.field}
            >
              <option value="">اختر الصف</option>

              {GRADES.map((grade) => (
                <option key={grade.value} value={grade.value}>
                  {grade.label}
                </option>
              ))}
            </select>

            <label style={styles.label}>حالة الحساب</label>

            <select
              value={editStatus}
              onChange={(event) => setEditStatus(event.target.value)}
              style={styles.field}
            >
              {STATUSES.map((status) => (
                <option key={status.value} value={status.value}>
                  {status.label}
                </option>
              ))}
            </select>

            <p style={styles.muted}>
              البريد الإلكتروني ومعرّف الحساب لا يمكن تعديلهما من هذه الصفحة.
            </p>

            <div style={styles.modalActions}>
              <button
                style={styles.secondaryButton}
                onClick={() => setSelected(null)}
                disabled={Boolean(savingUid || revokingUid)}
              >
                إلغاء
              </button>

              <button
                style={styles.saveButton}
                onClick={saveStudent}
                disabled={Boolean(savingUid || revokingUid)}
              >
                {savingUid ? "جاري الحفظ..." : "حفظ التعديلات"}
              </button>
            </div>

            <div style={styles.securitySection}>
              <h3 style={styles.securityTitle}>أمان الحساب</h3>

              <p style={styles.muted}>
                يمكنك إنهاء جلسات الطالب لإجباره على تسجيل الدخول مرة أخرى.
              </p>

              <button
                style={styles.revokeButton}
                onClick={() => revokeStudentSessions(selected)}
                disabled={Boolean(savingUid || revokingUid)}
              >
                {revokingUid === selected.uid
                  ? "جاري إنهاء الجلسات..."
                  : "إنهاء جلسات جميع الأجهزة"}
              </button>
            </div>
          </section>
        </div>
      )}

      <footer style={styles.footer}>
        ACADEON · Your Future. Your Knowledge.
      </footer>
    </main>
  );
}

const styles: Record<string, React.CSSProperties> = {
  page: {
    minHeight: "100vh",
    background: "#090E1A",
    color: "#E7EDF5",
    padding: "22px 15px 40px",
    maxWidth: "1050px",
    margin: "auto",
    direction: "rtl",
    fontFamily: "Arial, sans-serif",
  },
  center: {
    minHeight: "100vh",
    display: "grid",
    placeItems: "center",
    background: "#090E1A",
    color: "#E7EDF5",
    padding: 20,
    direction: "rtl",
  },
  header: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 15,
    borderBottom: "1px solid #26364D",
    paddingBottom: 20,
    marginBottom: 22,
  },
  brand: {
    color: "#00D4FF",
    fontSize: 13,
    fontWeight: 800,
    letterSpacing: 2,
  },
  heading: {
    fontSize: 27,
    margin: "10px 0 5px",
  },
  muted: {
    color: "#AAB6C8",
    fontSize: 13,
    lineHeight: 1.8,
  },
  stats: {
    display: "grid",
    gridTemplateColumns: "repeat(auto-fit, minmax(135px, 1fr))",
    gap: 12,
    marginBottom: 20,
  },
  stat: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 14,
    padding: 17,
    display: "grid",
    gap: 10,
    color: "#AAB6C8",
    fontSize: 13,
  },
  panel: {
    background: "#111B2B",
    border: "1px solid #26364D",
    borderRadius: 16,
    padding: 17,
  },
  toolbar: {
    display: "flex",
    flexWrap: "wrap",
    gap: 10,
    marginBottom: 24,
  },
  search: {
    flex: "1 1 230px",
    minWidth: 0,
    background: "#090E1A",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: 13,
    outline: "none",
  },
  select: {
    flex: "1 1 150px",
    minWidth: 0,
    background: "#090E1A",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: 12,
  },
  button: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: "12px 15px",
    cursor: "pointer",
  },
  secondaryButton: {
    background: "#26364D",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: "12px 15px",
    cursor: "pointer",
  },
  listHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    gap: 10,
    borderBottom: "1px solid #26364D",
    paddingBottom: 12,
    marginBottom: 12,
  },
  list: {
    display: "grid",
    gap: 12,
  },
  student: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 15,
    background: "#0D1726",
    border: "1px solid #26364D",
    borderRadius: 13,
    padding: 14,
  },
  studentInfo: {
    display: "flex",
    alignItems: "center",
    gap: 12,
    minWidth: 0,
    flex: "1 1 230px",
  },
  avatar: {
    width: 43,
    height: 43,
    flexShrink: 0,
    borderRadius: 13,
    background: "#17364A",
    color: "#00D4FF",
    display: "grid",
    placeItems: "center",
    fontSize: 19,
    fontWeight: 800,
  },
  studentName: {
    fontSize: 15,
    margin: "0 0 5px",
  },
  email: {
    color: "#AAB6C8",
    fontSize: 12,
    overflowWrap: "anywhere",
    margin: "0 0 5px",
  },
  detail: {
    color: "#7F91A8",
    fontSize: 11,
    margin: 0,
  },
  studentActions: {
    display: "flex",
    alignItems: "center",
    flexWrap: "wrap",
    gap: 9,
  },
  status: {
    borderRadius: 30,
    padding: "6px 10px",
    fontSize: 11,
    fontWeight: 700,
  },
  active: {
    color: "#62E6B4",
    background: "#123A32",
  },
  pending: {
    color: "#FFD477",
    background: "#40351D",
  },
  suspended: {
    color: "#FF9CB9",
    background: "#482535",
  },
  editButton: {
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: 9,
    padding: "10px 13px",
    fontWeight: 800,
    cursor: "pointer",
  },
  empty: {
    padding: 25,
    textAlign: "center",
    color: "#AAB6C8",
  },
  success: {
    background: "#123A32",
    color: "#62E6B4",
    border: "1px solid #276A59",
    padding: 12,
    borderRadius: 10,
    marginBottom: 15,
    fontSize: 13,
  },
  error: {
    background: "#482535",
    color: "#FF9CB9",
    border: "1px solid #87435C",
    padding: 12,
    borderRadius: 10,
    marginBottom: 15,
    fontSize: 13,
  },
  overlay: {
    position: "fixed",
    inset: 0,
    zIndex: 50,
    background: "rgba(0,0,0,.75)",
    display: "grid",
    placeItems: "center",
    padding: 15,
  },
  modal: {
    width: "100%",
    maxWidth: 460,
    maxHeight: "90vh",
    overflowY: "auto",
    background: "#111B2B",
    border: "1px solid #40516A",
    borderRadius: 17,
    padding: 20,
  },
  modalHeader: {
    display: "flex",
    justifyContent: "space-between",
    alignItems: "center",
    marginBottom: 20,
  },
  closeButton: {
    background: "transparent",
    color: "#E7EDF5",
    border: 0,
    fontSize: 28,
    cursor: "pointer",
  },
  label: {
    display: "block",
    color: "#AAB6C8",
    fontSize: 13,
    margin: "15px 0 7px",
  },
  field: {
    width: "100%",
    boxSizing: "border-box",
    background: "#090E1A",
    color: "#E7EDF5",
    border: "1px solid #40516A",
    borderRadius: 10,
    padding: 13,
  },
  modalActions: {
    display: "flex",
    gap: 10,
    marginTop: 20,
  },
  saveButton: {
    flex: 1,
    background: "#00D4FF",
    color: "#090E1A",
    border: 0,
    borderRadius: 10,
    padding: 13,
    fontWeight: 800,
    cursor: "pointer",
  },
  securitySection: {
    borderTop: "1px solid #26364D",
    marginTop: 24,
    paddingTop: 18,
  },
  securityTitle: {
    color: "#FF9CB9",
    fontSize: 16,
  },
  revokeButton: {
    width: "100%",
    background: "#482535",
    color: "#FFB2C8",
    border: "1px solid #87435C",
    borderRadius: 10,
    padding: 13,
    fontWeight: 700,
    cursor: "pointer",
    marginTop: 8,
  },
  footer: {
    textAlign: "center",
    color: "#65758C",
    fontSize: 11,
    marginTop: 30,
  },
};
