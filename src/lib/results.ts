import {
  addDoc,
  collection,
  deleteDoc,
  doc,
  getDocs,
  limit,
  orderBy,
  query,
  serverTimestamp,
} from "firebase/firestore";

import { db } from "@/lib/firebase";

export type StudentResult = {
  id: string;
  title: string;
  tool: string;
  content: string;
  createdAt?: unknown;
};

export async function saveStudentResult(
  uid: string,
  data: {
    title: string;
    tool: string;
    content: string;
  }
) {
  const resultsRef = collection(db, "users", uid, "results");

  return addDoc(resultsRef, {
    title: data.title.trim(),
    tool: data.tool.trim(),
    content: data.content.trim(),
    createdAt: serverTimestamp(),
  });
}

export async function getStudentResults(uid: string) {
  const resultsRef = collection(db, "users", uid, "results");

  const resultsQuery = query(
    resultsRef,
    orderBy("createdAt", "desc"),
    limit(100)
  );

  const snapshot = await getDocs(resultsQuery);

  return snapshot.docs.map((item) => ({
    id: item.id,
    ...(item.data() as Omit<StudentResult, "id">),
  }));
}

export async function deleteStudentResult(
  uid: string,
  resultId: string
) {
  await deleteDoc(doc(db, "users", uid, "results", resultId));
}
