"use client";

import { getAccessToken, getBrowserClient } from "../db/client";

export class ApiError extends Error {
  status: number;
  payload: unknown;

  constructor(message: string, status: number, payload: unknown) {
    super(message);
    this.name = "ApiError";
    this.status = status;
    this.payload = payload;
  }
}

/**
 * Short-lived read cache. Several components ask for the same payload on one
 * page (the shell and the page both read /api/overview). One request serves
 * them all, and a repeat visit inside the window costs nothing.
 *
 * Any write clears the cache, so a person never sees data they just changed.
 */
const READ_TTL_MS = 30_000;

type Store = {
  cache: Map<string, { at: number; value: unknown }>;
  inflight: Map<string, Promise<unknown>>;
};

// One store for the whole tab. A module-level Map is copied into each route
// bundle, so navigation would start again with an empty cache.
const STORE_KEY = "__exportreadyApiStore";
const shared = globalThis as typeof globalThis & { [STORE_KEY]?: Store };
const store: Store = (shared[STORE_KEY] ??= { cache: new Map(), inflight: new Map() });
const cache = store.cache;
const inflight = store.inflight;

export function clearApiCache(): void {
  cache.clear();
  inflight.clear();
}

async function run<T>(path: string, init: RequestInit, cacheKey: string | null): Promise<T> {
  const token = await getAccessToken();
  const headers = new Headers(init.headers);
  if (token) headers.set("authorization", `Bearer ${token}`);
  if (init.body && !(init.body instanceof FormData) && !headers.has("content-type")) {
    headers.set("content-type", "application/json");
  }

  let response = await fetch(path, { ...init, headers });

  // An expired access token is not a sign-out. Try one refresh first.
  if (response.status === 401) {
    const { data } = await getBrowserClient().auth.refreshSession();
    if (data.session?.access_token) {
      headers.set("authorization", `Bearer ${data.session.access_token}`);
      response = await fetch(path, { ...init, headers });
    }
  }

  const contentType = response.headers.get("content-type") ?? "";
  const payload = contentType.includes("application/json")
    ? await response.json().catch(() => null)
    : await response.text();

  if (!response.ok) {
    const message =
      payload && typeof payload === "object" && "error" in payload
        ? String((payload as { error: unknown }).error)
        : `Request failed with status ${response.status}`;
    throw new ApiError(message, response.status, payload);
  }

  if (cacheKey) cache.set(cacheKey, { at: Date.now(), value: payload });
  return payload as T;
}

export async function apiFetch<T>(path: string, init: RequestInit = {}): Promise<T> {
  const method = (init.method ?? "GET").toUpperCase();

  if (method !== "GET") {
    clearApiCache();
    return run<T>(path, init, null);
  }

  const hit = cache.get(path);
  if (hit && Date.now() - hit.at < READ_TTL_MS) return hit.value as T;

  const pending = inflight.get(path);
  if (pending) return pending as Promise<T>;

  const request = run<T>(path, init, path);
  inflight.set(path, request);
  request.then(
    () => inflight.delete(path),
    () => inflight.delete(path),
  );
  return request;
}
