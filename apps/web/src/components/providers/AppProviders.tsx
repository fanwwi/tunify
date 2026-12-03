'use client';

import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ToastProvider } from './ToastProvider';
import { PwaRegistrar } from '@/components/pwa/PwaRegistrar';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { apiFetch, silentRefreshSession } from '@/lib/api';
import type { PlaylistSummary, User, UserPreference } from '@/types';

const PROACTIVE_REFRESH_INTERVAL_MS = 12 * 60 * 1000; // Refresh 15m access cookie proactively every 12m

function AuthHydrator() {
  const queryClient = useQueryClient();
  const { user, setAuthUser, setLikedTrackIds, clearAuth } = useAuthStore();
  const hydrateLocale = useLocaleStore((s) => s.hydrateLocale);

  useEffect(() => {
    hydrateLocale();
    try {
      // Ensure no legacy auth tokens ever remain in localStorage
      localStorage.removeItem('sonora-auth-v1');
      localStorage.removeItem('sonora-player-v1');
    } catch {
      // ignore
    }

    let cancelled = false;
    apiFetch<User>('/auth/me')
      .then((me) => {
        if (cancelled) return;
        setAuthUser(me);
        // Hydrate favorites, playlists, and user preferences seamlessly after reload
        apiFetch<{ ids: string[] }>('/library/liked/ids')
          .then((res) => {
            if (!cancelled) setLikedTrackIds(res.ids);
          })
          .catch(() => {});
        queryClient.prefetchQuery({
          queryKey: ['sidebar-library', me.id],
          queryFn: () => apiFetch<{ ownPlaylists: PlaylistSummary[] }>('/library'),
        });
        queryClient.prefetchQuery({
          queryKey: ['user-preferences', me.id],
          queryFn: () => apiFetch<UserPreference>('/users/me/preferences'),
        });
      })
      .catch(() => {
        if (!cancelled && useAuthStore.getState().authStatus === 'loading') {
          clearAuth();
        }
      });

    return () => {
      cancelled = true;
    };
  }, [hydrateLocale, setAuthUser, setLikedTrackIds, clearAuth, queryClient]);

  // Proactive background refresh while authenticated so sessions stay alive smoothly
  useEffect(() => {
    if (!user) return;
    const interval = window.setInterval(() => {
      void silentRefreshSession(true);
    }, PROACTIVE_REFRESH_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (document.visibilityState === 'visible') {
        void silentRefreshSession(false);
      }
    };
    document.addEventListener('visibilitychange', onVisibilityChange);

    return () => {
      window.clearInterval(interval);
      document.removeEventListener('visibilitychange', onVisibilityChange);
    };
  }, [user]);

  return null;
}

export function AppProviders({ children }: { children: React.ReactNode }) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 10 * 60 * 1000, // 10 min default staleTime — prevents redundant refetches on page navigation!
            gcTime: 60 * 60 * 1000,
            retry: false, // Never auto-retry on 429 / QUOTA_EXCEEDED
            refetchOnWindowFocus: false,
            refetchOnReconnect: false,
          },
        },
      }),
  );

  return (
    <QueryClientProvider client={queryClient}>
      <ToastProvider>
        <PwaRegistrar />
        <AuthHydrator />
        {children}
      </ToastProvider>
    </QueryClientProvider>
  );
}
