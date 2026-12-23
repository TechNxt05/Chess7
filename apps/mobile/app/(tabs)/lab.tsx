import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import type { LabModelDefinition, LabModelHealth } from "@chess7/shared-types";
import { MobileBoard } from "../../src/components/MobileBoard";
import { apiFetch } from "../../src/lib/api";
import { fetchLichessCloudMobile } from "../../src/lib/mobileAi";

interface ModelWithHealth extends LabModelDefinition {
  health?: LabModelHealth;
}

export default function LabTab() {
  const { fen: fenParam } = useLocalSearchParams<{ fen?: string }>();
  const [fen, setFen] = useState(
    fenParam || "r1bqkbnr/pppp1ppp/2n5/1B2p3/4P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3"
  );

  useEffect(() => {
    if (fenParam) {
      setFen(fenParam);
      setAnswer(null);
    }
  }, [fenParam]);
  const [models, setModels] = useState<ModelWithHealth[]>([]);
  const [cloudEval, setCloudEval] = useState<{ evalLabel: string; bestMove: string | null } | null>(null);
  const [provider, setProvider] = useState<"gemini" | "groq" | "openrouter">("groq");
  const [question, setQuestion] = useState("What is the best plan in this position?");
  const [answer, setAnswer] = useState<string | null>(null);
  const [loadingCoach, setLoadingCoach] = useState(false);

  const dests = useMemo(() => getLegalDestsMap("standard", fen), [fen]);

  useEffect(() => {
    apiFetch<{ models: ModelWithHealth[] }>("/api/lab/models")
      .then((res) => setModels(res.models ?? []))
      .catch(() => undefined);
  }, []);

  useEffect(() => {
    void fetchLichessCloudMobile(fen).then(setCloudEval);
  }, [fen]);

  const onMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    const next = new Chess(fen);
    try {
      const m = next.move({ from, to, promotion: promotion ?? "q" });
      if (m) {
        setFen(next.fen());
        setAnswer(null);
      }
    } catch {
      // ignore
    }
  };

  const askCoach = async () => {
    setLoadingCoach(true);
    try {
      const res = await apiFetch<{ ok: boolean; provider: string; answer: string; error?: string }>("/api/lab/coach", {
        method: "POST",
        body: JSON.stringify({
          fen,
          provider,
          question,
          engineEvalSummary: cloudEval
            ? `Lichess Cloud: ${cloudEval.evalLabel}, Best: ${cloudEval.bestMove ?? "—"}`
            : undefined,
        }),
      });
      if (!res.ok) setAnswer(res.error || "Coach unavailable");
      else setAnswer(res.provider === provider ? res.answer : `${res.answer}\n\n(Answered by ${res.provider}: ${provider} is unavailable right now.)`);
    } catch (err) {
      setAnswer(err instanceof Error ? err.message : "Failed to reach coach");
    } finally {
      setLoadingCoach(false);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.card}>
        <Text style={styles.title}>Chess Lab AI Studio</Text>
        <Text style={{ color: "#94a3b8", fontSize: 12 }}>
          Explore any position with Lichess Cloud evaluations, ask Grounded AI Coaches (Gemini/Groq/OpenRouter) about plans, and inspect live engine/model availability.
        </Text>
      </View>

      <MobileBoard fen={fen} movableColor="both" dests={dests} onMove={onMove} />

      <View style={styles.card}>
        <Text style={styles.title}>
          Lichess Cloud Eval: {cloudEval ? `${cloudEval.evalLabel} (Best: ${cloudEval.bestMove ?? "—"})` : "Not cached"}
        </Text>
        <Text style={{ color: "#94a3b8", fontSize: 11 }}>
          Instant multi-PV engine evaluation cached from Lichess&apos;s distributed Stockfish network.
        </Text>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Grounded AI Coach</Text>
        <Text style={{ color: "#94a3b8", fontSize: 11 }}>
          Natural-language strategic &amp; tactical coach grounded in the current FEN and engine eval.
        </Text>
        <View style={styles.row}>
          {(["gemini", "groq", "openrouter"] as const).map((p) => (
            <TouchableOpacity
              key={p}
              style={[styles.chip, provider === p && styles.chipActive]}
              onPress={() => setProvider(p)}
            >
              <Text style={[styles.chipText, provider === p && styles.chipTextActive]}>{p}</Text>
            </TouchableOpacity>
          ))}
        </View>
        <TextInput value={question} onChangeText={setQuestion} multiline style={styles.input} />
        <TouchableOpacity style={styles.btn} onPress={askCoach} disabled={loadingCoach}>
          <Text style={styles.btnText}>{loadingCoach ? "Thinking..." : "Ask Coach"}</Text>
        </TouchableOpacity>
        {answer && <Text style={styles.answer}>{answer}</Text>}
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Server Model Registry</Text>
        {models.map((m) => (
          <View key={m.id} style={styles.modelRow}>
            <Text style={styles.modelName}>{m.shortName}</Text>
            <Text style={styles.modelStatus}>{m.health?.status ?? "UNAVAILABLE"}</Text>
          </View>
        ))}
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
  title: { color: "#f8fafc", fontSize: 14, fontWeight: "700" },
  row: { flexDirection: "row", gap: 8 },
  chip: {
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    paddingHorizontal: 10,
    paddingVertical: 5,
  },
  chipActive: { backgroundColor: "#22d3ee", borderColor: "#22d3ee" },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
  chipTextActive: { color: "#090d16", fontWeight: "800" },
  input: {
    backgroundColor: "#090d16",
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    color: "#ffffff",
    padding: 10,
    fontSize: 13,
  },
  btn: { backgroundColor: "#22d3ee", borderRadius: 8, paddingVertical: 10, alignItems: "center" },
  btnText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
  answer: { color: "#cbd5e1", fontSize: 12, lineHeight: 18 },
  modelRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    paddingVertical: 6,
    borderBottomColor: "rgba(255,255,255,0.06)",
    borderBottomWidth: 1,
  },
  modelName: { color: "#f8fafc", fontSize: 13, fontWeight: "600" },
  modelStatus: { color: "#38bdf8", fontSize: 11, fontWeight: "700" },
});
