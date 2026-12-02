import { useLocaleStore, type AppLocale } from '@/store/locale-store';

export type ErrorContext =
  | 'generic'
  | 'search'
  | 'music'
  | 'playlist'
  | 'playlist_create'
  | 'playlist_add'
  | 'favorite_add'
  | 'favorite_remove'
  | 'recommendations'
  | 'lyrics'
  | 'auth_login'
  | 'auth_register'
  | 'auth_session'
  | 'auth_reset'
  | 'image_upload'
  | 'profile'
  | 'settings'
  | 'admin';

export type ErrorMessageKey =
  | 'offline'
  | 'server_unavailable'
  | 'music_load'
  | 'quota_exceeded'
  | 'not_found'
  | 'playlist_load'
  | 'playlist_create'
  | 'playlist_add'
  | 'favorite_add'
  | 'favorite_remove'
  | 'recommendations'
  | 'lyrics_unavailable'
  | 'auth_login'
  | 'auth_register'
  | 'auth_conflict'
  | 'auth_suspended'
  | 'session_expired'
  | 'forbidden'
  | 'single_admin_protected'
  | 'image_upload'
  | 'rate_limit'
  | 'invalid_input'
  | 'unknown';

const MESSAGES: Record<AppLocale, Record<ErrorMessageKey, string>> = {
  ru: {
    offline: 'Нет подключения к интернету. Проверьте сеть и попробуйте снова.',
    server_unavailable: 'Сервис временно недоступен. Попробуйте через несколько секунд.',
    music_load: 'Не удалось загрузить музыку. Попробуйте обновить страницу.',
    quota_exceeded: 'Поиск временно ограничен. Попробуйте снова позже.',
    not_found: 'По вашему запросу ничего не найдено.',
    playlist_load: 'Не удалось загрузить плейлист.',
    playlist_create: 'Не удалось создать плейлист.',
    playlist_add: 'Не удалось добавить песню в плейлист.',
    favorite_add: 'Не удалось добавить песню в избранное.',
    favorite_remove: 'Не удалось удалить песню из избранного.',
    recommendations: 'Рекомендации временно недоступны. Попробуйте чуть позже.',
    lyrics_unavailable: 'Текст для этой песни пока недоступен.',
    auth_login: 'Не удалось войти. Проверьте email и пароль.',
    auth_register: 'Не удалось создать аккаунт. Проверьте введённые данные.',
    auth_conflict: 'Аккаунт с таким email или именем пользователя уже существует.',
    auth_suspended: 'Доступ к этому аккаунту ограничен.',
    session_expired: 'Сессия завершена. Войдите снова.',
    forbidden: 'У вас нет доступа к этому разделу.',
    single_admin_protected: 'В системе может быть только один администратор.',
    image_upload: 'Не удалось загрузить изображение. Попробуйте другой файл.',
    rate_limit: 'Слишком много запросов. Подождите немного и попробуйте снова.',
    invalid_input: 'Проверьте корректность введённых данных и попробуйте снова.',
    unknown: 'Что-то пошло не так. Попробуйте снова.',
  },
  en: {
    offline: 'No internet connection. Check your network and try again.',
    server_unavailable: 'The service is temporarily unavailable. Please try again in a few seconds.',
    music_load: 'Could not load music. Please try refreshing the page.',
    quota_exceeded: 'Search is temporarily limited. Please try again later.',
    not_found: 'Nothing was found for your request.',
    playlist_load: 'Could not load the playlist.',
    playlist_create: 'Could not create the playlist.',
    playlist_add: 'Could not add the song to the playlist.',
    favorite_add: 'Could not add the song to favorites.',
    favorite_remove: 'Could not remove the song from favorites.',
    recommendations: 'Recommendations are temporarily unavailable. Please try again shortly.',
    lyrics_unavailable: 'Lyrics are not available for this song yet.',
    auth_login: 'Could not sign in. Please check your email and password.',
    auth_register: 'Could not create an account. Please check your details.',
    auth_conflict: 'An account with this email or username already exists.',
    auth_suspended: 'Access to this account is currently restricted.',
    session_expired: 'Your session has expired. Please sign in again.',
    forbidden: 'You do not have permission to access this section.',
    single_admin_protected: 'Only one administrator account is allowed in TUNIFY.',
    image_upload: 'Could not upload the image. Please try another file.',
    rate_limit: 'Too many requests. Please wait a moment and try again.',
    invalid_input: 'Please check the entered details and try again.',
    unknown: 'Something went wrong. Please try again.',
  },
  ky: {
    offline: 'Интернет байланышы жок. Тармакты текшерип, кайра аракет кылыңыз.',
    server_unavailable: 'Кызмат убактылуу жеткиликсиз. Бир нече секунддан кийин кайра аракет кылыңыз.',
    music_load: 'Музыканы жүктөө мүмкүн болбоду. Баракты жаңыртып көрүңүз.',
    quota_exceeded: 'Издөө убактылуу чектелди. Кийинчерээк кайра аракет кылыңыз.',
    not_found: 'Сурамыңыз боюнча эч нерсе табылган жок.',
    playlist_load: 'Плейлистти жүктөө мүмкүн болбоду.',
    playlist_create: 'Плейлистти түзүү мүмкүн болбоду.',
    playlist_add: 'Ырды плейлистке кошуу мүмкүн болбоду.',
    favorite_add: 'Ырды тандалгандарга кошуу мүмкүн болбоду.',
    favorite_remove: 'Ырды тандалгандардан өчүрүү мүмкүн болбоду.',
    recommendations: 'Сунуштар убактылуу жеткиликсиз. Бир аздан кийин кайра аракет кылыңыз.',
    lyrics_unavailable: 'Бул ырдын тексти азырынча жеткиликсиз.',
    auth_login: 'Кирүү мүмкүн болбоду. Email жана сырсөздү текшериңиз.',
    auth_register: 'Аккаунт түзүү мүмкүн болбоду. Киргизилген маалыматтарды текшериңиз.',
    auth_conflict: 'Мындай email же колдонуучу аты мурунтан эле бар.',
    auth_suspended: 'Бул аккаунтка кирүү чектелген.',
    session_expired: 'Сессия аяктады. Кайра кириңиз.',
    forbidden: 'Бул бөлүмгө кирүүгө уруксатыңыз жок.',
    single_admin_protected: 'Системада бир гана администратор болушу мүмкүн.',
    image_upload: 'Сүрөттү жүктөө мүмкүн болбоду. Башка файлды тандап көрүңүз.',
    rate_limit: 'Өтө көп сурам жөнөтүлдү. Бир аз күтүп, кайра аракет кылыңыз.',
    invalid_input: 'Киргизилген маалыматтарды текшерип, кайра аракет кылыңыз.',
    unknown: 'Бир нерсе туура эмес кетти. Кайра аракет кылыңыз.',
  },
};

export const UI_LABELS: Record<
  AppLocale,
  {
    retry: string;
    loading: string;
    searchPlaceholder: string;
    searchButton: string;
    searching: string;
    minCharsHint: string;
    pressEnterHint: string;
    signOutCurrent: string;
    signOutAll: string;
    signedOut: string;
    signedOutAll: string;
  }
> = {
  ru: {
    retry: 'Повторить',
    loading: 'Загрузка...',
    searchPlaceholder: 'Введите название песни, исполнителя или альбома...',
    searchButton: 'Найти',
    searching: 'Поиск...',
    minCharsHint: 'Введите минимум 2 символа и нажмите Enter или кнопку «Найти».',
    pressEnterHint: 'Поиск запускается только по нажатию Enter или кнопки «Найти».',
    signOutCurrent: 'Выйти с этого устройства',
    signOutAll: 'Выйти со всех устройств',
    signedOut: 'Вы вышли из аккаунта',
    signedOutAll: 'Сессии завершены на всех устройствах',
  },
  en: {
    retry: 'Try again',
    loading: 'Loading...',
    searchPlaceholder: 'Enter a song, artist, or album...',
    searchButton: 'Search',
    searching: 'Searching...',
    minCharsHint: 'Enter at least 2 characters, then press Enter or click Search.',
    pressEnterHint: 'Search only runs when you press Enter or click Search.',
    signOutCurrent: 'Sign out this device',
    signOutAll: 'Sign out all devices',
    signedOut: 'Signed out of TUNIFY',
    signedOutAll: 'Signed out on all devices',
  },
  ky: {
    retry: 'Кайра аракет кылуу',
    loading: 'Жүктөлүүдө...',
    searchPlaceholder: 'Ырдын атын, аткаруучуну же альбомду жазыңыз...',
    searchButton: 'Издөө',
    searching: 'Изделүүдө...',
    minCharsHint: 'Кеминде 2 белги жазып, Enter же «Издөө» баскычын басыңыз.',
    pressEnterHint: 'Издөө Enter же «Издөө» баскычын басканда гана иштейт.',
    signOutCurrent: 'Бул түзмөктөн чыгуу',
    signOutAll: 'Бардык түзмөктөрдөн чыгуу',
    signedOut: 'Аккаунттан чыктыңыз',
    signedOutAll: 'Бардык түзмөктөрдөгү сессиялар жабылды',
  },
};

export interface NormalizedError {
  userMessage: string;
  key: ErrorMessageKey;
  status?: number;
  code?: string;
  requestId?: string;
  retryable: boolean;
  isAborted: boolean;
}

const TECHNICAL_PATTERNS = [
  /failed to fetch/i,
  /network\s*error/i,
  /axioserror/i,
  /typeerror/i,
  /syntaxerror/i,
  /referenceerror/i,
  /internal server error/i,
  /request failed/i,
  /status code/i,
  /econnrefused/i,
  /etimedout/i,
  /enotfound/i,
  /prisma/i,
  /redis/i,
  /\bsql\b/i,
  /postgres/i,
  /stack/i,
  /http:\/\/|https:\/\//i,
  /\/api\//i,
  /\{[\s\S]*\}/,
  /\b(400|401|403|404|429|500|502|503|504)\b/,
];

export function isTechnicalErrorString(text: string): boolean {
  return TECHNICAL_PATTERNS.some((pattern) => pattern.test(text));
}

export function getFriendlyMessage(key: ErrorMessageKey, locale?: AppLocale): string {
  const activeLocale = locale || useLocaleStore.getState().locale || 'ru';
  return MESSAGES[activeLocale]?.[key] || MESSAGES.ru[key];
}

export function isAbortError(err: unknown): boolean {
  if (!err) return false;
  if (typeof err === 'object') {
    const anyErr = err as { name?: string; code?: string; message?: string };
    if (anyErr.name === 'AbortError' || anyErr.code === 'ABORT_ERR') return true;
    if (typeof anyErr.message === 'string' && /aborted|cancelled|canceled/i.test(anyErr.message)) {
      return true;
    }
  }
  return false;
}

function contextFallbackKey(context: ErrorContext): ErrorMessageKey {
  switch (context) {
    case 'music':
      return 'music_load';
    case 'playlist':
      return 'playlist_load';
    case 'playlist_create':
      return 'playlist_create';
    case 'playlist_add':
      return 'playlist_add';
    case 'favorite_add':
      return 'favorite_add';
    case 'favorite_remove':
      return 'favorite_remove';
    case 'recommendations':
      return 'recommendations';
    case 'lyrics':
      return 'lyrics_unavailable';
    case 'auth_login':
      return 'auth_login';
    case 'auth_register':
      return 'auth_register';
    case 'auth_session':
      return 'session_expired';
    case 'image_upload':
      return 'image_upload';
    default:
      return 'unknown';
  }
}

export function logDevError(err: unknown, context: ErrorContext = 'generic'): void {
  if (process.env.NODE_ENV === 'production' || typeof console === 'undefined') return;
  if (isAbortError(err)) return;

  const errObj = (err && typeof err === 'object' ? err : {}) as {
    status?: number;
    code?: string;
    errorCode?: string;
    requestId?: string;
    endpoint?: string;
    message?: string;
  };
  const parts = [`context=${context}`];
  if (typeof errObj.status === 'number') parts.push(`status=${errObj.status}`);
  if (errObj.code || errObj.errorCode) parts.push(`code=${errObj.code || errObj.errorCode}`);
  if (errObj.requestId) parts.push(`requestId=${errObj.requestId}`);
  if (errObj.endpoint) parts.push(`endpoint=${errObj.endpoint}`);
  if (errObj.message) parts.push(`message=${errObj.message}`);

  // console.debug logs full developer details without triggering Next.js dev error overlays
  console.debug(`[TUNIFY Dev] ${parts.join(' | ')}`);
}

export function normalizeError(
  err: unknown,
  context: ErrorContext = 'generic',
  localeOverride?: AppLocale,
): NormalizedError {
  const locale = localeOverride || useLocaleStore.getState().locale || 'ru';

  if (isAbortError(err)) {
    return {
      userMessage: '',
      key: 'unknown',
      retryable: false,
      isAborted: true,
    };
  }

  const errObj = (err && typeof err === 'object' ? err : {}) as {
    status?: number;
    code?: string;
    errorCode?: string;
    requestId?: string;
    endpoint?: string;
    message?: string;
    name?: string;
    stack?: string;
  };

  const status = typeof errObj.status === 'number' ? errObj.status : undefined;
  const code = (errObj.code || errObj.errorCode || '').toUpperCase() || undefined;
  const rawMessage = typeof errObj.message === 'string' ? errObj.message : String(err || '');

  // 1. Offline check
  if (code === 'OFFLINE' || (typeof navigator !== 'undefined' && navigator.onLine === false)) {
    return {
      userMessage: getFriendlyMessage('offline', locale),
      key: 'offline',
      status,
      code: 'OFFLINE',
      requestId: errObj.requestId,
      retryable: true,
      isAborted: false,
    };
  }

  // 2. Network / fetch transport failure (no HTTP status or status 0)
  if (
    code === 'NETWORK_ERROR' ||
    status === 0 ||
    (status === undefined &&
      (err instanceof TypeError ||
        /failed to fetch|network\s*error|load failed|econnrefused|fetch failed/i.test(rawMessage)))
  ) {
    return {
      userMessage: getFriendlyMessage('server_unavailable', locale),
      key: 'server_unavailable',
      code: 'NETWORK_ERROR',
      requestId: errObj.requestId,
      retryable: true,
      isAborted: false,
    };
  }

  // 3. Explicit domain error codes
  if (code === 'QUOTA_EXCEEDED' || /quota/i.test(rawMessage)) {
    return {
      userMessage: getFriendlyMessage('quota_exceeded', locale),
      key: 'quota_exceeded',
      status: status ?? 429,
      code: 'QUOTA_EXCEEDED',
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  if (code === 'SINGLE_ADMIN_PROTECTED') {
    return {
      userMessage: getFriendlyMessage('single_admin_protected', locale),
      key: 'single_admin_protected',
      status: status ?? 403,
      code,
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  if (code === 'ACCOUNT_SUSPENDED') {
    return {
      userMessage: getFriendlyMessage('auth_suspended', locale),
      key: 'auth_suspended',
      status: status ?? 401,
      code,
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  // 4. HTTP status mapping
  if (status === 401) {
    const key: ErrorMessageKey =
      context === 'auth_login' || code === 'INVALID_CREDENTIALS'
        ? 'auth_login'
        : 'session_expired';
    return {
      userMessage: getFriendlyMessage(key, locale),
      key,
      status,
      code: code || 'UNAUTHORIZED',
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  if (status === 403) {
    return {
      userMessage: getFriendlyMessage('forbidden', locale),
      key: 'forbidden',
      status,
      code: code || 'FORBIDDEN',
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  if (status === 404) {
    const key: ErrorMessageKey =
      context === 'lyrics'
        ? 'lyrics_unavailable'
        : context === 'playlist'
          ? 'playlist_load'
          : 'not_found';
    return {
      userMessage: getFriendlyMessage(key, locale),
      key,
      status,
      code: code || 'NOT_FOUND',
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  if (status === 409) {
    const key: ErrorMessageKey =
      context === 'auth_register' || context === 'profile' ? 'auth_conflict' : contextFallbackKey(context);
    return {
      userMessage: getFriendlyMessage(key, locale),
      key,
      status,
      code: code || 'CONFLICT',
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  if (status === 429) {
    return {
      userMessage: getFriendlyMessage('rate_limit', locale),
      key: 'rate_limit',
      status,
      code: code || 'RATE_LIMITED',
      requestId: errObj.requestId,
      retryable: true,
      isAborted: false,
    };
  }

  if (status === 400 || status === 422) {
    const key: ErrorMessageKey =
      context === 'image_upload'
        ? 'image_upload'
        : context === 'auth_login'
          ? 'auth_login'
          : context === 'auth_register'
            ? 'auth_register'
            : 'invalid_input';
    return {
      userMessage: getFriendlyMessage(key, locale),
      key,
      status,
      code: code || 'BAD_REQUEST',
      requestId: errObj.requestId,
      retryable: false,
      isAborted: false,
    };
  }

  if (status !== undefined && status >= 500) {
    const key: ErrorMessageKey =
      context === 'recommendations'
        ? 'recommendations'
        : context === 'music'
          ? 'music_load'
          : 'server_unavailable';
    return {
      userMessage: getFriendlyMessage(key, locale),
      key,
      status,
      code: code || 'SERVER_ERROR',
      requestId: errObj.requestId,
      retryable: true,
      isAborted: false,
    };
  }

  // 5. Fallback by context (never leaking raw technical messages)
  const fallback = contextFallbackKey(context);
  return {
    userMessage: getFriendlyMessage(fallback, locale),
    key: fallback,
    status,
    code,
    requestId: errObj.requestId,
    retryable: true,
    isAborted: false,
  };
}
