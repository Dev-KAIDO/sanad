import {
  API_PREFIX,
  CSRF_HEADER_NAME,
  CSRF_HEADER_VALUE,
  type AuthSessionResponse,
  type ProblemDetails,
} from '@sanad/shared';

const BASE_URL =
  (import.meta.env['VITE_API_BASE_URL'] as string | undefined)?.replace(/\/$/, '') ?? '';

/**
 * In-memory access JWT storage ONLY (never persisted in localStorage/sessionStorage).
 * Refresh sessions rely strictly on the HttpOnly cookie managed by the API.
 */
let accessTokenMemory: string | null = null;
let onUnauthorizedCallback: (() => void) | null = null;
let refreshInFlight: Promise<AuthSessionResponse | null> | null = null;

export function setAccessToken(token: string | null): void {
  accessTokenMemory = token;
}

export function getAccessToken(): string | null {
  return accessTokenMemory;
}

export function registerUnauthorizedHandler(handler: () => void): void {
  onUnauthorizedCallback = handler;
}

export class ApiError extends Error {
  constructor(
    public readonly status: number,
    public readonly detail: string,
    public readonly requestId?: string,
    public readonly fieldErrors?: Record<string, string[]>,
  ) {
    super(detail);
    this.name = 'ApiError';
  }
}

export interface ApiRequestOptions {
  method?: 'GET' | 'POST' | 'PUT' | 'PATCH' | 'DELETE';
  body?: unknown;
  skipAuthRefresh?: boolean;
  signal?: AbortSignal;
}

export async function refreshSessionRequest(): Promise<AuthSessionResponse | null> {
  if (refreshInFlight) return refreshInFlight;

  refreshInFlight = (async () => {
    try {
      const response = await fetch(`${BASE_URL}${API_PREFIX}/auth/refresh`, {
        method: 'POST',
        credentials: 'include',
        headers: {
          Accept: 'application/json',
          [CSRF_HEADER_NAME]: CSRF_HEADER_VALUE,
        },
      });
      if (!response.ok) {
        setAccessToken(null);
        return null;
      }
      const data = (await response.json()) as AuthSessionResponse;
      setAccessToken(data.accessToken);
      return data;
    } catch {
      return null;
    } finally {
      refreshInFlight = null;
    }
  })();

  return refreshInFlight;
}

export async function apiRequest<T>(path: string, options: ApiRequestOptions = {}): Promise<T> {
  const url = `${BASE_URL}${API_PREFIX}${path.startsWith('/') ? path : `/${path}`}`;
  const method = options.method ?? 'GET';

  const execute = async (): Promise<Response> => {
    const headers: Record<string, string> = {
      Accept: 'application/json',
    };
    if (path === '/auth/refresh' || path === '/auth/logout') {
      headers[CSRF_HEADER_NAME] = CSRF_HEADER_VALUE;
    }
    if (options.body !== undefined) {
      headers['Content-Type'] = 'application/json';
    }
    if (accessTokenMemory) {
      headers['Authorization'] = `Bearer ${accessTokenMemory}`;
    }

    return fetch(url, {
      method,
      credentials: 'include',
      headers,
      body: options.body !== undefined ? JSON.stringify(options.body) : undefined,
      signal: options.signal,
    });
  };

  let response = await execute();

  if (response.status === 401 && !options.skipAuthRefresh && path !== '/auth/login') {
    const refreshed = await refreshSessionRequest();
    if (refreshed) {
      response = await execute();
    } else {
      onUnauthorizedCallback?.();
    }
  }

  if (response.status === 204) {
    return undefined as T;
  }

  const contentType = response.headers.get('content-type') ?? '';
  const isJson = contentType.includes('application/json') || contentType.includes('problem+json');
  const payload = isJson ? await response.json() : null;

  if (!response.ok) {
    const problem = payload as Partial<ProblemDetails> | null;
    throw new ApiError(
      response.status,
      problem?.detail ?? 'تعذّر إتمام الطلب، يُرجى المحاولة مجددًا.',
      problem?.requestId,
      problem?.errors,
    );
  }

  return payload as T;
}
