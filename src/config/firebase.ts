import { initializeApp, getApps, getApp, FirebaseApp } from 'firebase/app';
import {
  getAuth,
  Auth,
  setPersistence,
  browserLocalPersistence,
  inMemoryPersistence,
  connectAuthEmulator,
} from 'firebase/auth';
import {
  getFirestore,
  Firestore,
  connectFirestoreEmulator,
  doc,
  getDocFromServer,
} from 'firebase/firestore';
import { getFunctions, Functions, connectFunctionsEmulator } from 'firebase/functions';
import firebaseAppletConfig from '../../firebase-applet-config.json';

const env = (import.meta.env ?? {}) as Record<string, string | undefined>;

// Only use emulators when explicitly enabled via env var (must strictly equal 'true')
const useEmulators = env.VITE_USE_FIREBASE_EMULATOR === 'true';

// Use explicit env config (e.g. supervision-fund) when present; otherwise fall back to provisioned applet config
const hasEnvConfig = Boolean(env.VITE_FIREBASE_API_KEY && env.VITE_FIREBASE_PROJECT_ID);

const projectId = useEmulators
  ? 'supervision-fund'
  : hasEnvConfig
    ? env.VITE_FIREBASE_PROJECT_ID
    : firebaseAppletConfig.projectId;

export const firebaseConfig = {
  apiKey: hasEnvConfig ? env.VITE_FIREBASE_API_KEY : firebaseAppletConfig.apiKey,
  authDomain: useEmulators
    ? 'localhost:9199'
    : hasEnvConfig
      ? env.VITE_FIREBASE_AUTH_DOMAIN
      : firebaseAppletConfig.authDomain,
  projectId,
  storageBucket: hasEnvConfig ? env.VITE_FIREBASE_STORAGE_BUCKET : firebaseAppletConfig.storageBucket,
  messagingSenderId: hasEnvConfig
    ? env.VITE_FIREBASE_MESSAGING_SENDER_ID
    : firebaseAppletConfig.messagingSenderId,
  appId: hasEnvConfig ? env.VITE_FIREBASE_APP_ID : firebaseAppletConfig.appId,
  firestoreDatabaseId: useEmulators
    ? undefined
    : hasEnvConfig
      ? env.VITE_FIREBASE_DATABASE_ID || undefined
      : firebaseAppletConfig.firestoreDatabaseId,
};

let app: FirebaseApp;
const existingDefault = getApps().find((a) => a.name === '[DEFAULT]');
if (!existingDefault) {
  app = initializeApp(firebaseConfig);
} else {
  app = existingDefault;
}

export const auth: Auth = getAuth(app);
setPersistence(auth, browserLocalPersistence).catch((err) => {
  console.warn('[FirebaseConfig] Failed to set browserLocalPersistence:', err);
});

let secondaryAuthInstance: Auth | null = null;

/**
 * Secondary Firebase Auth instance using in-memory persistence so an Admin
 * creating a new user never replaces or signs out their own active session.
 */
export function getSecondaryAuth(): Auth {
  if (secondaryAuthInstance) return secondaryAuthInstance;
  const workerName = 'user-provisioning-worker';
  const existingWorker = getApps().find((a) => a.name === workerName);
  const workerApp = existingWorker ?? initializeApp(firebaseConfig, workerName);
  const workerAuth = getAuth(workerApp);
  setPersistence(workerAuth, inMemoryPersistence).catch(() => {});
  if (useEmulators) {
    try {
      connectAuthEmulator(workerAuth, 'http://127.0.0.1:9199', { disableWarnings: true });
    } catch {
      // Ignore if already connected
    }
  }
  secondaryAuthInstance = workerAuth;
  return workerAuth;
}

export const db: Firestore = firebaseConfig.firestoreDatabaseId
  ? getFirestore(app, firebaseConfig.firestoreDatabaseId)
  : getFirestore(app);

export const functions: Functions = getFunctions(app, 'us-central1');

if (useEmulators) {
  console.log('[FirebaseConfig] Connecting to emulators...');
  connectFirestoreEmulator(db, '127.0.0.1', 8081);
  connectAuthEmulator(auth, 'http://127.0.0.1:9199', { disableWarnings: true });
  connectFunctionsEmulator(functions, '127.0.0.1', 5002);
  console.log('[FirebaseConfig] Connected to emulators');
}

export async function testConnection(): Promise<void> {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}
testConnection();

export enum OperationType {
  CREATE = 'create',
  UPDATE = 'update',
  DELETE = 'delete',
  LIST = 'list',
  GET = 'get',
  WRITE = 'write',
}

export interface FirestoreErrorInfo {
  error: string;
  operationType: OperationType;
  path: string | null;
  authInfo: {
    userId?: string | null;
    email?: string | null;
    emailVerified?: boolean | null;
    isAnonymous?: boolean | null;
    tenantId?: string | null;
    providerInfo?: {
      providerId?: string | null;
      email?: string | null;
    }[];
  };
}

export function handleFirestoreError(
  error: unknown,
  operationType: OperationType,
  path: string | null
): never {
  const errInfo: FirestoreErrorInfo = {
    error: error instanceof Error ? error.message : String(error),
    authInfo: {
      userId: auth.currentUser?.uid,
      email: auth.currentUser?.email,
      emailVerified: auth.currentUser?.emailVerified,
      isAnonymous: auth.currentUser?.isAnonymous,
      tenantId: auth.currentUser?.tenantId,
      providerInfo:
        auth.currentUser?.providerData?.map((provider) => ({
          providerId: provider.providerId,
          email: provider.email,
        })) || [],
    },
    operationType,
    path,
  };
  console.error('Firestore Error: ', JSON.stringify(errInfo));
  throw new Error(JSON.stringify(errInfo));
}

export { app };
export default app;