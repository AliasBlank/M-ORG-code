import React, { useEffect, useRef, useState } from 'react';
import { useQueryClient } from '@tanstack/react-query';
import { MichiganLogo } from '@/components/TopNav/MichiganLogo';
import { useAuth } from '@/contexts/AuthContext';

declare global {
  interface Window {
    google?: {
      accounts: {
        id: {
          initialize: (cfg: { client_id: string; callback: (resp: { credential?: string }) => void }) => void;
          renderButton: (el: HTMLElement, opts: Record<string, unknown>) => void;
        };
      };
    };
  }
}

export default function AuthPage() {
  const { config, login, register, loginWithGoogle } = useAuth();
  const queryClient = useQueryClient();
  const [mode, setMode] = useState<'login' | 'register'>('login');

  // Login form state
  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');

  // Register form state
  const [username, setUsername] = useState('');
  const [email, setEmail] = useState('');
  const [firstName, setFirstName] = useState('');
  const [lastName, setLastName] = useState('');
  const [regPassword, setRegPassword] = useState('');

  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const googleBtnRef = useRef<HTMLDivElement | null>(null);

  useEffect(() => {
    if (!config?.googleEnabled || !config.googleClientId) return;
    const mountButton = () => {
      if (!window.google?.accounts?.id || !googleBtnRef.current) return;
      googleBtnRef.current.innerHTML = '';
      window.google.accounts.id.initialize({
        client_id: config.googleClientId!,
        callback: async (response) => {
          if (!response.credential) return;
          setError(null);
          setSubmitting(true);
          try {
            await loginWithGoogle(response.credential);
            queryClient.clear();
          } catch (err) {
            setError(err instanceof Error ? err.message : 'Google sign-in failed.');
          } finally {
            setSubmitting(false);
          }
        },
      });
      window.google.accounts.id.renderButton(googleBtnRef.current, {
        theme: 'outline',
        size: 'large',
        width: 340,
        text: 'continue_with',
        shape: 'rectangular',
      });
    };

    if (window.google?.accounts?.id) {
      mountButton();
      return;
    }
    const existing = document.getElementById('google-gsi-script');
    if (existing) {
      existing.addEventListener('load', mountButton);
      return () => existing.removeEventListener('load', mountButton);
    }
    const script = document.createElement('script');
    script.id = 'google-gsi-script';
    script.src = 'https://accounts.google.com/gsi/client';
    script.async = true;
    script.defer = true;
    script.onload = mountButton;
    document.head.appendChild(script);
  }, [config?.googleEnabled, config?.googleClientId, loginWithGoogle, queryClient]);

  const handleLogin = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await login(identifier, password);
      queryClient.clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not sign in.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setSubmitting(true);
    try {
      await register({
        username,
        email,
        password: regPassword,
        firstName,
        lastName,
      });
      queryClient.clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not create account.');
    } finally {
      setSubmitting(false);
    }
  };

  const quickDemoLogin = async (demoUsername: string) => {
    setError(null);
    setSubmitting(true);
    try {
      await login(demoUsername, 'demo1234');
      queryClient.clear();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Demo sign-in failed.');
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div className="min-h-screen flex items-center justify-center p-4 bg-gradient-to-br from-[#001833] via-[#00274c] to-[#0a3666]">
      <div className="w-full max-w-md rounded-xl bg-white dark:bg-[#0d1d33] text-slate-900 dark:text-slate-100 shadow-2xl border border-slate-200/80 dark:border-slate-700/70 overflow-hidden">
        <div className="bg-[#00274c] px-6 py-5 flex items-center justify-between border-b-2 border-[#ffcb05]">
          <div className="flex items-center gap-3">
            <MichiganLogo />
            <div>
              <h1 className="text-lg font-bold tracking-tight text-white">M-ORG</h1>
              <p className="text-xs text-slate-300">Project Hub · Wireframe Brain &amp; Team Sharing</p>
            </div>
          </div>
          <span className="text-[11px] font-semibold px-2.5 py-0.5 rounded-full bg-[#ffcb05]/20 text-[#ffcb05] border border-[#ffcb05]/40">
            Gemini Ready
          </span>
        </div>

        <div className="p-6 space-y-5">
          <div className="grid grid-cols-2 rounded-lg bg-slate-100 dark:bg-slate-800/80 p-1">
            <button
              type="button"
              onClick={() => {
                setMode('login');
                setError(null);
              }}
              className={`py-2 text-sm font-semibold rounded-md transition ${
                mode === 'login'
                  ? 'bg-[#00274c] text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              onClick={() => {
                setMode('register');
                setError(null);
              }}
              className={`py-2 text-sm font-semibold rounded-md transition ${
                mode === 'register'
                  ? 'bg-[#00274c] text-white shadow-sm'
                  : 'text-slate-600 dark:text-slate-300 hover:text-slate-900'
              }`}
            >
              Create account
            </button>
          </div>

          {error ? (
            <div
              role="alert"
              className="rounded-lg bg-red-50 dark:bg-red-950/50 border border-red-200 dark:border-red-800 px-3.5 py-2.5 text-xs text-red-700 dark:text-red-300"
            >
              {error}
            </div>
          ) : null}

          {mode === 'login' ? (
            <form onSubmit={handleLogin} className="space-y-3.5">
              <div>
                <label htmlFor="auth-ident" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Username or email
                </label>
                <input
                  id="auth-ident"
                  type="text"
                  required
                  autoComplete="username"
                  placeholder="alex or alex@example.com"
                  value={identifier}
                  onChange={(e) => setIdentifier(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-[#00274c] focus:ring-2 focus:ring-[#ffcb05]/40"
                />
              </div>
              <div>
                <label htmlFor="auth-pw" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Password
                </label>
                <input
                  id="auth-pw"
                  type="password"
                  required
                  autoComplete="current-password"
                  placeholder="••••••••"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-[#00274c] focus:ring-2 focus:ring-[#ffcb05]/40"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#00274c] hover:bg-[#003666] text-white font-semibold py-2.5 text-sm transition disabled:opacity-60"
              >
                {submitting ? 'Signing in…' : 'Sign in'}
              </button>
            </form>
          ) : (
            <form onSubmit={handleRegister} className="space-y-3">
              <div className="grid grid-cols-2 gap-2.5">
                <div>
                  <label htmlFor="reg-first" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    First name
                  </label>
                  <input
                    id="reg-first"
                    type="text"
                    required
                    placeholder="Alex"
                    value={firstName}
                    onChange={(e) => setFirstName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-[#00274c]"
                  />
                </div>
                <div>
                  <label htmlFor="reg-last" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                    Last name
                  </label>
                  <input
                    id="reg-last"
                    type="text"
                    placeholder="Rivera"
                    value={lastName}
                    onChange={(e) => setLastName(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-[#00274c]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="reg-username" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Username <span className="font-normal text-slate-500">(used for sharing projects)</span>
                </label>
                <div className="relative">
                  <span className="absolute left-3 top-2 text-sm text-slate-400">@</span>
                  <input
                    id="reg-username"
                    type="text"
                    required
                    placeholder="yourname"
                    value={username}
                    onChange={(e) => setUsername(e.target.value)}
                    className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 pl-7 pr-3 py-2 text-sm outline-none focus:border-[#00274c]"
                  />
                </div>
              </div>
              <div>
                <label htmlFor="reg-email" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Email
                </label>
                <input
                  id="reg-email"
                  type="email"
                  required
                  placeholder="you@example.com"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-[#00274c]"
                />
              </div>
              <div>
                <label htmlFor="reg-pw" className="block text-xs font-semibold mb-1 text-slate-700 dark:text-slate-300">
                  Password <span className="font-normal text-slate-500">(min 6 chars)</span>
                </label>
                <input
                  id="reg-pw"
                  type="password"
                  required
                  minLength={6}
                  placeholder="••••••••"
                  value={regPassword}
                  onChange={(e) => setRegPassword(e.target.value)}
                  className="w-full rounded-lg border border-slate-300 dark:border-slate-600 bg-white dark:bg-slate-900 px-3 py-2 text-sm outline-none focus:border-[#00274c]"
                />
              </div>
              <button
                type="submit"
                disabled={submitting}
                className="w-full rounded-lg bg-[#00274c] hover:bg-[#003666] text-white font-semibold py-2.5 text-sm transition disabled:opacity-60"
              >
                {submitting ? 'Creating account…' : 'Create account'}
              </button>
            </form>
          )}

          {/* Google Sign-In section */}
          <div className="relative py-1">
            <div className="absolute inset-0 flex items-center">
              <div className="w-full border-t border-slate-200 dark:border-slate-700" />
            </div>
            <div className="relative flex justify-center text-xs">
              <span className="bg-white dark:bg-[#0d1d33] px-2.5 text-slate-500">or</span>
            </div>
          </div>

          {config?.googleEnabled ? (
            <div className="flex justify-center">
              <div ref={googleBtnRef} />
            </div>
          ) : (
            <div className="rounded-lg border border-dashed border-slate-300 dark:border-slate-600 bg-slate-50 dark:bg-slate-900/50 px-3.5 py-2.5 text-xs text-slate-600 dark:text-slate-400">
              <span className="font-semibold text-slate-800 dark:text-slate-200">Sign in with Google:</span> Add{' '}
              <code className="px-1 py-0.5 rounded bg-slate-200/80 dark:bg-slate-800 font-mono text-[11px]">
                GOOGLE_CLIENT_ID
              </code>{' '}
              to your <code className="font-mono text-[11px]">.env</code> file to enable one-click Google login.
            </div>
          )}

          {/* Local Demo Accounts for instant sharing/permission testing */}
          {config?.seedDemoData ? (
            <div className="pt-2 border-t border-slate-200 dark:border-slate-700">
              <p className="text-[11px] font-semibold uppercase tracking-wide text-slate-500 mb-2">
                Local Demo Accounts (password: demo1234)
              </p>
              <div className="grid grid-cols-3 gap-2">
                {[
                  { u: 'alex', role: 'Owner' },
                  { u: 'sarah', role: 'Edit / View' },
                  { u: 'marcus', role: 'View / Edit' },
                ].map((d) => (
                  <button
                    key={d.u}
                    type="button"
                    disabled={submitting}
                    onClick={() => quickDemoLogin(d.u)}
                    className="rounded-lg border border-slate-200 dark:border-slate-700 hover:border-[#00274c] hover:bg-slate-50 dark:hover:bg-slate-800 px-2 py-1.5 text-center transition"
                  >
                    <div className="text-xs font-bold text-[#00274c] dark:text-[#ffcb05]">@{d.u}</div>
                    <div className="text-[10px] text-slate-500">{d.role}</div>
                  </button>
                ))}
              </div>
            </div>
          ) : null}
        </div>
      </div>
    </div>
  );
}
