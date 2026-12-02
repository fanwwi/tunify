import { create } from 'zustand';
import type { User } from '@/types';

/**
 * Memory-only auth state backed by secure HTTP-only cookies on the backend.
 * Sensitive access/refresh tokens are NEVER persisted in localStorage.
 */
interface AuthState {
  user: User | null;
  likedTrackIds: string[];
  authStatus: 'loading' | 'authenticated' | 'unauthenticated';

  setAuthUser: (user: User) => void;
  setUser: (user: User) => void;
  setLikedTrackIds: (ids: string[]) => void;
  toggleLikedTrackId: (trackId: string, liked?: boolean) => void;
  clearAuth: () => void;
  setAuthStatus: (status: 'loading' | 'authenticated' | 'unauthenticated') => void;
}

export const useAuthStore = create<AuthState>()((set, get) => ({
  user: null,
  likedTrackIds: [],
  authStatus: 'loading',

  setAuthUser: (user) => set({ user, authStatus: 'authenticated' }),

  setUser: (user) => set({ user, authStatus: 'authenticated' }),

  setLikedTrackIds: (likedTrackIds) => set({ likedTrackIds }),

  toggleLikedTrackId: (trackId, explicitLiked) => {
    const current = get().likedTrackIds;
    const exists = current.includes(trackId);
    const shouldLike = explicitLiked !== undefined ? explicitLiked : !exists;
    if (shouldLike && !exists) {
      set({ likedTrackIds: [trackId, ...current] });
    } else if (!shouldLike && exists) {
      set({ likedTrackIds: current.filter((id) => id !== trackId) });
    }
  },

  clearAuth: () =>
    set({
      user: null,
      likedTrackIds: [],
      authStatus: 'unauthenticated',
    }),

  setAuthStatus: (authStatus) => set({ authStatus }),
}));
