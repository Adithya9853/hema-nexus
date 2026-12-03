import { initializeApp, getApps } from 'firebase-admin/app';
import { getAuth, type DecodedIdToken } from 'firebase-admin/auth';
import firebaseConfig from '../../firebase-applet-config.json' with { type: 'json' };

const primaryProjectId =
  process.env.FIREBASE_PROJECT_ID?.trim() ||
  process.env.VITE_FIREBASE_PROJECT_ID?.trim() ||
  firebaseConfig.projectId;

const defaultApp = getApps().length
  ? getApps()[0]
  : initializeApp({
      projectId: primaryProjectId,
    });

export const adminAuth = getAuth(defaultApp);

let appletAdminAuth: ReturnType<typeof getAuth> | null = null;
if (
  firebaseConfig.projectId &&
  firebaseConfig.projectId !== primaryProjectId
) {
  const existingApplet = getApps().find(
    (app) => app.name === 'ai-studio-applet-auth',
  );
  const appletApp =
    existingApplet ||
    initializeApp(
      { projectId: firebaseConfig.projectId },
      'ai-studio-applet-auth',
    );
  appletAdminAuth = getAuth(appletApp);
}

export async function verifyFirebaseIdToken(
  token: string,
): Promise<DecodedIdToken> {
  try {
    return await adminAuth.verifyIdToken(token);
  } catch (primaryErr) {
    if (appletAdminAuth) {
      return await appletAdminAuth.verifyIdToken(token);
    }
    throw primaryErr;
  }
}

