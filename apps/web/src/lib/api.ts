import { useAuthStore } from '@/store/auth-store';
import { useLocaleStore } from '@/store/locale-store';
import { isAbortError, normalizeError } from './error-handler';

export const API_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000/api';

export const SOCKET_URL =
  process.env.NEXT_PUBLIC_SOCKET_URL || 'http://localhost:4000';

export const SESSION_EXPIRED_EVENT = 'tunify:session-expired';

export class ApiError extends Error {
  status: number;
  code?: string;
  requestId?: string;
  endpoint?: string;

  constructor(
    message: string,
    status: number,
    meta?: { code?: string; requestId?: string; endpoint?: string },
  ) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = meta?.code;
    this.requestId = meta?.requestId;
    this.endpoint = meta?.endpoint;
  }
}

let refreshPromise: Promise<boolean> | null = null;

export async function silentRefreshSession(notifyIfExpired = false): Promise<boolean> {
  if (refreshPromise) return refreshPromise;

  const wasAuthenticated = Boolean(useAuthStore.getState().user);

  refreshPromise = (async () => {
    try {
      const res = await fetch(`${API_URL}/auth/refresh`, {
        method: 'POST',
        headers: {
          'Content-Type': 'application/json',
          'Accept-Language': useLocaleStore.getState().locale || 'ru',
        },
        credentials: 'include',
        body: JSON.stringify({}),
      });
      if (!res.ok) {
        if (res.status === 401 || res.status === 403) {
          useAuthStore.getState().clearAuth();
          if (notifyIfExpired && wasAuthenticated && typeof window !== 'undefined') {
            window.dispatchEvent(new CustomEvent(SESSION_EXPIRED_EVENT));
          }
        }
        return false;
      }
      const data = await res.json();
      if (data?.user) {
        useAuthStore.getState().setAuthUser(data.user);
      }
      return true;
    } catch {
      // Transient network error: do not destroy auth state unless server rejected the token
      return false;
    } finally {
      refreshPromise = null;
    }
  })();

  return refreshPromise;
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit & { skipAuth?: boolean } = {},
): Promise<T> {
  const isFormData = options.body instanceof FormData;
  const locale = useLocaleStore.getState().locale || 'ru';

  const headers: Record<string, string> = {
    ...(isFormData ? {} : { 'Content-Type': 'application/json' }),
    'Accept-Language': locale,
    ...((options.headers as Record<string, string>) || {}),
  };

  let res: Response;
  try {
    res = await fetch(`${API_URL}${path}`, {
      ...options,
      credentials: 'include',
      headers,
    });
  } catch (err) {
    if (isAbortError(err)) {
      throw err;
    }
    const normalized = normalizeError(err, 'generic');
    throw new ApiError(normalized.userMessage, 0, {
      code: normalized.code || 'NETWORK_ERROR',
      endpoint: path,
    });
  }

  // Automatically rotate HTTP-only refresh cookie on 401
  if (
    res.status === 401 &&
    !options.skipAuth &&
    !path.startsWith('/auth/login') &&
    !path.startsWith('/auth/register') &&
    !path.startsWith('/auth/refresh') &&
    !path.startsWith('/auth/logout')
  ) {
    const refreshed = await silentRefreshSession(path !== '/auth/me');
    if (refreshed) {
      res = await fetch(`${API_URL}${path}`, {
        ...options,
        credentials: 'include',
        headers,
      });
    }
  }

  if (!res.ok) {
    const requestId = res.headers.get('x-request-id') || undefined;
    let rawMsg = '';
    let code: string | undefined;
    let bodyRequestId: string | undefined;

    try {
      const errBody = await res.json();
      if (typeof errBody?.errorCode === 'string') code = errBody.errorCode;
      else if (typeof errBody?.code === 'string') code = errBody.code;
      if (typeof errBody?.requestId === 'string') bodyRequestId = errBody.requestId;

      if (Array.isArray(errBody?.message)) {
        rawMsg = errBody.message.join(', ');
      } else if (typeof errBody?.message === 'string') {
        rawMsg = errBody.message;
      }
    } catch {
      // ignore invalid JSON error responses
    }

    throw new ApiError(rawMsg || 'Request error', res.status, {
      code,
      requestId: bodyRequestId || requestId,
      endpoint: path,
    });
  }

  if (res.status === 204) return undefined as T;
  return (await res.json()) as T;
}
