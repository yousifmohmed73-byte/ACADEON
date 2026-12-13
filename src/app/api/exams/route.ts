
import { NextRequest, NextResponse } from "next/server";

import { getAdminDb } from "@/lib/firebase-admin";
import { authenticateStudent } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}

export async function GET(request: NextRequest) {
  const auth = await authenticateStudent(request);

  if (!auth.success) {
    return errorResponse(auth.error, auth.status);
  }

  try {
    const student = auth.data;

    const snapshot = await getAdminDb()
      .collection("exams")
      .where("status", "==", "published")
      .limit(100)
      .get();

    const exams = snapshot.docs
      .map((document) => {
        const data = document.data();

        // لا تعرض امتحانًا بصف دراسي غير صالح.
        if (typeof data.grade !== "string" || !data.grade.trim()) {
          return null;
        }

        const grade = data.grade;

        if (grade !== "all" && grade !== student.profile.grade) {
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
        success: true,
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
