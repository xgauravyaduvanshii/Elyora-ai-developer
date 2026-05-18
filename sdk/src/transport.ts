import { ElyoraError, errorFromStatus } from "./errors.js";
import type { ElyoraClientOptions, RequestOptions } from "./types.js";

export function normalizeBaseURL(baseURL = "http://localhost:3000/api") {
  return baseURL.replace(/\/+$/, "");
}

function trimLeadingSlash(value: string) {
  return value.replace(/^\/+/, "");
}

export function joinURL(baseURL: string, path: string) {
  return `${normalizeBaseURL(baseURL)}/${trimLeadingSlash(path)}`;
}

function appendQuery(url: string, query?: RequestOptions["query"]) {
  if (!query) return url;
  const next = new URL(url);
  for (const [key, value] of Object.entries(query)) {
    if (value !== null && value !== undefined) next.searchParams.set(key, String(value));
  }
  return next.toString();
}

async function readError(response: Response) {
  const text = await response.text();
  if (!text) return response.statusText || "Elyora request failed.";
  try {
    const parsed = JSON.parse(text) as { error?: unknown; detail?: unknown; message?: unknown };
    return String(parsed.error || parsed.detail || parsed.message || text);
  } catch {
    return text;
  }
}

export class ElyoraTransport {
  readonly apiKey?: string;
  readonly baseURL: string;
  readonly fetch: typeof fetch;
  readonly headers: Record<string, string>;

  constructor(options: ElyoraClientOptions = {}) {
    if (!globalThis.fetch && !options.fetch) {
      throw new ElyoraError("A fetch implementation is required.");
    }
    this.apiKey = options.apiKey;
    this.baseURL = normalizeBaseURL(options.baseURL);
    this.fetch = options.fetch || globalThis.fetch.bind(globalThis);
    this.headers = options.headers || {};
  }

  async request<T>(method: string, path: string, body?: unknown, options: RequestOptions = {}): Promise<T> {
    const headers: Record<string, string> = {
      Accept: "application/json",
      ...this.headers,
      ...options.headers,
    };
    let requestBody: BodyInit | undefined;
    if (body !== undefined) {
      if (typeof FormData !== "undefined" && body instanceof FormData) {
        requestBody = body;
      } else {
        headers["Content-Type"] = headers["Content-Type"] || "application/json";
        requestBody = JSON.stringify(body);
      }
    }
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;

    const response = await this.fetch(appendQuery(joinURL(this.baseURL, path), options.query), {
      body: requestBody,
      cache: "no-store",
      headers,
      method,
      signal: options.signal,
    });

    if (!response.ok) {
      throw errorFromStatus(response.status, await readError(response), {
        requestId: response.headers.get("x-request-id"),
      });
    }

    if (response.status === 204) return undefined as T;
    const text = await response.text();
    return (text ? JSON.parse(text) : undefined) as T;
  }

  async raw(method: string, path: string, body?: unknown, options: RequestOptions = {}) {
    const headers: Record<string, string> = {
      Accept: "*/*",
      ...this.headers,
      ...options.headers,
    };
    let requestBody: BodyInit | undefined;
    if (body !== undefined) {
      headers["Content-Type"] = headers["Content-Type"] || "application/json";
      requestBody = JSON.stringify(body);
    }
    if (this.apiKey) headers.Authorization = `Bearer ${this.apiKey}`;
    const response = await this.fetch(appendQuery(joinURL(this.baseURL, path), options.query), {
      body: requestBody,
      cache: "no-store",
      headers,
      method,
      signal: options.signal,
    });
    if (!response.ok) {
      throw errorFromStatus(response.status, await readError(response), {
        requestId: response.headers.get("x-request-id"),
      });
    }
    return response;
  }
}
