import React, { useCallback, useEffect, useRef, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { TIME_CONTROL_PRESETS, VARIANT_META, type ChessVariant } from "@chess7/chess-engine";
import { apiFetch, buildGameInviteUrl } from "../../src/lib/api";
import { useMobileIdentity } from "../../src/lib/guest";
import { getMobileSocket } from "../../src/lib/socket";

const VARIANTS = Object.keys(VARIANT_META) as ChessVariant[];

export default function PlayTab() {
  const router = useRouter();
  const params = useLocalSearchParams<{ tc?: string; room?: string }>();
  const me = useMobileIdentity();
  const { ready, playerName, guestId } = me;
  const [tcId, setTcId] = useState("3+2");
  const tc = TIME_CONTROL_PRESETS.find((t) => t.id === tcId) ?? TIME_CONTROL_PRESETS[0]!;
  const [variant, setVariant] = useState<ChessVariant>("standard");
  const [searching, setSearching] = useState(false);
  const [joinCode, setJoinCode] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  /** The search we are waiting on, so a reconnect can put us back in the queue. */
  const queueRef = useRef<Record<string, unknown> | null>(null);

  useEffect(() => {
    if (params.tc && TIME_CONTROL_PRESETS.some((t) => t.id === params.tc)) setTcId(params.tc);
  }, [params.tc]);

  const stopSearching = useCallback(() => {
    queueRef.current = null;
    setSearching(false);
  }, []);

  useEffect(() => {
    const socket = getMobileSocket();
    const onFound = (p: { gameId: string }) => {
      stopSearching();
      router.push({ pathname: "/game/[id]", params: { id: p.gameId } });
    };
    const onQueueError = (p: { error: string }) => {
      stopSearching();
      setError(p.error);
    };
    const onConnect = () => {
      if (queueRef.current) socket.emit("queue:join", queueRef.current);
    };
    socket.on("match:found", onFound);
    socket.on("queue:error", onQueueError);
    socket.on("connect", onConnect);
    return () => {
      if (queueRef.current) socket.emit("queue:leave");
      queueRef.current = null;
      socket.off("match:found", onFound);
      socket.off("queue:error", onQueueError);
      socket.off("connect", onConnect);
    };
  }, [router, stopSearching]);

  const settings = {
    playerName,
    guestId,
    variant,
    baseSeconds: tc.baseSeconds,
    incrementSeconds: tc.incrementSeconds,
    isArmageddon: Boolean(tc.isArmageddon),
  };

  const cancelSearch = () => {
    if (queueRef.current) getMobileSocket().emit("queue:leave");
    stopSearching();
  };

  const toggleMatchmaking = () => {
    if (searching) {
      cancelSearch();
      return;
    }
    setError(null);
    setSearching(true);
    queueRef.current = settings;
    const socket = getMobileSocket();
    // When offline, the connect handler joins the queue as soon as the connection is up.
    if (socket.connected) socket.emit("queue:join", settings);
  };

  const createChallenge = async () => {
    setBusy(true);
    setError(null);
    cancelSearch();
    try {
      const res = await apiFetch<{ gameId: string; inviteCode: string }>("/api/games/challenge", {
        method: "POST",
        body: JSON.stringify({ ...settings, colorPref: "random" }),
      });
      router.push({ pathname: "/game/[id]", params: { id: res.gameId } });
      await Share.share({
        message: `Play Chess7 with me! ${buildGameInviteUrl(res.gameId)} (Code: ${res.inviteCode})`,
      }).catch(() => undefined);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to create challenge");
    } finally {
      setBusy(false);
    }
  };

  const joinByCode = useCallback(
    async (raw: string) => {
      const code = raw.trim().toUpperCase();
      if (!code) return;
      setError(null);
      try {
        const res = await apiFetch<{ gameId: string }>("/api/games/join-code", {
          method: "POST",
          body: JSON.stringify({ inviteCode: code, playerName, guestId }),
        });
        router.push({ pathname: "/game/[id]", params: { id: res.gameId } });
      } catch (err) {
        setError(err instanceof Error ? err.message : "Invalid invite code");
      }
    },
    [playerName, guestId, router]
  );

  // Invite links from the website look like /play?room=CODE.
  const openedRoomRef = useRef<string | null>(null);
  useEffect(() => {
    if (!ready || !params.room || openedRoomRef.current === params.room) return;
    openedRoomRef.current = params.room;
    void joinByCode(params.room);
  }, [ready, params.room, joinByCode]);

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <Text style={styles.title}>Online Matchmaking (App ↔ Web)</Text>
        <View style={styles.chipRow}>
          {TIME_CONTROL_PRESETS.map((t) => (
            <TouchableOpacity
              key={t.id}
              style={[styles.chip, tcId === t.id && styles.chipActive]}
              disabled={searching}
              onPress={() => setTcId(t.id)}
            >
              <Text style={[styles.chipText, tcId === t.id && styles.chipTextActive]}>
                {t.isArmageddon ? "Armageddon" : t.id}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <View style={styles.chipRow}>
          {VARIANTS.map((v) => (
            <TouchableOpacity
              key={v}
              style={[styles.chip, variant === v && styles.chipActive]}
              disabled={searching}
              onPress={() => setVariant(v)}
            >
              <Text style={[styles.chipText, variant === v && styles.chipTextActive]}>
                {VARIANT_META[v].label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.primaryBtn, searching && styles.cancelBtn]}
          disabled={!ready}
          onPress={toggleMatchmaking}
        >
          <Text style={styles.primaryText}>
            {searching ? "Searching... (Tap to Cancel)" : `Find ${tc.isArmageddon ? "Armageddon" : tc.id} Match`}
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Challenge a Friend</Text>
        <Text style={styles.sub}>
          Shares a universal link that opens in the app if installed, or chess7-one.vercel.app otherwise.
        </Text>
        <TouchableOpacity style={styles.secondaryFullBtn} onPress={createChallenge} disabled={busy || !ready}>
          <Text style={styles.secondaryText}>
            {busy ? "Creating..." : "Create & Share Challenge Link"}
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
          <TouchableOpacity style={styles.secondaryBtn} onPress={() => void joinByCode(joinCode)} disabled={!ready}>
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
