import { runtimeUrl } from "./runtime-url";

class ApiError extends Error {
  readonly status: number;
  constructor(message: string, status: number) {
    super(message);
    this.name = 'ApiError';
    this.status = status;
  }
}

/** Typed JSON request helper. Throws ApiError using the server-provided message. */
export async function request<T>(url: string, init: RequestInit = {}): Promise<T> {
  const requestUrl = runtimeUrl(url);
  const response = await fetch(requestUrl, { cache: 'no-store', ...init });
  if (response.status === 204) return {} as T;
  const contentType = response.headers.get("content-type") ?? "";
  if (!contentType.toLowerCase().includes("json")) {
    throw new ApiError(`Expected JSON from ${requestUrl} (received ${contentType || "unknown content type"})`, response.status);
  }
  let data: { error?: string | { code?: string; message?: string } } & Record<string, unknown>;
  try {
    data = await response.json() as typeof data;
  } catch {
    throw new ApiError(`Invalid JSON response from ${requestUrl}`, response.status);
  }
  if (!response.ok) {
    const message = typeof data.error === "string"
      ? data.error
      : data.error?.message ?? `Request failed (${response.status})`;
    if (response.status === 401 && url.startsWith("/control/v1/") && !url.includes("/runtime/")) {
      window.dispatchEvent(new CustomEvent("toolsmith-console:auth-required"));
    }
    throw new ApiError(message, response.status);
  }
  return data as T;
}

export function postJson<T>(url: string, body?: unknown): Promise<T> {
  return request<T>(url, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
}

export function errorMessage(error: unknown, fallback: string): string {
  return error instanceof Error ? error.message : fallback;
}
