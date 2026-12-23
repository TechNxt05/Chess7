import React, { createContext, useCallback, useContext, useEffect, useState } from "react";
import AsyncStorage from "@react-native-async-storage/async-storage";
import { ApiError, apiFetch, getStoredToken, setStoredToken } from "../lib/api";
import { setMobileSoundPack } from "../lib/mobileSound";
import { reconnectMobileSocketWithAuth } from "../lib/socket";

export interface MobileUser {
  id: string;
  username: string;
  email?: string;
  friendCode: string;
  xp?: number;
  level?: number;
  preferredTheme?: string;
  preferredPieceSet?: string;
  preferredSound?: string;
}

export interface MobileRating {
  category: string;
  rating: number;
  gamesPlayed: number;
  wins: number;
  losses: number;
  draws: number;
}

interface AuthContextValue {
  user: MobileUser | null;
  ratings: MobileRating[];
  pendingFriendCount: number;
  loading: boolean;
  preferredTheme: string;
  preferredPieceSet: string;
  preferredSound: string;
  login: (usernameOrEmail: string, password: string) => Promise<void>;
  register: (username: string, email: string, password: string) => Promise<void>;
  logout: () => Promise<void>;
  refresh: () => Promise<void>;
  updatePreferences: (prefs: {
    preferredTheme?: string;
    preferredPieceSet?: string;
    preferredSound?: string;
  }) => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<MobileUser | null>(null);
  const [ratings, setRatings] = useState<MobileRating[]>([]);
  const [pendingFriendCount, setPendingFriendCount] = useState(0);
  const [loading, setLoading] = useState(true);
  const [preferredTheme, setPreferredTheme] = useState("classic");
  const [preferredPieceSet, setPreferredPieceSet] = useState("cburnett");
  const [preferredSound, setPreferredSound] = useState("classic");

  useEffect(() => setMobileSoundPack(preferredSound), [preferredSound]);

  const refresh = useCallback(async () => {
    const token = await getStoredToken();
    if (!token) {
      setUser(null);
      setRatings([]);
      setPendingFriendCount(0);
      setLoading(false);
      return;
    }
    try {
      const res = await apiFetch<{
        user: MobileUser;
        ratings: MobileRating[];
        pendingFriendCount?: number;
      }>("/api/auth/me");
      setUser(res.user);
      setRatings(res.ratings ?? []);
      setPendingFriendCount(res.pendingFriendCount ?? 0);
      if (res.user.preferredTheme) {
        setPreferredTheme(res.user.preferredTheme);
        await AsyncStorage.setItem("chess7_theme", res.user.preferredTheme);
      }
      if (res.user.preferredPieceSet) {
        setPreferredPieceSet(res.user.preferredPieceSet);
        await AsyncStorage.setItem("chess7_piece", res.user.preferredPieceSet);
      }
      if (res.user.preferredSound) {
        setPreferredSound(res.user.preferredSound);
        await AsyncStorage.setItem("chess7_sound", res.user.preferredSound);
      }
    } catch (err) {
      // Only a rejected token ends the session. Being offline, or the server waking up, must not.
      if (err instanceof ApiError && err.status === 401) {
        await setStoredToken(null);
        setUser(null);
        reconnectMobileSocketWithAuth();
      }
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    void (async () => {
      const [t, p, s] = await Promise.all([
        AsyncStorage.getItem("chess7_theme"),
        AsyncStorage.getItem("chess7_piece"),
        AsyncStorage.getItem("chess7_sound"),
      ]);
      if (t) setPreferredTheme(t);
      if (p) setPreferredPieceSet(p);
      if (s) setPreferredSound(s);
      await refresh();
    })();
  }, [refresh]);

  const login = async (usernameOrEmail: string, password: string) => {
    const res = await apiFetch<{ token: string; user: MobileUser }>("/api/auth/login", {
      method: "POST",
      body: JSON.stringify({ usernameOrEmail, password }),
    });
    await setStoredToken(res.token);
    setUser(res.user);
    reconnectMobileSocketWithAuth();
    await refresh();
  };

  const register = async (username: string, email: string, password: string) => {
    const res = await apiFetch<{ token: string; user: MobileUser }>("/api/auth/register", {
      method: "POST",
      body: JSON.stringify({ username, email, password }),
    });
    await setStoredToken(res.token);
    setUser(res.user);
    reconnectMobileSocketWithAuth();
    await refresh();
  };

  const logout = async () => {
    await setStoredToken(null);
    setUser(null);
    setRatings([]);
    setPendingFriendCount(0);
    reconnectMobileSocketWithAuth();
  };

  const updatePreferences = async (prefs: {
    preferredTheme?: string;
    preferredPieceSet?: string;
    preferredSound?: string;
  }) => {
    if (prefs.preferredTheme) {
      setPreferredTheme(prefs.preferredTheme);
      await AsyncStorage.setItem("chess7_theme", prefs.preferredTheme);
    }
    if (prefs.preferredPieceSet) {
      setPreferredPieceSet(prefs.preferredPieceSet);
      await AsyncStorage.setItem("chess7_piece", prefs.preferredPieceSet);
    }
    if (prefs.preferredSound) {
      setPreferredSound(prefs.preferredSound);
      await AsyncStorage.setItem("chess7_sound", prefs.preferredSound);
    }
    if (user) {
      await apiFetch("/api/auth/preferences", {
        method: "PATCH",
        body: JSON.stringify(prefs),
      }).catch(() => undefined);
    }
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        ratings,
        pendingFriendCount,
        loading,
        preferredTheme,
        preferredPieceSet,
        preferredSound,
        login,
        register,
        logout,
        refresh,
        updatePreferences,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useMobileAuth() {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error("useMobileAuth must be used inside AuthProvider");
  return ctx;
}
