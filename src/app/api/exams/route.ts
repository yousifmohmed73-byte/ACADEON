
import { NextRequest, NextResponse } from "next/server";
import {
  getAdminAuth,
  getAdminDb,
} from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

async function getStudent(request: NextRequest) {
  const authorization =
    request.headers.get("authorization") || "";

  if (!authorization.startsWith("Bearer ")) {
    return null;
  }

  const token = authorization.slice(7);

  if (!token) return null;

  const decoded = await getAdminAuth().verifyIdToken(
    token,
    true
  );

  if (!decoded.email_verified) return null;

  const userSnapshot = await getAdminDb()
    .collection("users")
    .doc(decoded.uid)
    .get();

  if (!userSnapshot.exists) return null;

  const profile = userSnapshot.data();

  if (
    profile?.role !== "student" ||
    profile?.status !== "active"
  ) {
    return null;
  }

  return {
    uid: decoded.uid,
    grade:
      typeof profile.grade === "string"
        ? profile.grade
        : "",
  };
}

export async function GET(request: NextRequest) {
  try {
    const student = await getStudent(request);

    if (!student) {
      return errorResponse(
        "يجب تسجيل الدخول بحساب طالب نشط ومؤكد البريد الإلكتروني.",
        401
      );
    }

    const snapshot = await getAdminDb()
      .collection("exams")
      .where("status", "==", "published")
      .limit(100)
      .get();

    const exams = snapshot.docs
      .map((document) => {
        const data = document.data();

        const grade =
          typeof data.grade === "string"
            ? data.grade
            : "all";

        if (
          grade !== "all" &&
          grade !== student.grade
        ) {
          return null;
        }

        const questions = Array.isArray(data.questions)
          ? data.questions
          : [];

        return {
          id: document.id,
          title:
            typeof data.title === "string"
              ? data.title
              : "امتحان بدون عنوان",
          description:
            typeof data.description === "string"
              ? data.description
              : "",
          grade,
          durationMinutes:
            Number.isInteger(data.durationMinutes) &&
            data.durationMinutes > 0
              ? data.durationMinutes
              : 30,
          maxAttempts:
            Number.isInteger(data.maxAttempts) &&
            data.maxAttempts >= 0
              ? data.maxAttempts
              : 0,
          questionCount: questions.length,
        };
      })
      .filter((exam) => exam !== null);

    return NextResponse.json(
      {
        exams,
        count: exams.length,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("EXAMS_LIST_ERROR", error);

    return errorResponse(
      "تعذر تحميل الامتحانات حاليًا. حاول مرة أخرى.",
      500
    );
  }
}
