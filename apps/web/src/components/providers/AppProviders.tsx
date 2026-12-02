'use client';

import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { ToastProvider } from './ToastProvider';
import { AudioEngine } from '@/components/player/AudioEngine';
import { PwaRegistrar } from '@/components/pwa/PwaRegistrar';
import { useAuthStore } from '@/store/auth-store';
import { apiFetch } from '@/lib/api';
import type { User } from '@/types';

function AuthHydrator() {
  const { setAuthUser, setLikedTrackIds, clearAuth } = useAuthStore();

  useEffect(() => {
    // Clean up legacy localStorage auth tokens from earlier versions if present
    try {
      localStorage.removeItem('sonora-auth-v1');
    } catch {
      // ignore
    }

    let cancelled = false;
    apiFetch<User>('/auth/me')
      .then((me) => {
        if (cancelled) return;
        setAuthUser(me);
        apiFetch<{ ids: string[] }>('/library/liked/ids')
          .then((res) => {
            if (!cancelled) setLikedTrackIds(res.ids);
          })
          .catch(() => {});
      })
      .catch(() => {
        if (!cancelled) clearAuth();
      });

    return () => {
      cancelled = true;
    };
  }, [setAuthUser, setLikedTrackIds, clearAuth]);

  return null;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: 1,
            refetchOnWindowFocus: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <PwaRegistrar />
        <AuthHydrator />
        <AudioEngine />
        {children}
      </ToastProvider>
    </QueryClientProvider>
  );
}
