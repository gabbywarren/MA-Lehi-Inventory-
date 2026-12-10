import React, { useState } from 'react';
import {
  AlertCircle,
  ClipboardList,
  LogIn,
  Mail,
  ShieldCheck,
} from 'lucide-react';
import { useAuth } from '../context/AuthContext';

export function AuthScreen() {
  const {
    signInWithGoogle,
    signInWithWorkEmail,
    authError,
    isFirebaseMode,
    clearAuthError,
  } = useAuth();

  const [showEmailForm, setShowEmailForm] = useState(false);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);

  const handleGoogle = async () => {
    setSubmitting(true);
    try {
      await signInWithGoogle();
    } finally {
      setSubmitting(false);
    }
  };

  const handleEmailSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSubmitting(true);
    try {
      await signInWithWorkEmail(email, password);
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen bg-gradient-to-br from-[#EFEFF1] via-mtech-soft/45 to-[#E8E8EB] flex flex-col items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-md bg-white rounded-3xl shadow-xl border border-silver-1/70 overflow-hidden">
        {/* Top brand header — Official MTECH Maroon */}
        <div className="bg-mtech px-6 py-8 text-white border-b-4 border-silver-1/50">
          <div className="flex items-center gap-3 mb-3">
            <div className="w-12 h-12 rounded-2xl bg-white/15 backdrop-blur flex items-center justify-center border border-silver-1/40">
              <ClipboardList className="w-7 h-7 text-white" />
            </div>
            <div>
              <p className="text-xs font-bold uppercase tracking-widest text-silver-2">
                MTECH · Mountainland Technical College
              </p>
              <h1 className="text-xl font-extrabold leading-tight">
                Lehi MA Lab Supply Inventory
              </h1>
            </div>
          </div>
          <p className="text-sm text-white/90 leading-relaxed">
            Sign in with your <strong className="text-white">@mtec.edu</strong> work email to log supplies, flag reorders, and track lab inventory.
          </p>
        </div>

        <div className="p-6 space-y-5">
          {!isFirebaseMode && (
            <div className="rounded-2xl bg-[#F4F4F5] border border-silver-1 p-3.5 text-xs text-slate-800 leading-relaxed">
              <p className="font-semibold text-slate-950 mb-0.5">
                Local Campus Preview Mode (All 238 Lehi Excel Items Loaded)
              </p>
              <p>
                Work email sign-in is enforced for <code className="bg-white px-1 py-0.5 rounded font-mono text-[11px] border border-silver-2">@mtec.edu</code>. Connect Firebase in <code className="bg-white px-1 py-0.5 rounded font-mono text-[11px] border border-silver-2">.env.local</code> when ready for live multi-device syncing.
              </p>
            </div>
          )}

          {authError && (
            <div className="rounded-2xl bg-red-50 border border-red-200 p-3.5 flex items-start gap-2.5 text-sm text-red-800">
              <AlertCircle className="w-5 h-5 shrink-0 mt-0.5 text-red-600" />
              <div className="flex-1">
                <p className="font-medium">{authError}</p>
                <button
                  type="button"
                  onClick={clearAuthError}
                  className="text-xs font-semibold underline mt-1 text-red-700 cursor-pointer"
                >
                  Dismiss
                </button>
              </div>
            </div>
          )}

          {/* Primary Google @mtec.edu button */}
          <button
            type="button"
            onClick={handleGoogle}
            disabled={submitting}
            className="w-full min-h-[56px] px-5 py-3.5 rounded-2xl bg-mtech hover:bg-mtech-dark active:scale-[0.99] text-white font-semibold text-base shadow-md shadow-mtech/20 flex items-center justify-center gap-3 transition cursor-pointer disabled:opacity-60"
          >
            <LogIn className="w-5 h-5" />
            <span>Continue with @mtec.edu Google</span>
          </button>

          <div className="relative flex items-center py-1">
            <div className="flex-grow border-t border-silver-2" />
            <span className="px-3 text-xs font-medium text-slate-400 uppercase tracking-wider">
              or enter work email
            </span>
            <div className="flex-grow border-t border-silver-2" />
          </div>

          {!showEmailForm ? (
            <button
              type="button"
              onClick={() => setShowEmailForm(true)}
              className="w-full min-h-[52px] px-4 py-3 rounded-2xl border-2 border-silver-2 hover:border-mtech hover:bg-mtech-soft/50 text-slate-800 font-semibold text-sm flex items-center justify-center gap-2.5 transition cursor-pointer"
            >
              <Mail className="w-5 h-5 text-mtech" />
              <span>Sign in with @mtec.edu Work Email</span>
            </button>
          ) : (
            <form
              onSubmit={handleEmailSubmit}
              className="space-y-3.5 bg-[#F6F6F7] p-4 rounded-2xl border border-silver-2"
            >
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-600 flex items-center gap-1.5">
                  <Mail className="w-4 h-4 text-mtech" />
                  MTECH Work Email Sign-In
                </span>
                <button
                  type="button"
                  onClick={() => setShowEmailForm(false)}
                  className="text-xs text-slate-500 hover:text-slate-700 font-medium cursor-pointer"
                >
                  Cancel
                </button>
              </div>
              <div>
                <label className="block text-xs font-semibold text-slate-600 mb-1">
                  Work Email (@mtec.edu)
                </label>
                <input
                  type="email"
                  required
                  autoFocus
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="yourname@mtec.edu"
                  className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border border-silver-1 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-mtech"
                />
              </div>
              {isFirebaseMode && (
                <div>
                  <label className="block text-xs font-semibold text-slate-600 mb-1">
                    Password
                  </label>
                  <input
                    type="password"
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter your password"
                    className="w-full min-h-[46px] px-3.5 rounded-xl bg-white border border-silver-1 text-sm font-medium focus:outline-none focus:ring-2 focus:ring-mtech"
                  />
                </div>
              )}
              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[48px] rounded-xl bg-slate-900 hover:bg-slate-800 text-white font-semibold text-sm transition cursor-pointer disabled:opacity-60"
              >
                Sign In with Work Email
              </button>
            </form>
          )}

          <div className="pt-2 flex items-center justify-center gap-2 text-xs text-slate-500">
            <ShieldCheck className="w-4 h-4 text-mtech shrink-0" />
            <span>Restricted to @mtec.edu staff accounts · Stays signed in</span>
          </div>
        </div>
      </div>
    </div>
  );
}
