export interface ApiErrorPayload {
  code: string;
  message: string;
  category: string;
  details?: Record<string, unknown>;
}

export class ClientApiError extends Error {
  public readonly status: number;
  public readonly code: string;
  public readonly category: string;
  public readonly details?: Record<string, unknown>;

  constructor(status: number, payload: ApiErrorPayload) {
    super(payload.message);
    this.name = "ClientApiError";
    this.status = status;
    this.code = payload.code;
    this.category = payload.category;
    this.details = payload.details;
  }
}

export async function apiFetch<T>(input: string, init?: RequestInit): Promise<T> {
  const response = await fetch(input, {
    credentials: "include",
    ...init,
    headers: {
      ...(init?.body && !(init.body instanceof FormData)
        ? { "Content-Type": "application/json" }
        : {}),
      ...(init?.headers ?? {}),
    },
  });

  const json = (await response.json().catch(() => null)) as
    | { ok: true; data: T }
    | { ok: false; error: ApiErrorPayload }
    | null;

  if (!response.ok || !json?.ok) {
    const errPayload: ApiErrorPayload =
      json && !json.ok && json.error
        ? json.error
        : {
            code: "HTTP_ERROR",
            message: response.statusText || "Request failed",
            category: "network",
          };
    throw new ClientApiError(response.status, errPayload);
  }

  return json.data;
}
