// Run with: node --test internal/viewer/ (from backend/).
import assert from 'node:assert/strict';
import { test } from 'node:test';

import { strings, t } from './static/assets/strings.mjs';

test('Hindi has exactly the English keys, none empty', () => {
  assert.deepEqual(Object.keys(strings.hi).sort(), Object.keys(strings.en).sort());
  for (const [lang, table] of Object.entries(strings)) {
    for (const [key, value] of Object.entries(table)) {
      assert.ok(value.trim().length > 0, `${lang}.${key} is empty`);
    }
  }
});

test('placeholders match between languages', () => {
  const names = (s) => [...s.matchAll(/\{(\w+)\}/g)].map((m) => m[1]).sort();
  for (const key of Object.keys(strings.en)) {
    assert.deepEqual(names(strings.hi[key]), names(strings.en[key]), key);
  }
});

test('t fills placeholders and leaves unknown ones visible', () => {
  assert.equal(t('en', 'leaveAt', { time: '9:18' }), 'Leave at 9:18');
  assert.equal(t('hi', 'arrivesIn', { mins: 14 }), '14 मिनट में');
  assert.equal(t('en', 'tripTo'), 'Trip to {station}');
});
