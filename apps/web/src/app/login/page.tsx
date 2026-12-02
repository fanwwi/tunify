'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { ArrowRight, Loader2 } from 'lucide-react';
import { apiFetch, API_URL } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { TunifyWordmark } from '@/components/brand/TunifyBrand';
import type { User } from '@/types';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const { setAuthUser, setLikedTrackIds } = useAuthStore();
  const { toast } = useToast();

  const [identifier, setIdentifier] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  const nextPath = searchParams.get('next') || '/home';

  useEffect(() => {
    apiFetch<{ google: boolean }>('/auth/providers', { skipAuth: true })
      .then((res) => setGoogleEnabled(res.google))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: User }>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ identifier: identifier.trim(), password, rememberMe }),
      });
      setAuthUser(res.user);
      apiFetch<{ ids: string[] }>('/library/liked/ids')
        .then((r) => setLikedTrackIds(r.ids))
        .catch(() => {});
      toast(`Welcome back, ${res.user.profile?.displayName || res.user.email}`, 'success');
      router.push(nextPath.startsWith('/') ? nextPath : '/home');
    } catch (err) {
      setError((err as Error).message || 'Invalid email/username or password');
    } finally {
      setLoading(false);
    }
  };

  const fillDemo = (demoId: string, demoPassword: string) => {
    setIdentifier(demoId);
    setPassword(demoPassword);
  };

  return (
    <div className="relative min-h-screen bg-[#090710] flex items-center justify-center p-4 sm:p-6 overflow-hidden">
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(600px circle at 50% 0%, rgba(124, 58, 237, 0.16), transparent 70%)',
        }}
      />
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#171020] border border-[#D8B4FE]/[0.1] p-6 sm:p-8 shadow-2xl shadow-black/60">
        <Link href="/" className="flex justify-center mb-7">
          <TunifyWordmark size="md" showSlogan />
        </Link>

        <h1 className="text-2xl font-bold text-center text-[#F7F4FF] tracking-tight">Welcome back</h1>
        <p className="text-sm text-[#A196B5] text-center mt-1 mb-6">
          Sign in with your email or username.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#A196B5] mb-1.5">
              Email or Username
            </label>
            <input
              type="text"
              required
              autoComplete="username"
              value={identifier}
              onChange={(e) => setIdentifier(e.target.value)}
              placeholder="you@example.com or alex_listener"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] placeholder-[#A196B5]/50 focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          <div>
            <div className="flex items-center justify-between mb-1.5">
              <label className="text-xs font-medium text-[#A196B5]">Password</label>
              <Link href="/reset-password" className="text-xs text-[#D8B4FE] hover:underline">
                Forgot password?
              </Link>
            </div>
            <input
              type="password"
              required
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="••••••••"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] placeholder-[#A196B5]/50 focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#A196B5] cursor-pointer select-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded accent-[#7C3AED]"
            />
            Remember me for 30 days (secure HTTP-only session)
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg shadow-[#7C3AED]/25"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                Sign In <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        {googleEnabled && (
          <a
            href={`${API_URL}/auth/google`}
            className="mt-4 w-full py-3 rounded-xl bg-[#1E162A] hover:bg-[#261C35] border border-white/10 text-sm font-medium text-[#F7F4FF] transition flex items-center justify-center gap-2"
          >
            Continue with Google
          </a>
        )}

        <div className="mt-6 pt-5 border-t border-white/[0.07]">
          <p className="text-[11px] uppercase tracking-wider text-[#A196B5] mb-2.5 text-center">
            Seeded Accounts (Click to Autofill)
          </p>
          <div className="grid grid-cols-3 gap-2">
            <button
              type="button"
              onClick={() => fillDemo('alex_listener', 'DemoSonora123!')}
              className="px-2.5 py-2.5 rounded-lg bg-[#1E162A] hover:bg-[#7C3AED]/25 text-[11px] font-medium text-[#F7F4FF] transition"
            >
              Listener
            </button>
            <button
              type="button"
              onClick={() => fillDemo('artist@sonora.app', 'ArtistSonora123!')}
              className="px-2.5 py-2.5 rounded-lg bg-[#1E162A] hover:bg-[#7C3AED]/25 text-[11px] font-medium text-[#F7F4FF] transition"
            >
              Artist
            </button>
            <button
              type="button"
              onClick={() => fillDemo('admin@sonora.app', 'AdminSonora123!')}
              className="px-2.5 py-2.5 rounded-lg bg-[#1E162A] hover:bg-amber-500/20 text-[11px] font-medium text-amber-300 transition"
            >
              Admin
            </button>
          </div>
        </div>

        <p className="text-xs text-[#A196B5] text-center mt-6">
          New to TUNIFY?{' '}
          <Link href="/register" className="text-[#D8B4FE] hover:underline font-medium">
            Create an account
          </Link>
        </p>
      </div>
    </div>
  );
}

export default function LoginPage() {
  return (
    <Suspense fallback={<div className="min-h-screen bg-[#090710]" />}>
      <LoginFormContent />
    </Suspense>
  );
}
