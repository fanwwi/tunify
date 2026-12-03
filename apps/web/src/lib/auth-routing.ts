import type { Role } from '@/types';

export function getDefaultRouteForRole(role?: Role | null): string {
  if (role === 'ADMIN') return '/admin';
  if (role === 'ARTIST') return '/profile';
  return '/home';
}

export function resolvePostLoginRoute(role: Role, nextParam?: string | null): string {
  const isSafeNext = Boolean(
    nextParam &&
      nextParam.startsWith('/') &&
      !nextParam.startsWith('//') &&
      !nextParam.startsWith('/login') &&
      !nextParam.startsWith('/register'),
  );

  if (role === 'ADMIN') {
    if (isSafeNext && nextParam!.startsWith('/admin')) {
      return nextParam!;
    }
    return '/admin';
  }

  if (isSafeNext) {
    if (nextParam!.startsWith('/admin')) {
      return getDefaultRouteForRole(role);
    }
    return nextParam!;
  }
  return getDefaultRouteForRole(role);
}
