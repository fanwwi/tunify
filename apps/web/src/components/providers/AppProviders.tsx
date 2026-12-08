'use client';

import React, { useEffect, useState } from 'react';
import { QueryClient, QueryClientProvider, useQueryClient } from '@tanstack/react-query';
import { ToastProvider } from './ToastProvider';
import { PwaRegistrar } from '@/components/pwa/PwaRegistrar';
import { PlayerBar } from '@/components/player/PlayerBar';
import { QueueDrawer } from '@/components/player/QueueDrawer';
import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { apiFetch, silentRefreshSession } from '@/lib/api';
import type { PlaylistSummary, User, UserPreference } from '@/types';

const PROACTIVE_REFRESH_INTERVAL_MS = 4 * 60 * 60 * 1000; // Refresh long-lived access cookie every 4h
const VISIBILITY_REFRESH_COOLDOWN_MS = 3 * 60 * 60 * 1000; // Avoid hammering /auth/refresh on every tab switch

function AuthHydrator() {
  const queryClient = useQueryClient();
  const { user, setAuthUser, setLikedTrackIds, clearAuth } = useAuthStore();
  const hydrateLocale = useLocaleStore((s) => s.hydrateLocale);
  const lastSessionCheckRef = React.useRef<number>(Date.now());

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
    const hydrateAuth = async (attempt = 0) => {
      try {
        const me = await apiFetch<User>('/auth/me');
        if (cancelled) return;
        lastSessionCheckRef.current = Date.now();
        setAuthUser(me);
        // Hydrate favorites, playlists, and user preferences in parallel without blocking UI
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
      } catch (err: unknown) {
        if (cancelled) return;
        const status = (err as { status?: number })?.status;
        if ((status === 0 || status === undefined) && attempt === 0) {
          window.setTimeout(() => {
            if (!cancelled) void hydrateAuth(1);
          }, 1200);
          return;
        }
        if (useAuthStore.getState().authStatus === 'loading') {
          clearAuth();
        }
      }
    };
    void hydrateAuth(0);

    return () => {
      cancelled = true;
    };
  }, [hydrateLocale, setAuthUser, setLikedTrackIds, clearAuth, queryClient]);

  // Gentle background refresh so sessions stay alive for weeks without tab-switch race conditions
  useEffect(() => {
    if (!user) return;
    const interval = window.setInterval(() => {
      lastSessionCheckRef.current = Date.now();
      void silentRefreshSession(true);
    }, PROACTIVE_REFRESH_INTERVAL_MS);

    const onVisibilityChange = () => {
      if (
        document.visibilityState === 'visible' &&
        Date.now() - lastSessionCheckRef.current > VISIBILITY_REFRESH_COOLDOWN_MS
      ) {
        lastSessionCheckRef.current = Date.now();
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
        <QueueDrawer />
        <PlayerBar />
      </ToastProvider>
    </QueryClientProvider>
  );
}
