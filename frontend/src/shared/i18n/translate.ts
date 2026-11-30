import { en, type StringKey } from '@/shared/i18n/strings.en';
import { hi } from '@/shared/i18n/strings.hi';

export type Lang = 'en' | 'hi';

export const LANGS: readonly Lang[] = ['en', 'hi'];

export const DEFAULT_LANG: Lang = 'en';

const TABLES: Record<Lang, Record<StringKey, string>> = { en, hi };

export type Params = Record<string, string | number>;

/** Parse a saved value; anything unknown falls back to the default. */
export function langFromSaved(saved: string | null): Lang {
  return saved === 'hi' || saved === 'en' ? saved : DEFAULT_LANG;
}

/**
 * Look up `key` in `lang` and fill `{name}` placeholders from `params`.
 * Values are inserted as plain text (React Native renders strings, never markup).
 * A placeholder with no value stays visible, so a missing param is easy to spot in review.
 */
export function translate(lang: Lang, key: StringKey, params?: Params): string {
  const template = TABLES[lang][key];
  if (!params) {
    return template;
  }
  return template.replace(/\{(\w+)\}/g, (whole, name: string) => {
    const value = params[name];
    return value === undefined ? whole : String(value);
  });
}
