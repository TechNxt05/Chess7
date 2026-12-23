import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { Chess } from "chess.js";
import { useKeepAwake } from "expo-keep-awake";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { MobileBoard, type MobileSquareBadge } from "../src/components/MobileBoard";
import { MobileShareModal } from "../src/components/MobileShareModal";
import { MobileFormatRulesAndGuide } from "../src/components/MobileFormatRulesAndGuide";
import { WEB_BASE } from "../src/lib/api";
import {
  MOBILE_BOT_PROFILES,
  pickBotMove,
  type MobileBotLevel,
} from "../src/lib/mobileAi";
import { triggerMobileFeedback } from "../src/lib/mobileSound";

export default function OfflineGameScreen() {
  const router = useRouter();
  useKeepAwake();
  /** Set when a clone bot from the Chess DNA screen was chosen. */
  const clone = useLocalSearchParams<{ botName?: string; botElo?: string; botSkill?: string }>();
  const cloneSkill = clone.botName ? Math.max(0, Math.min(20, Number(clone.botSkill) || 0)) : undefined;
  // The whole game, not just the position: repetition draws, sharing and analysis need the moves.
  const [moves, setMoves] = useState<string[]>([]);
  const [mode, setMode] = useState<"bot" | "pass">("bot");
  const [botLevel, setBotLevel] = useState<MobileBotLevel>("CLUB");
  const [humanColor, setHumanColor] = useState<"w" | "b">("w");
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [badge, setBadge] = useState<MobileSquareBadge | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);

  const chess = useMemo(() => {
    const game = new Chess();
    for (const san of moves) game.move(san);
    return game;
  }, [moves]);
  const fen = chess.fen();
  const dests = useMemo(() => getLegalDestsMap("standard", fen), [fen]);

  const applyAndBadge = (next: Chess, from: string, to: string, san: string, captured?: string) => {
    setMoves(next.history());
    setLastMove([from, to]);
    if (next.isCheckmate()) {
      setBadge({ square: to, symbol: "★", bgColor: "#81b64c" });
      triggerMobileFeedback("gameOver");
    } else if (san.includes("+")) {
      setBadge({ square: to, symbol: "!", bgColor: "#5b8bb4" });
      triggerMobileFeedback("check");
    } else if (captured) {
      setBadge({ square: to, symbol: "✓", bgColor: "#81b64c" });
      triggerMobileFeedback("capture");
    } else {
      setBadge(null);
      triggerMobileFeedback("move");
    }
  };

  useEffect(() => {
    if (mode !== "bot" || chess.isGameOver() || chess.turn() === humanColor) return;
    const controller = new AbortController();
    const timer = setTimeout(async () => {
      const standIn: MobileBotLevel = (cloneSkill ?? 0) >= 10 ? "MASTER" : (cloneSkill ?? 0) >= 6 ? "CLUB" : "INTERMEDIATE";
      const uci = await pickBotMove(fen, cloneSkill === undefined ? botLevel : standIn, {
        skill: cloneSkill,
        signal: controller.signal,
        history: chess.history({ verbose: true }).map((m) => m.after),
      });
      if (!uci || controller.signal.aborted) return;
      const next = new Chess();
      next.loadPgn(chess.pgn());
      const m = next.move({ from: uci.slice(0, 2), to: uci.slice(2, 4), promotion: uci[4] });
      if (m) {
        applyAndBadge(next, m.from, m.to, m.san, m.captured);
      }
    }, 260);
    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [botLevel, chess, cloneSkill, fen, humanColor, mode]);

  const onMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (chess.isGameOver()) return;
    if (mode === "bot" && chess.turn() !== humanColor) return;
    const next = new Chess();
    next.loadPgn(chess.pgn());
    try {
      const m = next.move({ from, to, promotion: promotion ?? "q" });
      if (!m) return;
      applyAndBadge(next, from, to, m.san, m.captured);
    } catch {
      // illegal move
    }
  };

  /** Takes back your last move, and the bot's answer to it. */
  const undo = () => {
    const mine = mode === "bot" && chess.turn() === humanColor ? 2 : 1;
    const next = new Chess();
    for (const san of moves.slice(0, Math.max(0, moves.length - mine))) next.move(san);
    const last = next.history({ verbose: true }).at(-1);
    setMoves(next.history());
    setLastMove(last ? [last.from, last.to] : null);
    setBadge(null);
  };
  const canUndo = moves.length > (mode === "bot" && humanColor === "b" ? 1 : 0);
  const botName = clone.botName ?? MOBILE_BOT_PROFILES[botLevel].label;

  const resetGame = (newColor = humanColor) => {
    setHumanColor(newColor);
    setMoves([]);
    setLastMove(null);
    setBadge(null);
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "bot" && styles.modeActive]}
          onPress={() => {
            setMode("bot");
            resetGame();
          }}
        >
          <Text style={[styles.modeText, mode === "bot" && styles.modeTextActive]}>
            Offline vs Bot
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "pass" && styles.modeActive]}
          onPress={() => {
            setMode("pass");
            resetGame();
          }}
        >
          <Text style={[styles.modeText, mode === "pass" && styles.modeTextActive]}>
            Pass &amp; Play
          </Text>
        </TouchableOpacity>
      </View>

      {mode === "bot" && (
        <View style={styles.botConfig}>
          {clone.botName ? (
            <Text style={styles.statusText}>
              Playing {clone.botName} ({clone.botElo} Elo)
            </Text>
          ) : (
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
            {(Object.keys(MOBILE_BOT_PROFILES) as MobileBotLevel[]).map((lvl) => {
              const p = MOBILE_BOT_PROFILES[lvl];
              const active = botLevel === lvl;
              return (
                <TouchableOpacity
                  key={lvl}
                  style={[styles.chip, active && styles.chipActive]}
                  onPress={() => setBotLevel(lvl)}
                >
                  <Text style={[styles.chipText, active && styles.chipTextActive]}>
                    {p.label} ({p.elo})
                  </Text>
                </TouchableOpacity>
              );
            })}
          </ScrollView>
          )}
          <View style={styles.row}>
            {(["w", "b"] as const).map((c) => (
              <TouchableOpacity
                key={c}
                style={[styles.colorBtn, humanColor === c && styles.colorBtnActive]}
                onPress={() => resetGame(c)}
              >
                <Text style={[styles.chipText, humanColor === c && styles.chipTextActive]}>
                  {c === "w" ? "♔ Play White" : "♚ Play Black"}
                </Text>
              </TouchableOpacity>
            ))}
          </View>
        </View>
      )}

      <MobileBoard
        fen={fen}
        orientation={mode === "bot" && humanColor === "b" ? "black" : "white"}
        movableColor={mode === "bot" ? (humanColor === "w" ? "white" : "black") : "both"}
        dests={dests}
        lastMove={lastMove}
        squareBadge={badge}
        onMove={onMove}
      />

      <View style={styles.statusCard}>
        <Text style={styles.statusText}>
          {chess.isCheckmate()
            ? `Checkmate — ${chess.turn() === "w" ? "Black" : "White"} wins!`
            : chess.isDraw()
              ? "Draw"
              : `${chess.turn() === "w" ? "White" : "Black"} to move`}
        </Text>
      </View>

      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.resetBtn, { flex: 1 }, !canUndo && { opacity: 0.5 }]}
          onPress={undo}
          disabled={!canUndo}
        >
          <Text style={styles.resetText}>Undo</Text>
        </TouchableOpacity>
        <TouchableOpacity style={[styles.resetBtn, { flex: 1 }]} onPress={() => resetGame()}>
          <Text style={styles.resetText}>New Game</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.analyzeBtn, { flex: 1 }]}
          onPress={() => setShowShareModal(true)}
        >
          <Text style={styles.analyzeText}>Share</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.analyzeBtn, { flex: 1 }]}
          onPress={() => router.push({ pathname: "/import", params: { pgn: chess.pgn() } })}
        >
          <Text style={styles.analyzeText}>Analyze</Text>
        </TouchableOpacity>
      </View>

      <MobileFormatRulesAndGuide
        formatId="standard"
        triggerEvent={
          chess.inCheck()
            ? "check"
            : chess.history().length > 0
              ? "move_played"
              : "turn_start"
        }
      />

      <MobileShareModal
        visible={showShareModal}
        onClose={() => setShowShareModal(false)}
        shareUrl={`${WEB_BASE}/analysis?pgn=${encodeURIComponent(chess.pgn())}`}
        fen={fen}
        whiteName={mode === "bot" && humanColor === "b" ? botName : "Player White"}
        blackName={mode === "bot" && humanColor === "w" ? botName : "Player Black"}
        result={chess.isCheckmate() ? (chess.turn() === "w" ? "0-1" : "1-0") : chess.isDraw() ? "1/2-1/2" : "*"}
        moves={chess.history().map((san, idx) => ({
          ply: idx + 1,
          color: idx % 2 === 0 ? "w" : "b",
          san,
        }))}
        currentPly={chess.history().length}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", gap: 10 },
  botConfig: { gap: 8 },
  chipRow: { gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#38bdf8", borderColor: "#38bdf8" },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: "#090d16", fontWeight: "800" },
  colorBtn: {
    flex: 1,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.12)",
    paddingVertical: 8,
    alignItems: "center",
  },
  colorBtnActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  modeBtn: {
    flex: 1,
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 10,
    alignItems: "center",
  },
  modeActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  modeText: { color: "#cbd5e1", fontWeight: "700", fontSize: 13 },
  modeTextActive: { color: "#090d16", fontWeight: "800" },
  statusCard: { backgroundColor: "#111722", borderRadius: 10, padding: 12, alignItems: "center" },
  statusText: { color: "#f8fafc", fontSize: 13, fontWeight: "600" },
  resetBtn: { backgroundColor: "#1e293b", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  resetText: { color: "#f8fafc", fontWeight: "700", fontSize: 13 },
  analyzeBtn: { backgroundColor: "rgba(56,189,248,0.18)", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  analyzeText: { color: "#7dd3fc", fontWeight: "800", fontSize: 13 },
});
