import React, { useEffect, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import type { ChessVariant } from "@chess7/chess-engine";
import { useMobileAuth } from "../../src/context/AuthContext";
import { apiFetch, buildGameInviteUrl } from "../../src/lib/api";
import { getMobileSocket } from "../../src/lib/socket";

const TIME_CONTROLS = [
  { label: "1+0", base: 60, inc: 0 },
  { label: "3+2", base: 180, inc: 2 },
  { label: "5+0", base: 300, inc: 0 },
  { label: "10+0", base: 600, inc: 0 },
];

const VARIANTS: ChessVariant[] = ["standard", "chess960", "crazyhouse", "kingofthehill", "threecheck"];

export default function PlayTab() {
  const router = useRouter();
  const { user, ratings } = useMobileAuth();
  const [selectedTc, setSelectedTc] = useState(TIME_CONTROLS[1]);
  const [variant, setVariant] = useState<ChessVariant>("standard");
  const [searching, setSearching] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [creating, setCreating] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    let active = true;
    void (async () => {
      const sock = await getMobileSocket();
      const onMatched = (payload: { gameId: string }) => {
        if (!active) return;
        setSearching(false);
        router.push(`/game/${payload.gameId}`);
      };
      sock.on("match:found", onMatched);
      return () => {
        sock.off("match:found", onMatched);
      };
    })();
    return () => {
      active = false;
    };
  }, [router]);

  const toggleMatchmaking = async () => {
    const sock = await getMobileSocket();
    if (searching) {
      sock.emit("queue:leave");
      setSearching(false);
      return;
    }
    setSearching(true);
    setError(null);
    const blitzRating = ratings.find((r) => r.category === "BLITZ")?.rating ?? 1200;
    sock.emit("queue:join", {
      userId: user?.id ?? null,
      playerName: user?.username || "MobilePlayer",
      rating: blitzRating,
      variant,
      baseSeconds: selectedTc.base,
      incrementSeconds: selectedTc.inc,
    });
  };

  const createChallenge = async () => {
    setCreating(true);
    setError(null);
    try {
      const res = await apiFetch<{ gameId: string; inviteCode: string }>("/api/games/challenge", {
        method: "POST",
        body: JSON.stringify({
          playerName: user?.username || "MobilePlayer",
          variant,
          baseSeconds: selectedTc.base,
          incrementSeconds: selectedTc.inc,
          colorPref: "random",
        }),
      });
      await Share.share({
        message: `Play Chess7 with me! ${buildGameInviteUrl(res.gameId)} (Code: ${res.inviteCode})`,
      });
      router.push(`/game/${res.gameId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create challenge");
    } finally {
      setCreating(false);
    }
  };

  const joinByCode = async () => {
    if (!joinCode.trim()) return;
    setError(null);
    try {
      const res = await apiFetch<{ gameId: string }>("/api/games/join-code", {
        method: "POST",
        body: JSON.stringify({
          inviteCode: joinCode.trim(),
          playerName: user?.username || "MobilePlayer",
        }),
      });
      router.push(`/game/${res.gameId}`);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Invalid invite code");
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Online Matchmaking (App ↔ Web)</Text>
        <View style={styles.chipRow}>
          {TIME_CONTROLS.map((tc) => (
            <TouchableOpacity
              key={tc.label}
              style={[styles.chip, selectedTc.label === tc.label && styles.chipActive]}
              onPress={() => setSelectedTc(tc)}
            >
              <Text style={[styles.chipText, selectedTc.label === tc.label && styles.chipTextActive]}>
                {tc.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.chipRow}>
          {VARIANTS.map((v) => (
            <TouchableOpacity
              key={v}
              style={[styles.chip, variant === v && styles.chipActive]}
              onPress={() => setVariant(v)}
            >
              <Text style={[styles.chipText, variant === v && styles.chipTextActive]}>{v}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, searching && styles.cancelBtn]}
          onPress={toggleMatchmaking}
        >
          <Text style={styles.primaryText}>
            {searching ? "Searching... (Tap to Cancel)" : `Find ${selectedTc.label} Match`}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Challenge a Friend</Text>
        <Text style={styles.sub}>
          Shares a universal link that opens in the app if installed, or chess7-one.vercel.app otherwise.
        </Text>
        <TouchableOpacity style={styles.secondaryFullBtn} onPress={createChallenge} disabled={creating}>
          <Text style={styles.secondaryText}>
            {creating ? "Creating..." : "Create & Share Challenge Link"}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Offline Play (No Internet Needed)</Text>
        <TouchableOpacity style={styles.secondaryFullBtn} onPress={() => router.push("/offline")}>
          <Text style={styles.secondaryText}>Play Offline vs Bot / Pass &amp; Play</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Join by Invite Code</Text>
        <View style={styles.row}>
          <TextInput
            value={joinCode}
            onChangeText={setJoinCode}
            placeholder="Enter code..."
            placeholderTextColor="#64748b"
            style={styles.input}
          />
          <TouchableOpacity style={styles.secondaryBtn} onPress={joinByCode}>
            <Text style={styles.secondaryText}>Join</Text>
          </TouchableOpacity>
        </View>
      </View>

      {error && <Text style={styles.error}>{error}</Text>}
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
  sub: { color: "#94a3b8", fontSize: 12, lineHeight: 18 },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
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
  row: { flexDirection: "row", gap: 8 },
  input: {
    flex: 1,
    backgroundColor: "#090d16",
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    color: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  primaryBtn: {
    backgroundColor: "#fbbf24",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  cancelBtn: { backgroundColor: "#f43f5e" },
  primaryText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
  secondaryFullBtn: {
    backgroundColor: "#22d3ee",
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  secondaryBtn: {
    backgroundColor: "#22d3ee",
    borderRadius: 8,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  secondaryText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
  error: { color: "#fda4af", fontSize: 12 },
});
