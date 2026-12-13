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
        | "not-student"
        | "not-active";
    };

export async function checkStudentAccess(
  user: User | null
): Promise<StudentAccessResult> {
  if (!user) {
    return {
      allowed: false,
      reason: "not-authenticated",
    };
  }

  await user.reload();

  if (!user.emailVerified) {
    return {
      allowed: false,
      reason: "email-not-verified",
    };
  }

  const userRef = doc(db, "users", user.uid);
  const userSnapshot = await getDoc(userRef);

  if (!userSnapshot.exists()) {
    return {
      allowed: false,
      reason: "profile-missing",
    };
  }

  const profile = userSnapshot.data() as StudentProfile;

  if (profile.role !== "student") {
    return {
      allowed: false,
      reason: "not-student",
    };
  }

  if (profile.status !== "active") {
    return {
      allowed: false,
      reason: "not-active",
    };
  }

  return {
    allowed: true,
    profile,
  };
}
