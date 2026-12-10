import { clientEnv } from "./env";

export interface ApiErrorPayload {
  code: string;
  message: string;
  hint: string;
}

export interface AuthUser {
  id: string;
  email: string | null;
  is_guest: boolean;
  display_name: string;
  auth_mode: string;
}

export class ApiClientError extends Error {
  readonly code: string;
  readonly hint: string;
  readonly status: number;

  constructor(payload: ApiErrorPayload, status: number) {
    super(payload.message);
    this.name = "ApiClientError";
    this.code = payload.code;
    this.hint = payload.hint;
    this.status = status;
  }
}

async function requestJson<T>(path: string, init?: RequestInit): Promise<T> {
  const url = `${clientEnv.apiBaseUrl}${path}`;
  const res = await fetch(url, {
    credentials: "include",
    headers: {
      "Content-Type": "application/json",
      ...(init?.headers ?? {}),
    },
    ...init,
  });

  if (!res.ok) {
    let payload: ApiErrorPayload = {
      code: `HTTP_${res.status}`,
      message: "Request failed. Please try again.",
      hint: "",
    };
    try {
      const parsed = (await res.json()) as Partial<ApiErrorPayload>;
      if (parsed.code && parsed.message) {
        payload = {
          code: parsed.code,
          message: parsed.message,
          hint: parsed.hint ?? "",
        };
      }
    } catch {
      // Ignore invalid JSON error bodies.
    }
    throw new ApiClientError(payload, res.status);
  }

  return (await res.json()) as T;
}

export const apiClient = {
  login: (email: string, password: string) =>
    requestJson<AuthUser>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ email, password }),
    }),
  guestSession: () =>
    requestJson<AuthUser>("/api/auth/guest", {
      method: "POST",
    }),
  logout: () =>
    requestJson<{ ok: boolean }>("/api/auth/logout", {
      method: "POST",
    }),
  me: () => requestJson<AuthUser>("/api/me", { method: "GET" }),
};
