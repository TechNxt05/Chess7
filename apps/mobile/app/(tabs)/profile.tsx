import React, { useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useMobileAuth } from "../../src/context/AuthContext";

const BOARD_THEMES = ["classic", "dhoni", "space", "cricket", "tech", "ai", "walnut"];
const PIECE_SETS = ["cburnett", "real_chaturanga", "royal_3d", "gold_onyx"];

export default function ProfileTab() {
  const {
    user,
    ratings,
    preferredTheme,
    preferredPieceSet,
    login,
    register,
    logout,
    updatePreferences,
  } = useMobileAuth();

  const [mode, setMode] = useState<"login" | "register">("login");
  const [username, setUsername] = useState("");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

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
      <ScrollView style={styles.container} contentContainerStyle={styles.content}>
        <View style={styles.card}>
          <Text style={styles.title}>{mode === "login" ? "Sign In to Chess7" : "Create Account"}</Text>
          <TextInput
            value={username}
            onChangeText={setUsername}
            placeholder={mode === "login" ? "Username or Email" : "Username"}
            placeholderTextColor="#64748b"
            style={styles.input}
            autoCapitalize="none"
          />
          {mode === "register" && (
            <TextInput
              value={email}
              onChangeText={setEmail}
              placeholder="Email"
              placeholderTextColor="#64748b"
              style={styles.input}
              autoCapitalize="none"
            />
          )}
          <TextInput
            value={password}
            onChangeText={setPassword}
            placeholder="Password"
            placeholderTextColor="#64748b"
            secureTextEntry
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
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>{user.username} (Lv.{user.level ?? 1})</Text>
        <Text style={styles.sub}>Friend Code: {user.friendCode} • Account Synced with Web</Text>
        <TouchableOpacity style={styles.logoutBtn} onPress={logout}>
          <Text style={styles.logoutText}>Sign Out</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Glicko-2 Ratings</Text>
        {ratings.map((r) => (
          <View key={r.category} style={styles.rowBetween}>
            <Text style={styles.sub}>{r.category}</Text>
            <Text style={styles.ratingVal}>{Math.round(r.rating)}</Text>
          </View>
        ))}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Synced Board Theme</Text>
        <View style={styles.chipWrap}>
          {BOARD_THEMES.map((t) => (
            <TouchableOpacity
              key={t}
              style={[styles.chip, preferredTheme === t && styles.chipActive]}
              onPress={() => updatePreferences({ preferredTheme: t })}
            >
              <Text style={[styles.chipText, preferredTheme === t && styles.chipTextActive]}>{t}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={[styles.title, { marginTop: 10 }]}>Synced Piece Set</Text>
        <View style={styles.chipWrap}>
          {PIECE_SETS.map((p) => (
            <TouchableOpacity
              key={p}
              style={[styles.chip, preferredPieceSet === p && styles.chipActive]}
              onPress={() => updatePreferences({ preferredPieceSet: p })}
            >
              <Text style={[styles.chipText, preferredPieceSet === p && styles.chipTextActive]}>{p}</Text>
            </TouchableOpacity>
          ))}
        </View>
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
  rowBetween: { flexDirection: "row", justifyContent: "space-between", paddingVertical: 4 },
  ratingVal: { color: "#fbbf24", fontWeight: "800", fontSize: 13 },
  chipWrap: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: "#090d16", fontWeight: "800" },
});
