import { initializeApp, getApps, getApp } from 'firebase/app';
import { getAuth, signInWithPopup, GoogleAuthProvider, onAuthStateChanged, User } from 'firebase/auth';
import firebaseConfig from './firebase-applet-config.json';

const app = getApps().length > 0 ? getApp() : initializeApp(firebaseConfig);
const auth = getAuth(app);

const provider = new GoogleAuthProvider();
provider.addScope('https://www.googleapis.com/auth/drive.file');

// Google OAuth access tokens typically expire in 60 minutes; reuse for up to 50 minutes
const TOKEN_TTL_MS = 50 * 60 * 1000;

let isSigningIn = false;
let cachedAccessToken: string | null = null;
let cachedTokenExpiresAt = 0;

function hasValidCachedToken(): boolean {
  return Boolean(cachedAccessToken && Date.now() < cachedTokenExpiresAt);
}

export const clearCachedAccessToken = (): void => {
  cachedAccessToken = null;
  cachedTokenExpiresAt = 0;
};

export const initAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  return onAuthStateChanged(auth, (user: User | null) => {
    if (user) {
      if (hasValidCachedToken() && cachedAccessToken) {
        onAuthSuccess?.(user, cachedAccessToken);
      } else if (!isSigningIn) {
        clearCachedAccessToken();
        onAuthFailure?.();
      }
    } else {
      clearCachedAccessToken();
      onAuthFailure?.();
    }
  });
};

export const googleSignIn = async (
  forceRefresh = false
): Promise<{ user: User; accessToken: string } | null> => {
  if (!forceRefresh && auth.currentUser && hasValidCachedToken() && cachedAccessToken) {
    return { user: auth.currentUser, accessToken: cachedAccessToken };
  }

  try {
    isSigningIn = true;
    const result = await signInWithPopup(auth, provider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error('Failed to get access token from Firebase Auth');
    }

    cachedAccessToken = credential.accessToken;
    cachedTokenExpiresAt = Date.now() + TOKEN_TTL_MS;
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error) {
    clearCachedAccessToken();
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getAccessToken = async (): Promise<string | null> => {
  return hasValidCachedToken() ? cachedAccessToken : null;
};

export const logout = async (): Promise<void> => {
  await auth.signOut();
  clearCachedAccessToken();
};
