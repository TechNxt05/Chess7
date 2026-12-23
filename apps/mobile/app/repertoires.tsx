import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { MobileBoard, type MobileSquareBadge } from "../src/components/MobileBoard";
import { useMobileAuth } from "../src/context/AuthContext";
import { apiFetch } from "../src/lib/api";
import { triggerMobileFeedback } from "../src/lib/mobileSound";

interface RepertoireSummary {
  id: string;
  name: string;
  side: "w" | "b";
  stats?: {
    totalCards: number;
    dueCount: number;
    retentionPct: number;
  };
}

interface RepertoireCard {
  id: string;
  fenBefore: string;
  expectedUci: string;
  expectedSan: string;
  lineLabel?: string;
}

export default function MobileRepertoiresScreen() {
  const { user } = useMobileAuth();
  const [repertoires, setRepertoires] = useState<RepertoireSummary[]>([]);
  const [activeRep, setActiveRep] = useState<RepertoireSummary | null>(null);
  const [cards, setCards] = useState<RepertoireCard[]>([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [badge, setBadge] = useState<MobileSquareBadge | null>(null);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  /** The card already answered (or missed): a card counts once, and only its first try. */
  const [done, setDone] = useState(false);
  const missedRef = useRef<string | null>(null);
  const advanceRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(advanceRef.current), []);

  const loadList = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ repertoires: RepertoireSummary[] }>("/api/repertoires");
      setRepertoires(res.repertoires ?? []);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load repertoires");
    }
  }, [user]);

  useEffect(() => {
    void loadList();
  }, [loadList]);

  const startQuiz = async (rep: RepertoireSummary, all = false) => {
    setError(null);
    setFeedback(null);
    setBadge(null);
    setDone(false);
    missedRef.current = null;
    clearTimeout(advanceRef.current);
    try {
      const res = await apiFetch<{ cards: RepertoireCard[] }>(
        `/api/repertoires/${encodeURIComponent(rep.id)}/quiz${all ? "?all=1" : ""}`
      );
      setActiveRep(rep);
      setCards(res.cards ?? []);
      if (!res.cards?.length) setError("No cards are due right now. Try Practice All.");
      setCardIdx(0);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Could not load quiz cards");
    }
  };

  const currentCard = cards[cardIdx] ?? null;
  const dests = useMemo(
    () => (currentCard ? getLegalDestsMap("standard", currentCard.fenBefore) : new Map<string, string[]>()),
    [currentCard]
  );

  const handleMove = async (from: string, to: string, promotion?: string) => {
    if (!currentCard || done) return;
    const firstTry = missedRef.current !== currentCard.id;
    const uci = `${from}${to}${promotion ?? ""}`;
    const expected = currentCard.expectedUci.toLowerCase();
    const isCorrect =
      uci.toLowerCase() === expected || `${from}${to}`.toLowerCase() === expected;

    if (isCorrect) {
      setBadge({ square: to, symbol: "✓", bgColor: "#81b64c" });
      setFeedback(`Correct! ${currentCard.expectedSan}`);
      triggerMobileFeedback("capture");
      setDone(true);
      if (firstTry) void apiFetch(`/api/repertoires/cards/${encodeURIComponent(currentCard.id)}/review`, {
        method: "POST",
        body: JSON.stringify({ recalled: true, quality: 4 }),
      }).catch(() => {});
      missedRef.current = null;
      advanceRef.current = setTimeout(() => {
        setDone(false);
        setBadge(null);
        setFeedback(null);
        if (cardIdx + 1 < cards.length) {
          setCardIdx((i) => i + 1);
        } else {
          setCards([]);
          void loadList();
        }
      }, 800);
    } else {
      setBadge({ square: to, symbol: "✕", bgColor: "#e11d48" });
      setFeedback(`Try again — expected ${currentCard.expectedSan}`);
      triggerMobileFeedback("wrong");
      missedRef.current = currentCard.id;
      if (firstTry) await apiFetch(`/api/repertoires/cards/${encodeURIComponent(currentCard.id)}/review`, {
        method: "POST",
        body: JSON.stringify({ recalled: false, quality: 1 }),
      }).catch(() => {});
    }
  };

  if (!user) {
    return (
      <View style={styles.center}>
        <Text style={styles.title}>Opening Repertoires</Text>
        <Text style={styles.sub}>Sign in from the Profile tab to train your SM-2 opening repertoires.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>SM-2 Opening Repertoires</Text>
      {error && <Text style={styles.err}>{error}</Text>}

      {currentCard && activeRep ? (
        <View style={styles.quizBox}>
          <View style={styles.rowBetween}>
            <Text style={styles.repTitle}>{activeRep.name}</Text>
            <Text style={styles.badge}>
              Card {cardIdx + 1}/{cards.length}
            </Text>
          </View>
          {currentCard.lineLabel && (
            <Text style={styles.sub}>{currentCard.lineLabel}</Text>
          )}
          <MobileBoard
            fen={currentCard.fenBefore}
            orientation={activeRep.side === "b" ? "black" : "white"}
            movableColor={activeRep.side === "b" ? "black" : "white"}
            dests={dests}
            squareBadge={badge}
            onMove={(f, t, p) => void handleMove(f, t, p)}
          />
          {feedback && <Text style={styles.feedback}>{feedback}</Text>}
          <TouchableOpacity style={styles.btnSec} onPress={() => {
              clearTimeout(advanceRef.current);
              setCards([]);
            }}>
            <Text style={styles.btnSecText}>Back to Repertoires</Text>
          </TouchableOpacity>
        </View>
      ) : (
        <View style={styles.list}>
          {repertoires.length === 0 ? (
            <Text style={styles.sub}>
              No saved repertoires yet. Save branches in Web Analysis Studio to drill them here!
            </Text>
          ) : (
            repertoires.map((rep) => (
              <View key={rep.id} style={styles.card}>
                <View style={styles.rowBetween}>
                  <Text style={styles.repTitle}>{rep.name}</Text>
                  <Text style={styles.badge}>
                    {rep.side === "w" ? "White" : "Black"}
                  </Text>
                </View>
                <Text style={styles.sub}>
                  {rep.stats?.totalCards ?? 0} cards • {rep.stats?.dueCount ?? 0} due •{" "}
                  {rep.stats?.retentionPct ?? 100}% retention
                </Text>
                <View style={styles.row}>
                  <TouchableOpacity
                    style={[styles.btnPrim, { flex: 1 }]}
                    onPress={() => void startQuiz(rep, false)}
                  >
                    <Text style={styles.btnPrimText}>Review Due</Text>
                  </TouchableOpacity>
                  <TouchableOpacity
                    style={[styles.btnSec, { flex: 1 }]}
                    onPress={() => void startQuiz(rep, true)}
                  >
                    <Text style={styles.btnSecText}>Practice All</Text>
                  </TouchableOpacity>
                </View>
              </View>
            ))
          )}
        </View>
      )}
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12 },
  center: { flex: 1, backgroundColor: "#090d16", justifyContent: "center", alignItems: "center", padding: 24, gap: 8 },
  title: { color: "#f8fafc", fontSize: 18, fontWeight: "900" },
  sub: { color: "#94a3b8", fontSize: 12 },
  err: { color: "#fda4af", fontSize: 12, fontWeight: "700" },
  list: { gap: 10 },
  quizBox: { gap: 10 },
  card: {
    backgroundColor: "#111722",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    padding: 12,
    gap: 8,
  },
  rowBetween: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  row: { flexDirection: "row", gap: 8 },
  repTitle: { color: "#f8fafc", fontSize: 14, fontWeight: "800" },
  badge: { color: "#fbbf24", fontSize: 11, fontWeight: "800" },
  feedback: { color: "#34d399", fontSize: 13, fontWeight: "800", textAlign: "center" },
  btnPrim: { backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnPrimText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
  btnSec: {
    backgroundColor: "rgba(255,255,255,0.08)",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  btnSecText: { color: "#e2e8f0", fontSize: 12, fontWeight: "700" },
});
