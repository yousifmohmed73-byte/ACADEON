
import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/firebase-admin";
import { authenticateStudent } from "@/lib/server-auth";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 20_000;

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store, max-age=0" },
    }
  );
}

async function readJsonBodyLimited(
  request: NextRequest
): Promise<unknown> {
  const contentLength = Number(
    request.headers.get("content-length") || 0
  );

  if (
    Number.isFinite(contentLength) &&
    contentLength > MAX_BODY_BYTES
  ) {
    throw new Error("BODY_TOO_LARGE");
  }

  if (!request.body) {
    throw new Error("INVALID_JSON");
  }

  const reader = request.body.getReader();
  const chunks: Uint8Array[] = [];
  let totalBytes = 0;

  try {
    while (true) {
      const { done, value } = await reader.read();

      if (done) break;

      totalBytes += value.byteLength;

      if (totalBytes > MAX_BODY_BYTES) {
        try {
          await reader.cancel();
        } catch {
          // Ignore cancellation errors.
        }

        throw new Error("BODY_TOO_LARGE");
      }

      chunks.push(value);
    }
  } finally {
    reader.releaseLock();
  }

  const bytes = new Uint8Array(totalBytes);
  let offset = 0;

  for (const chunk of chunks) {
    bytes.set(chunk, offset);
    offset += chunk.byteLength;
  }

  try {
    const decoded = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(bytes);

    return JSON.parse(decoded) as unknown;
  } catch {
    throw new Error("INVALID_JSON");
  }
}

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ attemptId: string }> }
) {
  const auth = await authenticateStudent(request);

  if (!auth.success) {
    return errorResponse(auth.error, auth.status);
  }

  try {
    const student = auth.data;
    const { attemptId } = await context.params;

    if (
      !attemptId ||
      attemptId.length > 150 ||
      attemptId.includes("/")
    ) {
      return errorResponse("معرّف المحاولة غير صحيح.", 400);
    }

    let body: unknown;

    try {
      body = await readJsonBodyLimited(request);
    } catch (error) {
      if (
        error instanceof Error &&
        error.message === "BODY_TOO_LARGE"
      ) {
        return errorResponse(
          "حجم الإجابات أكبر من المسموح.",
          413
        );
      }

      return errorResponse(
        "بيانات الإجابات غير صحيحة.",
        400
      );
    }

    if (
      !body ||
      typeof body !== "object" ||
      Array.isArray(body) ||
      !("answers" in body)
    ) {
      return errorResponse(
        "لم يتم إرسال الإجابات بشكل صحيح.",
        400
      );
    }

    const answers = (body as { answers: unknown }).answers;

    if (
      !answers ||
      typeof answers !== "object" ||
      Array.isArray(answers)
    ) {
      return errorResponse(
        "تنسيق الإجابات غير صحيح.",
        400
      );
    }

    const submittedAnswers = answers as Record<string, unknown>;

    if (Object.keys(submittedAnswers).length > 100) {
      return errorResponse(
        "عدد الإجابات أكبر من المسموح.",
        400
      );
    }

    for (const [questionId, selectedOption] of Object.entries(
      submittedAnswers
    )) {
      if (
        !questionId ||
        questionId.length > 150 ||
        !Number.isInteger(selectedOption) ||
        Number(selectedOption) < 0 ||
        Number(selectedOption) > 3
      ) {
        return errorResponse(
          "يوجد اختيار غير صالح.",
          400
        );
      }
    }

    const db = getAdminDb();

    const attemptRef = db
      .collection("users")
      .doc(student.uid)
      .collection("examAttempts")
      .doc(attemptId);

    const result = await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(attemptRef);

      if (!snapshot.exists) {
        throw new Error("ATTEMPT_NOT_FOUND");
      }

      const attempt = snapshot.data();

      if (
        attempt?.uid !== student.uid ||
        attempt?.status !== "in_progress"
      ) {
        throw new Error("ATTEMPT_NOT_ACTIVE");
      }

      if (
        !Array.isArray(attempt.questions) ||
        attempt.questions.length < 1 ||
        attempt.questions.length > 100
      ) {
        throw new Error("ATTEMPT_QUESTIONS_INVALID");
      }

      const deadline = attempt.deadline;

      if (!(deadline instanceof Timestamp)) {
        throw new Error("ATTEMPT_DEADLINE_INVALID");
      }

      const now = Date.now();

      if (now > deadline.toMillis()) {
        transaction.update(attemptRef, {
          status: "timed_out",
          submittedAt: Timestamp.fromMillis(now),
        });

        return { expired: true as const };
      }

      const questionIds = new Set<string>();
      let correctCount = 0;

      for (const question of attempt.questions) {
        if (
          !question ||
          typeof question.id !== "string" ||
          !Number.isInteger(question.correctOption) ||
          question.correctOption < 0 ||
          question.correctOption > 3
        ) {
          throw new Error("ATTEMPT_QUESTIONS_INVALID");
        }

        if (questionIds.has(question.id)) {
          throw new Error("ATTEMPT_QUESTIONS_INVALID");
        }

        questionIds.add(question.id);

        const selected = submittedAnswers[question.id];

        if (
          Number.isInteger(selected) &&
          Number(selected) === question.correctOption
        ) {
          correctCount++;
        }
      }

      for (const questionId of Object.keys(submittedAnswers)) {
        if (!questionIds.has(questionId)) {
          throw new Error("ANSWER_QUESTION_MISMATCH");
        }
      }

      const totalQuestions = attempt.questions.length;
      const score = Math.round(
        (correctCount / totalQuestions) * 100
      );

      transaction.update(attemptRef, {
        status: "submitted",
        answers: submittedAnswers,
        correctCount,
        totalQuestions,
        score,
        submittedAt: Timestamp.fromMillis(now),
      });

      return {
        expired: false as const,
        correctCount,
        totalQuestions,
        score,
      };
    });

    if (result.expired) {
      return errorResponse(
        "انتهى وقت الامتحان. تم إغلاق المحاولة.",
        409
      );
    }

    return NextResponse.json(
      {
        success: true,
        result: {
          correctCount: result.correctCount,
          totalQuestions: result.totalQuestions,
          score: result.score,
        },
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    const code = error instanceof Error ? error.message : "";

    const knownErrors: Record<string, [string, number]> = {
      ATTEMPT_NOT_FOUND: ["المحاولة غير موجودة.", 404],
      ATTEMPT_NOT_ACTIVE: [
        "هذه المحاولة منتهية أو تم تسليمها بالفعل.",
        409,
      ],
      ATTEMPT_QUESTIONS_INVALID: [
        "تعذر التحقق من أسئلة المحاولة.",
        500,
      ],
      ATTEMPT_DEADLINE_INVALID: [
        "بيانات وقت الامتحان غير صالحة.",
        500,
      ],
      ANSWER_QUESTION_MISMATCH: [
        "تم إرسال إجابة لسؤال غير موجود في المحاولة.",
        400,
      ],
    };

    if (knownErrors[code]) {
      const [message, status] = knownErrors[code];
      return errorResponse(message, status);
    }

    console.error("EXAM_SUBMIT_ERROR", error);

    return errorResponse(
      "تعذر تسليم الامتحان حاليًا. حاول مرة أخرى.",
      500
    );
  }
}
