"use client";

import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import { apiFetch } from "@/lib/api";
import { reconnectChess7SocketWithAuth } from "@/lib/socket";

export interface Chess7User {
  id: string;
  username: string;
  email?: string;
  friendCode: string;
  xp?: number;
  level?: number;
  rankTitle?: string;
  preferredTheme?: string;
  preferredPieceSet?: string;
  preferredSound?: string;
}

export interface Chess7Rating {
  category: string;
  rating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
}

interface AuthContextValue {
  user: Chess7User | null;
  ratings: Chess7Rating[];
  pendingFriendCount: number;
  loading: boolean;
  login: (identifier: string, password: string) => Promise<Chess7User>;
  register: (username: string, email: string, password: string) => Promise<Chess7User>;
  logout: () => void;
  refreshMe: () => Promise<void>;
  setPendingFriendCount: React.Dispatch<React.SetStateAction<number>>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<Chess7User | null>(null);
  const [ratings, setRatings] = useState<Chess7Rating[]>([]);
  const [pendingFriendCount, setPendingFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);

  const refreshMe = useCallback(async () => {
    const token = typeof window !== "undefined" ? localStorage.getItem("chess7_token") : null;
    if (!token) {
      setUser(null);
      setRatings([]);
      setPendingFriendCount(0);
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{
        user: Chess7User;
        ratings?: Chess7Rating[];
        pendingFriendCount?: number;
      }>("/api/auth/me");
      setUser(res.user);
      setRatings(res.ratings ?? []);
      setPendingFriendCount(res.pendingFriendCount ?? 0);
    } catch (err) {
      const msg = err instanceof Error ? err.message : "";
      if (msg.toLowerCase().includes("unauthorized") || msg.toLowerCase().includes("invalid token") || msg.includes("401")) {
        localStorage.removeItem("chess7_token");
        setUser(null);
        setRatings([]);
        setPendingFriendCount(0);
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void refreshMe();
  }, [refreshMe]);

  const login = useCallback(async (identifier: string, password: string) => {
    const res = await apiFetch<{ token: string; user: Chess7User }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ identifier, password }),
    });
    localStorage.setItem("chess7_token", res.token);
    if (typeof window !== "undefined") sessionStorage.removeItem("chess7_guest_name");
    setUser(res.user);
    reconnectChess7SocketWithAuth();
    void refreshMe();
    return res.user;
  }, [refreshMe]);

  const register = useCallback(async (username: string, email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: Chess7User }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    });
    localStorage.setItem("chess7_token", res.token);
    if (typeof window !== "undefined") sessionStorage.removeItem("chess7_guest_name");
    setUser(res.user);
    reconnectChess7SocketWithAuth();
    void refreshMe();
    return res.user;
  }, [refreshMe]);

  const logout = useCallback(() => {
    localStorage.removeItem("chess7_token");
    setUser(null);
    setRatings([]);
    setPendingFriendCount(0);
    reconnectChess7SocketWithAuth();
  }, []);

  return (
    <AuthContext.Provider
      value={{
        user,
        ratings,
        pendingFriendCount,
        loading,
        login,
        register,
        logout,
        refreshMe,
        setPendingFriendCount,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useAuth must be used inside AuthProvider");
  return ctx;
}
