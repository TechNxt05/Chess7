import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Switch, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { HandBrainSeatKey } from "@chess7/chess-engine";
import { useMobileAuth } from "../src/context/AuthContext";
import { apiFetch } from "../src/lib/api";
import { getMobileSocket } from "../src/lib/socket";

const TIME_CONTROLS = [
  { label: "3+0", base: 180, inc: 0 },
  { label: "3+2", base: 180, inc: 2 },
  { label: "5+0", base: 300, inc: 0 },
  { label: "5+3", base: 300, inc: 3 },
  { label: "10+0", base: 600, inc: 0 },
];

export default function MobileHandBrainLobbyScreen() {
  const router = useRouter();
  const { user, ratings } = useMobileAuth();
  const [guestName, setGuestName] = useState("Player 7");
  const [tcIdx, setTcIdx] = useState(3);
  const [preferredSeat, setPreferredSeat] = useState<HandBrainSeatKey>("wBrain");
  const [preferredRole, setPreferredRole] = useState<"BRAIN" | "HAND" | "ANY">("ANY");
  const [lowTimeAutoHand, setLowTimeAutoHand] = useState(true);
  const [joinCode, setJoinCode] = useState("");
  const [queuing, setQueuing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const playerRating = ratings.find((r) => r.category === "BLITZ")?.rating ?? ratings[0]?.rating ?? 1200;

  useEffect(() => {
    void AsyncStorage.getItem("chess7_guest_name").then((n) => {
      if (n) setGuestName(n);
    });
    let active = true;
    void (async () => {
      const sock = await getMobileSocket();
      const onMatched = (payload: { roomId: string }) => {
        if (!active) return;
        setQueuing(false);
        router.push({ pathname: "/hand-brain/[id]", params: { id: payload.roomId } });
      };
      sock.on("hb:matched", onMatched);
    })();
    return () => {
      active = false;
    };
  }, [router]);

  const getPlayerId = async () => {
    if (user?.id) return user.id;
    let gid = await AsyncStorage.getItem("chess7_guest_id");
    if (!gid) {
      gid = `guest_${Math.random().toString(36).slice(2, 10)}`;
      await AsyncStorage.setItem("chess7_guest_id", gid);
    }
    await AsyncStorage.setItem("chess7_guest_name", guestName.trim() || "Player 7");
    return gid;
  };

  const handleCreateFriendlyRoom = async () => {
    setError(null);
    const tc = TIME_CONTROLS[tcIdx];
    try {
      const pid = await getPlayerId();
      const res = await apiFetch<{ room: { id: string } }>("/api/hand-brain/rooms", {
        method: "POST",
        body: JSON.stringify({
          baseSeconds: tc.base,
          incrementSeconds: tc.inc,
          lowTimeAutoHand,
          playerId: pid,
          playerName: user?.username || guestName.trim() || "Player 7",
          rating: playerRating,
          preferredSeat,
        }),
      });
      router.push({ pathname: "/hand-brain/[id]", params: { id: res.room.id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room");
    }
  };

  const handleJoinCode = async () => {
    if (!joinCode.trim()) return;
    setError(null);
    try {
      const res = await apiFetch<{ roomId: string }>("/api/hand-brain/join-code", {
        method: "POST",
        body: JSON.stringify({ code: joinCode.trim().toUpperCase() }),
      });
      router.push({ pathname: "/hand-brain/[id]", params: { id: res.roomId } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Room code not found");
    }
  };

  const handleQueue = async () => {
    setError(null);
    setQueuing(true);
    const tc = TIME_CONTROLS[tcIdx];
    try {
      const sock = await getMobileSocket();
      const pid = await getPlayerId();
      const res = await apiFetch<{ matched: boolean; roomId?: string }>("/api/hand-brain/queue", {
        method: "POST",
        body: JSON.stringify({
          playerId: pid,
          playerName: user?.username || guestName.trim() || "Player 7",
          rating: playerRating,
          preferredRole,
          baseSeconds: tc.base,
          incrementSeconds: tc.inc,
          socketId: sock.id,
        }),
      });
      if (res.matched && res.roomId) {
        setQueuing(false);
        router.push({ pathname: "/hand-brain/[id]", params: { id: res.roomId } });
      }
    } catch (err) {
      setQueuing(false);
      setError(err instanceof Error ? err.message : "Could not join queue");
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Hand &amp; Brain (2v2)</Text>
      <Text style={styles.sub}>
        Brain picks the piece type; only those pieces highlight for the Hand to move.
      </Text>

      {!user && (
        <View style={styles.card}>
          <Text style={styles.label}>GUEST DISPLAY NAME</Text>
          <TextInput
            value={guestName}
            onChangeText={setGuestName}
            placeholder="Your name..."
            placeholderTextColor="#64748b"
            style={styles.input}
          />
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Friendly 4-Player Room</Text>
        <View style={styles.chipRow}>
          {TIME_CONTROLS.map((tc, i) => (
            <TouchableOpacity
              key={tc.label}
              style={[styles.chip, tcIdx === i && styles.chipActive]}
              onPress={() => setTcIdx(i)}
            >
              <Text style={[styles.chipText, tcIdx === i && styles.chipTextActive]}>{tc.label}</Text>
            </TouchableOpacity>
          ))}
        </View>

        <Text style={styles.label}>STARTING SEAT</Text>
        <View style={styles.grid}>
          {(
            [
              { id: "wBrain", label: "White Brain" },
              { id: "wHand", label: "White Hand" },
              { id: "bBrain", label: "Black Brain" },
              { id: "bHand", label: "Black Hand" },
            ] as const
          ).map((s) => (
            <TouchableOpacity
              key={s.id}
              style={[styles.seatBtn, preferredSeat === s.id && styles.seatBtnActive]}
              onPress={() => setPreferredSeat(s.id)}
            >
              <Text style={[styles.chipText, preferredSeat === s.id && styles.chipTextActive]}>
                {s.label}
              </Text>
            </TouchableOpacity>
          ))}
        </View>

        <View style={styles.switchRow}>
          <Text style={styles.sub}>Under-10s Auto-Hand</Text>
          <Switch value={lowTimeAutoHand} onValueChange={setLowTimeAutoHand} thumbColor="#fbbf24" />
        </View>

        <TouchableOpacity style={styles.btnPrim} onPress={() => void handleCreateFriendlyRoom()}>
          <Text style={styles.btnPrimText}>Create Friendly Room</Text>
        </TouchableOpacity>

        <View style={styles.joinRow}>
          <TextInput
            value={joinCode}
            onChangeText={(t) => setJoinCode(t.toUpperCase())}
            placeholder="6-char code..."
            placeholderTextColor="#64748b"
            style={[styles.input, { flex: 1 }]}
          />
          <TouchableOpacity style={styles.btnSec} onPress={() => void handleJoinCode()}>
            <Text style={styles.btnSecText}>Join</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Rating-Balanced 2v2 Queue</Text>
        <Text style={styles.sub}>Matches similar-rating Hands &amp; Brains ({playerRating} Elo)</Text>
        <View style={styles.chipRow}>
          {(["BRAIN", "HAND", "ANY"] as const).map((r) => (
            <TouchableOpacity
              key={r}
              style={[styles.chip, { flex: 1, alignItems: "center" }, preferredRole === r && styles.chipActive]}
              onPress={() => setPreferredRole(r)}
            >
              <Text style={[styles.chipText, preferredRole === r && styles.chipTextActive]}>{r}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TouchableOpacity
          style={[styles.btnCyan, queuing && { opacity: 0.6 }]}
          disabled={queuing}
          onPress={() => void handleQueue()}
        >
          <Text style={styles.btnPrimText}>
            {queuing ? "Waiting for 4 Balanced Players..." : "Find 2v2 Match"}
          </Text>
        </TouchableOpacity>
      </View>

      {error && <Text style={styles.err}>{error}</Text>}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  title: { color: "#f8fafc", fontSize: 19, fontWeight: "900" },
  sub: { color: "#94a3b8", fontSize: 12 },
  card: {
    backgroundColor: "#111722",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    padding: 12,
    gap: 10,
  },
  cardTitle: { color: "#fbbf24", fontSize: 14, fontWeight: "800" },
  label: { color: "#94a3b8", fontSize: 10, fontWeight: "800" },
  input: {
    backgroundColor: "#090d16",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    color: "#f8fafc",
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
  },
  chipRow: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  chip: {
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 10,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: "#090d16", fontWeight: "900" },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 6 },
  seatBtn: {
    width: "48%",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingVertical: 8,
    alignItems: "center",
  },
  seatBtnActive: { backgroundColor: "#38bdf8", borderColor: "#38bdf8" },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  btnPrim: { backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  btnCyan: { backgroundColor: "#38bdf8", borderRadius: 10, paddingVertical: 11, alignItems: "center" },
  btnPrimText: { color: "#090d16", fontSize: 13, fontWeight: "900" },
  joinRow: { flexDirection: "row", gap: 8 },
  btnSec: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 10,
    paddingHorizontal: 16,
    justifyContent: "center",
  },
  btnSecText: { color: "#f8fafc", fontSize: 12, fontWeight: "800" },
  err: { color: "#fda4af", fontSize: 12, fontWeight: "700" },
});
