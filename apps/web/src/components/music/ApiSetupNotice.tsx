'use client';

import React from 'react';
import { AlertCircle, KeyRound } from 'lucide-react';

export function ApiSetupNotice({
  apiConfigured,
  warning,
}: {
  apiConfigured?: boolean;
  warning?: string;
}) {
  if (apiConfigured !== false && !warning) return null;

  return (
    <div className="rounded-2xl bg-[#171020] border border-[#A855F7]/35 p-4 flex items-start gap-3">
      <div className="w-9 h-9 rounded-xl bg-[#7C3AED]/20 flex items-center justify-center shrink-0">
        {apiConfigured === false ? (
          <KeyRound className="w-4 h-4 text-[#D8B4FE]" />
        ) : (
          <AlertCircle className="w-4 h-4 text-amber-300" />
        )}
      </div>
      <div className="space-y-1 text-xs">
        <p className="font-semibold text-[#F7F4FF]">
          {apiConfigured === false
            ? 'YouTube Data API v3 Key Required for Live Discovery'
            : 'YouTube API Status Notice'}
        </p>
        <p className="text-[#A196B5] leading-relaxed">
          {warning ||
            'Set YOUTUBE_API_KEY in apps/api/.env and restart the API server to load live global, Kyrgyz, Kazakh, and Central Asian music results.'}
        </p>
      </div>
    </div>
  );
}
