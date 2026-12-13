
import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
} from "firebase/firestore";

import { db } from "@/lib/firebase";

export type DashboardSummary = {
  name: string;
  email: string;
  grade: string;
  role: string;
  status: string;
  resultsCount: number;
  unreadNotificationsCount: number;
};

export async function getDashboardSummary(
  uid: string
): Promise<DashboardSummary> {
  const profileRef = doc(db, "users", uid);
  const profileSnapshot = await getDoc(profileRef);

  if (!profileSnapshot.exists()) {
    throw new Error("Student profile not found");
  }

  const profile = profileSnapshot.data();

  const role =
    typeof profile.role === "string" ? profile.role : "";

  const resultsRef = collection(
    db,
    "users",
    uid,
    "results"
  );

  const notificationsRef = collection(
    db,
    "users",
    uid,
    "notifications"
  );

  const [resultsSnapshot, notificationsSnapshot] =
    await Promise.all([
      getDocs(query(resultsRef, limit(100))),
      getDocs(query(notificationsRef, limit(100))),
    ]);

  const unreadCount = notificationsSnapshot.docs.filter(
    (item) => item.data().read !== true
  ).length;

  return {
    name:
      typeof profile.name === "string"
        ? profile.name
        : "",
    email:
      typeof profile.email === "string"
        ? profile.email
        : "",
    grade:
      typeof profile.grade === "string"
        ? profile.grade
        : "",
    role,
    status:
      typeof profile.status === "string"
        ? profile.status
        : "pending",
    resultsCount: resultsSnapshot.size,
    unreadNotificationsCount: unreadCount,
  };
}
