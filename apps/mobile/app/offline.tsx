import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { MobileBoard } from "../src/components/MobileBoard";
import { pickOfflineBotMove } from "../src/lib/mobileAi";

export default function OfflineGameScreen() {
  const [fen, setFen] = useState(new Chess().fen());
  const [mode, setMode] = useState<"bot" | "pass">("bot");
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const dests = useMemo(() => getLegalDestsMap("standard", fen), [fen]);

  useEffect(() => {
    if (mode !== "bot" || chess.isGameOver() || chess.turn() !== "b") return;
    const timer = setTimeout(() => {
      const botMove = pickOfflineBotMove(fen);
      if (!botMove) return;
      const next = new Chess(fen);
      const m = next.move(botMove);
      if (m) {
        setFen(next.fen());
        setLastMove([m.from, m.to]);
      }
    }, 250);
    return () => clearTimeout(timer);
  }, [chess, fen, mode]);

  const onMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (chess.isGameOver()) return;
    if (mode === "bot" && chess.turn() !== "w") return;
    const next = new Chess(fen);
    try {
      const m = next.move({ from, to, promotion: promotion ?? "q" });
      if (!m) return;
      setFen(next.fen());
      setLastMove([from, to]);
    } catch {
      // illegal move
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.modeBtn, mode === "bot" && styles.modeActive]}
          onPress={() => {
            setMode("bot");
            setFen(new Chess().fen());
            setLastMove(null);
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
            setFen(new Chess().fen());
            setLastMove(null);
          }}
        >
          <Text style={[styles.modeText, mode === "pass" && styles.modeTextActive]}>
            Pass &amp; Play
          </Text>
        </TouchableOpacity>
      </View>

      <MobileBoard
        fen={fen}
        movableColor={mode === "bot" ? "white" : "both"}
        dests={dests}
        lastMove={lastMove}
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

      <TouchableOpacity
        style={styles.resetBtn}
        onPress={() => {
          setFen(new Chess().fen());
          setLastMove(null);
        }}
      >
        <Text style={styles.resetText}>New Offline Game</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12 },
  row: { flexDirection: "row", gap: 10 },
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
});
