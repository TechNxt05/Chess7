import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { MobileBoard, type MobileSquareBadge } from "../../src/components/MobileBoard";
import { useMobileAuth } from "../../src/context/AuthContext";
import { apiFetch } from "../../src/lib/api";
import { triggerMobileFeedback } from "../../src/lib/mobileSound";

interface MobilePuzzle {
  id: string;
  title: string;
  primaryTheme?: string;
  rating: number;
  fen: string;
  solutionUci: string[];
}

const OFFLINE_FALLBACK_PUZZLES: MobilePuzzle[] = [
  {
    id: "mob-fk-1",
    title: "Scholar's Mate",
    primaryTheme: "mateIn1",
    rating: 1120,
    fen: "r1bqkb1r/pppp1ppp/2n2n2/4p2Q/2B1P3/8/PPPP1PPP/RNB1K1NR w KQkq - 4 4",
    solutionUci: ["h5f7"],
  },
  {
    id: "mob-m2-1",
    title: "Back Rank Strike",
    primaryTheme: "mateIn1",
    rating: 1340,
    fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
    solutionUci: ["d1d8"],
  },
];

const THEME_FILTERS = ["", "fork", "pin", "mateIn1", "mateIn2", "sacrifice", "endgame"];

export default function MobilePuzzlesTab() {
  const { user } = useMobileAuth();
  const [puzzles, setPuzzles] = useState<MobilePuzzle[]>(OFFLINE_FALLBACK_PUZZLES);
  const [themeFilter, setThemeFilter] = useState("");
  const [idx, setIdx] = useState(0);
  const [fen, setFen] = useState(OFFLINE_FALLBACK_PUZZLES[0]!.fen);
  const [step, setStep] = useState(0);
  const [status, setStatus] = useState<"READY" | "SOLVING" | "SOLVED" | "WRONG">("READY");
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [badge, setBadge] = useState<MobileSquareBadge | null>(null);
  const [showHint, setShowHint] = useState(false);
  const [isReplying, setIsReplying] = useState(false);

  /** Only the first result of each puzzle counts, and nothing may fire after moving on. */
  const recordedRef = useRef<string | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | undefined>(undefined);
  useEffect(() => () => clearTimeout(timerRef.current), []);

  const loadPuzzle = useCallback((p: MobilePuzzle | undefined) => {
    if (!p) return;
    clearTimeout(timerRef.current);
    setFen(p.fen);
    setStep(0);
    setStatus("READY");
    setLastMove(null);
    setBadge(null);
    setShowHint(false);
    setIsReplying(false);
  }, []);

  useEffect(() => {
    const q = themeFilter ? `&theme=${encodeURIComponent(themeFilter)}` : "";
    apiFetch<{ puzzles: MobilePuzzle[] }>(`/api/puzzles?limit=25${q}`)
      .then((res) => {
        if (res.puzzles && res.puzzles.length > 0) {
          setPuzzles(res.puzzles);
          setIdx(0);
          loadPuzzle(res.puzzles[0]);
        }
      })
      .catch(() => {
        // Offline fallback remains active
      });
  }, [loadPuzzle, themeFilter]);

  const cur = puzzles[idx] ?? OFFLINE_FALLBACK_PUZZLES[0]!;
  const orientation = useMemo(() => {
    try {
      return new Chess(cur.fen).turn() === "w" ? "white" : "black";
    } catch {
      return "white";
    }
  }, [cur.fen]);

  const dests = useMemo(() => {
    if (status === "SOLVED" || isReplying) return new Map<string, string[]>();
    return getLegalDestsMap("standard", fen);
  }, [fen, isReplying, status]);

  const recordAttempt = async (solved: boolean) => {
    if (!user || cur.id.startsWith("mob-") || recordedRef.current === cur.id) return;
    recordedRef.current = cur.id;
    try {
      await apiFetch(`/api/puzzles/${cur.id}/attempt`, {
        method: "POST",
        body: JSON.stringify({ solved, attempts: 1 }),
      });
    } catch {
      // ignore offline
    }
  };

  const onMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (status === "SOLVED" || status === "WRONG" || isReplying) return;
    const expected = cur.solutionUci[step];
    const played = `${from}${to}${promotion ?? ""}`;
    const prevFen = fen;
    const prevLast = lastMove;
    // Any checkmate solves the puzzle, even if the stored solution mates another way.
    let mates = false;
    try {
      const probe = new Chess(fen);
      probe.move({ from, to, promotion });
      mates = probe.isCheckmate();
    } catch {
      return;
    }

    if (mates || (expected && played === expected)) {
      const c = new Chess(fen);
      try {
        c.move({
          from,
          to,
          promotion,
        });
      } catch {
        return;
      }
      const afterFen = c.fen();
      setFen(afterFen);
      setLastMove([from, to]);
      setShowHint(false);

      const nextStep = step + 1;
      if (mates || nextStep >= cur.solutionUci.length) {
        setBadge({ square: to, symbol: "★", bgColor: "#81b64c" });
        setStatus("SOLVED");
        triggerMobileFeedback("solve");
        void recordAttempt(true);
      } else {
        setBadge({ square: to, symbol: "✓", bgColor: "#81b64c" });
        setStatus("SOLVING");
        triggerMobileFeedback("capture");
        const oppUci = cur.solutionUci[nextStep]!;
        setIsReplying(true);
        timerRef.current = setTimeout(() => {
          const rep = new Chess(afterFen);
          try {
            rep.move({
              from: oppUci.slice(0, 2),
              to: oppUci.slice(2, 4),
              promotion: oppUci.length > 4 ? (oppUci[4] as "q" | "r" | "b" | "n") : undefined,
            });
            setFen(rep.fen());
            setLastMove([oppUci.slice(0, 2), oppUci.slice(2, 4)]);
            setBadge(null);
            setStep(nextStep + 1);
            if (nextStep + 1 >= cur.solutionUci.length) {
              setStatus("SOLVED");
              triggerMobileFeedback("solve");
              void recordAttempt(true);
            }
          } finally {
            setIsReplying(false);
          }
        }, 360);
      }
    } else {
      const wrong = new Chess(prevFen);
      try {
        wrong.move({ from, to, promotion });
      } catch {
        return;
      }
      setFen(wrong.fen());
      setLastMove([from, to]);
      setStatus("WRONG");
      setBadge({ square: to, symbol: "×", bgColor: "#ca3431" });
      triggerMobileFeedback("wrong");
      void recordAttempt(false);
      timerRef.current = setTimeout(() => {
        setFen(prevFen);
        setLastMove(prevLast);
        setBadge(null);
        setStatus("READY");
      }, 650);
    }
  };

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={styles.chipRow}>
        {THEME_FILTERS.map((t) => {
          const active = themeFilter === t;
          return (
            <TouchableOpacity
              key={t || "all"}
              style={[styles.chip, active && styles.chipActive]}
              onPress={() => setThemeFilter(t)}
            >
              <Text style={[styles.chipText, active && styles.chipTextActive]}>
                {t || "All Themes"}
              </Text>
            </TouchableOpacity>
          );
        })}
      </ScrollView>

      <View style={styles.headerCard}>
        <Text style={styles.title}>{cur.title}</Text>
        <Text style={styles.sub}>
          Rating {cur.rating} • {cur.primaryTheme ?? "tactic"} • {orientation === "white" ? "White" : "Black"} to move
        </Text>
      </View>

      <MobileBoard
        fen={fen}
        orientation={orientation}
        movableColor={status === "SOLVED" || isReplying ? "none" : orientation}
        dests={dests}
        lastMove={lastMove}
        squareBadge={badge}
        onMove={onMove}
      />

      <View style={styles.statusCard}>
        <Text style={styles.statusText}>
          {status === "SOLVED"
            ? "✓ Puzzle Solved!"
            : status === "WRONG"
              ? "× Incorrect move — reverting..."
              : showHint
                ? `Hint: move piece from ${cur.solutionUci[step]?.slice(0, 2).toUpperCase()}`
                : `Puzzle ${idx + 1} of ${puzzles.length}`}
        </Text>
      </View>

      <View style={styles.row}>
        <TouchableOpacity style={styles.btn} onPress={() => loadPuzzle(cur)}>
          <Text style={styles.btnText}>Retry</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.btn} onPress={() => setShowHint((v) => !v)}>
          <Text style={styles.btnText}>Hint</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.nextBtn}
          onPress={() => {
            const next = (idx + 1) % puzzles.length;
            setIdx(next);
            loadPuzzle(puzzles[next]);
          }}
        >
          <Text style={styles.nextText}>Next Puzzle →</Text>
        </TouchableOpacity>
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 10 },
  chipRow: { gap: 8 },
  chip: {
    borderRadius: 999,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingHorizontal: 12,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  chipText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: "#090d16", fontWeight: "800" },
  headerCard: { backgroundColor: "#111722", borderRadius: 10, padding: 12, gap: 2 },
  title: { color: "#f8fafc", fontSize: 15, fontWeight: "800" },
  sub: { color: "#94a3b8", fontSize: 12 },
  statusCard: { backgroundColor: "#111722", borderRadius: 10, padding: 12, alignItems: "center" },
  statusText: { color: "#f8fafc", fontSize: 13, fontWeight: "700" },
  row: { flexDirection: "row", gap: 8 },
  btn: { flex: 1, backgroundColor: "#1e293b", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  btnText: { color: "#f8fafc", fontWeight: "700", fontSize: 13 },
  nextBtn: { flex: 1.4, backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  nextText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
});
