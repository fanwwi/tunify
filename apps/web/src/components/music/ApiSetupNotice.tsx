'use client';

import React from 'react';
import { getFriendlyMessage } from '@/lib/error-handler';
import { useLocaleStore } from '@/store/locale-store';

export function ApiSetupNotice({
  apiConfigured,
  quotaExceeded,
  errorCode,
  staleFallback,
}: {
  apiConfigured?: boolean;
  quotaExceeded?: boolean;
  errorCode?: string | null;
  staleFallback?: boolean;
  warning?: string;
}) {
  const locale = useLocaleStore((s) => s.locale);
  const isQuota = quotaExceeded || errorCode === 'QUOTA_EXCEEDED';
  if (apiConfigured !== false && !isQuota && !staleFallback) return null;

  const message = isQuota
    ? getFriendlyMessage('quota_exceeded', locale)
    : apiConfigured === false
      ? getFriendlyMessage('server_unavailable', locale)
      : getFriendlyMessage('music_load', locale);

  const cachedBadge =
    locale === 'en'
      ? 'Saved results'
      : locale === 'ky'
        ? 'Сакталган жыйынтыктар'
        : 'Сохранённые результаты';

  return (
    <div
      className={`rounded-2xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-2 text-xs ${
        isQuota ? 'bg-amber-500/[0.09] text-amber-200' : 'bg-[#7C3AED]/[0.12] text-[#D8B4FE]'
      }`}
    >
      <p className="font-medium leading-snug">{message}</p>
      {staleFallback && (
        <span className="px-2.5 py-1 rounded-full bg-white/[0.07] text-[#F7F4FF] text-[10px] font-semibold leading-none">
          {cachedBadge}
        </span>
      )}
    </div>
  );
}
