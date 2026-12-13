
import {
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import { getAuth } from "firebase-admin/auth";
import { getFirestore } from "firebase-admin/firestore";

function getAdminApp() {
  const existing = getApps().find(
    (app) => app.name === "acadeon-admin"
  );

  if (existing) return existing;

  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (!raw) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_JSON_MISSING");
  }

  let account: Record<string, unknown>;

  try {
    account = JSON.parse(raw);
  } catch {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_INVALID_JSON");
  }

  const projectId = account.project_id;
  const clientEmail = account.client_email;
  const privateKey = account.private_key;

  if (
    typeof projectId !== "string" ||
    typeof clientEmail !== "string" ||
    typeof privateKey !== "string"
  ) {
    throw new Error("FIREBASE_SERVICE_ACCOUNT_INCOMPLETE");
  }

  const expectedProject =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (expectedProject && projectId !== expectedProject) {
    throw new Error("FIREBASE_PROJECT_MISMATCH");
  }

  return initializeApp(
    {
      credential: cert({
        projectId,
        clientEmail,
        privateKey: privateKey.replace(/\\n/g, "\n"),
      }),
      projectId,
    },
    "acadeon-admin"
  );
}

export function getAdminAuth() {
  return getAuth(getAdminApp());
}

export function getAdminDb() {
  return getFirestore(getAdminApp());
}
