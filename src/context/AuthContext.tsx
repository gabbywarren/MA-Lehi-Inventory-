import React, { createContext, useContext, useEffect, useMemo, useState } from 'react';
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  signInWithPopup,
  signOut as firebaseSignOut,
} from 'firebase/auth';
import { auth, googleProvider, isFirebaseConfigured } from '../lib/firebase';
import type { AuthSession, StaffMember } from '../types/inventory';

const LOCAL_AUTH_KEY = 'lehi_ma_auth_session_v1';
const SELECTED_STAFF_KEY = 'lehi_ma_selected_staff_v1';

interface AuthContextValue {
  session: AuthSession | null;
  loading: boolean;
  authError: string | null;
  selectedStaff: StaffMember | null;
  isFirebaseMode: boolean;
  signInWithGoogle: () => Promise<void>;
  signInWithWorkEmail: (email: string, password: string) => Promise<void>;
  signOut: () => Promise<void>;
  selectStaff: (member: StaffMember) => void;
  clearSelectedStaff: () => void;
  clearAuthError: () => void;
}

const AuthContext = createContext<AuthContextValue | null>(null);

function isAllowedMtecEmail(email: string | null | undefined): boolean {
  if (!email) return false;
  return /@mtec\.edu$/i.test(email.trim());
}

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [session, setSession] = useState<AuthSession | null>(() => {
    if (isFirebaseConfigured) return null;
    try {
      const raw = localStorage.getItem(LOCAL_AUTH_KEY);
      return raw ? (JSON.parse(raw) as AuthSession) : null;
    } catch {
      return null;
    }
  });
  const [loading, setLoading] = useState<boolean>(isFirebaseConfigured);
  const [authError, setAuthError] = useState<string | null>(null);

  const [selectedStaff, setSelectedStaff] = useState<StaffMember | null>(() => {
    try {
      const raw = localStorage.getItem(SELECTED_STAFF_KEY);
      return raw ? (JSON.parse(raw) as StaffMember) : null;
    } catch {
      return null;
    }
  });

  useEffect(() => {
    if (!isFirebaseConfigured || !auth) {
      setLoading(false);
      return;
    }

    const unsub = onAuthStateChanged(auth, async (user) => {
      if (!user) {
        setSession(null);
        setLoading(false);
        return;
      }

      const email = user.email ?? '';
      if (!isAllowedMtecEmail(email)) {
        await firebaseSignOut(auth!);
        setSession(null);
        setAuthError(
          `Access is restricted to @mtec.edu campus accounts. Signed-in email "${email}" is not an @mtec.edu address.`,
        );
        setLoading(false);
        return;
      }

      setSession({
        uid: user.uid,
        email,
        displayName: user.displayName || email.split('@')[0],
        authMode: 'google',
      });
      setAuthError(null);
      setLoading(false);
    });

    return () => unsub();
  }, []);

  const signInLocalWorkEmail = (email: string) => {
    const trimmed = email.trim().toLowerCase();
    const demoSession: AuthSession = {
      uid: `local-${trimmed}`,
      email: trimmed,
      displayName: trimmed.split('@')[0],
      authMode: 'demo_local',
    };
    setSession(demoSession);
    localStorage.setItem(LOCAL_AUTH_KEY, JSON.stringify(demoSession));
    setAuthError(null);
  };

  const signInWithGoogle = async () => {
    setAuthError(null);
    if (!isFirebaseConfigured || !auth || !googleProvider) {
      signInLocalWorkEmail('gabby@mtec.edu');
      return;
    }
    try {
      await signInWithPopup(auth, googleProvider);
    } catch (err) {
      const msg = err instanceof Error ? err.message : 'Google Sign-In failed.';
      setAuthError(msg);
    }
  };

  const signInWithWorkEmail = async (email: string, password: string) => {
    setAuthError(null);
    const trimmed = email.trim();
    if (!isAllowedMtecEmail(trimmed)) {
      setAuthError(
        'Please sign in using your @mtec.edu work email address (e.g., name@mtec.edu).',
      );
      return;
    }
    if (!isFirebaseConfigured || !auth) {
      signInLocalWorkEmail(trimmed);
      return;
    }
    try {
      await signInWithEmailAndPassword(auth, trimmed, password);
    } catch (err) {
      const msg =
        err instanceof Error
          ? err.message
          : 'Unable to sign in with that work email and password.';
      setAuthError(msg);
    }
  };

  const signOut = async () => {
    setAuthError(null);
    if (isFirebaseConfigured && auth) {
      await firebaseSignOut(auth);
    }
    setSession(null);
    setSelectedStaff(null);
    localStorage.removeItem(LOCAL_AUTH_KEY);
    localStorage.removeItem(SELECTED_STAFF_KEY);
  };

  const selectStaff = (member: StaffMember) => {
    setSelectedStaff(member);
    localStorage.setItem(SELECTED_STAFF_KEY, JSON.stringify(member));
  };

  const clearSelectedStaff = () => {
    setSelectedStaff(null);
    localStorage.removeItem(SELECTED_STAFF_KEY);
  };

  const value = useMemo<AuthContextValue>(
    () => ({
      session,
      loading,
      authError,
      selectedStaff,
      isFirebaseMode: isFirebaseConfigured,
      signInWithGoogle,
      signInWithWorkEmail,
      signOut,
      selectStaff,
      clearSelectedStaff,
      clearAuthError: () => setAuthError(null),
    }),
    [session, loading, authError, selectedStaff],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}
