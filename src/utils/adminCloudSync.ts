import { db, auth, isFirebaseEnabled, waitForAuthReady, doc, getDoc, setDoc } from '../firebase';
import { getAdminHeaders, safeParseJson } from './authFetch';

export async function backupAdminVaultToFirestore(): Promise<boolean> {
  if (!isFirebaseEnabled || !auth?.currentUser) return false;
  try {
    const res = await fetch('/api/admin/vault-export', {
      credentials: 'same-origin',
      headers: getAdminHeaders()
    });
    const parsed = await safeParseJson<{ success?: boolean; cred?: any }>(res);
    if (parsed.ok && parsed.data?.cred?.salt && parsed.data?.cred?.hash) {
      await setDoc(doc(db, 'admins', 'passcode_vault'), parsed.data.cred, { merge: true });
      return true;
    }
  } catch {
    // Non-admin Firebase user or offline: ignore gracefully
  }
  return false;
}

export async function restoreAdminVaultFromFirestore(): Promise<{
  restored: boolean;
  requiresSetup?: boolean;
  authenticated?: boolean;
} | null> {
  if (!isFirebaseEnabled) return null;
  try {
    await waitForAuthReady();
    if (!auth?.currentUser) return null;
    const vaultSnap = await getDoc(doc(db, 'admins', 'passcode_vault'));
    if (!vaultSnap.exists()) return { restored: false };
    const cred = vaultSnap.data();
    if (!cred?.salt || !cred?.hash) return { restored: false };
    const idToken = await auth.currentUser.getIdToken();
    const res = await fetch('/api/admin/firebase-restore', {
      method: 'POST',
      credentials: 'same-origin',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({ idToken, cred })
    });
    const parsed = await safeParseJson<{
      success?: boolean;
      claimed?: boolean;
      requiresSetup?: boolean;
      authenticated?: boolean;
    }>(res);
    if (parsed.ok && parsed.data?.success) {
      return {
        restored: Boolean(parsed.data.claimed),
        requiresSetup: parsed.data.requiresSetup,
        authenticated: parsed.data.authenticated
      };
    }
  } catch {
    // Ignore if user isn't admin in Firestore
  }
  return null;
}
