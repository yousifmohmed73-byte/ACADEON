import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";
import {
  FieldValue,
  Timestamp,
} from "firebase-admin/firestore";

import { authenticateOwner } from "@/lib/server-auth";
import { getAdminDb } from "@/lib/firebase-admin";

export const runtime = "nodejs";
export const dynamic = "force-dynamic";

type RouteContext = {
  params: Promise<{
    codeId: string;
  }>;
};

export async function DELETE(
  request: NextRequest,
  context: RouteContext
) {
  try {
    const auth = await authenticateOwner(request);

    if (!auth.success) {
      return NextResponse.json(
        { error: auth.error },
        { status: auth.status }
      );
    }

    const { codeId } = await context.params;

    if (
      typeof codeId !== "string" ||
      !/^[a-f0-9]{64}$/.test(codeId)
    ) {
      return NextResponse.json(
        { error: "معرّف كود التفعيل غير صالح." },
        { status: 400 }
      );
    }

    const db = getAdminDb();

    const codeRef = db
      .collection("activationCodes")
      .doc(codeId);

    await db.runTransaction(async (transaction) => {
      const snapshot = await transaction.get(codeRef);

      if (!snapshot.exists) {
        throw new Error("CODE_NOT_FOUND");
      }

      const codeData = snapshot.data();

      if (codeData?.status !== "unused") {
        throw new Error("CODE_NOT_UNUSED");
      }

      transaction.update(codeRef, {
        status: "revoked",
        revokedAt: Timestamp.now(),
        revokedBy: auth.data.uid,
        updatedAt: FieldValue.serverTimestamp(),
      });
    });

    return NextResponse.json({
      success: true,
      message: "تم إلغاء كود التفعيل بنجاح.",
    });
  } catch (error) {
    const message =
      error instanceof Error ? error.message : "";

    if (message === "CODE_NOT_FOUND") {
      return NextResponse.json(
        { error: "كود التفعيل غير موجود." },
        { status: 404 }
      );
    }

    if (message === "CODE_NOT_UNUSED") {
      return NextResponse.json(
        {
          error:
            "لا يمكن إلغاء هذا الكود؛ ربما استُخدم أو أُلغي من قبل.",
        },
        { status: 409 }
      );
    }

    console.error("Activation code revoke error:", error);

    return NextResponse.json(
      { error: "تعذر إلغاء كود التفعيل." },
      { status: 500 }
    );
  }
}
