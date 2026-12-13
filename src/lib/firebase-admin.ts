
import {
  cert,
  getApps,
  initializeApp,
} from "firebase-admin/app";

import {
  getAuth,
} from "firebase-admin/auth";

import {
  getFirestore,
} from "firebase-admin/firestore";

function readServiceAccount() {
  const raw = process.env.FIREBASE_SERVICE_ACCOUNT_JSON;

  if (!raw) {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON is not configured."
    );
  }

  let parsed: Record<string, unknown>;

  try {
    parsed = JSON.parse(raw);
  } catch {
    throw new Error(
      "FIREBASE_SERVICE_ACCOUNT_JSON is not valid JSON."
    );
  }

  const projectId = parsed.project_id;
  const clientEmail = parsed.client_email;
  const privateKey = parsed.private_key;

  if (
    typeof projectId !== "string" ||
    typeof clientEmail !== "string" ||
    typeof privateKey !== "string"
  ) {
    throw new Error(
      "Firebase service account fields are incomplete."
    );
  }

  const expectedProjectId =
    process.env.NEXT_PUBLIC_FIREBASE_PROJECT_ID;

  if (
    expectedProjectId &&
    projectId !== expectedProjectId
  ) {
    throw new Error(
      "Firebase service account project does not match the app."
    );
  }

  return {
    projectId,
    clientEmail,
    privateKey: privateKey.replace(/\\n/g, "\n"),
  };
}

const existingApp = getApps().find(
  (app) => app.name === "acadeon-admin"
);

const adminApp =
  existingApp ??
  (() => {
    const serviceAccount = readServiceAccount();

    return initializeApp(
      {
        credential: cert(serviceAccount),
        projectId: serviceAccount.projectId,
      },
      "acadeon-admin"
    );
  })();

export const adminAuth = getAuth(adminApp);
export const adminDb = getFirestore(adminApp);
