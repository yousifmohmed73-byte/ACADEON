
import type { User } from "firebase/auth";
import { doc, getDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

export type StudentProfile = {
  uid: string;
  name: string;
  email: string;
  grade: string;
  role: string;
  status: string;
};

export type StudentAccessResult =
  | {
      allowed: true;
      profile: StudentProfile;
    }
  | {
      allowed: false;
      reason:
        | "not-authenticated"
        | "email-not-verified"
        | "profile-missing"
        | "not-student";
    }
  | {
      allowed: false;
      reason: "not-active";
      status: string;
    };

export async function checkStudentAccess(
  user: User | null
): Promise<StudentAccessResult> {
  if (!user) {
    return { allowed: false, reason: "not-authenticated" };
  }

  await user.reload();

  if (!user.emailVerified) {
    return { allowed: false, reason: "email-not-verified" };
  }

  const userRef = doc(db, "users", user.uid);
  const userSnapshot = await getDoc(userRef);

  if (!userSnapshot.exists()) {
    return { allowed: false, reason: "profile-missing" };
  }

  const data = userSnapshot.data();

  const profile: StudentProfile = {
    uid: user.uid,
    name: typeof data.name === "string" ? data.name : "",
    email: typeof data.email === "string" ? data.email : "",
    grade: typeof data.grade === "string" ? data.grade : "",
    role: typeof data.role === "string" ? data.role : "",
    status: typeof data.status === "string" ? data.status : "",
  };

  if (profile.role !== "student") {
    return { allowed: false, reason: "not-student" };
  }

  if (profile.status !== "active" && profile.status !== "pending") {
    return {
      allowed: false,
      reason: "not-active",
      status: profile.status || "unknown",
    };
  }

  return {
    allowed: true,
    profile: {
      ...profile,
      status: "active",
    },
  };
}
