import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { VARIANT_META, type ChessVariant } from "@chess7/chess-engine";
import { useMobileAuth } from "../src/context/AuthContext";
import { apiFetch } from "../src/lib/api";
import { getMobileSocket } from "../src/lib/socket";

interface Tournament {
  id: string;
  name: string;
  format: string;
  variant: ChessVariant;
  baseSeconds: number;
  incrementSeconds: number;
  rounds: number;
  round: number;
  status: string;
  createdBy: string | null;
  players: Array<{ name: string; userId: string | null; score: number }>;
  games: Array<{ round: number; gameId: string | null; white: string; black: string | null; result: string | null }>;
}

export default function MobileTournamentsScreen() {
  const router = useRouter();
  const { user } = useMobileAuth();
  const [tournaments, setTournaments] = useState<Tournament[]>([]);
  const [newName, setNewName] = useState("");
  const [busy, setBusy] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ tournaments: Tournament[] }>("/api/tournaments");
      setTournaments(res.tournaments ?? []);
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not load tournaments");
    }
  }, []);

  useEffect(() => {
    const socket = getMobileSocket();
    const watch = () => {
      socket.emit("tournaments:watch");
      void load();
    };
    const onUpdate = ({ tournament }: { tournament: Tournament }) =>
      setTournaments((prev) =>
        prev.some((t) => t.id === tournament.id)
          ? prev.map((t) => (t.id === tournament.id ? tournament : t))
          : [tournament, ...prev]
      );
    socket.on("connect", watch);
    socket.on("tournament:update", onUpdate);
    if (socket.connected) watch();
    else void load();
    return () => {
      socket.emit("tournaments:unwatch");
      socket.off("connect", watch);
      socket.off("tournament:update", onUpdate);
    };
  }, [load]);

  const act = async (path: string, done: string, body?: Record<string, unknown>) => {
    if (busy) return false;
    setBusy(true);
    setStatusMsg(null);
    try {
      await apiFetch(path, { method: "POST", ...(body ? { body: JSON.stringify(body) } : {}) });
      setStatusMsg(done);
      void load();
      return true;
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Something went wrong. Please try again.");
      return false;
    } finally {
      setBusy(false);
    }
  };

  const create = async () => {
    if (!newName.trim()) return;
    const ok = await act("/api/tournaments", "Tournament created!", {
      name: newName.trim(),
      format: "SWISS",
      variant: "standard",
      baseSeconds: 180,
      incrementSeconds: 2,
      rounds: 5,
    });
    if (ok) setNewName("");
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Tournaments</Text>

      {user ? (
        <View style={styles.createBox}>
          <TextInput
            value={newName}
            onChangeText={setNewName}
            placeholder="New 3+2 Swiss name..."
            placeholderTextColor="#64748b"
            style={styles.input}
          />
          <TouchableOpacity style={styles.btnPrim} onPress={() => void create()} disabled={busy}>
            <Text style={styles.btnPrimText}>Create</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <Text style={styles.sub}>Sign in from the Profile tab to host or join a tournament.</Text>
      )}

      {statusMsg && <Text style={styles.msg}>{statusMsg}</Text>}
      {tournaments.length === 0 && <Text style={styles.sub}>No tournaments right now.</Text>}

      {tournaments.map((t) => {
        const joined = Boolean(user && t.players.some((p) => p.userId === user.id));
        const isHost = Boolean(user && (t.createdBy ? t.createdBy === user.id : joined));
        const path = `/api/tournaments/${encodeURIComponent(t.id)}`;
        return (
          <View key={t.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.tName}>{t.name}</Text>
              <Text style={styles.badge}>
                {t.status === "LIVE" ? `Round ${t.round}/${t.rounds}` : t.status}
              </Text>
            </View>
            <Text style={styles.sub}>
              {t.format} • {VARIANT_META[t.variant]?.label ?? t.variant} • {Math.round(t.baseSeconds / 60)}+
              {t.incrementSeconds} • {t.players.length} players
            </Text>
            {t.players.slice(0, 5).map((p, i) => (
              <Text key={`${p.name}-${i}`} style={styles.sub}>
                {i + 1}. {p.name} — {p.score}
              </Text>
            ))}
            {t.status === "LIVE" &&
              t.games
                .filter((g) => g.round === t.round && g.gameId)
                .map((g) => (
                  <TouchableOpacity
                    key={g.gameId}
                    onPress={() => router.push({ pathname: "/game/[id]", params: { id: g.gameId! } })}
                  >
                    <Text style={styles.badge}>
                      {g.white} vs {g.black ?? "bye"} {g.result ?? "• playing"}
                    </Text>
                  </TouchableOpacity>
                ))}
            {t.status === "UPCOMING" && user && (
              <TouchableOpacity
                style={styles.btnJoin}
                disabled={busy}
                onPress={() =>
                  void act(`${path}/${joined ? "leave" : "join"}`, joined ? "You left the tournament." : "Joined!")
                }
              >
                <Text style={styles.btnJoinText}>{joined ? "Leave" : "Join Tournament"}</Text>
              </TouchableOpacity>
            )}
            {t.status === "UPCOMING" && isHost && (
              <TouchableOpacity
                style={styles.btnJoin}
                disabled={busy || t.players.length < 2}
                onPress={() => void act(`${path}/start`, "Tournament started!")}
              >
                <Text style={styles.btnJoinText}>
                  {t.players.length < 2 ? "Needs 2 players to start" : "Start Tournament"}
                </Text>
              </TouchableOpacity>
            )}
          </View>
        );
      })}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12 },
  title: { color: "#f8fafc", fontSize: 18, fontWeight: "900" },
  createBox: { flexDirection: "row", gap: 8 },
  input: {
    flex: 1,
    backgroundColor: "#111722",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    color: "#f8fafc",
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 13,
  },
  btnPrim: { backgroundColor: "#fbbf24", borderRadius: 10, paddingHorizontal: 16, justifyContent: "center" },
  btnPrimText: { color: "#090d16", fontWeight: "900", fontSize: 12 },
  msg: { color: "#34d399", fontSize: 12, fontWeight: "700" },
  sub: { color: "#94a3b8", fontSize: 12 },
  card: {
    backgroundColor: "#111722",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    padding: 12,
    gap: 8,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  tName: { color: "#f8fafc", fontSize: 14, fontWeight: "800" },
  badge: { color: "#38bdf8", fontSize: 11, fontWeight: "800" },
  btnJoin: { backgroundColor: "rgba(250, 204, 21, 0.16)", borderRadius: 8, paddingVertical: 8, alignItems: "center" },
  btnJoinText: { color: "#fde047", fontSize: 12, fontWeight: "800" },
});
