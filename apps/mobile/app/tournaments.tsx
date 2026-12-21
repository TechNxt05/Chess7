import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useMobileAuth } from "../src/context/AuthContext";
import { apiFetch } from "../src/lib/api";

interface TournamentRow {
  id: string;
  name: string;
  format: string;
  variant: string;
  timeControl: string;
  status: string;
  playerCount?: number;
}

export default function MobileTournamentsScreen() {
  const { user } = useMobileAuth();
  const [tournaments, setTournaments] = useState<TournamentRow[]>([]);
  const [newName, setNewName] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const res = await apiFetch<{ tournaments: TournamentRow[] }>("/api/tournaments");
      setTournaments(res.tournaments ?? []);
    } catch {
      // ignore
    }
  }, []);

  useEffect(() => {
    void load();
  }, [load]);

  const handleCreate = async () => {
    if (!newName.trim()) return;
    setStatusMsg(null);
    try {
      await apiFetch("/api/tournaments", {
        method: "POST",
        body: JSON.stringify({
          name: newName.trim(),
          format: "ARENA",
          variant: "standard",
          timeControl: "3+2",
        }),
      });
      setNewName("");
      setStatusMsg("Tournament created!");
      void load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not create tournament");
    }
  };

  const handleJoin = async (id: string) => {
    setStatusMsg(null);
    try {
      await apiFetch(`/api/tournaments/${encodeURIComponent(id)}/join`, {
        method: "POST",
        body: JSON.stringify({ username: user?.username ?? "Guest" }),
      });
      setStatusMsg("Joined tournament!");
      void load();
    } catch (err) {
      setStatusMsg(err instanceof Error ? err.message : "Could not join");
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Arena &amp; Swiss Tournaments</Text>

      <View style={styles.createBox}>
        <TextInput
          value={newName}
          onChangeText={setNewName}
          placeholder="New 3+2 Arena name..."
          placeholderTextColor="#64748b"
          style={styles.input}
        />
        <TouchableOpacity style={styles.btnPrim} onPress={() => void handleCreate()}>
          <Text style={styles.btnPrimText}>Create</Text>
        </TouchableOpacity>
      </View>

      {statusMsg && <Text style={styles.msg}>{statusMsg}</Text>}

      {tournaments.length === 0 ? (
        <Text style={styles.sub}>No active tournaments right now. Create one above!</Text>
      ) : (
        tournaments.map((t) => (
          <View key={t.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.tName}>{t.name}</Text>
              <Text style={styles.badge}>{t.status}</Text>
            </View>
            <Text style={styles.sub}>
              {t.format} • {t.variant} • {t.timeControl}
              {typeof t.playerCount === "number" ? ` • ${t.playerCount} players` : ""}
            </Text>
            <TouchableOpacity style={styles.btnJoin} onPress={() => void handleJoin(t.id)}>
              <Text style={styles.btnJoinText}>Join Tournament</Text>
            </TouchableOpacity>
          </View>
        ))
      )}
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
