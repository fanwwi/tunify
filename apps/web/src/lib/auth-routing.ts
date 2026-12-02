import type { Role } from '@/types';

export function getDefaultRouteForRole(role?: Role | null): string {
  if (role === 'ADMIN') return '/admin';
  if (role === 'ARTIST') return '/profile';
  return '/home';
}

export function resolvePostLoginRoute(role: Role, nextParam?: string | null): string {
  if (
    nextParam &&
    nextParam.startsWith('/') &&
    !nextParam.startsWith('//') &&
    !nextParam.startsWith('/login') &&
    !nextParam.startsWith('/register')
  ) {
    if (nextParam.startsWith('/admin') && role !== 'ADMIN') {
      return getDefaultRouteForRole(role);
    }
    return nextParam;
  }
  return getDefaultRouteForRole(role);
}
