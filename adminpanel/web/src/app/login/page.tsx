'use client';

import { useEffect, useState, useSyncExternalStore } from 'react';
import { useRouter } from 'next/navigation';
import { Clock, Eye, EyeOff } from 'lucide-react';
import { z } from 'zod';
import { useForm } from 'react-hook-form';
import { zodResolver } from '@hookform/resolvers/zod';

const subscribeNoop = () => () => {};
const getClientTimeoutReason = () =>
  new URLSearchParams(window.location.search).get('reason');
const getServerTimeoutReason = () => null;

const loginSchema = z.object({
  email: z.string().email({ message: 'Invalid email address' }),
  password: z.string().min(1, { message: 'Password is required' }),
});

type LoginValues = z.infer<typeof loginSchema>;

export default function LoginPage() {
  const router = useRouter();
  const [error, setError] = useState<string | null>(null);
  const [showPassword, setShowPassword] = useState(false);
  const loginReason = useSyncExternalStore(
    subscribeNoop,
    getClientTimeoutReason,
    getServerTimeoutReason,
  );
  const sessionMessage =
    loginReason === 'session_timeout'
      ? 'You were automatically signed out after 2 hours of inactivity.'
      : null;

  useEffect(() => {
    try {
      localStorage.removeItem('mandap_admin_force_logout');
      localStorage.removeItem('mandap_admin_last_active');
    } catch {
      // Ignore storage errors
    }
  }, []);

  const form = useForm<LoginValues>({
    resolver: zodResolver(loginSchema),
    defaultValues: { email: '', password: '' },
    mode: 'onSubmit',
  });

  const onSubmit = async (values: LoginValues) => {
    setError(null);
    try {
      const res = await fetch('/api/auth/login', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(values),
      });

      const data = await res.json();
      
      if (!res.ok) {
        setError(data.message || 'Login failed. Please check your credentials.');
        return;
      }

      try {
        localStorage.removeItem('mandap_admin_last_active');
      } catch {
        // Ignore storage errors
      }
      router.push('/admin');
      router.refresh();
    } catch (err: unknown) {
      setError(err instanceof Error ? err.message : 'An unexpected error occurred.');
    }
  };

  return (
    <div className="flex min-h-screen items-center justify-center bg-slate-950 relative overflow-hidden">
      {/* Background Gradient */}
      <div className="absolute inset-0 bg-[radial-gradient(ellipse_at_top_left,_var(--tw-gradient-stops))] from-indigo-900/40 via-slate-900/80 to-slate-950"></div>
      
      {/* Glowing Orb */}
      <div className="absolute -top-[100px] -right-[100px] h-[300px] w-[300px] rounded-full bg-indigo-500/20 blur-[100px]"></div>

      <div className="relative w-full max-w-md space-y-8 rounded-3xl bg-white/5 p-10 shadow-[0_10px_30px_rgba(0,0,0,0.5)] backdrop-blur-xl border border-white/10 z-10">
        <div className="text-center">
          <img
            src="/logo.png"
            alt="Mandap Builder Logo"
            className="mx-auto h-14 w-14 rounded-2xl object-cover shadow-lg ring-1 ring-white/15 mb-5"
          />
          <h2 className="mt-2 text-3xl font-bold tracking-tight text-white">
            Admin Portal
          </h2>
          <p className="mt-2 text-sm text-gray-400">
            Secure operations console
          </p>
        </div>

        <form className="mt-8 space-y-6" onSubmit={form.handleSubmit(onSubmit)}>
          {sessionMessage && !error && (
            <div className="rounded-xl bg-amber-500/10 border border-amber-400/30 p-4">
              <div className="flex items-center gap-3">
                <Clock className="h-5 w-5 shrink-0 text-amber-300" aria-hidden="true" />
                <p className="text-sm text-amber-200">{sessionMessage}</p>
              </div>
            </div>
          )}

          {error && (
            <div className="rounded-lg bg-red-500/10 border border-red-500/30 p-4">
              <div className="flex items-center">
                <svg className="h-5 w-5 text-red-400 mr-3" viewBox="0 0 20 20" fill="currentColor">
                  <path fillRule="evenodd" d="M10 18a8 8 0 100-16 8 8 0 000 16zM8.707 7.293a1 1 0 00-1.414 1.414L8.586 10l-1.293 1.293a1 1 0 101.414 1.414L10 11.414l1.293 1.293a1 1 0 001.414-1.414L11.414 10l1.293-1.293a1 1 0 00-1.414-1.414L10 8.586 8.707 7.293z" clipRule="evenodd" />
                </svg>
                <p className="text-sm text-red-300">{error}</p>
              </div>
            </div>
          )}

          <div className="space-y-5">
            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2" htmlFor="email">
                Email address
              </label>
              <input
                {...form.register('email')}
                id="email"
                type="email"
                autoComplete="email"
                className="block w-full appearance-none rounded-xl border border-white/10 bg-white/5 px-4 py-3 text-white placeholder-gray-500 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:text-sm transition-colors"
                placeholder="admin@example.com"
              />
              {form.formState.errors.email && (
                <p className="mt-2 text-sm text-red-400">
                  {form.formState.errors.email.message}
                </p>
              )}
            </div>

            <div>
              <label className="block text-sm font-medium text-gray-300 mb-2" htmlFor="password">
                Password
              </label>
              <div className="relative">
                <input
                  {...form.register('password')}
                  id="password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  className="block w-full appearance-none rounded-xl border border-white/10 bg-white/5 px-4 py-3 pr-11 text-white placeholder-gray-500 shadow-sm focus:border-indigo-500 focus:outline-none focus:ring-1 focus:ring-indigo-500 sm:text-sm transition-colors"
                  placeholder="••••••••"
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((prev) => !prev)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  title={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 flex items-center pr-3.5 text-gray-400 hover:text-gray-200 focus:outline-none focus:text-indigo-400 transition-colors cursor-pointer"
                >
                  {showPassword ? (
                    <EyeOff className="h-4 w-4" aria-hidden="true" />
                  ) : (
                    <Eye className="h-4 w-4" aria-hidden="true" />
                  )}
                </button>
              </div>
              {form.formState.errors.password && (
                <p className="mt-2 text-sm text-red-400">
                  {form.formState.errors.password.message}
                </p>
              )}
            </div>
          </div>

          <div className="pt-2">
            <button
              type="submit"
              disabled={form.formState.isSubmitting}
              className="group relative flex w-full justify-center rounded-xl border border-transparent bg-gradient-to-r from-indigo-500 to-violet-500 py-3 px-4 text-sm font-semibold text-white shadow-lg hover:shadow-[0_4px_20px_rgba(139,92,246,0.4)] focus:outline-none focus:ring-2 focus:ring-indigo-500 focus:ring-offset-2 focus:ring-offset-slate-900 disabled:opacity-50 transition-all duration-200"
            >
              {form.formState.isSubmitting ? (
                <svg className="animate-spin -ml-1 mr-3 h-5 w-5 text-white" xmlns="http://www.w3.org/2000/svg" fill="none" viewBox="0 0 24 24">
                  <circle className="opacity-25" cx="12" cy="12" r="10" stroke="currentColor" strokeWidth="4"></circle>
                  <path className="opacity-75" fill="currentColor" d="M4 12a8 8 0 018-8V0C5.373 0 0 5.373 0 12h4zm2 5.291A7.962 7.962 0 014 12H0c0 3.042 1.135 5.824 3 7.938l3-2.647z"></path>
                </svg>
              ) : 'Sign in'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
