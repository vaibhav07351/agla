import { beforeEach, describe, expect, it, jest } from '@jest/globals';
import { z } from 'zod';

jest.mock('@/shared/config/env', () => ({
  getApiBaseUrl: () => 'https://api.test',
}));

import { ApiError, NetworkError, apiRequest, apiSend, isTransientError } from '@/shared/api/client';

interface FakeResponse {
  ok: boolean;
  status: number;
  json: () => Promise<unknown>;
}

function respond(status: number, body: unknown = {}): FakeResponse {
  return { ok: status >= 200 && status < 300, status, json: async () => body };
}

type FetchArgs = [url: string, init: { headers?: Record<string, string>; body?: string }];
const fetchMock = jest.fn<(...args: FetchArgs) => Promise<FakeResponse>>();

const Config = z.object({ minVersion: z.string() });

beforeEach(() => {
  fetchMock.mockReset();
  (globalThis as { fetch: unknown }).fetch = fetchMock;
});

describe('apiRequest', () => {
  it('returns the body when it matches the schema', async () => {
    fetchMock.mockResolvedValue(respond(200, { minVersion: '1.2.0' }));
    await expect(apiRequest('/v1/config', Config)).resolves.toEqual({ minVersion: '1.2.0' });
  });

  it('rejects an answer of the wrong shape instead of passing it on', async () => {
    fetchMock.mockResolvedValue(respond(200, { minVersion: 12 }));
    await expect(apiRequest('/v1/config', Config)).rejects.toMatchObject({
      code: 'bad_response',
    });
  });

  it('turns an error answer into ApiError with the server code', async () => {
    fetchMock.mockResolvedValue(respond(404, { code: 'not_found', message: 'Gone' }));
    await expect(apiRequest('/v1/config', Config)).rejects.toMatchObject({
      status: 404,
      code: 'not_found',
    });
  });

  it('turns a failed fetch into NetworkError', async () => {
    fetchMock.mockRejectedValue(new TypeError('offline'));
    await expect(apiRequest('/v1/config', Config)).rejects.toBeInstanceOf(NetworkError);
  });

  it('sends the capability token as a header, never in the URL', async () => {
    fetchMock.mockResolvedValue(respond(204));
    await apiSend('/v1/trips/abc/status', { method: 'PUT', body: { seq: 1 }, bearer: 'secret' });
    const [url, init] = fetchMock.mock.calls[0]!;
    expect(url).toBe('https://api.test/v1/trips/abc/status');
    expect(url).not.toContain('secret');
    expect(init.headers?.Authorization).toBe('Bearer secret');
  });

  it('sends the install id as its own header only when given', async () => {
    fetchMock.mockResolvedValue(respond(204));
    await apiSend('/v1/trips', { method: 'POST', body: {}, installId: 'install-1' });
    await apiSend('/v1/trips', { method: 'POST', body: {} });
    expect(fetchMock.mock.calls[0]![1].headers?.['X-Install-Id']).toBe('install-1');
    expect(fetchMock.mock.calls[1]![1].headers?.['X-Install-Id']).toBeUndefined();
  });

  it('refuses paths that are not API paths', async () => {
    await expect(apiRequest('https://evil.test/x', Config)).rejects.toThrow('Invalid API path');
    expect(fetchMock).not.toHaveBeenCalled();
  });
});

describe('isTransientError', () => {
  it('retries network failures and "not now" answers only', () => {
    expect(isTransientError(new NetworkError('x'))).toBe(true);
    expect(isTransientError(new ApiError(503, 'down', 'x'))).toBe(true);
    expect(isTransientError(new ApiError(429, 'slow_down', 'x'))).toBe(true);
    expect(isTransientError(new ApiError(404, 'not_found', 'x'))).toBe(false);
    expect(isTransientError(new ApiError(409, 'stale_seq', 'x'))).toBe(false);
  });
});
