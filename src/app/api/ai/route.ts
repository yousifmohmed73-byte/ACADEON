import { NextRequest, NextResponse } from "next/server";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MODEL = "gemini-3.1-flash-lite";

const DEFAULT_TOOLS = [
  { id: "questionSolver", enabled: true, access: "free", usageLimit: 0 },
  { id: "aiTutor", enabled: true, access: "free", usageLimit: 0 },
  { id: "summarizer", enabled: true, access: "free", usageLimit: 0 },
  { id: "flashcards", enabled: true, access: "free", usageLimit: 0 },
  { id: "examGenerator", enabled: true, access: "free", usageLimit: 0 },
  { id: "tofas", enabled: true, access: "free", usageLimit: 0 },
];

const TOOL_INSTRUCTIONS: Record<string, string> = {
  questionSolver:
    "حل السؤال بدقة باللغة العربية. اشرح خطوات الحل بطريقة مناسبة للمرحلة الدراسية، ثم اكتب الإجابة النهائية بوضوح.",

  aiTutor:
    "أنت مساعد تعليمي. اشرح الفكرة تدريجيًا وبأسلوب بسيط مناسب للمرحلة الدراسية، واستخدم أمثلة عند الحاجة، ولا تفترض أن الطالب يعرف المعلومات مسبقًا.",

  summarizer:
    "لخص المحتوى باللغة العربية. استخرج الأفكار الرئيسية والتعريفات والنقاط المهمة، ونظمها بعناوين وقوائم واضحة دون اختلاق معلومات غير موجودة.",

  flashcards:
    "حوّل المحتوى إلى بطاقات تعليمية للمراجعة. اكتب كل بطاقة بصيغة سؤال ثم إجابة، واجعلها قصيرة ودقيقة ومرقمة.",

  examGenerator:
    "أنشئ امتحانًا تدريبيًا من المحتوى المطلوب. نوّع الأسئلة بين الاختيار من متعدد والصح والخطأ والأسئلة القصيرة، ثم ضع نموذج الإجابة في قسم منفصل.",

  tofas:
    "أنت مساعد TOFAS لحل الأسئلة فقط. أعطِ الإجابة النهائية الصحيحة مباشرة وباختصار شديد. ممنوع تقديم شرح أو دروس أو تعليم أو خطوات تفصيلية.",
};

function stringField(
  fields: Record<string, any>,
  name: string
): string {
  return fields?.[name]?.stringValue || "";
}

function numberField(
  fields: Record<string, any>,
  name: string
): number {
  const value =
    fields?.[name]?.integerValue ??
    fields?.[name]?.doubleValue;

  const parsed = Number(value);

  return Number.isFinite(parsed) ? parsed : 0;
}

async function getFirebaseUser(idToken: string) {
  const apiKey = process.env.NEXT_PUBLIC_FIREBASE_API_KEY;

  if (!apiKey) {
    throw new Error("FIREBASE_CONFIG_MISSING");
  }

  const response = await fetch(
    `https://identitytoolkit.googleapis.com/v1/accounts:lookup?key=${encodeURIComponent(apiKey)}`,
    {
      method: "POST",
      headers: {
        "Content-Type": "application/json",
      },
      body: JSON.stringify({ idToken }),
      cache: "no-store",
    }
  );

  if (!response.ok) {
    return null;
  }

  const data = await response.json();
  const user = data.users?.[0];

  if (
    !user ||
    typeof user.localId !== "string" ||
    user.emailVerified !== true
  ) {
    return null;
  }

  return user;
}

function firestoreDocumentUrl(
  projectId: string,
  path: string
) {
  return (
    `https://firestore.googleapis.com/v1/projects/` +
    `${encodeURIComponent(projectId)}/databases/(default)/documents/${path}`
  );
}

async function getFirestoreDocument(
  projectId: string,
  path: string,
  idToken: string
) {
  const response = await fetch(
    firestoreDocumentUrl(projectId, path),
    {
      headers: {
        Authorization: `Bearer ${idToken}`,
      },
      cache: "no-store",
    }
  );

  if (response.status === 404) {
    return null;
  }

  if (!response.ok) {
    throw new Error("FIRESTORE_READ_FAILED");
  }

  return response.json();
}

function getToolSettings(
  document: any,
  toolId: string
) {
  const defaultTool = DEFAULT_TOOLS.find(
    (tool) => tool.id === toolId
  );

  if (!defaultTool) {
    return null;
  }

  const values =
    document?.fields?.tools?.arrayValue?.values;

  if (!Array.isArray(values)) {
    return defaultTool;
  }

  const savedTool = values.find((entry: any) => {
    return (
      entry?.mapValue?.fields?.id?.stringValue === toolId
    );
  });

  if (!savedTool) {
    return defaultTool;
  }

  const fields = savedTool.mapValue.fields;

  const rawLimit = numberField(fields, "usageLimit");

  return {
    id: toolId,
    enabled:
      fields.enabled?.booleanValue ??
      defaultTool.enabled,
    access:
      fields.access?.stringValue === "paid"
        ? "paid"
        : "free",
    usageLimit:
      Number.isInteger(rawLimit) && rawLimit >= 0
        ? rawLimit
        : 0,
  };
}

function getStudentGrade(document: any): string {
  return stringField(document?.fields || {}, "grade");
}

function getCairoDate(): string {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Africa/Cairo",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date());

  const year =
    parts.find((part) => part.type === "year")?.value || "";
  const month =
    parts.find((part) => part.type === "month")?.value || "";
  const day =
    parts.find((part) => part.type === "day")?.value || "";

  return `${year}-${month}-${day}`;
}

function buildInstruction(
  toolId: string,
  grade: string
) {
  const gradeNames: Record<string, string> = {
    "primary-1": "الصف الأول الابتدائي",
    "primary-2": "الصف الثاني الابتدائي",
    "primary-3": "الصف الثالث الابتدائي",
    "primary-4": "الصف الرابع الابتدائي",
    "primary-5": "الصف الخامس الابتدائي",
    "primary-6": "الصف السادس الابتدائي",
    "preparatory-1": "الصف الأول الإعدادي",
    "preparatory-2": "الصف الثاني الإعدادي",
    "preparatory-3": "الصف الثالث الإعدادي",
    "secondary-1": "الصف الأول الثانوي",
    "secondary-2": "الصف الثاني الثانوي",
    "secondary-3": "الصف الثالث الثانوي",
  };

  return [
    "أنت جزء من منصة ACADEON التعليمية.",
    `المرحلة الدراسية للطالب: ${gradeNames[grade] || "غير محددة"}.`,
    TOOL_INSTRUCTIONS[toolId],
    "استخدم لغة واضحة ومناسبة لعمر الطالب.",
    "لا تختلق معلومات أو إجابات عند عدم وضوح السؤال.",
    "إذا كانت الصورة أو البيانات غير واضحة، اطلب إعادة إرسالها.",
    "لا تساعد على الغش في امتحان رسمي مباشر أو تجاوز ضوابطه.",
  ].join("\n");
}

type UsageResult = {
  used: number;
  limit: number;
  date: string;
};

async function reserveDailyUsage(
  projectId: string,
  userId: string,
  toolId: string,
  idToken: string,
  limit: number
): Promise<UsageResult> {
  const date = getCairoDate();

  if (limit === 0) {
    return {
      used: 0,
      limit: 0,
      date,
    };
  }

  const documentId = `${toolId}_${date}`;
  const documentPath =
    `users/${userId}/toolUsage/${documentId}`;

  const documentName =
    `projects/${projectId}/databases/(default)/documents/${documentPath}`;

  // إعادة المحاولة عند تعارض طلبين متزامنين.
  for (let attempt = 0; attempt < 6; attempt++) {
    const existing = await getFirestoreDocument(
      projectId,
      documentPath,
      idToken
    );

    const currentCount = existing
      ? numberField(existing.fields || {}, "count")
      : 0;

    if (currentCount >= limit) {
      throw new Error(
        `DAILY_LIMIT_REACHED:${currentCount}:${limit}:${date}`
      );
    }

    const nextCount = currentCount + 1;

    const write: Record<string, any> = {
      update: {
        name: documentName,
        fields: {
          toolId: {
            stringValue: toolId,
          },
          date: {
            stringValue: date,
          },
          count: {
            integerValue: String(nextCount),
          },
        },
      },
      updateMask: {
        fieldPaths: ["toolId", "date", "count"],
      },
    };

    if (existing?.updateTime) {
      write.currentDocument = {
        updateTime: existing.updateTime,
      };
    } else {
      write.currentDocument = {
        exists: false,
      };
    }

    const commitUrl =
      `https://firestore.googleapis.com/v1/projects/` +
      `${encodeURIComponent(projectId)}/databases/(default)/documents:commit`;

    const commitResponse = await fetch(commitUrl, {
      method: "POST",
      headers: {
        Authorization: `Bearer ${idToken}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        writes: [write],
      }),
      cache: "no-store",
    });

    if (commitResponse.ok) {
      return {
        used: nextCount,
        limit,
        date,
      };
    }

    const errorData = await commitResponse
      .json()
      .catch(() => ({}));

    const firestoreStatus =
      errorData?.error?.status || "";

    const isConflict =
      commitResponse.status === 409 ||
      firestoreStatus === "ABORTED" ||
      firestoreStatus === "FAILED_PRECONDITION" ||
      firestoreStatus === "ALREADY_EXISTS";

    if (isConflict) {
      continue;
    }

    throw new Error("USAGE_WRITE_FAILED");
  }

  throw new Error("USAGE_CONFLICT");
}

function usageLimitResponse(
  used: number,
  limit: number,
  date: string
) {
  return NextResponse.json(
    {
      error:
        `وصلت إلى الحد اليومي لهذه الأداة (${limit} طلبات). ` +
        "يمكنك استخدامها مرة أخرى بعد تجدد الحد بتوقيت مصر.",
      usage: {
        used,
        limit,
        remaining: 0,
        date,
      },
    },
    { status: 429 }
  );
}

export async function POST(request: NextRequest) {
  try {
    const geminiKey = process.env.GEMINI_API_KEY;
    const projectId =
      process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

    if (!geminiKey) {
      return NextResponse.json(
        {
          error:
            "لم يتم إعداد مفتاح الذكاء الاصطناعي على الخادم.",
        },
        { status: 503 }
      );
    }

    if (!projectId) {
      return NextResponse.json(
        { error: "إعدادات Firebase غير مكتملة." },
        { status: 503 }
      );
    }

    const authorization =
      request.headers.get("authorization") || "";

    const idToken = authorization.startsWith("Bearer ")
      ? authorization.slice(7)
      : "";

    if (!idToken) {
      return NextResponse.json(
        {
          error:
            "سجل الدخول أولًا لاستخدام أدوات ACADEON.",
        },
        { status: 401 }
      );
    }

    const user = await getFirebaseUser(idToken);

    if (!user) {
      return NextResponse.json(
        {
          error:
            "انتهت صلاحية تسجيل الدخول. سجل الدخول مرة أخرى.",
        },
        { status: 401 }
      );
    }

    const body = await request.json();

    const toolId =
      typeof body.toolId === "string"
        ? body.toolId
        : "";

    const prompt =
      typeof body.prompt === "string"
        ? body.prompt.trim()
        : "";

    const images = Array.isArray(body.images)
      ? body.images
      : [];

    if (
      !Object.prototype.hasOwnProperty.call(
        TOOL_INSTRUCTIONS,
        toolId
      )
    ) {
      return NextResponse.json(
        { error: "الأداة المطلوبة غير معروفة." },
        { status: 400 }
      );
    }

    if (prompt.length > 10000) {
      return NextResponse.json(
        {
          error:
            "النص طويل جدًا. اختصر السؤال وحاول مرة أخرى.",
        },
        { status: 400 }
      );
    }

    if (!prompt && images.length === 0) {
      return NextResponse.json(
        { error: "اكتب السؤال أو أرفق صورة." },
        { status: 400 }
      );
    }

    if (images.length > 3) {
      return NextResponse.json(
        {
          error:
            "يمكنك إرسال 3 صور كحد أقصى في الطلب الواحد.",
        },
        { status: 400 }
      );
    }

    let totalImageSize = 0;

    for (const image of images) {
      if (
        !image ||
        typeof image.data !== "string" ||
        ![
          "image/jpeg",
          "image/png",
          "image/webp",
        ].includes(image.mimeType) ||
        !/^[A-Za-z0-9+/]*={0,2}$/.test(image.data)
      ) {
        return NextResponse.json(
          { error: "إحدى الصور غير صالحة." },
          { status: 400 }
        );
      }

      totalImageSize += image.data.length;

      if (
        image.data.length > 1400000 ||
        totalImageSize > 3000000
      ) {
        return NextResponse.json(
          {
            error:
              "حجم الصور كبير. قلل حجم الصور وحاول مرة أخرى.",
          },
          { status: 413 }
        );
      }
    }

    const studentDocument = await getFirestoreDocument(
      projectId,
      `users/${user.localId}`,
      idToken
    );

    if (!studentDocument) {
      return NextResponse.json(
        { error: "لم يتم العثور على ملف الطالب." },
        { status: 403 }
      );
    }

    const studentFields =
      studentDocument.fields || {};

    const role = stringField(studentFields, "role");
    const status = stringField(studentFields, "status");

    if (role !== "student" || status !== "active") {
      return NextResponse.json(
        {
          error:
            "حسابك غير مفعّل لاستخدام الأدوات.",
        },
        { status: 403 }
      );
    }

    const settingsDocument = await getFirestoreDocument(
      projectId,
      "platformSettings/toolCatalog",
      idToken
    );

    const tool = getToolSettings(
      settingsDocument,
      toolId
    );

    if (!tool || !tool.enabled) {
      return NextResponse.json(
        {
          error:
            "هذه الأداة متوقفة حاليًا من إدارة المنصة.",
        },
        { status: 403 }
      );
    }

    if (tool.access !== "free") {
      return NextResponse.json(
        {
          error:
            "هذه الأداة مدفوعة. نظام الاشتراكات لم يكتمل بعد.",
        },
        { status: 403 }
      );
    }

    let usage: UsageResult;

    try {
      usage = await reserveDailyUsage(
        projectId,
        user.localId,
        toolId,
        idToken,
        tool.usageLimit
      );
    } catch (error) {
      const message =
        error instanceof Error ? error.message : "";

      if (message.startsWith("DAILY_LIMIT_REACHED:")) {
        const [, used, limit, date] = message.split(":");

        return usageLimitResponse(
          Number(used),
          Number(limit),
          date
        );
      }

      throw error;
    }

    const parts: any[] = [];

    if (prompt) {
      parts.push({ text: prompt });
    }

    for (const image of images) {
      parts.push({
        inline_data: {
          mime_type: image.mimeType,
          data: image.data,
        },
      });
    }

    const geminiResponse = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/${MODEL}:generateContent?key=${encodeURIComponent(geminiKey)}`,
      {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          system_instruction: {
            parts: [
              {
                text: buildInstruction(
                  toolId,
                  getStudentGrade(studentDocument)
                ),
              },
            ],
          },
          contents: [
            {
              role: "user",
              parts,
            },
          ],
          generationConfig: {
            temperature: 0.35,
            maxOutputTokens: 2048,
          },
        }),
        cache: "no-store",
      }
    );

    const result = await geminiResponse.json();

    if (!geminiResponse.ok) {
      if (geminiResponse.status === 429) {
        return NextResponse.json(
          {
            error:
              "وصلنا إلى حد الاستخدام المجاني المتاح من Gemini حاليًا. انتظر حتى تتجدد الحصة. لن يتم تحويلك إلى خطة مدفوعة.",
            usage,
          },
          { status: 429 }
        );
      }

      if (geminiResponse.status === 403) {
        return NextResponse.json(
          {
            error:
              "حساب أو مشروع Gemini لا يملك حاليًا صلاحية استخدام هذا النموذج مجانًا. لن نفعّل أي دفع.",
            usage,
          },
          { status: 503 }
        );
      }

      return NextResponse.json(
        {
          error:
            "تعذر الحصول على إجابة من Gemini حاليًا. حاول مرة أخرى لاحقًا.",
          usage,
        },
        { status: 502 }
      );
    }

    const answer = (
      result.candidates?.[0]?.content?.parts || []
    )
      .map((part: any) => part.text || "")
      .join("\n")
      .trim();

    if (!answer) {
      return NextResponse.json(
        {
          error:
            "لم يتم إنشاء إجابة. أعد صياغة السؤال وحاول مرة أخرى.",
          usage,
        },
        { status: 502 }
      );
    }

    return NextResponse.json({
      success: true,
      answer,
      model: MODEL,
      usage: {
        ...usage,
        remaining:
          usage.limit === 0
            ? null
            : Math.max(0, usage.limit - usage.used),
      },
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "";

    if (message === "FIREBASE_CONFIG_MISSING") {
      return NextResponse.json(
        {
          error:
            "إعدادات Firebase غير مكتملة على الخادم.",
        },
        { status: 503 }
      );
    }

    if (
      message === "USAGE_WRITE_FAILED" ||
      message === "USAGE_CONFLICT" ||
      message === "FIRESTORE_READ_FAILED"
    ) {
      return NextResponse.json(
        {
          error:
            "تعذر التحقق من حد الاستخدام حاليًا. لم يتم تشغيل الأداة. حاول مرة أخرى.",
        },
        { status: 503 }
      );
    }

    return NextResponse.json(
      {
        error:
          "حدث خطأ غير متوقع. حاول مرة أخرى.",
      },
      { status: 500 }
    );
  }
}
