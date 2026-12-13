import { Timestamp } from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/firebase-admin";

/**
 * يتحقق من وجود اشتراك نشط لم ينتهِ بعد.
 * لا يعتمد على بيانات يرسلها المتصفح.
 */
export async function hasActiveSubscription(
  uid: string
): Promise<boolean> {
  if (!uid || typeof uid !== "string") {
    return false;
  }

  const snapshot = await getAdminDb()
    .collection("users")
    .doc(uid)
    .collection("subscriptions")
    .where("status", "==", "active")
    .get();

  const now = Date.now();

  return snapshot.docs.some((subscription) => {
    const data = subscription.data();
    const endAt = data.endAt;

    return (
      endAt instanceof Timestamp &&
      endAt.toMillis() > now
    );
  });
}
