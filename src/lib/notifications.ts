import {
  collection,
  getDocs,
  limit,
  orderBy,
  query,
  updateDoc,
  doc,
} from "firebase/firestore";

import { db } from "@/lib/firebase";

export type StudentNotification = {
  id: string;
  title: string;
  message: string;
  read: boolean;
  createdAt?: unknown;
};

export async function getStudentNotifications(uid: string) {
  const notificationsRef = collection(
    db,
    "users",
    uid,
    "notifications"
  );

  const notificationsQuery = query(
    notificationsRef,
    orderBy("createdAt", "desc"),
    limit(50)
  );

  const snapshot = await getDocs(notificationsQuery);

  return snapshot.docs.map((item) => ({
    id: item.id,
    ...(item.data() as Omit<StudentNotification, "id">),
  }));
}

export async function markNotificationAsRead(
  uid: string,
  notificationId: string
) {
  await updateDoc(
    doc(db, "users", uid, "notifications", notificationId),
    { read: true }
  );
}
