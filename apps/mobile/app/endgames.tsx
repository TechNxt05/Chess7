import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { MobileBoard, type MobileSquareBadge } from "../src/components/MobileBoard";
import { pickOfflineBotMove } from "../src/lib/mobileAi";
import { triggerMobileFeedback } from "../src/lib/mobileSound";

interface EndgameLesson {
  id: string;
  title: string;
  goal: "WIN" | "DRAW";
  fen: string;
  side: "w" | "b";
  tip: string;
}

const ENDGAME_LESSONS: EndgameLesson[] = [
  {
    id: "lucena",
    title: "Lucena Position (Bridge Building)",
    goal: "WIN",
    fen: "1K1k4/1P6/8/8/8/8/r7/5R2 w - - 0 1",
    side: "w",
    tip: "Cut off the Black king or build a bridge on the 4th rank with your rook.",
  },
  {
    id: "philidor",
    title: "Philidor Defense (3rd Rank)",
    goal: "DRAW",
    fen: "4k3/8/4P3/4K3/8/8/7r/5R2 b - - 0 1",
    side: "b",
    tip: "Keep your rook on the 6th/3rd rank to prevent the enemy king from advancing.",
  },
  {
    id: "opposition",
    title: "King & Pawn Opposition",
    goal: "WIN",
    fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
    side: "w",
    tip: "Advance the king ahead of the pawn and seize direct opposition.",
  },
  {
    id: "q-vs-p",
    title: "Queen vs 7th-Rank Pawn",
    goal: "WIN",
    fen: "6Q1/8/8/8/8/4K3/3p4/3k4 w - - 0 1",
    side: "w",
    tip: "Give checks to force the enemy king in front of the pawn, then bring your king closer.",
  },
];

export default function MobileEndgamesScreen() {
  const [lesson, setLesson] = useState<EndgameLesson>(ENDGAME_LESSONS[0]);
  const [fen, setFen] = useState(ENDGAME_LESSONS[0].fen);
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [badge, setBadge] = useState<MobileSquareBadge | null>(null);
  const [tbStatus, setTbStatus] = useState<string>("Syzygy Tablebase ready");

  const chess = useMemo(() => new Chess(fen), [fen]);
  const dests = useMemo(() => getLegalDestsMap("standard", fen), [fen]);

  const selectLesson = (l: EndgameLesson) => {
    setLesson(l);
    setFen(l.fen);
    setLastMove(null);
    setBadge(null);
  };

  useEffect(() => {
    let cancelled = false;
    let reply: ReturnType<typeof setTimeout> | undefined;
    const playReply = (uci: string) => {
      reply = setTimeout(() => {
        try {
          const next = new Chess(fen);
          const mv = next.move({
            from: uci.slice(0, 2),
            to: uci.slice(2, 4),
            promotion: uci[4],
          });
          setFen(next.fen());
          setLastMove([mv.from, mv.to]);
          triggerMobileFeedback("move");
        } catch {
          // the position changed meanwhile
        }
      }, 350);
    };
    const replyOffline = () => {
      const uci = pickOfflineBotMove(fen, "MASTER");
      if (uci) playReply(uci);
    };
    const theirTurn = !chess.isGameOver() && chess.turn() !== lesson.side;
    const pieceCount = fen.split(" ")[0].replace(/[^pnbrqkPNBRQK]/g, "").length;
    if (pieceCount > 7) {
      setTbStatus("Outside 7-piece Syzygy coverage (using tactical search)");
      if (theirTurn) replyOffline();
      return () => clearTimeout(reply);
    }

    fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { category?: string; moves?: Array<{ uci: string; san: string }> } | null) => {
        if (cancelled) return;
        if (!data) {
          setTbStatus("Tablebase unavailable, using tactical search");
          if (theirTurn) replyOffline();
          return;
        }
        const best = data.moves?.[0];
        setTbStatus(
          `Syzygy: ${data.category ?? "unknown"}${best ? ` • Best: ${best.san}` : ""}`
        );

        if (theirTurn && best) playReply(best.uci);
      })
      .catch(() => {
        if (!cancelled && theirTurn) replyOffline();
      });

    return () => {
      cancelled = true;
      clearTimeout(reply);
    };
  }, [fen, chess, lesson.side]);

  const handleMove = (from: string, to: string, promotion?: string) => {
    if (chess.turn() !== lesson.side || chess.isGameOver()) return;
    try {
      const next = new Chess(fen);
      const mv = next.move({ from, to, promotion: promotion ?? "q" });
      setFen(next.fen());
      setLastMove([mv.from, mv.to]);
      if (next.isCheckmate()) {
        setBadge({ square: mv.to, symbol: "★", bgColor: "#81b64c" });
        triggerMobileFeedback("gameOver");
      } else {
        setBadge(null);
        triggerMobileFeedback(mv.captured ? "capture" : "move");
      }
    } catch {
      triggerMobileFeedback("check");
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <Text style={styles.title}>Endgame University (Syzygy)</Text>
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chips}>
        {ENDGAME_LESSONS.map((l) => (
          <TouchableOpacity
            key={l.id}
            style={[styles.chip, lesson.id === l.id && styles.chipActive]}
            onPress={() => selectLesson(l)}
          >
            <Text style={[styles.chipText, lesson.id === l.id && styles.chipTextActive]}>
              {l.title}
            </Text>
          </TouchableOpacity>
        ))}
      </ScrollView>

      <View style={styles.infoBox}>
        <Text style={styles.goal}>
          Goal: {lesson.goal === "WIN" ? "Win as" : "Hold Draw as"}{" "}
          {lesson.side === "w" ? "White" : "Black"}
        </Text>
        <Text style={styles.tip}>{lesson.tip}</Text>
        <Text style={styles.tb}>{tbStatus}</Text>
      </View>

      <MobileBoard
        fen={fen}
        orientation={lesson.side === "b" ? "black" : "white"}
        movableColor={lesson.side === "b" ? "black" : "white"}
        dests={dests}
        lastMove={lastMove}
        squareBadge={badge}
        onMove={handleMove}
      />

      <TouchableOpacity style={styles.resetBtn} onPress={() => selectLesson(lesson)}>
        <Text style={styles.resetText}>Reset Position</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12 },
  title: { color: "#f8fafc", fontSize: 18, fontWeight: "900" },
  chips: { gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  chipActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: "#090d16", fontWeight: "800" },
  infoBox: {
    backgroundColor: "#111722",
    borderRadius: 12,
    padding: 12,
    gap: 4,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  goal: { color: "#fbbf24", fontSize: 12, fontWeight: "800" },
  tip: { color: "#cbd5e1", fontSize: 12 },
  tb: { color: "#38bdf8", fontSize: 11, fontWeight: "700", marginTop: 2 },
  resetBtn: {
    backgroundColor: "rgba(255,255,255,0.1)",
    borderRadius: 10,
    paddingVertical: 11,
    alignItems: "center",
  },
  resetText: { color: "#f8fafc", fontSize: 13, fontWeight: "800" },
});
