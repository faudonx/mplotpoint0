import { initializeApp } from 'firebase/app';
import { getAuth, GoogleAuthProvider, type User } from 'firebase/auth';
import {
  getFirestore,
  doc,
  getDoc,
  getDocFromServer,
  setDoc,
  serverTimestamp,
} from 'firebase/firestore';
import firebaseConfig from '../../firebase-applet-config.json';

const app = initializeApp(firebaseConfig);
export const db = getFirestore(app, firebaseConfig.firestoreDatabaseId);
export const auth = getAuth(app);
export const googleProvider = new GoogleAuthProvider();
googleProvider.setCustomParameters({ prompt: 'select_account' });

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

async function testConnection() {
  try {
    await getDocFromServer(doc(db, 'test', 'connection'));
  } catch (error) {
    if (error instanceof Error && error.message.includes('the client is offline')) {
      console.error('Please check your Firebase configuration.');
    }
  }
}

if (typeof window !== 'undefined') {
  testConnection();
}

export async function isNicknameAvailable(nickname: string): Promise<boolean> {
  const clean = nickname.trim().toLowerCase().slice(0, 40);
  if (!clean || !/^[a-zA-Z0-9_.-]+$/.test(clean)) return false;
  try {
    const snap = await getDoc(doc(db, 'nicknames', clean));
    return !snap.exists();
  } catch {
    return false;
  }
}

export async function ensureGoogleUserProfile(user: User) {
  if (!user) return;
  const userPath = `users/${user.uid}`;
  try {
    const userDocRef = doc(db, 'users', user.uid);
    const userDoc = await getDoc(userDocRef);

    if (!userDoc.exists()) {
      const displayName = (user.displayName || user.email?.split('@')[0] || 'User').slice(0, 120);
      const firstName = displayName.split(' ')[0] || '';
      const cleanBase =
        firstName.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 28) ||
        user.email?.split('@')[0]?.toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 28) ||
        'user';

      let nickname = cleanBase;
      let counter = 1;
      while (counter <= 10) {
        const available = await isNicknameAvailable(nickname);
        if (available) break;
        nickname = `${cleanBase}${counter}`.slice(0, 40);
        counter++;
      }

      if (!(await isNicknameAvailable(nickname))) {
        nickname = `${cleanBase.slice(0, 30)}_${user.uid.slice(0, 6).toLowerCase()}`;
      }

      await setDoc(userDocRef, {
        fullName: displayName,
        nickname,
        email: (user.email || `${user.uid}@users.local`).slice(0, 160),
        photoURL: user.photoURL ? user.photoURL.slice(0, 500) : null,
        provider: 'google',
        createdAt: serverTimestamp(),
      });

      try {
        await setDoc(doc(db, 'nicknames', nickname.toLowerCase()), {
          uid: user.uid,
          createdAt: serverTimestamp(),
        });
      } catch {
        // Non-blocking handle reservation
      }
    }
  } catch (err) {
    handleFirestoreError(err, OperationType.WRITE, userPath);
  }
}
