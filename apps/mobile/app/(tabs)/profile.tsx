import React, { useCallback, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { VARIANT_META, type ChessVariant } from "@chess7/chess-engine";
import { useMobileAuth } from "../../src/context/AuthContext";
import { FriendsSection } from "../../src/components/FriendsSection";
import { apiFetch } from "../../src/lib/api";

interface Match {
  id: string;
  whiteId: string | null;
  whiteName: string;
  blackName: string;
  variant: ChessVariant;
  result: string;
  movesCount: number;
  pgn: string;
  createdAt: string;
}
interface ProfileData {
  stats: { totalGames: number; wins: number; losses: number; draws: number; averageAccuracy: number | null };
  recentMatches: Match[];
}

export default function ProfileTab() {
  const {
    user,
    ratings,
    login,
    register,
    logout,
  } = useMobileAuth();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const router = useRouter();
  const [data, setData] = useState<ProfileData | null>(null);
  const [historyError, setHistoryError] = useState(false);

  const userId = user?.id;
  useFocusEffect(
    useCallback(() => {
      setData(null);
      setHistoryError(false);
      if (!userId) return;
      let active = true;
      apiFetch<ProfileData>("/api/profile/me")
        .then((res) => active && setData(res))
        .catch(() => active && setHistoryError(true));
      return () => {
        active = false;
      };
    }, [userId])
  );

  const submit = async () => {
    if (busy) return;
    setError(null);
    if (mode === "register" && password.length < 8) {
      setError("Use a password with at least 8 characters.");
      return;
    }
    setBusy(true);
    try {
      if (mode === "login") {
        await login(username.trim(), password);
      } else {
        await register(username.trim(), email.trim(), password);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Authentication failed");
    } finally {
      setBusy(false);
    }
  };

  if (!user) {
    return (
      <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
        <View style={styles.card}>
          <Text style={styles.title}>{mode === "login" ? "Sign In to Chess7" : "Create Account"}</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder={mode === "login" ? "Username or Email" : "Username"}
            placeholderTextColor="#64748b"
            style={styles.input}
            autoCapitalize="none"
            autoCorrect={false}
          />
          {mode === "register" && (
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor="#64748b"
              style={styles.input}
              autoCapitalize="none"
              keyboardType="email-address"
            />
          )}
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor="#64748b"
            secureTextEntry
            autoCapitalize="none"
            onSubmitEditing={() => void submit()}
            style={styles.input}
          />
          {error && <Text style={styles.error}>{error}</Text>}
          <TouchableOpacity style={styles.primaryBtn} onPress={() => void submit()} disabled={busy}>
            <Text style={styles.primaryText}>
              {busy ? "Please wait..." : mode === "login" ? "Login" : "Register"}
            </Text>
          </TouchableOpacity>
          <TouchableOpacity onPress={() => setMode(mode === "login" ? "register" : "login")}>
            <Text style={styles.link}>
              {mode === "login" ? "Need an account? Register" : "Already have an account? Login"}
            </Text>
          </TouchableOpacity>
        </View>
      </ScrollView>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <Text style={styles.title}>{user.username} (Lv.{user.level ?? 1})</Text>
        <Text style={styles.sub}>Account Synced with Web</Text>
        <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <FriendsSection />

      <View style={styles.card}>
        <Text style={styles.title}>Glicko-2 Ratings</Text>
        {ratings.map((r) => (
          <View key={r.category} style={styles.rowBetween}>
            <Text style={styles.sub}>{r.category}</Text>
            <Text style={styles.ratingVal}>{Math.round(r.rating)}</Text>
          </View>
        ))}
      </View>

      <TouchableOpacity style={styles.logoutBtn} onPress={() => router.push("/themes")}>
        <Text style={styles.logoutText}>Board, Pieces &amp; Sounds</Text>
      </TouchableOpacity>

      <View style={styles.card}>
        <Text style={styles.title}>Recent Games</Text>
        {data && (
          <Text style={styles.sub}>
            {data.stats.totalGames} games • {data.stats.wins}W / {data.stats.draws}D / {data.stats.losses}L
            {data.stats.averageAccuracy !== null ? ` • ${data.stats.averageAccuracy}% accuracy` : ""}
          </Text>
        )}
        {!data && <Text style={styles.sub}>{historyError ? "Could not load your games." : "Loading..."}</Text>}
        {data?.recentMatches.map((g) => {
          const white = g.whiteId === user.id;
          const outcome = g.result === "1/2-1/2" ? "Draw" : (g.result === "1-0") === white ? "Won" : "Lost";
          return (
            <View key={g.id} style={styles.rowBetween}>
              <TouchableOpacity
                style={{ flex: 1 }}
                onPress={() => router.push({ pathname: "/game/[id]", params: { id: g.id } })}
              >
                <Text style={styles.gameTitle}>
                  {outcome} vs {white ? g.blackName : g.whiteName}
                </Text>
                <Text style={styles.sub}>
                  {VARIANT_META[g.variant]?.label ?? g.variant} • {Math.ceil(g.movesCount / 2)} moves •{" "}
                  {new Date(g.createdAt).toLocaleDateString()}
                </Text>
              </TouchableOpacity>
              {g.variant === "standard" && g.movesCount > 0 && (
                <TouchableOpacity
                  style={styles.chip}
                  onPress={() => router.push({ pathname: "/import", params: { pgn: g.pgn } })}
                >
                  <Text style={styles.chipText}>Analyze</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 14 },
  card: {
    backgroundColor: "#111722",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  title: { color: "#f8fafc", fontSize: 15, fontWeight: "700" },
  sub: { color: "#94a3b8", fontSize: 12 },
  input: {
    backgroundColor: "#090d16",
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    color: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  primaryBtn: { backgroundColor: "#fbbf24", borderRadius: 8, paddingVertical: 11, alignItems: "center" },
  primaryText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
  link: { color: "#38bdf8", fontSize: 12, textAlign: "center" },
  error: { color: "#fda4af", fontSize: 12 },
  logoutBtn: { backgroundColor: "#334155", borderRadius: 8, paddingVertical: 9, alignItems: "center" },
  logoutText: { color: "#f8fafc", fontWeight: "700", fontSize: 12 },
  gameTitle: { color: "#f8fafc", fontSize: 13, fontWeight: "700" },
  rowBetween: { flexDirection: "row", alignItems: "center", justifyContent: "space-between", paddingVertical: 4 },
  ratingVal: { color: "#fbbf24", fontWeight: "800", fontSize: 13 },
  chip: {
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
});
