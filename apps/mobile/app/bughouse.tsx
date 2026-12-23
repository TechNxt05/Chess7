import React, { useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import type { BughouseSeatKey } from "@chess7/chess-engine";
import { useMobileAuth } from "../src/context/AuthContext";
import { useTeamLobby } from "../src/lib/useTeamPlay";

const TIME_CONTROLS = [
  { label: "3+0", base: 180, inc: 0 },
  { label: "3+2", base: 180, inc: 2 },
  { label: "5+0", base: 300, inc: 0 },
  { label: "5+3", base: 300, inc: 3 },
];

export default function MobileBughouseLobbyScreen() {
  const { user, ratings } = useMobileAuth();
  const [guestName, setGuestName] = useState("");
  const [tcIdx, setTcIdx] = useState(0);
  const [preferredSeat, setPreferredSeat] = useState<BughouseSeatKey>("aWhite");
  const [joinCode, setJoinCode] = useState("");
  const lobby = useTeamLobby("bh", "bughouse");
  const { queuing, error, ready, playerName } = lobby;

  const playerRating = ratings.find((r) => r.category === "BLITZ")?.rating ?? ratings[0]?.rating ?? 1200;

  useEffect(() => {
    if (ready) setGuestName(playerName);
  }, [ready, playerName]);

  const settings = {
    baseSeconds: TIME_CONTROLS[tcIdx]!.base,
    incrementSeconds: TIME_CONTROLS[tcIdx]!.inc,
    rating: playerRating,
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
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

        <TouchableOpacity style={styles.btnPrim} disabled={lobby.busy || !ready}
          onPress={() => void lobby.createRoom(guestName, { ...settings, preferredSeat })}>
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
          <TouchableOpacity style={styles.btnSec} disabled={lobby.busy || !ready || !joinCode.trim()}
            onPress={() => void lobby.joinCode(guestName, joinCode)}>
            <Text style={styles.btnSecText}>Join</Text>
          </TouchableOpacity>
        </View>
      </View>

      <View style={styles.card}>
        <Text style={styles.cardTitle}>Rating-Balanced 2v2 Queue</Text>
        <TouchableOpacity
          style={[styles.btnCyan, queuing && { opacity: 0.6 }]}
          disabled={!ready}
          onPress={() => (queuing ? lobby.leaveQueue() : lobby.joinQueue(guestName, { ...settings}))}
        >
          <Text style={styles.btnPrimText}>
            {queuing ? "Waiting for 4 players... (tap to cancel)" : "Find 2v2 Bughouse Match"}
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
