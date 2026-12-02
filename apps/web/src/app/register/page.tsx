'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { ArrowRight, Loader2, Check, X } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useAuthStore } from '@/store/auth-store';
import { useToast } from '@/components/providers/ToastProvider';
import { TunifyWordmark } from '@/components/brand/TunifyBrand';
import type { User } from '@/types';

export default function RegisterPage() {
  const router = useRouter();
  const { setAuthUser } = useAuthStore();
  const { toast } = useToast();

  const [email, setEmail] = useState('');
  const [username, setUsername] = useState('');
  const [displayName, setDisplayName] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const hasMinLen = password.length >= 8;
  const hasLetterAndNum = /[A-Za-z]/.test(password) && /\d/.test(password);
  const passwordsMatch = password.length > 0 && password === confirmPassword;
  const validUsername = /^[a-zA-Z0-9_.-]{3,30}$/.test(username);

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setError(null);

    if (!validUsername) {
      setError('Username must be 3–30 characters using only letters, numbers, _, ., or -');
      return;
    }
    if (!hasMinLen || !hasLetterAndNum) {
      setError('Password must be at least 8 characters and include a letter and a number.');
      return;
    }
    if (!passwordsMatch) {
      setError('Passwords do not match.');
      return;
    }

    setLoading(true);
    try {
      const res = await apiFetch<{ user: User }>('/auth/register', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({
          email: email.trim(),
          username: username.trim(),
          displayName: displayName.trim(),
          password,
          confirmPassword,
        }),
      });
      setAuthUser(res.user);
      toast('Account created! Welcome to your TUNIFY library.', 'success');
      router.push('/library');
    } catch (err) {
      setError((err as Error).message || 'Registration failed');
    } finally {
      setLoading(false);
    }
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
        <Link href="/" className="flex justify-center mb-6">
          <TunifyWordmark size="md" showSlogan />
        </Link>

        <h1 className="text-2xl font-bold text-center text-[#F7F4FF] tracking-tight">Create your account</h1>
        <p className="text-sm text-[#A196B5] text-center mt-1 mb-6">
          Save liked songs, build playlists, and sync across devices.
        </p>

        {error && (
          <div className="mb-4 rounded-xl bg-rose-500/10 border border-rose-500/30 px-4 py-3 text-xs text-rose-300">
            {error}
          </div>
        )}

        <form onSubmit={handleSubmit} className="space-y-3.5">
          <div>
            <label className="block text-xs font-medium text-[#A196B5] mb-1">Display Name</label>
            <input
              required
              value={displayName}
              onChange={(e) => setDisplayName(e.target.value)}
              placeholder="Maya Lin"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A196B5] mb-1">Username</label>
            <input
              required
              minLength={3}
              maxLength={30}
              value={username}
              onChange={(e) => setUsername(e.target.value)}
              placeholder="maya_sound"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A196B5] mb-1">Email</label>
            <input
              type="email"
              required
              autoComplete="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="maya@example.com"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A196B5] mb-1">Password</label>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder="At least 8 chars with letter & number"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          <div>
            <label className="block text-xs font-medium text-[#A196B5] mb-1">
              Confirm Password
            </label>
            <input
              type="password"
              required
              autoComplete="new-password"
              value={confirmPassword}
              onChange={(e) => setConfirmPassword(e.target.value)}
              placeholder="Repeat password"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
          </div>

          {/* Live password validation checklist */}
          <div className="rounded-xl bg-[#090710]/75 border border-white/[0.06] p-3 space-y-1 text-[11px]">
            {[
              { ok: hasMinLen, text: 'At least 8 characters' },
              { ok: hasLetterAndNum, text: 'Contains both letters and numbers' },
              { ok: passwordsMatch, text: 'Passwords match' },
            ].map((rule) => (
              <div
                key={rule.text}
                className={`flex items-center gap-2 ${
                  rule.ok ? 'text-emerald-400' : 'text-[#A196B5]'
                }`}
              >
                {rule.ok ? <Check className="w-3.5 h-3.5" /> : <X className="w-3.5 h-3.5 opacity-40" />}
                <span>{rule.text}</span>
              </div>
            ))}
          </div>

          <button
            type="submit"
            disabled={loading}
            className="w-full py-3.5 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] font-semibold text-sm transition flex items-center justify-center gap-2 disabled:opacity-60 shadow-lg shadow-[#7C3AED]/25"
          >
            {loading ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <>
                Create Account <ArrowRight className="w-4 h-4" />
              </>
            )}
          </button>
        </form>

        <p className="text-xs text-[#A196B5] text-center mt-6">
          Already have an account?{' '}
          <Link href="/login" className="text-[#D8B4FE] hover:underline font-medium">
            Sign in
          </Link>
        </p>
      </div>
    </div>
  );
}
