'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { getDefaultRouteForRole } from '@/lib/auth-routing';
import { TunifyLoader } from '@/components/brand/TunifyBrand';
import type { Role } from '@/types';

export function RequireAuth({
  children,
  fallback,
  allowedRoles,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
  allowedRoles?: Role[];
}) {
  const { user, authStatus } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();

  const roleDenied = Boolean(
    user && allowedRoles && allowedRoles.length > 0 && !allowedRoles.includes(user.role),
  );

  useEffect(() => {
    if (authStatus === 'unauthenticated' && !fallback) {
      router.replace(`/login?next=${encodeURIComponent(pathname || '/home')}`);
      return;
    }
    if (authStatus === 'authenticated' && roleDenied && user) {
      router.replace(getDefaultRouteForRole(user.role));
    }
  }, [authStatus, fallback, pathname, router, roleDenied, user]);

  if (authStatus === 'loading') {
    return (
      <div className="py-24 flex items-center justify-center">
        <TunifyLoader label="Verifying TUNIFY session..." />
      </div>
    );
  }

  if (!user) {
    return fallback ? <>{fallback}</> : null;
  }

  if (roleDenied) {
    return null;
  }

  return <>{children}</>;
}
