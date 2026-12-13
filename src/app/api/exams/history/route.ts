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

export async function GET(request: NextRequest) {
  try {
    const authorization =
      request.headers.get("authorization") || "";

    if (!authorization.startsWith("Bearer ")) {
      return errorResponse("يجب تسجيل الدخول أولًا.", 401);
    }

    const token = authorization.slice(7);

    if (!token) {
      return errorResponse("رمز الدخول غير صالح.", 401);
    }

    const decoded = await getAdminAuth().verifyIdToken(token, true);

    if (!decoded.email_verified) {
      return errorResponse("يجب تأكيد البريد الإلكتروني.", 401);
    }

    const db = getAdminDb();

    const userSnapshot = await db
      .collection("users")
      .doc(decoded.uid)
      .get();

    if (!userSnapshot.exists) {
      return errorResponse("حساب الطالب غير موجود.", 403);
    }

    const profile = userSnapshot.data();

    if (
      profile?.role !== "student" ||
      profile?.status !== "active"
    ) {
      return errorResponse("الحساب غير مصرح له.", 403);
    }

    const snapshot = await db
      .collection("users")
      .doc(decoded.uid)
      .collection("examAttempts")
      .orderBy("startedAt", "desc")
      .limit(50)
      .get();

    const attempts = snapshot.docs.map((item) => {
      const data = item.data();

      const startedAt =
        data.startedAt &&
        typeof data.startedAt.toMillis === "function"
          ? data.startedAt.toMillis()
          : null;

      const submittedAt =
        data.submittedAt &&
        typeof data.submittedAt.toMillis === "function"
          ? data.submittedAt.toMillis()
          : null;

      return {
        id: item.id,
        examId:
          typeof data.examId === "string" ? data.examId : "",
        status:
          data.status === "submitted" ||
          data.status === "timed_out" ||
          data.status === "in_progress"
            ? data.status
            : "unknown",
        score:
          typeof data.score === "number" &&
          Number.isFinite(data.score)
            ? data.score
            : null,
        correctCount:
          typeof data.correctCount === "number"
            ? data.correctCount
            : null,
        totalQuestions:
          typeof data.totalQuestions === "number"
            ? data.totalQuestions
            : typeof data.questionCount === "number"
            ? data.questionCount
            : null,
        durationMinutes:
          typeof data.durationMinutes === "number"
            ? data.durationMinutes
            : null,
        startedAt,
        submittedAt,
      };
    });

    const examIds = [
      ...new Set(
        attempts
          .map((attempt) => attempt.examId)
          .filter(Boolean)
      ),
    ];

    const examSnapshots =
      examIds.length > 0
        ? await db.getAll(
            ...examIds.map((id) =>
              db.collection("exams").doc(id)
            )
          )
        : [];

    const titles = new Map<string, string>();

    examSnapshots.forEach((exam) => {
      const title = exam.data()?.title;

      if (exam.exists && typeof title === "string") {
        titles.set(exam.id, title);
      }
    });

    const result = attempts.map((attempt) => ({
      ...attempt,
      title: titles.get(attempt.examId) || "امتحان",
    }));

    return NextResponse.json(
      {
        success: true,
        attempts: result,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    console.error("EXAM_HISTORY_ERROR", error);

    return errorResponse(
      "تعذر تحميل سجل الامتحانات حاليًا.",
      500
    );
  }
}
