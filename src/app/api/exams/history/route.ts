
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
    const db = getAdminDb();
    const uid = auth.data.uid;

    const snapshot = await db
      .collection("users")
      .doc(uid)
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
        title:
          typeof data.examTitle === "string" && data.examTitle.trim()
            ? data.examTitle
            : "",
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

    // للمحاولات القديمة التي لم يكن يُحفظ فيها اسم الامتحان.
    const missingTitleIds = [
      ...new Set(
        attempts
          .filter((attempt) => !attempt.title && attempt.examId)
          .map((attempt) => attempt.examId)
      ),
    ];

    if (missingTitleIds.length > 0) {
      const examSnapshots = await db.getAll(
        ...missingTitleIds.map((id) =>
          db.collection("exams").doc(id)
        )
      );

      const titles = new Map<string, string>();

      for (const exam of examSnapshots) {
        const title = exam.data()?.title;

        if (exam.exists && typeof title === "string") {
          titles.set(exam.id, title);
        }
      }

      for (const attempt of attempts) {
        if (!attempt.title) {
          attempt.title =
            titles.get(attempt.examId) || "امتحان";
        }
      }
    }

    for (const attempt of attempts) {
      if (!attempt.title) {
        attempt.title = "امتحان";
      }
    }

    return NextResponse.json(
      {
        success: true,
        attempts,
        count: attempts.length,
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
