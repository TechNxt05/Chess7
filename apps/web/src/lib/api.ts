export const API_BASE = process.env.NEXT_PUBLIC_API_URL || "http://localhost:4001";

export class ApiError extends Error {
  constructor(
    message: string,
    /** HTTP status, or 0 when the server could not be reached. */
    readonly status: number
  ) {
    super(message);
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  let token: string | null = null;
  try {
    token = typeof window !== "undefined" ? localStorage.getItem("chess7_token") : null;
  } catch {
    // storage blocked: continue as a guest
  }
  let res: Response;
  try {
    res = await fetch(`${API_BASE}${path}`, {
      ...init,
      headers: {
        ...(init?.body ? { "Content-Type": "application/json" } : {}),
        ...(token ? { Authorization: `Bearer ${token}` } : {}),
        ...(init?.headers ?? {}),
      },
    });
  } catch {
    throw new ApiError("Could not reach the Chess7 server. Please check your connection.", 0);
  }
  if (!res.ok) {
    const err = (await res.json().catch(() => ({}))) as { error?: string };
    throw new ApiError(err.error || res.statusText || "Request failed", res.status);
  }
  return res.json() as Promise<T>;
}
