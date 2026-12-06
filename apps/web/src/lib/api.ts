import type { ApiResponse } from '@sonora/shared';

export const API_BASE_URL =
  process.env.NEXT_PUBLIC_API_URL || 'http://localhost:4000';

export function resolveAssetUrl(url: string | null | undefined): string {
  if (!url) return '';
  if (url.startsWith('http://') || url.startsWith('https://') || url.startsWith('data:')) {
    return url;
  }
  return `${API_BASE_URL}${url.startsWith('/') ? '' : '/'}${url}`;
}

export class ApiClientError extends Error {
  constructor(
    message: string,
    public readonly status: number,
    public readonly code: string
  ) {
    super(message);
  }
}

export async function apiFetch<T>(
  path: string,
  options: RequestInit = {}
): Promise<T> {
  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const isFormData = typeof FormData !== 'undefined' && options.body instanceof FormData;

  const res = await fetch(url, {
    ...options,
    credentials: 'include',
    headers: {
      ...(!isFormData && options.body ? { 'Content-Type': 'application/json' } : {}),
      ...(options.headers ?? {}),
    },
  });

  const text = await res.text();
  let json: ApiResponse<T> | null = null;
  try {
    json = text ? (JSON.parse(text) as ApiResponse<T>) : null;
  } catch {
    json = null;
  }

  if (!res.ok) {
    const errObj = json && !json.success ? json.error : null;
    throw new ApiClientError(
      errObj?.message || `Request failed (${res.status})`,
      res.status,
      errObj?.code || 'HTTP_ERROR'
    );
  }

  if (json && 'success' in json && json.success) {
    return json.data;
  }

  return json as unknown as T;
}

export async function apiFetchPaged<T>(path: string): Promise<{
  data: T;
  meta: { page: number; limit: number; total: number; totalPages: number };
}> {
  const url = path.startsWith('http') ? path : `${API_BASE_URL}${path}`;
  const res = await fetch(url, { credentials: 'include' });
  const json = (await res.json()) as {
    success: boolean;
    data: T;
    meta?: { page: number; limit: number; total: number; totalPages: number };
    error?: { code: string; message: string };
  };
  if (!res.ok || !json.success) {
    throw new ApiClientError(
      json.error?.message || `Request failed (${res.status})`,
      res.status,
      json.error?.code || 'HTTP_ERROR'
    );
  }
  return {
    data: json.data,
    meta: json.meta ?? { page: 1, limit: 20, total: 0, totalPages: 1 },
  };
}
