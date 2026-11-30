import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import type { StringKey } from '@/shared/i18n/strings.en';
import {
  DEFAULT_LANG,
  langFromSaved,
  translate,
  type Lang,
  type Params,
} from '@/shared/i18n/translate';
import { readPreference, writePreference } from '@/shared/storage/preferences';

const LANG_PREF_KEY = 'language';

interface LanguageState {
  lang: Lang;
  /** False until the saved choice is read, so the splash can wait and nothing flashes. */
  ready: boolean;
  setLang: (lang: Lang) => void;
  /** One-tap switch used by the language pill on every screen. */
  toggleLang: () => void;
  t: (key: StringKey, params?: Params) => string;
}

const LanguageContext = createContext<LanguageState | null>(null);

export function LanguageProvider({ children }: { children: ReactNode }): ReactNode {
  const [lang, setLangState] = useState<Lang>(DEFAULT_LANG);
  const [ready, setReady] = useState(false);

  useEffect(() => {
    let cancelled = false;
    void readPreference(LANG_PREF_KEY).then((saved) => {
      if (!cancelled) {
        setLangState(langFromSaved(saved));
        setReady(true);
      }
    });
    return () => {
      cancelled = true;
    };
  }, []);

  const setLang = useCallback((next: Lang) => {
    setLangState(next);
    void writePreference(LANG_PREF_KEY, next);
  }, []);

  const toggleLang = useCallback(() => {
    setLang(lang === 'en' ? 'hi' : 'en');
  }, [lang, setLang]);

  const t = useCallback((key: StringKey, params?: Params) => translate(lang, key, params), [lang]);

  const value = useMemo(
    () => ({ lang, ready, setLang, toggleLang, t }),
    [lang, ready, setLang, toggleLang, t],
  );

  return <LanguageContext.Provider value={value}>{children}</LanguageContext.Provider>;
}

export function useLanguage(): LanguageState {
  const ctx = useContext(LanguageContext);
  if (!ctx) {
    throw new Error('useLanguage must be used within LanguageProvider');
  }
  return ctx;
}

/** Shorthand for components that only need strings. */
export function useT(): LanguageState['t'] {
  return useLanguage().t;
}
