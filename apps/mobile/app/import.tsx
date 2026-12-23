import React, { useCallback, useEffect, useMemo, useState } from "react";
import {
  ActivityIndicator,
  Linking,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  TouchableOpacity,
  View,
} from "react-native";
import { useLocalSearchParams } from "expo-router";
import { Chess } from "chess.js";
import { getLegalDestsMap, toStandardCastlingUci, type ChessVariant } from "@chess7/chess-engine";
import { MobileBoard } from "../src/components/MobileBoard";
import { MobileShareModal } from "../src/components/MobileShareModal";
import { apiFetch, WEB_BASE } from "../src/lib/api";

interface TimelineStep {
  ply: number;
  san: string;
  from?: string;
  to?: string;
  fen: string;
}

function parseInputToTimeline(rawInput: string): {
  kind: "timeline" | "url";
  steps?: TimelineStep[];
  url?: string;
  pgn?: string;
  label?: string;
} | null {
  const clean = rawInput.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  if (!clean) return null;

  const urlMatch = clean.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    const candidate = urlMatch[0].replace(/[),.;!]+$/, "");
    if (/chess\.com|lichess\.org|chess7-one\.vercel\.app|localhost/i.test(candidate)) {
      return { kind: "url", url: candidate };
    }
  }

  // Direct FEN
  if (
    /^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8}(\s+[wb]\s+[KQkq-]+\s+[a-h1-8-]+(\s+\d+\s+\d+)?)?$/.test(
      clean
    )
  ) {
    try {
      const c = new Chess(clean);
      return {
        kind: "timeline",
        steps: [{ ply: 0, san: "Start", fen: c.fen() }],
        pgn: `[FEN "${c.fen()}"]\n[SetUp "1"]\n\n*`,
        label: "FEN Position",
      };
    } catch {
      // fall through
    }
  }

  // UCI moves / position startpos moves ...
  let startFen: string | undefined;
  let uciBody = clean;
  const posFen = clean.match(/^position\s+fen\s+(.+?)\s+moves\s+(.+)$/i);
  const posStart = clean.match(/^position\s+startpos\s+moves\s+(.+)$/i);
  if (posFen) {
    startFen = posFen[1].trim();
    uciBody = posFen[2].trim();
  } else if (posStart) {
    uciBody = posStart[1].trim();
  }
  const uciTokens = uciBody.split(/\s+/).filter(Boolean);
  if (
    uciTokens.length > 0 &&
    uciTokens.every((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t))
  ) {
    try {
      const c = new Chess(startFen);
      const steps: TimelineStep[] = [{ ply: 0, san: "Start", fen: c.fen() }];
      uciTokens.forEach((tok, idx) => {
        const mv = c.move({
          from: tok.slice(0, 2).toLowerCase(),
          to: tok.slice(2, 4).toLowerCase(),
          promotion: tok.length === 5 ? tok[4].toLowerCase() : undefined,
        });
        steps.push({ ply: idx + 1, san: mv.san, from: mv.from, to: mv.to, fen: c.fen() });
      });
      return { kind: "timeline", steps, pgn: c.pgn(), label: "UCI Move List" };
    } catch {
      // fall through
    }
  }

  // PGN / SAN
  try {
    const c = new Chess();
    c.loadPgn(clean);
    const history = c.history({ verbose: true });
    if (history.length > 0 || clean.includes("[FEN ")) {
      const headerFen = c.header().FEN ?? undefined;
      const replay = new Chess(headerFen);
      const steps: TimelineStep[] = [{ ply: 0, san: "Start", fen: replay.fen() }];
      history.forEach((mv, idx) => {
        replay.move(mv);
        steps.push({
          ply: idx + 1,
          san: mv.san,
          from: mv.from,
          to: mv.to,
          fen: replay.fen(),
        });
      });
      return { kind: "timeline", steps, pgn: clean, label: "PGN Match" };
    }
  } catch {
    // ignore
  }

  return null;
}

export default function MobileImportAnalysisScreen() {
  const params = useLocalSearchParams<{
    text?: string;
    url?: string;
    pgn?: string;
    fen?: string;
    ply?: string;
  }>();

  const [input, setInput] = useState("");
  const [loading, setLoading] = useState(false);
  const [status, setStatus] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [timeline, setTimeline] = useState<TimelineStep[]>(() => [
    { ply: 0, san: "Start", fen: new Chess().fen() },
  ]);
  const [currentPly, setCurrentPly] = useState(0);
  const [loadedPgn, setLoadedPgn] = useState<string>("");
  const [flipped, setFlipped] = useState(false);
  const [cloudEval, setCloudEval] = useState<{ label: string; best?: string } | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);

  const importAndLoad = useCallback(async (raw: string, initialPly?: number) => {
    const trimmed = raw.trim();
    if (!trimmed) return;
    setLoading(true);
    setError(null);
    setStatus(null);
    try {
      const parsed = parseInputToTimeline(trimmed);
      if (!parsed) {
        throw new Error(
          "Unrecognized format. Paste a Chess.com/Lichess link, PGN, FEN, or UCI moves."
        );
      }

      if (parsed.kind === "timeline" && parsed.steps) {
        setTimeline(parsed.steps);
        setLoadedPgn(parsed.pgn ?? "");
        const targetPly =
          typeof initialPly === "number" && initialPly >= 0
            ? Math.min(initialPly, parsed.steps.length - 1)
            : parsed.steps.length - 1;
        setCurrentPly(targetPly);
        setStatus(`Loaded ${parsed.label ?? "Match"} (${parsed.steps.length - 1} plies)`);
        setInput("");
        return;
      }

      if (parsed.kind === "url" && parsed.url) {
        const res = await apiFetch<{
          source: string;
          pgn: string;
          ply?: number;
          title?: string;
        }>("/api/games/import", {
          method: "POST",
          body: JSON.stringify({ input: parsed.url }),
        });

        const pgnParsed = parseInputToTimeline(res.pgn);
        if (!pgnParsed || pgnParsed.kind !== "timeline" || !pgnParsed.steps) {
          throw new Error("Could not parse imported PGN moves.");
        }
        setTimeline(pgnParsed.steps);
        setLoadedPgn(res.pgn);
        const targetPly =
          typeof (initialPly ?? res.ply) === "number"
            ? Math.min((initialPly ?? res.ply)!, pgnParsed.steps.length - 1)
            : pgnParsed.steps.length - 1;
        setCurrentPly(targetPly);
        setStatus(`Loaded ${res.title || res.source} (${pgnParsed.steps.length - 1} plies)`);
        setInput("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed.");
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    const incoming = params.text || params.url || params.pgn || params.fen;
    if (incoming) {
      const targetPly = params.ply ? Number.parseInt(params.ply, 10) : undefined;
      void importAndLoad(incoming, Number.isFinite(targetPly) ? targetPly : undefined);
    }
  }, [params.text, params.url, params.pgn, params.fen, params.ply, importAndLoad]);

  const currentStep = timeline[currentPly] ?? timeline[0];
  const dests = useMemo(
    () => getLegalDestsMap("standard" as ChessVariant, currentStep.fen),
    [currentStep.fen]
  );

  useEffect(() => {
    let cancelled = false;
    setCloudEval(null);
    fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(currentStep.fen)}&multiPv=1`)
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { pvs?: Array<{ cp?: number; mate?: number; moves?: string }> } | null) => {
        if (cancelled || !data?.pvs?.[0]) return;
        const pv = data.pvs[0];
        const label =
          typeof pv.mate === "number"
            ? `M${pv.mate}`
            : typeof pv.cp === "number"
              ? `${pv.cp >= 0 ? "+" : ""}${(pv.cp / 100).toFixed(2)}`
              : "0.00";
        const bestUci = pv.moves?.split(" ")[0];
        setCloudEval({ label, best: bestUci ? toStandardCastlingUci(currentStep.fen, bestUci) : undefined });
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [currentStep.fen]);

  const handleExploreMove = (from: string, to: string, promotion?: string) => {
    try {
      const c = new Chess(currentStep.fen);
      const mv = c.move({ from, to, promotion: promotion ?? "q" });
      const nextStep: TimelineStep = {
        ply: currentPly + 1,
        san: mv.san,
        from: mv.from,
        to: mv.to,
        fen: c.fen(),
      };
      const sliced = timeline.slice(0, currentPly + 1).concat(nextStep);
      setTimeline(sliced);
      setCurrentPly(nextStep.ply);
    } catch {
      // ignore illegal
    }
  };

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.importCard}>
        <Text style={styles.heading}>Import &amp; Analyze Match</Text>
        <Text style={styles.sub}>
          Paste a Chess.com / Lichess link, PGN, FEN, or UCI moves (or share directly from Chess.com / Lichess)
        </Text>
        <View style={styles.row}>
          <TextInput
            value={input}
            onChangeText={setInput}
            placeholder="https://chess.com/game/... or PGN..."
            placeholderTextColor="#64748b"
            style={styles.input}
            multiline
          />
          <TouchableOpacity
            style={[styles.btnPrimary, loading && { opacity: 0.6 }]}
            disabled={loading || !input.trim()}
            onPress={() => void importAndLoad(input)}
          >
            {loading ? (
              <ActivityIndicator color="#090d16" size="small" />
            ) : (
              <Text style={styles.btnPrimaryText}>Analyze</Text>
            )}
          </TouchableOpacity>
        </View>
        {status && <Text style={styles.statusOk}>{status}</Text>}
        {error && <Text style={styles.statusErr}>{error}</Text>}
      </View>

      <View style={styles.evalBar}>
        <Text style={styles.evalLabel}>
          Move {currentPly}/{timeline.length - 1} • {currentStep.san}
        </Text>
        <Text style={styles.evalScore}>
          {cloudEval
            ? `Cloud Eval: ${cloudEval.label}${cloudEval.best ? ` (${cloudEval.best})` : ""}`
            : "Tap moves or step through"}
        </Text>
      </View>

      <MobileBoard
        fen={currentStep.fen}
        orientation={flipped ? "black" : "white"}
        movableColor="both"
        dests={dests}
        lastMove={currentStep.from && currentStep.to ? [currentStep.from, currentStep.to] : null}
        onMove={handleExploreMove}
      />

      <View style={styles.navRow}>
        <TouchableOpacity style={styles.navBtn} onPress={() => setCurrentPly(0)}>
          <Text style={styles.navBtnText}>|&lt;</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navBtn}
          onPress={() => setCurrentPly((p) => Math.max(0, p - 1))}
        >
          <Text style={styles.navBtnText}>&lt;</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navBtn}
          onPress={() => setCurrentPly((p) => Math.min(timeline.length - 1, p + 1))}
        >
          <Text style={styles.navBtnText}>&gt;</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.navBtn}
          onPress={() => setCurrentPly(timeline.length - 1)}
        >
          <Text style={styles.navBtnText}>&gt;|</Text>
        </TouchableOpacity>
        <TouchableOpacity style={styles.navBtn} onPress={() => setFlipped((f) => !f)}>
          <Text style={styles.navBtnText}>Flip</Text>
        </TouchableOpacity>
      </View>

      {timeline.length > 1 && (
        <View style={styles.movesBox}>
          {timeline.slice(1).map((step) => (
            <TouchableOpacity
              key={step.ply}
              style={[styles.movePill, currentPly === step.ply && styles.movePillActive]}
              onPress={() => setCurrentPly(step.ply)}
            >
              <Text
                style={[
                  styles.movePillText,
                  currentPly === step.ply && styles.movePillTextActive,
                ]}
              >
                {step.ply % 2 === 1 ? `${Math.ceil(step.ply / 2)}. ` : ""}
                {step.san}
              </Text>
            </TouchableOpacity>
          ))}
        </View>
      )}

      {loadedPgn ? (
        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.webBtn, { flex: 1 }]}
            onPress={() => setShowShareModal(true)}
          >
            <Text style={styles.webBtnText}>Share Match</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.webBtn, { flex: 1 }]}
            onPress={() =>
              void Linking.openURL(
                `${WEB_BASE}/analysis?pgn=${encodeURIComponent(loadedPgn)}&ply=${currentPly}`
              )
            }
          >
            <Text style={styles.webBtnText}>Full Web Analysis →</Text>
          </TouchableOpacity>
        </View>
      ) : null}

      <MobileShareModal
        visible={showShareModal}
        onClose={() => setShowShareModal(false)}
        shareUrl={`${WEB_BASE}/analysis?pgn=${encodeURIComponent(loadedPgn)}`}
        fen={currentStep.fen}
        whiteName="White"
        blackName="Black"
        moves={timeline.slice(1).map((s, idx) => ({
          ply: s.ply,
          color: idx % 2 === 0 ? "w" : "b",
          san: s.san,
        }))}
        currentPly={currentPly}
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12, paddingBottom: 36 },
  importCard: {
    backgroundColor: "#111722",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    padding: 12,
    gap: 8,
  },
  heading: { color: "#fbbf24", fontSize: 15, fontWeight: "800" },
  sub: { color: "#94a3b8", fontSize: 11 },
  row: { flexDirection: "row", gap: 8, alignItems: "center" },
  input: {
    flex: 1,
    backgroundColor: "#090d16",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    color: "#f8fafc",
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 12,
    maxHeight: 80,
  },
  btnPrimary: {
    backgroundColor: "#fbbf24",
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  btnPrimaryText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
  statusOk: { color: "#34d399", fontSize: 11, fontWeight: "700" },
  statusErr: { color: "#fda4af", fontSize: 11, fontWeight: "700" },
  evalBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#111722",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  evalLabel: { color: "#f8fafc", fontSize: 12, fontWeight: "700" },
  evalScore: { color: "#38bdf8", fontSize: 12, fontWeight: "800" },
  navRow: { flexDirection: "row", gap: 8, justifyContent: "space-between" },
  navBtn: {
    flex: 1,
    backgroundColor: "#1e293b",
    borderRadius: 10,
    paddingVertical: 10,
    alignItems: "center",
  },
  navBtnText: { color: "#f8fafc", fontSize: 13, fontWeight: "800" },
  movesBox: {
    flexDirection: "row",
    flexWrap: "wrap",
    gap: 6,
    backgroundColor: "#111722",
    borderRadius: 12,
    padding: 10,
  },
  movePill: {
    backgroundColor: "rgba(255,255,255,0.06)",
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  movePillActive: { backgroundColor: "#fbbf24" },
  movePillText: { color: "#cbd5e1", fontSize: 12, fontWeight: "700" },
  movePillTextActive: { color: "#090d16" },
  webBtn: {
    backgroundColor: "rgba(56, 189, 248, 0.16)",
    borderColor: "rgba(56, 189, 248, 0.4)",
    borderWidth: 1,
    borderRadius: 10,
    paddingVertical: 12,
    alignItems: "center",
  },
  webBtnText: { color: "#7dd3fc", fontSize: 12, fontWeight: "800" },
});
