
import { Timestamp } from "firebase-admin/firestore";

import { getAdminDb } from "@/lib/firebase-admin";

/**
 * يتحقق من أن الاشتراك بدأ بالفعل
 * ولم تنتهِ مدته بعد.
 * لا يعتمد على بيانات يرسلها المتصفح.
 */
export async function hasActiveSubscription(
  uid: string
): Promise<boolean> {
  if (!uid || typeof uid !== "string") {
    return false;
  }

  const now = Timestamp.now();

  const snapshot = await getAdminDb()
    .collection("users")
    .doc(uid)
    .collection("subscriptions")
    .where("status", "==", "active")
    .get();

  return snapshot.docs.some((subscription) => {
    const data = subscription.data();

    const startAt = data.startAt;
    const endAt = data.endAt;

    // نرفض الاشتراك إذا كانت تواريخه ناقصة أو غير صحيحة.
    if (
      !(startAt instanceof Timestamp) ||
      !(endAt instanceof Timestamp)
    ) {
      return false;
    }

    const startsAt = startAt.toMillis();
    const endsAt = endAt.toMillis();
    const currentTime = now.toMillis();

    return (
      startsAt <= currentTime &&
      endsAt > currentTime
    );
  });
}
