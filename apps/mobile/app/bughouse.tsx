import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import type { BughouseSeatKey } from "@chess7/chess-engine";
import { useMobileAuth } from "../src/context/AuthContext";
import { apiFetch } from "../src/lib/api";
import { getMobileSocket } from "../src/lib/socket";

const TIME_CONTROLS = [
  { label: "3+0", base: 180, inc: 0 },
  { label: "3+2", base: 180, inc: 2 },
  { label: "5+0", base: 300, inc: 0 },
  { label: "5+3", base: 300, inc: 3 },
];

export default function MobileBughouseLobbyScreen() {
  const router = useRouter();
  const { user, ratings } = useMobileAuth();
  const [guestName, setGuestName] = useState("Player 7");
  const [tcIdx, setTcIdx] = useState(0);
  const [preferredSeat, setPreferredSeat] = useState<BughouseSeatKey>("aWhite");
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
      sock.on("bh:matched", (payload: { roomId: string }) => {
        if (!active) return;
        setQueuing(false);
        router.push({ pathname: "/bughouse/[id]", params: { id: payload.roomId } });
      });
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
      const res = await apiFetch<{ room: { id: string } }>("/api/bughouse/rooms", {
        method: "POST",
        body: JSON.stringify({
          baseSeconds: tc.base,
          incrementSeconds: tc.inc,
          playerId: pid,
          playerName: user?.username || guestName.trim() || "Player 7",
          rating: playerRating,
          preferredSeat,
        }),
      });
      router.push({ pathname: "/bughouse/[id]", params: { id: res.room.id } });
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not create room");
    }
  };

  const handleJoinCode = async () => {
    if (!joinCode.trim()) return;
    setError(null);
    try {
      const res = await apiFetch<{ roomId: string }>("/api/bughouse/join-code", {
        method: "POST",
        body: JSON.stringify({ code: joinCode.trim().toUpperCase() }),
      });
      router.push({ pathname: "/bughouse/[id]", params: { id: res.roomId } });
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
      const res = await apiFetch<{ matched: boolean; roomId?: string }>("/api/bughouse/queue", {
        method: "POST",
        body: JSON.stringify({
          playerId: pid,
          playerName: user?.username || guestName.trim() || "Player 7",
          rating: playerRating,
          baseSeconds: tc.base,
          incrementSeconds: tc.inc,
          socketId: sock.id,
        }),
      });
      if (res.matched && res.roomId) {
        setQueuing(false);
        router.push({ pathname: "/bughouse/[id]", params: { id: res.roomId } });
      }
    } catch (err) {
      setQueuing(false);
      setError(err instanceof Error ? err.message : "Could not join queue");
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Bughouse Chess (2v2 Dual-Board)</Text>
      <Text style={styles.sub}>
        Captures transfer to your partner&apos;s pocket on the other board. Drop pieces to win!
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

        <View style={styles.grid}>
          {(
            [
              { id: "aWhite", label: "Team A • Bd A (W)" },
              { id: "bBlack", label: "Team A • Bd B (B)" },
              { id: "aBlack", label: "Team B • Bd A (B)" },
              { id: "bWhite", label: "Team B • Bd B (W)" },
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
        <TouchableOpacity
          style={[styles.btnCyan, queuing && { opacity: 0.6 }]}
          disabled={queuing}
          onPress={() => void handleQueue()}
        >
          <Text style={styles.btnPrimText}>
            {queuing ? "Waiting for 4 Players..." : "Find 2v2 Bughouse Match"}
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
