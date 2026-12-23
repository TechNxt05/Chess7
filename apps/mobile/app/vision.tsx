import React, { useEffect, useMemo, useState } from "react";
import { Dimensions, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Chess, type Square } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { pickOfflineBotMove } from "../src/lib/mobileAi";
import { triggerMobileFeedback } from "../src/lib/mobileSound";

type VisionMode = "BLINDFOLD" | "FOG_OF_WAR";

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];
const UNICODE: Record<string, string> = {
  wp: "♙", wn: "♘", wb: "♗", wr: "♖", wq: "♕", wk: "♔",
  bp: "♟", bn: "♞", bb: "♝", br: "♜", bq: "♛", bk: "♚",
};

function computeVisibleSquares(fen: string, viewerColor: "w" | "b"): Set<string> {
  const chess = new Chess(fen);
  const visible = new Set<string>();
  const board = chess.board();
  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const p = board[r][c];
      if (p && p.color === viewerColor) {
        visible.add(`${FILES[c]}${8 - r}`);
      }
    }
  }
  const dests = getLegalDestsMap("standard", fen);
  for (const [from, tos] of dests.entries()) {
    const p = chess.get(from as Square);
    if (p?.color === viewerColor) {
      for (const to of tos) visible.add(to);
    }
  }
  return visible;
}

export default function MobileVisionScreen() {
  const [mode, setMode] = useState<VisionMode>("FOG_OF_WAR");
  const [moves, setMoves] = useState<string[]>([]);
  const [selected, setSelected] = useState<string | null>(null);
  const [peek, setPeek] = useState(false);

  const chess = useMemo(() => {
    const game = new Chess();
    for (const san of moves) game.move(san);
    return game;
  }, [moves]);
  const fen = chess.fen();
  const dests = useMemo(() => getLegalDestsMap("standard", fen), [fen]);
  const visibleSquares = useMemo(() => computeVisibleSquares(fen, "w"), [fen]);

  const boardSize = Math.min(Dimensions.get("window").width - 32, 400);
  const sqSize = boardSize / 8;

  useEffect(() => {
    if (chess.isGameOver() || chess.turn() !== "b") return;
    const t = setTimeout(() => {
      const mv = pickOfflineBotMove(fen, "CLUB");
      if (!mv) return;
      const next = new Chess(fen);
      const played = next.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
      setMoves((m) => [...m, played.san]);
      triggerMobileFeedback("move");
    }, 350);
    return () => clearTimeout(t);
  }, [fen, chess]);

  const tapSquare = (sq: string) => {
    if (chess.turn() !== "w" || chess.isGameOver()) return;
    if (selected) {
      const legal = dests.get(selected) ?? [];
      if (legal.includes(sq)) {
        const next = new Chess(fen);
        const mv = next.move({ from: selected, to: sq, promotion: "q" });
        setMoves((m) => [...m, mv.san]);
        setSelected(null);
        triggerMobileFeedback(mv.captured ? "capture" : "move");
        return;
      }
    }
    const piece = chess.get(sq as Square);
    if (piece?.color === "w" && (dests.get(sq)?.length ?? 0) > 0) {
      setSelected(sq);
    } else {
      setSelected(null);
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Vision Training</Text>
      <View style={styles.row}>
        {(["FOG_OF_WAR", "BLINDFOLD"] as VisionMode[]).map((m) => (
          <TouchableOpacity
            key={m}
            style={[styles.modeBtn, mode === m && styles.modeActive]}
            onPress={() => {
              setMode(m);
              setMoves([]);
              setSelected(null);
            }}
          >
            <Text style={[styles.modeText, mode === m && styles.modeTextActive]}>
              {m === "FOG_OF_WAR" ? "Fog of War" : "Blindfold"}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <View style={[styles.board, { width: boardSize, height: boardSize }]}>
        {RANKS.map((rank, rIdx) => (
          <View key={rank} style={{ flexDirection: "row" }}>
            {FILES.map((file, cIdx) => {
              const sq = `${file}${rank}`;
              const isLight = (rIdx + cIdx) % 2 === 0;
              const isFogged = mode === "FOG_OF_WAR" && !peek && !visibleSquares.has(sq);
              const hidePiece = (mode === "BLINDFOLD" && !peek) || isFogged;
              const piece = chess.get(sq as Square);
              const isTarget = selected ? (dests.get(selected) ?? []).includes(sq) : false;

              return (
                <TouchableOpacity
                  key={sq}
                  onPress={() => tapSquare(sq)}
                  style={[
                    styles.sq,
                    {
                      width: sqSize,
                      height: sqSize,
                      backgroundColor: isFogged
                        ? "#0f172a"
                        : selected === sq
                          ? "#facc15"
                          : isLight
                            ? "#EEEED2"
                            : "#769656",
                    },
                  ]}
                >
                  {!hidePiece && piece && (
                    <Text
                      style={{
                        fontSize: sqSize * 0.65,
                        color: piece.color === "w" ? "#fff" : "#0f172a",
                        textShadowColor: piece.color === "w" ? "#000" : "#fff",
                        textShadowRadius: 1,
                      }}
                    >
                      {UNICODE[`${piece.color}${piece.type}`]}
                    </Text>
                  )}
                  {isTarget && <View style={styles.dot} />}
                </TouchableOpacity>
              );
            })}
          </View>
        ))}
      </View>

      <Text style={styles.history}>
        {chess.isCheckmate()
          ? `Checkmate — ${chess.turn() === "w" ? "Black" : "White"} wins\n`
          : chess.isGameOver()
            ? "Draw\n"
            : ""}
        Moves: {chess.history().slice(-10).join(" ") || "Play 1. e4 or d4 to start"}
      </Text>

      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.modeBtn, { flex: 1 }]}
          onPress={() => setPeek((p) => !p)}
        >
          <Text style={styles.modeText}>{peek ? "Hide Pieces" : "Peek Board"}</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.modeBtn, { flex: 1 }]}
          onPress={() => {
            setMoves([]);
            setSelected(null);
          }}
        >
          <Text style={styles.modeText}>Reset</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12, alignItems: "center" },
  title: { color: "#f8fafc", fontSize: 18, fontWeight: "900", alignSelf: "flex-start" },
  row: { flexDirection: "row", gap: 8, width: "100%" },
  modeBtn: {
    flex: 1,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingVertical: 10,
    alignItems: "center",
  },
  modeActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  modeText: { color: "#e2e8f0", fontSize: 12, fontWeight: "800" },
  modeTextActive: { color: "#090d16" },
  board: { borderRadius: 10, overflow: "hidden", borderWidth: 2, borderColor: "rgba(255,255,255,0.18)" },
  sq: { alignItems: "center", justifyContent: "center" },
  dot: {
    position: "absolute",
    width: 10,
    height: 10,
    borderRadius: 5,
    backgroundColor: "rgba(15, 23, 42, 0.45)",
  },
  history: { color: "#94a3b8", fontSize: 12, alignSelf: "flex-start" },
});
