import { initializeApp, getApps } from 'firebase/app';
import {
  getAuth,
  GoogleAuthProvider,
  browserLocalPersistence,
  setPersistence,
  onAuthStateChanged,
  signInWithPopup,
  User,
} from 'firebase/auth';
import defaultFirebaseConfig from '../../firebase-applet-config.json';

export const WORKSPACE_SCOPES = [
  'https://www.googleapis.com/auth/drive.file',
  'https://www.googleapis.com/auth/spreadsheets',
  'https://www.googleapis.com/auth/userinfo.email',
] as const;

const firebaseConfig = {
  apiKey: import.meta.env.VITE_FIREBASE_API_KEY || defaultFirebaseConfig.apiKey,
  authDomain: import.meta.env.VITE_FIREBASE_AUTH_DOMAIN || defaultFirebaseConfig.authDomain,
  projectId: import.meta.env.VITE_FIREBASE_PROJECT_ID || defaultFirebaseConfig.projectId,
  storageBucket:
    import.meta.env.VITE_FIREBASE_STORAGE_BUCKET || defaultFirebaseConfig.storageBucket,
  appId: import.meta.env.VITE_FIREBASE_APP_ID || defaultFirebaseConfig.appId,
};

const app = getApps().length > 0 ? getApps()[0] : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
WORKSPACE_SCOPES.forEach((scope) => provider.addScope(scope));
provider.setCustomParameters({ prompt: 'select_account' });

// Login Firebase menggunakan browserLocalPersistence sehingga tetap masuk
// sampai pengguna menekan tombol Keluar. Token Google disimpan di localStorage
// agar tetap tersedia setelah tab/browser ditutup; token tetap dibatasi 50 menit.
const TOKEN_SESSION_KEY = 'bank_soal_google_workspace_token_v1';
const TOKEN_MAX_AGE_MS = 50 * 60 * 1000;

function readSessionToken(): string | null {
  try {
    const raw = localStorage.getItem(TOKEN_SESSION_KEY);
    if (!raw) return null;
    const saved = JSON.parse(raw) as { token?: string; savedAt?: number };
    if (
      !saved.token ||
      !saved.savedAt ||
      Date.now() - saved.savedAt >= TOKEN_MAX_AGE_MS
    ) {
      localStorage.removeItem(TOKEN_SESSION_KEY);
      return null;
    }
    return saved.token;
  } catch {
    return null;
  }
}

function storeSessionToken(token: string): void {
  try {
    localStorage.setItem(
      TOKEN_SESSION_KEY,
      JSON.stringify({ token, savedAt: Date.now() })
    );
  } catch {
    // Jika penyimpanan sesi tidak tersedia, login tetap dapat digunakan sampai refresh.
  }
}

function clearSessionToken(): void {
  try {
    sessionStorage.removeItem(TOKEN_SESSION_KEY);
  } catch {
    // Abaikan jika sessionStorage tidak tersedia.
  }
}

let isSigningIn = false;
let cachedAccessToken: string | null = readSessionToken();

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthNeeded?: (user: User | null) => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      const token = cachedAccessToken || readSessionToken();
      if (token) {
        cachedAccessToken = token;
        onAuthSuccess?.(user, token);
      } else if (!isSigningIn) {
        cachedAccessToken = null;
        onAuthNeeded?.(user);
      }
    } else {
      cachedAccessToken = null;
      clearSessionToken();
      onAuthNeeded?.(null);
    }
  });
};

export const signInWithGoogleWorkspace = async (): Promise<{
  user: User;
  accessToken: string;
}> => {
  try {
    isSigningIn = true;
    await setPersistence(auth, browserLocalPersistence);
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Token akses Google Workspace tidak diterima. Silakan coba masuk kembali.');
    }
    cachedAccessToken = credential.accessToken;
    storeSessionToken(cachedAccessToken);
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (err: unknown) {
    const code =
      typeof err === 'object' && err !== null && 'code' in err
        ? String((err as { code?: unknown }).code)
        : '';
    if (code === 'auth/unauthorized-domain') {
      const host = typeof window !== 'undefined' ? window.location.hostname : 'domain ini';
      throw new Error(
        `Domain "${host}" belum didaftarkan untuk login Google. Tambahkan "${host}" di Firebase Console > Authentication > Settings > Authorized domains (gratis).`
      );
    }
    if (code === 'auth/popup-closed-by-user') {
      throw new Error('Jendela login Google ditutup sebelum selesai.');
    }
    throw err;
  } finally {
    isSigningIn = false;
  }
};

export const getWorkspaceAccessToken = (): string | null => {
  if (!cachedAccessToken) cachedAccessToken = readSessionToken();
  return cachedAccessToken;
};

export const signOutGoogleWorkspace = async (): Promise<void> => {
  cachedAccessToken = null;
  clearSessionToken();
  await auth.signOut();
};
