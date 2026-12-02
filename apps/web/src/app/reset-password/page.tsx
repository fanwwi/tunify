'use client';

import React, { useState } from 'react';
import Link from 'next/link';
import { useRouter } from 'next/navigation';
import { KeyRound } from 'lucide-react';
import { apiFetch } from '@/lib/api';
import { useToast } from '@/components/providers/ToastProvider';
import { TunifyWordmark } from '@/components/brand/TunifyBrand';

export default function ResetPasswordPage() {
  const router = useRouter();
  const { toast } = useToast();
  const [step, setStep] = useState<'request' | 'confirm'>('request');
  const [email, setEmail] = useState('');
  const [token, setToken] = useState('');
  const [newPassword, setNewPassword] = useState('');
  const [devToken, setDevToken] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);

  const handleRequest = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      const res = await apiFetch<{ message: string; devResetToken?: string }>(
        '/auth/forgot-password',
        {
          method: 'POST',
          skipAuth: true,
          body: JSON.stringify({ email }),
        },
      );
      if (res.devResetToken) {
        setDevToken(res.devResetToken);
        setToken(res.devResetToken);
      }
      toast(res.message, 'info');
      setStep('confirm');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  const handleConfirm = async (e: React.FormEvent) => {
    e.preventDefault();
    setLoading(true);
    try {
      await apiFetch('/auth/reset-password', {
        method: 'POST',
        skipAuth: true,
        body: JSON.stringify({ token, newPassword }),
      });
      toast('Password updated! You can now sign in.', 'success');
      router.push('/login');
    } catch (err) {
      toast((err as Error).message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="relative min-h-screen bg-[#090710] flex items-center justify-center p-6 overflow-hidden">
      <div
        className="pointer-events-none fixed inset-0"
        style={{
          background:
            'radial-gradient(600px circle at 50% 0%, rgba(124, 58, 237, 0.16), transparent 70%)',
        }}
      />
      <div className="relative z-10 w-full max-w-md rounded-3xl bg-[#171020] border border-[#D8B4FE]/[0.1] p-8 shadow-2xl shadow-black/60">
        <Link href="/" className="flex justify-center mb-6">
          <TunifyWordmark size="md" showSlogan />
        </Link>

        <h1 className="text-xl font-bold text-center text-[#F7F4FF] mb-1">Reset Password</h1>
        <p className="text-xs text-[#A196B5] text-center mb-6">
          {step === 'request'
            ? 'Enter your account email to generate a secure reset token.'
            : 'Enter your reset token and choose a new password.'}
        </p>

        {devToken && (
          <div className="mb-4 p-3 rounded-xl bg-[#7C3AED]/15 border border-[#A855F7]/30 text-xs text-[#D8B4FE] break-all">
            <strong>Development Reset Token:</strong> {devToken}
          </div>
        )}

        {step === 'request' ? (
          <form onSubmit={handleRequest} className="space-y-4">
            <input
              type="email"
              required
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="you@example.com"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] font-semibold text-sm transition flex items-center justify-center gap-2 shadow-lg shadow-[#7C3AED]/25"
            >
              <KeyRound className="w-4 h-4" /> Request Reset Token
            </button>
          </form>
        ) : (
          <form onSubmit={handleConfirm} className="space-y-4">
            <input
              required
              value={token}
              onChange={(e) => setToken(e.target.value)}
              placeholder="Reset token"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
            <input
              type="password"
              required
              minLength={8}
              value={newPassword}
              onChange={(e) => setNewPassword(e.target.value)}
              placeholder="New password (min 8 characters)"
              className="w-full px-4 py-3 rounded-xl bg-[#090710] border border-white/10 text-sm text-[#F7F4FF] focus:outline-none focus:border-[#A855F7]"
            />
            <button
              type="submit"
              disabled={loading}
              className="w-full py-3 rounded-xl bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] font-semibold text-sm transition shadow-lg shadow-[#7C3AED]/25"
            >
              Update Password
            </button>
          </form>
        )}

        <p className="text-xs text-[#A196B5] text-center mt-6">
          <Link href="/login" className="text-[#D8B4FE] hover:underline">
            Back to Sign In
          </Link>
        </p>
      </div>
    </div>
  );
}
