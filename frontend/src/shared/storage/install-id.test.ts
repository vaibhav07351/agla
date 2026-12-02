import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import AsyncStorage from '@react-native-async-storage/async-storage';

import { getInstallId, newUuidV4, resetInstallIdCacheForTests } from '@/shared/storage/install-id';

jest.mock('@react-native-async-storage/async-storage', () =>
  require('@react-native-async-storage/async-storage/jest/async-storage-mock'),
);

// Must match the server's check in backend/internal/app/router.go.
const SERVER_SHAPE = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

beforeEach(async () => {
  resetInstallIdCacheForTests();
  await AsyncStorage.clear();
});

describe('install id', () => {
  it('always has the shape the server accepts', () => {
    for (let i = 0; i < 200; i += 1) {
      expect(newUuidV4()).toMatch(SERVER_SHAPE);
    }
  });

  it('is created once and then reused, also after a restart', async () => {
    const first = await getInstallId();
    expect(await getInstallId()).toBe(first);
    resetInstallIdCacheForTests();
    expect(await getInstallId()).toBe(first);
  });

  it('replaces a stored value of the wrong shape', async () => {
    await AsyncStorage.setItem('agla.pref.install.id', 'not-an-id');
    const id = await getInstallId();
    expect(id).toMatch(SERVER_SHAPE);
  });
});
