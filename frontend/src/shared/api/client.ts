import type { ZodType } from 'zod';

import { getApiBaseUrl } from '@/shared/config/env';

const DEFAULT_TIMEOUT_MS = 15_000;

/** The server answered with an error: `{ code, message }` plus the HTTP status. */
export class ApiError extends Error {
  readonly status: number;
  readonly code: string;

  constructor(status: number, code: string, message: string) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
    this.code = code;
  }
}

/** No answer at all: offline, timed out, or the server could not be reached. */
export class NetworkError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'NetworkError';
  }
}

type Query = Record<string, string | number | undefined>;

export interface RequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'DELETE';
  body?: unknown;
  query?: Query;
  /**
   * Capability token for this one call (e.g. a trip's write token). Sent as a Bearer header,
   * never in the URL, so it cannot end up in proxy or server access logs.
   */
  bearer?: string;
  /** Random per-install id, sent as X-Install-Id so the server can rate-limit per phone. */
  installId?: string;
  timeoutMs?: number;
}

function buildUrl(path: string, query?: Query): string {
  const base = getApiBaseUrl();
  if (!base) {
    throw new NetworkError('The Agla API address is not configured');
  }
  if (!path.startsWith('/v1/')) {
    // Paths are code constants; this guards against ever building a URL from user input.
    throw new Error(`Invalid API path: ${path}`);
  }
  const params = Object.entries(query ?? {})
    .filter(([, v]) => v !== undefined && v !== '')
    .map(([k, v]) => `${encodeURIComponent(k)}=${encodeURIComponent(String(v))}`);
  return `${base}${path}${params.length > 0 ? `?${params.join('&')}` : ''}`;
}

async function send(path: string, options: RequestOptions): Promise<Response> {
  const {
    method = 'GET',
    body,
    query,
    bearer,
    installId,
    timeoutMs = DEFAULT_TIMEOUT_MS,
  } = options;
  const headers: Record<string, string> = { Accept: 'application/json' };
  if (body !== undefined) {
    headers['Content-Type'] = 'application/json';
  }
  if (bearer) {
    headers.Authorization = `Bearer ${bearer}`;
  }
  if (installId) {
    headers['X-Install-Id'] = installId;
  }
  // Built before the try: a bad path is a programming error, not a network failure.
  const url = buildUrl(path, query);
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);
  try {
    return await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      signal: controller.signal,
      credentials: 'omit',
    });
  } catch (error) {
    const aborted = error instanceof Error && error.name === 'AbortError';
    throw new NetworkError(aborted ? 'Request timed out' : 'Network request failed');
  } finally {
    clearTimeout(timer);
  }
}

async function errorFrom(res: Response): Promise<ApiError> {
  try {
    const body = (await res.json()) as { code?: unknown; message?: unknown };
    return new ApiError(
      res.status,
      typeof body.code === 'string' ? body.code : 'http_error',
      typeof body.message === 'string' ? body.message : `Request failed (${res.status})`,
    );
  } catch {
    return new ApiError(res.status, 'http_error', `Request failed (${res.status})`);
  }
}

/**
 * Call the Agla API and validate the JSON answer against `schema` before anything uses it.
 * Rejects with ApiError for an error answer (or an answer of the wrong shape) and NetworkError
 * when there was no answer.
 */
export async function apiRequest<T>(
  path: string,
  schema: ZodType<T>,
  options: RequestOptions = {},
): Promise<T> {
  const res = await send(path, options);
  if (!res.ok) {
    throw await errorFrom(res);
  }
  let json: unknown;
  try {
    json = await res.json();
  } catch {
    throw new ApiError(res.status, 'bad_response', 'Unexpected answer from the server');
  }
  const parsed = schema.safeParse(json);
  if (!parsed.success) {
    throw new ApiError(res.status, 'bad_response', 'Unexpected answer from the server');
  }
  return parsed.data;
}

/** Call the Agla API where success has no body (204). */
export async function apiSend(path: string, options: RequestOptions = {}): Promise<void> {
  const res = await send(path, options);
  if (!res.ok) {
    throw await errorFrom(res);
  }
}

/** Worth retrying later: no answer, or the server said "not now". */
export function isTransientError(error: unknown): boolean {
  if (error instanceof NetworkError) {
    return true;
  }
  return error instanceof ApiError && [408, 429, 502, 503, 504].includes(error.status);
}

/** Error fields that are safe to log (never tokens or request bodies). */
export function apiErrorMeta(error: unknown): { shape: string; status?: number; code?: string } {
  if (error instanceof ApiError) {
    return { shape: 'ApiError', status: error.status, code: error.code };
  }
  if (error instanceof Error) {
    return { shape: error.name };
  }
  return { shape: 'unknown' };
}
