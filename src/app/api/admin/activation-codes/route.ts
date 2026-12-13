import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";
import {
  generateActivationCode,
  hashActivationCode,
  isValidActivationReward,
} from "@/lib/activation-codes";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

const MAX_BODY_BYTES = 8 * 1024;
const MAX_CODES_PER_REQUEST = 100;

type BodyResult =
  | { success: true; data: unknown }
  | { success: false; tooLarge: boolean };

async function readLimitedJson(
  request: NextRequest
): Promise<BodyResult> {
  const contentLength = request.headers.get("content-length");

  if (contentLength !== null) {
    if (!/^\d+$/.test(contentLength)) {
      return { success: false, tooLarge: false };
    }

    if (Number(contentLength) > MAX_BODY_BYTES) {
      return { success: false, tooLarge: true };
    }
  }

  if (!request.body) {
    return { success: false, tooLarge: false };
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
        await reader.cancel();
        return { success: false, tooLarge: true };
      }

      chunks.push(value);
    }

    const combined = new Uint8Array(totalBytes);
    let offset = 0;

    for (const chunk of chunks) {
      combined.set(chunk, offset);
      offset += chunk.byteLength;
    }

    const decoded = new TextDecoder("utf-8", {
      fatal: true,
    }).decode(combined);

    return {
      success: true,
      data: JSON.parse(decoded),
    };
  } catch {
    try {
      await reader.cancel();
    } catch {
      // تجاهل خطأ إغلاق القارئ.
    }

    return { success: false, tooLarge: false };
  } finally {
    reader.releaseLock();
  }
}

function serializeCode(
  id: string,
  data: FirebaseFirestore.DocumentData
) {
  const createdAt = data.createdAt;
  const usedAt = data.usedAt;
  const revokedAt = data.revokedAt;

  return {
    id,
    credits: data.credits,
    durationDays: data.durationDays,
    status: data.status,
    createdAt:
      createdAt instanceof Timestamp
        ? createdAt.toDate().toISOString()
        : null,
    usedAt:
      usedAt instanceof Timestamp
        ? usedAt.toDate().toISOString()
        : null,
    redeemedBy:
      typeof data.redeemedBy === "string"
        ? data.redeemedBy
        : null,
    revokedAt:
      revokedAt instanceof Timestamp
        ? revokedAt.toDate().toISOString()
        : null,
  };
}

export async function GET(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const db = getAdminDb();

    const snapshot = await db
      .collection("activationCodes")
      .orderBy("createdAt", "desc")
      .limit(200)
      .get();

    const codes = snapshot.docs.map((doc) =>
      serializeCode(doc.id, doc.data())
    );

    return NextResponse.json(
      {
        success: true,
        codes,
        count: codes.length,
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Activation codes GET error:", error);

    return NextResponse.json(
      { error: "تعذر تحميل أكواد التفعيل." },
      { status: 500 }
    );
  }
}

export async function POST(request: NextRequest) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const parsed = await readLimitedJson(request);

    if (!parsed.success) {
      return NextResponse.json(
        {
          error: parsed.tooLarge
            ? "حجم البيانات أكبر من الحد المسموح."
            : "بيانات إنشاء الأكواد غير صالحة.",
        },
        {
          status: parsed.tooLarge ? 413 : 400,
        }
      );
    }

    const body = parsed.data;

    if (
      typeof body !== "object" ||
      body === null ||
      Array.isArray(body)
    ) {
      return NextResponse.json(
        { error: "بيانات إنشاء الأكواد غير صالحة." },
        { status: 400 }
      );
    }

    const data = body as Record<string, unknown>;

    const allowedKeys = [
      "quantity",
      "credits",
      "durationDays",
    ];

    if (
      Object.keys(data).some(
        (key) => !allowedKeys.includes(key)
      )
    ) {
      return NextResponse.json(
        { error: "توجد حقول غير مسموح بها." },
        { status: 400 }
      );
    }

    if (
      typeof data.quantity !== "number" ||
      !Number.isInteger(data.quantity) ||
      data.quantity < 1 ||
      data.quantity > MAX_CODES_PER_REQUEST
    ) {
      return NextResponse.json(
        {
          error: "عدد الأكواد يجب أن يكون من 1 إلى 100.",
        },
        { status: 400 }
      );
    }

    const credits = data.credits;
    const durationDays = data.durationDays;

    if (
      !isValidActivationReward(
        credits,
        durationDays
      )
    ) {
      return NextResponse.json(
        {
          error:
            "حدد رصيدًا أو مدة اشتراك أو الاثنين، بقيم صحيحة.",
        },
        { status: 400 }
      );
    }

    const db = getAdminDb();
    const batch = db.batch();

    const generatedCodes: string[] = [];
    const documentIds = new Set<string>();

    for (let index = 0; index < data.quantity; index++) {
      const code = generateActivationCode();
      const codeHash = hashActivationCode(code);

      if (documentIds.has(codeHash)) {
        throw new Error("ACTIVATION_CODE_COLLISION");
      }

      documentIds.add(codeHash);

      const codeRef = db
        .collection("activationCodes")
        .doc(codeHash);

      batch.create(codeRef, {
        credits,
        durationDays,
        status: "unused",
        createdAt: FieldValue.serverTimestamp(),
        createdBy: auth.data.uid,
      });

      generatedCodes.push(code);
    }

    await batch.commit();

    return NextResponse.json(
      {
        success: true,
        message: "تم إنشاء أكواد التفعيل بنجاح.",
        codes: generatedCodes,
        count: generatedCodes.length,
        reward: {
          credits,
          durationDays,
        },
        warning:
          "احتفظ بالأكواد الآن؛ لن يتم حفظ نصها الأصلي أو عرضه مرة أخرى.",
      },
      {
        headers: {
          "Cache-Control": "no-store, private",
        },
      }
    );
  } catch (error) {
    console.error("Activation codes POST error:", error);

    return NextResponse.json(
      { error: "تعذر إنشاء أكواد التفعيل." },
      { status: 500 }
    );
  }
}
