'use client';

import React, { Suspense, useEffect, useState } from 'react';
import Link from 'next/link';
import { useRouter, useSearchParams } from 'next/navigation';
import { useQueryClient } from '@tanstack/react-query';
import { ArrowRight, Loader2 } from 'lucide-react';
import { apiFetch, API_URL } from '@/lib/api';
import { normalizeError } from '@/lib/error-handler';
import { getDefaultRouteForRole, resolvePostLoginRoute } from '@/lib/auth-routing';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { useToast } from '@/components/providers/ToastProvider';
import { TunifyWordmark } from '@/components/brand/TunifyBrand';
import type { User } from '@/types';

function LoginFormContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { user, authStatus, setAuthUser, setLikedTrackIds } = useAuthStore();
  const locale = useLocaleStore((s) => s.locale);
  const { toast } = useToast();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [rememberMe, setRememberMe] = useState(true);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [googleEnabled, setGoogleEnabled] = useState(false);

  const nextParam = searchParams.get('next');

  useEffect(() => {
    if (authStatus === 'authenticated' && user) {
      router.replace(resolvePostLoginRoute(user.role, nextParam));
    }
  }, [authStatus, user, nextParam, router]);

  useEffect(() => {
    apiFetch<{ google: boolean }>('/auth/providers', { skipAuth: true })
      .then((res) => setGoogleEnabled(res.google))
      .catch(() => {});
  }, []);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (loading) return;
    setError(null);
    setLoading(true);
    try {
      const res = await apiFetch<{ user: User }>('/auth/login', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          identifier: email.trim(),
          password,
          rememberMe,
        }),
      });
      setAuthUser(res.user);
      apiFetch<{ ids: string[] }>('/library/liked/ids')
        .then((r) => setLikedTrackIds(r.ids))
        .catch(() => {});
      void queryClient.prefetchQuery({
        queryKey: ['discovery-home'],
        queryFn: () => apiFetch('/discovery/home'),
      });
      toast(`Welcome back, ${res.user.profile?.displayName || res.user.email}`, 'success');
      router.replace(resolvePostLoginRoute(res.user.role, nextParam));
    } catch (err) {
      const normalized = normalizeError(err, 'auth_login', locale);
      setError(normalized.userMessage);
    } finally {
      setLoading(false);
    }
  };

  if (authStatus === 'authenticated' && user) {
    return (
      <div className="min-h-screen bg-[#090710] flex items-center justify-center p-6 text-xs text-[#A196B5]">
        Redirecting to {getDefaultRouteForRole(user.role)}...
      </div>
    );
  }

  return (
    <div className="relative min-h-screen bg-[#090710] flex items-center justify-center p-2.5 min-[360px]:p-4 sm:p-6 overflow-hidden">
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(640px circle at 50% 0%, rgba(168, 85, 247, 0.2), transparent 70%)',
        }}
      />
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#140E1F]/90 backdrop-blur-2xl p-5 min-[360px]:p-7 sm:p-9 tunify-glow-soft">
        <Link href="/" className="flex justify-center mb-7">
          <TunifyWordmark size="md" />
        </Link>

        <h1 className="text-2xl font-bold text-center text-[#F7F4FF] tracking-tight">
          Sign in
        </h1>
        <p className="text-xs text-[#A196B5] text-center mt-1.5 mb-6">
          Continue to TUNIFY with your account.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 px-4 py-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div>
            <label className="block text-xs font-medium text-[#A196B5] mb-1.5">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-4 py-3 rounded-xl bg-white/[0.04] focus:bg-white/[0.06] text-sm text-[#F7F4FF] placeholder-[#A196B5]/45 focus:outline-none focus:ring-1 focus:ring-[#A855F7]/60 transition"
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
              className="w-full px-4 py-3 rounded-xl bg-white/[0.04] focus:bg-white/[0.06] text-sm text-[#F7F4FF] placeholder-[#A196B5]/45 focus:outline-none focus:ring-1 focus:ring-[#A855F7]/60 transition"
            />
          </div>

          <label className="flex items-center gap-2.5 text-xs text-[#A196B5] cursor-pointer select-none leading-none">
            <input
              type="checkbox"
              checked={rememberMe}
              onChange={(e) => setRememberMe(e.target.checked)}
              className="rounded accent-[#7C3AED]"
            />
            <span>Remember me</span>
          </label>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] font-semibold text-sm leading-none transition flex items-center justify-center gap-2 disabled:opacity-60 tunify-btn-glow"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin shrink-0" />
            ) : (
              <>
                <span>Sign In</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </>
            )}
          </button>
        </form>

        {googleEnabled && (
          <a
            href={`${API_URL}/auth/google`}
            className="mt-4 w-full py-3 rounded-xl bg-white/[0.05] hover:bg-white/[0.09] text-sm font-medium leading-none text-[#F7F4FF] transition flex items-center justify-center gap-2"
          >
            Continue with Google
          </a>
        )}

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
