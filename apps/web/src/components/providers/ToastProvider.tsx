'use client';

import React, { createContext, useContext, useState, useCallback, useRef, useEffect } from 'react';
import { AnimatePresence, motion } from 'framer-motion';
import { CheckCircle2, AlertCircle, Info, X } from 'lucide-react';
import {
  normalizeError,
  logDevError,
  getFriendlyMessage,
  isTechnicalErrorString,
  type ErrorContext,
} from '@/lib/error-handler';
import { SESSION_EXPIRED_EVENT } from '@/lib/api';

type ToastVariant = 'success' | 'error' | 'info';

interface ToastItem {
  id: string;
  message: string;
  variant: ToastVariant;
}

interface ToastContextValue {
  toast: (message: string, variant?: ToastVariant) => void;
  notifyError: (error: unknown, context?: ErrorContext) => void;
  notifySuccess: (message: string) => void;
  notifyInfo: (message: string) => void;
}

const ToastContext = createContext<ToastContextValue>({
  toast: () => {},
  notifyError: () => {},
  notifySuccess: () => {},
  notifyInfo: () => {},
});

const DEDUPE_WINDOW_MS = 3500;

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [items, setItems] = useState<ToastItem[]>([]);
  const recentMapRef = useRef<Map<string, number>>(new Map());

  const toast = useCallback((rawMessage: string, variant: ToastVariant = 'info') => {
    const trimmed = (rawMessage || '').trim();
    if (!trimmed) return;

    // Final safety guard: never render raw technical error strings in UI toasts
    const safeMessage =
      variant === 'error' && isTechnicalErrorString(trimmed)
        ? getFriendlyMessage('unknown')
        : trimmed;

    const dedupeKey = `${variant}:${safeMessage}`;
    const now = Date.now();
    const lastShownAt = recentMapRef.current.get(dedupeKey);
    if (lastShownAt && now - lastShownAt < DEDUPE_WINDOW_MS) {
      return;
    }
    recentMapRef.current.set(dedupeKey, now);

    // Periodically clean stale dedupe keys
    if (recentMapRef.current.size > 40) {
      for (const [k, ts] of recentMapRef.current.entries()) {
        if (now - ts > DEDUPE_WINDOW_MS * 2) recentMapRef.current.delete(k);
      }
    }

    const id = `${now}-${Math.random().toString(36).slice(2, 6)}`;
    setItems((prev) => [...prev.slice(-3), { id, message: safeMessage, variant }]);
    setTimeout(() => {
      setItems((prev) => prev.filter((item) => item.id !== id));
    }, 3800);
  }, []);

  const notifyError = useCallback(
    (error: unknown, context: ErrorContext = 'generic') => {
      const normalized = normalizeError(error, context);
      if (normalized.isAborted || !normalized.userMessage) return;
      logDevError(error, context);
      toast(normalized.userMessage, 'error');
    },
    [toast],
  );

  const notifySuccess = useCallback(
    (message: string) => {
      toast(message, 'success');
    },
    [toast],
  );

  const notifyInfo = useCallback(
    (message: string) => {
      toast(message, 'info');
    },
    [toast],
  );

  useEffect(() => {
    const handleSessionExpired = () => {
      toast(getFriendlyMessage('session_expired'), 'error');
    };
    window.addEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
    return () => window.removeEventListener(SESSION_EXPIRED_EVENT, handleSessionExpired);
  }, [toast]);

  const dismiss = (id: string) => setItems((prev) => prev.filter((i) => i.id !== id));

  return (
    <ToastContext.Provider value={{ toast, notifyError, notifySuccess, notifyInfo }}>
      {children}
      <div
        role="status"
        aria-live="polite"
        className="fixed left-2 right-2 sm:left-auto sm:right-4 bottom-[132px] md:bottom-24 z-[100] flex flex-col gap-2 sm:max-w-sm sm:w-full pointer-events-none"
      >
        <AnimatePresence>
          {items.map((item) => (
            <motion.div
              key={item.id}
              initial={{ opacity: 0, y: 12, scale: 0.96 }}
              animate={{ opacity: 1, y: 0, scale: 1 }}
              exit={{ opacity: 0, y: 8, scale: 0.96 }}
              className="pointer-events-auto flex items-center gap-3 rounded-2xl bg-[#181024]/95 px-4 py-3 shadow-[0_12px_40px_-10px_rgba(124,58,237,0.45)] backdrop-blur-xl text-sm text-[#F7F4FF]"
            >
              {item.variant === 'success' && (
                <CheckCircle2 className="w-4 h-4 text-emerald-400 shrink-0" />
              )}
              {item.variant === 'error' && (
                <AlertCircle className="w-4 h-4 text-rose-400 shrink-0" />
              )}
              {item.variant === 'info' && (
                <Info className="w-4 h-4 text-[#A855F7] shrink-0" />
              )}
              <span className="flex-1 leading-snug">{item.message}</span>
              <button
                onClick={() => dismiss(item.id)}
                className="text-[#A196B5] hover:text-white transition"
                aria-label="Dismiss notification"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </motion.div>
          ))}
        </AnimatePresence>
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  return useContext(ToastContext);
}
