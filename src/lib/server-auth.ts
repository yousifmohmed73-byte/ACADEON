import type { NextRequest } from "next/server";
import type { DecodedIdToken } from "firebase-admin/auth";

import { getAdminAuth, getAdminDb } from "@/lib/firebase-admin";

export const OWNER_UID = "ytqgQ1dJ5zOcuE35AcDGM23F7uq2";

const VALID_GRADES = [
  "primary-1",
  "primary-2",
  "primary-3",
  "primary-4",
  "primary-5",
  "primary-6",
  "preparatory-1",
  "preparatory-2",
  "preparatory-3",
  "secondary-1",
  "secondary-2",
  "secondary-3",
] as const;

export type StudentGrade = (typeof VALID_GRADES)[number];

export type AuthenticatedStudent = {
  uid: string;
  token: DecodedIdToken;
  profile: {
    name: string;
    email: string;
    grade: StudentGrade;
    role: "student";
    status: "active";
  };
};

export type AuthenticatedOwner = {
  uid: string;
  token: DecodedIdToken;
};

export type AuthResult<T> =
  | { success: true; data: T }
  | {
      success: false;
      status: 401 | 403 | 503;
      error: string;
    };

function getBearerToken(request: NextRequest): string | null {
  const header = request.headers.get("authorization") || "";

  if (!header.startsWith("Bearer ")) {
    return null;
  }

  const token = header.slice(7).trim();

  return token.length > 0 ? token : null;
}

function isFirebaseConfigurationError(error: unknown): boolean {
  const message = error instanceof Error ? error.message : "";

  return (
    message.includes("FIREBASE_SERVICE_ACCOUNT_JSON") ||
    message.includes("FIREBASE_PROJECT_MISMATCH")
  );
}

function isValidGrade(value: unknown): value is StudentGrade {
  return (
    typeof value === "string" &&
    VALID_GRADES.includes(value as StudentGrade)
  );
}

export async function authenticateStudent(
  request: NextRequest
): Promise<AuthResult<AuthenticatedStudent>> {
  const token = getBearerToken(request);

  if (!token) {
    return {
      success: false,
      status: 401,
      error: "يرجى تسجيل الدخول أولًا.",
    };
  }

  let decoded: DecodedIdToken;

  try {
    decoded = await getAdminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (isFirebaseConfigurationError(error)) {
      return {
        success: false,
        status: 503,
        error: "إعدادات التحقق من الحساب غير مكتملة على الخادم.",
      };
    }

    return {
      success: false,
      status: 401,
      error: "جلسة الدخول غير صالحة. سجل الدخول مرة أخرى.",
    };
  }

  if (decoded.email_verified !== true) {
    return {
      success: false,
      status: 403,
      error: "يجب تأكيد بريدك الإلكتروني أولًا.",
    };
  }

  if (decoded.uid === OWNER_UID) {
    return {
      success: false,
      status: 403,
      error: "هذه الخدمة مخصصة لحسابات الطلاب.",
    };
  }

  let data: Record<string, unknown>;

  try {
    const snapshot = await getAdminDb()
      .collection("users")
      .doc(decoded.uid)
      .get();

    if (!snapshot.exists) {
      return {
        success: false,
        status: 403,
        error: "لم يتم العثور على ملف الطالب.",
      };
    }

    data = (snapshot.data() || {}) as Record<string, unknown>;
  } catch (error) {
    if (isFirebaseConfigurationError(error)) {
      return {
        success: false,
        status: 503,
        error: "إعدادات قاعدة البيانات غير مكتملة على الخادم.",
      };
    }

    return {
      success: false,
      status: 503,
      error: "تعذر الاتصال بقاعدة البيانات للتحقق من حسابك.",
    };
  }

  if (data.role !== "student") {
    return {
      success: false,
      status: 403,
      error: "هذا الحساب ليس حساب طالب.",
    };
  }

  if (data.status === "suspended") {
    return {
      success: false,
      status: 403,
      error: "حسابك موقوف حاليًا.",
    };
  }

  if (data.status !== "active" && data.status !== "pending") {
    return {
      success: false,
      status: 403,
      error: "حالة حسابك غير صالحة. تواصل مع الدعم.",
    };
  }

  if (!isValidGrade(data.grade)) {
    return {
      success: false,
      status: 403,
      error: "بيانات المرحلة الدراسية غير صحيحة. تواصل مع الدعم.",
    };
  }

  return {
    success: true,
    data: {
      uid: decoded.uid,
      token: decoded,
      profile: {
        name: typeof data.name === "string" ? data.name : "",
        email: typeof data.email === "string" ? data.email : "",
        grade: data.grade,
        role: "student",
        status: "active",
      },
    },
  };
}

export async function authenticateOwner(
  request: NextRequest
): Promise<AuthResult<AuthenticatedOwner>> {
  const token = getBearerToken(request);

  if (!token) {
    return {
      success: false,
      status: 401,
      error: "يرجى تسجيل الدخول أولًا.",
    };
  }

  let decoded: DecodedIdToken;

  try {
    decoded = await getAdminAuth().verifyIdToken(token, true);
  } catch (error) {
    if (isFirebaseConfigurationError(error)) {
      return {
        success: false,
        status: 503,
        error: "إعدادات التحقق من المالك غير مكتملة على الخادم.",
      };
    }

    return {
      success: false,
      status: 401,
      error: "جلسة الدخول غير صالحة. سجل الدخول مرة أخرى.",
    };
  }

  if (decoded.uid !== OWNER_UID) {
    return {
      success: false,
      status: 403,
      error: "غير مصرح لك بتنفيذ هذه العملية.",
    };
  }

  return {
    success: true,
    data: {
      uid: decoded.uid,
      token: decoded,
    },
  };
}
