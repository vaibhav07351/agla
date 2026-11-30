import { describe, expect, it } from '@jest/globals';

import { guardIncomingPath } from '@/shared/navigation/link-guard';

describe('incoming link guard', () => {
  it('lets the home path through', () => {
    expect(guardIncomingPath('/')).toBe('/');
    expect(guardIncomingPath('agla://')).toBe('/');
  });

  it('drops query strings and fragments', () => {
    expect(guardIncomingPath('/?x=%E0%A4%A')).toBe('/');
    expect(guardIncomingPath('agla:///#frag')).toBe('/');
    expect(guardIncomingPath('agla://?x=1')).toBe('/');
  });

  it('sends unknown, traversal and oversized links home', () => {
    expect(guardIncomingPath('/admin')).toBe('/');
    expect(guardIncomingPath('agla://host/../../etc')).toBe('/');
    expect(guardIncomingPath('/' + '%25'.repeat(5000))).toBe('/');
  });
});
