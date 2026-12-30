import {
  signInWithPopup,
  GoogleAuthProvider,
  onAuthStateChanged,
  signOut,
  User
} from "firebase/auth";
import { auth } from "./firebase";

export { auth };

const calendarProvider = new GoogleAuthProvider();
calendarProvider.addScope("https://www.googleapis.com/auth/calendar.events");
calendarProvider.addScope("https://www.googleapis.com/auth/calendar.readonly");
calendarProvider.setCustomParameters({
  prompt: "select_account"
});

let isSigningIn = false;
// Keep the Google Calendar OAuth access token in memory only (never in localStorage/sessionStorage).
let cachedAccessToken: string | null = null;

function notifyTokenChanged(token: string | null) {
  if (typeof window !== "undefined") {
    try {
      window.dispatchEvent(new CustomEvent("gcal_token_changed", { detail: { token } }));
    } catch {
      // Ignore event dispatch errors
    }
  }
}

export const initGoogleAuth = (
  onAuthSuccess?: (user: User, token: string) => void,
  onAuthFailure?: () => void
) => {
  if (!auth) {
    if (onAuthFailure) onAuthFailure();
    return () => {};
  }

  return onAuthStateChanged(auth, async (user: User | null) => {
    if (user) {
      if (cachedAccessToken) {
        if (onAuthSuccess) onAuthSuccess(user, cachedAccessToken);
      } else if (!isSigningIn) {
        if (onAuthFailure) onAuthFailure();
      }
    } else {
      cachedAccessToken = null;
      notifyTokenChanged(null);
      if (onAuthFailure) onAuthFailure();
    }
  });
};

export const googleSignIn = async (loginHint?: string): Promise<{ user: User; accessToken: string }> => {
  if (!auth) {
    throw new Error("Google Sign-In is unavailable because Firebase Auth is not configured.");
  }

  try {
    isSigningIn = true;
    const params: Record<string, string> = { prompt: "select_account" };
    if (loginHint && loginHint.includes("@")) {
      params.login_hint = loginHint;
    }
    calendarProvider.setCustomParameters(params);

    const result = await signInWithPopup(auth, calendarProvider);
    const credential = GoogleAuthProvider.credentialFromResult(result);
    if (!credential?.accessToken) {
      throw new Error("Failed to get Google Calendar access token from sign-in");
    }

    cachedAccessToken = credential.accessToken;
    notifyTokenChanged(cachedAccessToken);
    return { user: result.user, accessToken: cachedAccessToken };
  } catch (error: any) {
    console.error("Google Sign in error:", error);
    throw error;
  } finally {
    isSigningIn = false;
  }
};

export const getCachedAccessToken = (): string | null => {
  return cachedAccessToken;
};

export const setCachedAccessToken = (token: string | null) => {
  cachedAccessToken = token;
  notifyTokenChanged(token);
};

/**
 * Disconnects only the Google Calendar API access token without signing the user
 * out of their main app account (Firebase Auth).
 */
export const disconnectGoogleCalendar = () => {
  cachedAccessToken = null;
  notifyTokenChanged(null);
};

export const googleLogout = async () => {
  if (auth) {
    await signOut(auth);
  }
  cachedAccessToken = null;
  notifyTokenChanged(null);
};
