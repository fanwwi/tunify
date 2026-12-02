'use client';

import React, { useEffect } from 'react';
import { usePathname, useRouter } from 'next/navigation';
import { useAuthStore } from '@/store/auth-store';
import { TunifyLoader } from '@/components/brand/TunifyBrand';

export function RequireAuth({
  children,
  fallback,
}: {
  children: React.ReactNode;
  fallback?: React.ReactNode;
}) {
  const { user, authStatus } = useAuthStore();
  const router = useRouter();
  const pathname = usePathname();

  useEffect(() => {
    if (authStatus === 'unauthenticated' && !fallback) {
      router.replace(`/login?next=${encodeURIComponent(pathname || '/home')}`);
    }
  }, [authStatus, fallback, pathname, router]);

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

  return <>{children}</>;
}
