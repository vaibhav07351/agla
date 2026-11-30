import { describe, expect, it } from '@jest/globals';

import { en } from '@/shared/i18n/strings.en';
import { hi } from '@/shared/i18n/strings.hi';
import { langFromSaved, translate } from '@/shared/i18n/translate';

describe('translate', () => {
  it('returns the string for each language', () => {
    expect(translate('en', 'update.title')).toBe('Update required');
    expect(translate('hi', 'update.title')).toBe('अपडेट ज़रूरी है');
  });

  it('ignores params a string does not use', () => {
    expect(translate('en', 'app.name', { unused: 1 })).toBe('Agla');
  });
});

describe('langFromSaved', () => {
  it('accepts only known languages', () => {
    expect(langFromSaved('hi')).toBe('hi');
    expect(langFromSaved('en')).toBe('en');
    expect(langFromSaved('fr')).toBe('en');
    expect(langFromSaved(null)).toBe('en');
  });
});

describe('string tables', () => {
  it('use the same placeholders in every language', () => {
    const names = (s: string) => (s.match(/\{\w+\}/g) ?? []).sort().join(',');
    for (const key of Object.keys(en) as (keyof typeof en)[]) {
      expect(`${key}:${names(hi[key])}`).toBe(`${key}:${names(en[key])}`);
    }
  });
});
