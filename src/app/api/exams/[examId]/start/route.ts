import { randomUUID } from "crypto";
import { NextRequest, NextResponse } from "next/server";
import { Timestamp } from "firebase-admin/firestore";

import {
  getAdminAuth,
  getAdminDb,
} from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type Question = {
  id: string;
  text: string;
  options: string[];
  correctOption: number;
};

function errorResponse(message: string, status: number) {
  return NextResponse.json(
    { error: message },
    {
      status,
      headers: { "Cache-Control": "no-store" },
    }
  );
}

function shuffle<T>(items: T[]): T[] {
  const result = [...items];

  for (let i = result.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [result[i], result[j]] = [result[j], result[i]];
  }

  return result;
}

async function authenticateStudent(request: NextRequest) {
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

export async function POST(
  request: NextRequest,
  context: { params: Promise<{ examId: string }> }
) {
  try {
    const student = await authenticateStudent(request);

    if (!student) {
      return errorResponse(
        "يجب تسجيل الدخول بحساب طالب نشط ومؤكد البريد الإلكتروني.",
        401
      );
    }

    const { examId } = await context.params;

    if (
      !examId ||
      examId.length > 150 ||
      examId.includes("/")
    ) {
      return errorResponse("معرّف الامتحان غير صحيح.", 400);
    }

    const db = getAdminDb();

    const examRef = db.collection("exams").doc(examId);

    const counterRef = db
      .collection("users")
      .doc(student.uid)
      .collection("examAttemptCounters")
      .doc(examId);

    const attemptRef = db
      .collection("users")
      .doc(student.uid)
      .collection("examAttempts")
      .doc(randomUUID());

    const result = await db.runTransaction(async (transaction) => {
      const examSnapshot = await transaction.get(examRef);

      if (!examSnapshot.exists) {
        throw new Error("EXAM_NOT_FOUND");
      }

      const exam = examSnapshot.data();

      if (exam?.status !== "published") {
        throw new Error("EXAM_NOT_AVAILABLE");
      }

      const examGrade =
        typeof exam.grade === "string" ? exam.grade : "";

      if (
        examGrade !== "all" &&
        examGrade !== student.grade
      ) {
        throw new Error("EXAM_GRADE_MISMATCH");
      }

      const durationMinutes = exam.durationMinutes;
      const maxAttempts = exam.maxAttempts;

      if (
        !Number.isInteger(durationMinutes) ||
        durationMinutes < 1 ||
        durationMinutes > 600 ||
        !Number.isInteger(maxAttempts) ||
        maxAttempts < 0 ||
        maxAttempts > 100
      ) {
        throw new Error("EXAM_SETTINGS_INVALID");
      }

      if (
        !Array.isArray(exam.questions) ||
        exam.questions.length < 1 ||
        exam.questions.length > 100
      ) {
        throw new Error("EXAM_QUESTIONS_INVALID");
      }

      const questions: Question[] = exam.questions.map(
        (question: any, index: number) => {
          if (
            !question ||
            typeof question.id !== "string" ||
            typeof question.text !== "string" ||
            !question.text.trim() ||
            !Array.isArray(question.options) ||
            question.options.length !== 4 ||
            !question.options.every(
              (option: unknown) =>
                typeof option === "string" &&
                option.trim().length > 0
            ) ||
            !Number.isInteger(question.correctOption) ||
            question.correctOption < 0 ||
            question.correctOption > 3
          ) {
            throw new Error("EXAM_QUESTION_INVALID");
          }

          return {
            id: question.id || `question-${index}`,
            text: question.text,
            options: question.options,
            correctOption: question.correctOption,
          };
        }
      );

      const counterSnapshot = await transaction.get(counterRef);

      const previousCount = counterSnapshot.exists
        ? Number(counterSnapshot.data()?.count || 0)
        : 0;

      if (
        !Number.isInteger(previousCount) ||
        previousCount < 0
      ) {
        throw new Error("ATTEMPT_COUNTER_INVALID");
      }

      if (
        maxAttempts > 0 &&
        previousCount >= maxAttempts
      ) {
        throw new Error("ATTEMPTS_LIMIT_REACHED");
      }

      const now = Date.now();
      const deadline = now + durationMinutes * 60 * 1000;

      const shuffledQuestions = shuffle(questions).map(
        (question) => {
          const indexedOptions = question.options.map(
            (text, originalIndex) => ({
              text,
              originalIndex,
            })
          );

          const shuffledOptions = shuffle(indexedOptions);

          const newCorrectOption = shuffledOptions.findIndex(
            (option) =>
              option.originalIndex === question.correctOption
          );

          return {
            id: question.id,
            text: question.text,
            options: shuffledOptions.map(
              (option) => option.text
            ),

            // هذه الإجابة محفوظة في الخادم فقط.
            correctOption: newCorrectOption,
          };
        }
      );

      const publicQuestions = shuffledQuestions.map(
        (question) => ({
          id: question.id,
          text: question.text,
          options: question.options,
        })
      );

      transaction.set(counterRef, {
        count: previousCount + 1,
        updatedAt: Timestamp.fromMillis(now),
      });

      transaction.create(attemptRef, {
        uid: student.uid,
        examId,
        status: "in_progress",
        startedAt: Timestamp.fromMillis(now),
        deadline: Timestamp.fromMillis(deadline),
        durationMinutes,
        questionCount: shuffledQuestions.length,

        // لا يتم إرسال هذا الجزء إلى الطالب.
        questions: shuffledQuestions,

        answers: {},
        submittedAt: null,
        score: null,
      });

      return {
        attemptId: attemptRef.id,
        title:
          typeof exam.title === "string"
            ? exam.title
            : "امتحان",
        durationMinutes,
        deadline,
        questionCount: publicQuestions.length,
        questions: publicQuestions,
        attemptsUsed: previousCount + 1,
        attemptsRemaining:
          maxAttempts === 0
            ? null
            : Math.max(0, maxAttempts - previousCount - 1),
      };
    });

    return NextResponse.json(
      {
        success: true,
        attempt: result,
      },
      {
        headers: {
          "Cache-Control": "no-store, max-age=0",
        },
      }
    );
  } catch (error) {
    const code =
      error instanceof Error ? error.message : "";

    const knownErrors: Record<string, [string, number]> = {
      EXAM_NOT_FOUND: ["الامتحان غير موجود.", 404],
      EXAM_NOT_AVAILABLE: ["هذا الامتحان غير متاح حاليًا.", 403],
      EXAM_GRADE_MISMATCH: ["هذا الامتحان غير مخصص لصفك الدراسي.", 403],
      EXAM_SETTINGS_INVALID: ["إعدادات الامتحان غير صحيحة.", 400],
      EXAM_QUESTIONS_INVALID: ["الامتحان لا يحتوي على أسئلة صالحة.", 400],
      EXAM_QUESTION_INVALID: ["يوجد سؤال غير مكتمل في هذا الامتحان.", 400],
      ATTEMPT_COUNTER_INVALID: ["تعذر التحقق من عدد المحاولات.", 500],
      ATTEMPTS_LIMIT_REACHED: ["لقد استنفدت عدد محاولات هذا الامتحان.", 403],
    };

    if (knownErrors[code]) {
      const [message, status] = knownErrors[code];
      return errorResponse(message, status);
    }

    console.error("EXAM_START_ERROR", error);

    return errorResponse(
      "تعذر بدء الامتحان حاليًا. حاول مرة أخرى.",
      500
    );
  }
}
