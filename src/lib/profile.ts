import { doc, updateDoc } from "firebase/firestore";
import { db } from "@/lib/firebase";

export async function updateStudentName(
  uid: string,
  name: string
) {
  const cleanName = name.trim();

  if (cleanName.length < 2 || cleanName.length > 100) {
    throw new Error("الاسم يجب أن يكون بين حرفين و100 حرف.");
  }

  await updateDoc(doc(db, "users", uid), {
    name: cleanName,
  });
}
