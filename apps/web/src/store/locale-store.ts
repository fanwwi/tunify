import { create } from 'zustand';

export type AppLocale = 'ru' | 'en' | 'ky';

const LOCALE_STORAGE_KEY = 'tunify-ui-locale';

function detectInitialLocale(): AppLocale {
  if (typeof window === 'undefined') return 'ru';
  try {
    const saved = window.localStorage.getItem(LOCALE_STORAGE_KEY);
    if (saved === 'ru' || saved === 'en' || saved === 'ky') {
      return saved;
    }
    const nav = (window.navigator.language || '').toLowerCase();
    if (nav.startsWith('ky')) return 'ky';
    if (nav.startsWith('en')) return 'en';
  } catch {
    // ignore storage errors
  }
  return 'ru';
}

interface LocaleState {
  locale: AppLocale;
  hydrated: boolean;
  setLocale: (locale: AppLocale) => void;
  hydrateLocale: () => void;
}

export const useLocaleStore = create<LocaleState>((set) => ({
  locale: 'ru',
  hydrated: false,
  setLocale: (locale) => {
    try {
      if (typeof window !== 'undefined') {
        window.localStorage.setItem(LOCALE_STORAGE_KEY, locale);
        document.documentElement.lang = locale;
      }
    } catch {
      // ignore storage errors
    }
    set({ locale, hydrated: true });
  },
  hydrateLocale: () => {
    const detected = detectInitialLocale();
    if (typeof document !== 'undefined') {
      document.documentElement.lang = detected;
    }
    set({ locale: detected, hydrated: true });
  },
}));
