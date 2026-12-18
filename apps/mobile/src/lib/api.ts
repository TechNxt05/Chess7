import * as SecureStore from "expo-secure-store";

declare const process: { env?: Record<string, string | undefined> };

export const API_BASE =
  process.env?.EXPO_PUBLIC_API_URL || "https://chess7-api.onrender.com";

export const WEB_BASE =
  process.env?.EXPO_PUBLIC_WEB_URL || "https://chess7-one.vercel.app";

const TOKEN_KEY = "chess7_jwt_token";

export async function getStoredToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setStoredToken(token: string | null): Promise<void> {
  try {
    if (token) {
      await SecureStore.setItemAsync(TOKEN_KEY, token);
    } else {
      await SecureStore.deleteItemAsync(TOKEN_KEY);
    }
  } catch {
    // ignore secure store errors in unsupported environments
  }
}

export async function apiFetch<T>(path: string, init?: RequestInit): Promise<T> {
  const token = await getStoredToken();
  const res = await fetch(`${API_BASE}${path}`, {
    ...init,
    headers: {
      "Content-Type": "application/json",
      ...(token ? { Authorization: `Bearer ${token}` } : {}),
      ...(init?.headers ?? {}),
    },
  });
  if (!res.ok) {
    const err = (await res.json().catch(() => ({ error: res.statusText }))) as { error?: string };
    throw new Error(err.error || `HTTP ${res.status}`);
  }
  return res.json() as Promise<T>;
}

export function buildFriendInviteUrl(code: string): string {
  return `${WEB_BASE}/friend/add?code=${encodeURIComponent(code)}`;
}

export function buildGameInviteUrl(gameId: string): string {
  return `${WEB_BASE}/game/${encodeURIComponent(gameId)}`;
}
