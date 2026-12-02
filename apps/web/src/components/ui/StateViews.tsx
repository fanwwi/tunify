'use client';

import React from 'react';
import { RefreshCw } from 'lucide-react';
import { normalizeError, UI_LABELS, type ErrorContext } from '@/lib/error-handler';
import { useLocaleStore } from '@/store/locale-store';

export function ErrorState({
  error,
  context = 'generic',
  onRetry,
  isRetrying = false,
  compact = false,
}: {
  error: unknown;
  context?: ErrorContext;
  onRetry?: () => void;
  isRetrying?: boolean;
  compact?: boolean;
}) {
  const locale = useLocaleStore((s) => s.locale);
  const normalized = normalizeError(error, context, locale);
  const labels = UI_LABELS[locale] || UI_LABELS.ru;

  if (normalized.isAborted) return null;

  return (
    <div
      className={`rounded-2xl bg-rose-500/[0.08] ${
        compact ? 'p-4' : 'p-6 sm:p-7'
      } flex flex-col sm:flex-row sm:items-center justify-between gap-4`}
    >
      <p className="text-sm font-medium text-[#F7F4FF] leading-snug">
        {normalized.userMessage}
      </p>

      {onRetry && normalized.retryable && (
        <button
          type="button"
          onClick={onRetry}
          disabled={isRetrying}
          className="inline-flex items-center justify-center gap-2 px-4 py-2 rounded-full text-xs font-semibold leading-none bg-[#7C3AED] hover:bg-[#A855F7] text-[#F7F4FF] tunify-btn-glow transition disabled:opacity-50 shrink-0"
        >
          <RefreshCw className={`w-3.5 h-3.5 shrink-0 ${isRetrying ? 'animate-spin' : ''}`} />
          <span>{labels.retry}</span>
        </button>
      )}
    </div>
  );
}

export function EmptyState({
  title,
  description,
  action,
}: {
  title: string;
  description?: string;
  icon?: React.ReactNode;
  action?: React.ReactNode;
}) {
  return (
    <div className="rounded-2xl bg-white/[0.025] p-8 sm:p-10 text-center space-y-2">
      <p className="text-sm font-semibold text-[#F7F4FF]">{title}</p>
      {description && <p className="text-xs text-[#A196B5] max-w-md mx-auto">{description}</p>}
      {action && <div className="pt-2">{action}</div>}
    </div>
  );
}
