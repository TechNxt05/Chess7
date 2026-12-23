import React, { useCallback, useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useRouter } from "expo-router";
import { useMobileAuth } from "../src/context/AuthContext";
import { apiFetch } from "../src/lib/api";

interface DnaGame {
  id: string;
  userColor: "w" | "b";
  whiteName: string;
  blackName: string;
  result: string;
  openingName?: string | null;
  accuracy?: number | null;
}

interface CustomBotRow {
  id: string;
  name: string;
  elo: number;
  style: string;
  skill?: number;
  isPublic: boolean;
}

export default function MobileDnaScreen() {
  const { user } = useMobileAuth();
  const router = useRouter();
  const [games, setGames] = useState<DnaGame[]>([]);
  const [rating, setRating] = useState(1200);
  const [bots, setBots] = useState<CustomBotRow[]>([]);
  const [msg, setMsg] = useState<string | null>(null);

  const load = useCallback(async () => {
    try {
      const botRes = await apiFetch<{ bots: CustomBotRow[] }>("/api/bots/custom");
      setBots(botRes.bots ?? []);
      if (user) {
        const dnaRes = await apiFetch<{ games: DnaGame[]; rating: number }>("/api/dna/games");
        setGames(dnaRes.games ?? []);
        setRating(dnaRes.rating ?? 1200);
      }
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void load();
  }, [load]);

  const stats = useMemo(() => {
    if (games.length === 0) return { wins: 0, draws: 0, losses: 0, avgAcc: null as number | null };
    let wins = 0;
    let draws = 0;
    let losses = 0;
    const accs: number[] = [];
    for (const g of games) {
      if (g.result === "1/2-1/2") draws++;
      else if ((g.userColor === "w" && g.result === "1-0") || (g.userColor === "b" && g.result === "0-1")) wins++;
      else losses++;
      if (typeof g.accuracy === "number") accs.push(g.accuracy);
    }
    const avgAcc = accs.length ? Math.round((accs.reduce((a, b) => a + b, 0) / accs.length) * 10) / 10 : null;
    return { wins, draws, losses, avgAcc };
  }, [games]);

  const generateCloneBot = async () => {
    if (!user) return;
    if (games.length === 0) {
      setMsg("Finish at least one game first, so there is something to learn from.");
      return;
    }
    setMsg(null);
    try {
      await apiFetch("/api/bots/custom", {
        method: "POST",
        body: JSON.stringify({
          name: `${user.username} Clone`,
          elo: rating,
          skill: Math.max(1, Math.min(20, Math.round((rating - 250) / 145))),
          style: "BALANCED",
          isPublic: false,
          gamesAnalyzed: games.length,
        }),
      });
      setMsg("Clone Bot created!");
      void load();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not create clone bot");
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Chess DNA &amp; Clone Bots</Text>

      {user ? (
        <View style={styles.card}>
          <Text style={styles.cardTitle}>{user.username} • Rating {rating}</Text>
          <Text style={styles.sub}>
            {games.length} completed games • {stats.wins}W / {stats.draws}D / {stats.losses}L
            {stats.avgAcc !== null ? ` • Avg Accuracy: ${stats.avgAcc}%` : ""}
          </Text>
          <TouchableOpacity style={styles.btnPrim} onPress={() => void generateCloneBot()}>
            <Text style={styles.btnPrimText}>Generate My Clone Bot</Text>
          </TouchableOpacity>
          {msg && <Text style={styles.msg}>{msg}</Text>}
        </View>
      ) : (
        <Text style={styles.sub}>Sign in from Profile to view your personal Chess DNA stats.</Text>
      )}

      <Text style={styles.section}>Community &amp; Personal Clone Bots</Text>
      {bots.length === 0 ? (
        <Text style={styles.sub}>No custom clone bots yet.</Text>
      ) : (
        bots.map((b) => (
          <View key={b.id} style={styles.card}>
            <View style={styles.rowBetween}>
              <Text style={styles.cardTitle}>{b.name}</Text>
              <Text style={styles.badge}>{b.elo} Elo</Text>
            </View>
            <Text style={styles.sub}>
              {b.style} • {b.isPublic ? "Public" : "Private"}
            </Text>
            <TouchableOpacity
              style={styles.btnPrim}
              onPress={() =>
                router.push({
                  pathname: "/offline",
                  params: { botName: b.name, botElo: String(b.elo), botSkill: String(b.skill ?? 9) },
                })
              }
            >
              <Text style={styles.btnPrimText}>Play this bot</Text>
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
  section: { color: "#fbbf24", fontSize: 13, fontWeight: "800", marginTop: 4 },
  sub: { color: "#94a3b8", fontSize: 12 },
  msg: { color: "#34d399", fontSize: 12, fontWeight: "700" },
  card: {
    backgroundColor: "#111722",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    padding: 12,
    gap: 8,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  cardTitle: { color: "#f8fafc", fontSize: 14, fontWeight: "800" },
  badge: { color: "#38bdf8", fontSize: 12, fontWeight: "800" },
  btnPrim: { backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnPrimText: { color: "#090d16", fontWeight: "900", fontSize: 12 },
});
