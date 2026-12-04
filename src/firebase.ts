import { initializeApp } from 'firebase/app';
import {
  initializeFirestore,
  setLogLevel,
  collection as fsCollection,
  doc as fsDoc,
  onSnapshot as fsOnSnapshot,
  setDoc as fsSetDoc,
  addDoc as fsAddDoc,
  updateDoc as fsUpdateDoc,
  deleteDoc as fsDeleteDoc,
  query as fsQuery,
  where as fsWhere,
  limit as fsLimit,
  getDocs as fsGetDocs,
  getDocsFromServer as fsGetDocsFromServer,
  getDoc as fsGetDoc,
  increment as fsIncrement,
  runTransaction as fsRunTransaction,
  serverTimestamp as fsServerTimestamp,
  Timestamp
} from 'firebase/firestore';
import { getAuth } from 'firebase/auth';

const getMetaEnv = () => {
  const globalEnv = (typeof window !== 'undefined' && (window as any).ENV) || {};
  const viteEnv = (import.meta as any).env || {};

  const merged = { ...viteEnv };

  for (const key of Object.keys(globalEnv)) {
    if (globalEnv[key] && typeof globalEnv[key] === 'string' && globalEnv[key].trim().length > 0) {
      merged[key] = globalEnv[key].trim();
    }
  }
  return merged;
};

const metaEnv = getMetaEnv();

const rawConfig = {
  apiKey: metaEnv.VITE_FIREBASE_API_KEY,
  authDomain: metaEnv.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: metaEnv.VITE_FIREBASE_PROJECT_ID,
  storageBucket: metaEnv.VITE_FIREBASE_STORAGE_BUCKET,
  messagingSenderId: metaEnv.VITE_FIREBASE_MESSAGING_SENDER_ID,
  appId: metaEnv.VITE_FIREBASE_APP_ID,
};

const hasValidFirebaseConfig = Boolean(
  rawConfig.apiKey &&
  rawConfig.apiKey.trim() !== '' &&
  rawConfig.projectId &&
  rawConfig.projectId.trim() !== '' &&
  rawConfig.appId &&
  rawConfig.appId.trim() !== ''
);

try {
  setLogLevel('silent');
} catch (e) {
  // Ignore if setLogLevel is already initialized
}

const FALLBACK_MARK = '__systroFallbackFirestore';

const isFallbackTarget = (obj: any): boolean =>
  !isFirebaseEnabled || !obj || (typeof obj === 'object' && Boolean(obj[FALLBACK_MARK]));

const createFallbackDb = () =>
  new Proxy(
    {
      [FALLBACK_MARK]: true,
      type: 'fallback-firestore',
    } as Record<string | symbol, any>,
    {
      get: (target, prop) => {
        if (prop in target) return target[prop];
        return () => ({
          [FALLBACK_MARK]: true,
          id: 'dummy',
          onSnapshot: () => () => {},
          subscribe: () => () => {},
        });
      },
    }
  );

const createFallbackAuth = () =>
  new Proxy(
    {
      currentUser: null,
      app: { options: { apiKey: '' } },
    },
    {
      get: (target, prop) => {
        if (prop in target) return (target as any)[prop];
        return () => Promise.resolve({});
      },
    }
  );

let app: any;
let db: any;
let auth: any;
let isFirebaseEnabled = false;

if (hasValidFirebaseConfig) {
  try {
    app = initializeApp({
      apiKey: rawConfig.apiKey.trim(),
      authDomain: rawConfig.authDomain?.trim() || `${rawConfig.projectId.trim()}.firebaseapp.com`,
      projectId: rawConfig.projectId.trim(),
      storageBucket: rawConfig.storageBucket?.trim() || `${rawConfig.projectId.trim()}.appspot.com`,
      messagingSenderId: rawConfig.messagingSenderId?.trim() || '',
      appId: rawConfig.appId.trim(),
    });
    const dbId = metaEnv.VITE_FIREBASE_DATABASE_ID || '(default)';
    db = initializeFirestore(
      app,
      {
        experimentalForceLongPolling: true,
      },
      dbId
    );
    auth = getAuth(app);
    isFirebaseEnabled = true;
  } catch (error) {
    console.error('Firebase startup initialization failed, fallback active:', error);
    app = {};
    db = createFallbackDb();
    auth = createFallbackAuth();
    isFirebaseEnabled = false;
  }
} else {
  app = {};
  db = createFallbackDb();
  auth = createFallbackAuth();
  isFirebaseEnabled = false;
}

const makeFallbackRef = (kind: string, pathSegments: string[]) => ({
  [FALLBACK_MARK]: true,
  type: kind,
  id: pathSegments[pathSegments.length - 1] || `fallback_${kind}`,
  path: pathSegments.join('/'),
});

const makeEmptyQuerySnapshot = () => ({
  empty: true,
  size: 0,
  docs: [] as any[],
  forEach: () => {},
});

export const collection = (firestore: any, path: string, ...pathSegments: string[]): any => {
  if (isFallbackTarget(firestore)) {
    return makeFallbackRef('collection', [path, ...pathSegments]);
  }
  return fsCollection(firestore, path, ...pathSegments);
};

export const doc = (firestoreOrRef: any, ...pathSegments: string[]): any => {
  if (isFallbackTarget(firestoreOrRef)) {
    return makeFallbackRef('document', pathSegments);
  }
  return fsDoc(firestoreOrRef, ...pathSegments);
};

export const where = (fieldPath: any, opStr: any, value: any): any => {
  if (!isFirebaseEnabled) {
    return { [FALLBACK_MARK]: true, type: 'where' };
  }
  return fsWhere(fieldPath, opStr, value);
};

export const limit = (n: number): any => {
  if (!isFirebaseEnabled) {
    return { [FALLBACK_MARK]: true, type: 'limit' };
  }
  return fsLimit(n);
};

export const query = (target: any, ...queryConstraints: any[]): any => {
  if (isFallbackTarget(target)) {
    return makeFallbackRef('query', [target?.path || 'query']);
  }
  const validConstraints = queryConstraints.filter((c) => c && !c[FALLBACK_MARK]);
  return fsQuery(target, ...validConstraints);
};

export const onSnapshot = (target: any, ...args: any[]): (() => void) => {
  if (isFallbackTarget(target)) {
    return () => {};
  }
  return (fsOnSnapshot as any)(target, ...args);
};

export const setDoc = async (reference: any, data: any, options?: any): Promise<void> => {
  if (isFallbackTarget(reference)) return;
  if (options !== undefined) {
    return fsSetDoc(reference, data, options);
  }
  return fsSetDoc(reference, data);
};

export const addDoc = async (reference: any, data: any): Promise<any> => {
  if (isFallbackTarget(reference)) {
    return { id: `local_${Date.now()}`, path: reference?.path || '' };
  }
  return fsAddDoc(reference, data);
};

export const updateDoc = async (reference: any, ...args: any[]): Promise<void> => {
  if (isFallbackTarget(reference)) return;
  return (fsUpdateDoc as any)(reference, ...args);
};

export const deleteDoc = async (reference: any): Promise<void> => {
  if (isFallbackTarget(reference)) return;
  return fsDeleteDoc(reference);
};

export const getDocs = async (target: any): Promise<any> => {
  if (isFallbackTarget(target)) {
    return makeEmptyQuerySnapshot();
  }
  return fsGetDocs(target);
};

export const getDocsFromServer = async (target: any): Promise<any> => {
  if (isFallbackTarget(target)) {
    return makeEmptyQuerySnapshot();
  }
  return fsGetDocsFromServer(target);
};

export const getDoc = async (reference: any): Promise<any> => {
  if (isFallbackTarget(reference)) {
    return {
      exists: () => false,
      data: () => undefined,
      id: reference?.id || 'fallback_doc',
    };
  }
  return fsGetDoc(reference);
};

export const increment = (n: number): any => {
  if (!isFirebaseEnabled) return n;
  return fsIncrement(n);
};

export const runTransaction = async (firestore: any, updateFunction: (t: any) => Promise<any>): Promise<any> => {
  if (isFallbackTarget(firestore)) return undefined;
  return fsRunTransaction(firestore, updateFunction);
};

export const serverTimestamp = (): any => {
  if (!isFirebaseEnabled) return Date.now();
  return fsServerTimestamp();
};

export { db, auth, isFirebaseEnabled, Timestamp };


