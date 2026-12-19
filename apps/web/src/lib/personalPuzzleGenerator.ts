import { Chess } from "chess.js";
import type { LabCandidateMove, LabModelAnalysisResult } from "@chess7/shared-types";
import type { DnaGameInput } from "./chessDna";
import { runBrowserStockfishLab } from "./labClientAnalysis";

export interface CandidateTacticPosition {
  sourceGameId: string;
  sourceLabel: string;
  ply: number;
  fenBefore: string;
  playedSan: string;
  playedUci: string;
  userColor: "w" | "b";
}

export interface GeneratedPersonalPuzzle {
  sourceGameId: string;
  sourceLabel: string;
  ply: number;
  title: string;
  theme: string;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "MASTER";
  rating: number;
  fen: string;
  playedSan: string;
  solutionUci: string[];
  solutionSan: string[];
  evalGapCp: number;
  explanation: string;
}

export type StockfishAnalyzerFn = (fen: string) => Promise<LabModelAnalysisResult>;

function scoreCandidateForSideToMove(c: LabCandidateMove | undefined): number {
  if (!c) return -99999;
  if (typeof c.mate === "number" && c.mate !== 0) {
    const sign = c.mate > 0 ? 1 : -1;
    return sign * (10000 - Math.min(20, Math.abs(c.mate)) * 80);
  }
  return typeof c.cp === "number" ? c.cp : 0;
}

function validateAndTrimSolutionLine(
  fen: string,
  rawPvUci: string[]
): { solutionUci: string[]; solutionSan: string[] } {
  const chess = new Chess(fen);
  const uciOut: string[] = [];
  const sanOut: string[] = [];

  for (const uci of rawPvUci.slice(0, 6)) {
    if (!uci || uci.length < 4) break;
    try {
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
      });
      if (!m) break;
      uciOut.push(`${m.from}${m.to}${m.promotion ?? ""}`);
      sanOut.push(m.san);
      if (chess.isCheckmate()) break;
    } catch {
      break;
    }
  }

  // Interactive puzzles should end on the solver's move (odd number of plies), unless checkmate
  if (uciOut.length > 1 && uciOut.length % 2 === 0 && !chess.isCheckmate()) {
    uciOut.pop();
    sanOut.pop();
  }

  return { solutionUci: uciOut, solutionSan: sanOut };
}

function inferThemeAndDifficulty(
  pv1: LabCandidateMove,
  solutionSan: string[],
  evalGapCp: number
): {
  theme: string;
  title: string;
  difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "MASTER";
  rating: number;
} {
  let theme = "tactic";
  let title = "Missed Tactical Shot";

  if (pv1.mate === 1 || (solutionSan.length === 1 && solutionSan[0]?.endsWith("#"))) {
    theme = "mateIn1";
    title = "Missed Mate in 1";
  } else if (pv1.mate === 2) {
    theme = "mateIn2";
    title = "Missed Mate in 2";
  } else if (pv1.mate != null && pv1.mate >= 3) {
    theme = "mateIn3";
    title = `Missed Mate in ${pv1.mate}`;
  } else if (solutionSan.some((s) => s.includes("+")) && solutionSan.some((s) => s.includes("x"))) {
    theme = "fork";
    title = "Missed Checking Tactic";
  } else if (solutionSan.some((s) => s.includes("x"))) {
    theme = "crushing";
    title = "Missed Winning Capture";
  } else {
    theme = "advantage";
    title = "Missed Winning Continuation";
  }

  const plies = solutionSan.length;
  let rating = 1150 + plies * 180 + (evalGapCp < 260 ? 150 : 0);
  if (theme === "mateIn1") rating = 950;
  rating = Math.max(850, Math.min(2250, Math.round(rating / 10) * 10));

  const difficulty: "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "MASTER" =
    rating < 1200
      ? "BEGINNER"
      : rating < 1550
        ? "INTERMEDIATE"
        : rating < 1900
          ? "ADVANCED"
          : "MASTER";

  return { theme, title, difficulty, rating };
}

export function extractCandidatePositions(
  games: DnaGameInput[],
  maxCandidates = 20
): CandidateTacticPosition[] {
  const candidates: CandidateTacticPosition[] = [];

  for (const game of games) {
    if (candidates.length >= maxCandidates) break;

    const chess = new Chess();
    let historyMoves: Array<{
      ply: number;
      color: "w" | "b";
      san: string;
      uci: string;
    }> = [];

    if (game.pgn && game.pgn.trim()) {
      try {
        const loader = new Chess();
        loader.loadPgn(game.pgn);
        historyMoves = loader.history({ verbose: true }).map((m, idx) => ({
          ply: idx + 1,
          color: m.color,
          san: m.san,
          uci: `${m.from}${m.to}${m.promotion ?? ""}`,
        }));
      } catch {
        historyMoves = [];
      }
    } else if (game.moves && game.moves.length > 0) {
      historyMoves = game.moves;
    }

    if (historyMoves.length < 8) continue;

    const label = `${game.whiteName ?? "White"} vs ${game.blackName ?? "Black"}`;

    for (const m of historyMoves) {
      const fenBefore = chess.fen();
      try {
        const applied = chess.move({
          from: m.uci.slice(0, 2),
          to: m.uci.slice(2, 4),
          promotion: m.uci.length > 4 ? (m.uci[4] as "q" | "r" | "b" | "n") : undefined,
        });
        if (!applied) break;
      } catch {
        break;
      }

      // Skip opening first 3 moves; sample user turns in tactical/middlegame/endgame phases
      if (m.color === game.userColor && m.ply >= 7) {
        candidates.push({
          sourceGameId: game.id,
          sourceLabel: label,
          ply: m.ply,
          fenBefore,
          playedSan: m.san,
          playedUci: m.uci,
          userColor: game.userColor,
        });
      }
    }
  }

  // Spread evenly if there are more candidate plies than maxCandidates
  if (candidates.length <= maxCandidates) return candidates;
  const step = candidates.length / maxCandidates;
  const sampled: CandidateTacticPosition[] = [];
  for (let i = 0; i < maxCandidates; i++) {
    const item = candidates[Math.floor(i * step)];
    if (item) sampled.push(item);
  }
  return sampled;
}

export async function verifyCandidateWithStockfish(
  candidate: CandidateTacticPosition,
  analyzerFn?: StockfishAnalyzerFn
): Promise<
  | { accepted: true; puzzle: GeneratedPersonalPuzzle }
  | { accepted: false; reason: string }
> {
  let legalCount = 0;
  try {
    const c = new Chess(candidate.fenBefore);
    legalCount = c.moves().length;
  } catch {
    return { accepted: false, reason: "Invalid FEN" };
  }

  if (legalCount <= 1) {
    return { accepted: false, reason: "Only 1 legal move (trivial)" };
  }

  const analyze =
    analyzerFn ??
    ((fen: string) =>
      runBrowserStockfishLab({ fen, movetimeMs: 650, multiPv: 3 }));

  const res = await analyze(candidate.fenBefore);
  if (res.status !== "OK" || res.candidates.length === 0) {
    return { accepted: false, reason: res.error || "Engine unavailable" };
  }

  const pv1 = res.candidates[0]!;
  const pv2 = res.candidates[1];

  if (pv1.uci === candidate.playedUci) {
    return { accepted: false, reason: "User already played the best move" };
  }

  const pv1Score = scoreCandidateForSideToMove(pv1);
  const pv2Score = scoreCandidateForSideToMove(pv2);

  // Must be a clear winning/tactical shot, not a tiny positional nudge
  const isClearWin = (pv1.mate != null && pv1.mate > 0) || pv1Score >= 170;
  if (!isClearWin) {
    return { accepted: false, reason: "Best move is not clearly winning" };
  }

  // Reject ambiguous positions where a 2nd move is nearly as good
  const evalGapCp = pv2 ? pv1Score - pv2Score : 500;
  if (evalGapCp < 140) {
    return {
      accepted: false,
      reason: `Ambiguous position (PV1 vs PV2 gap only ${evalGapCp} cp)`,
    };
  }

  const rawPv = pv1.pvUci && pv1.pvUci.length > 0 ? pv1.pvUci : [pv1.uci];
  const { solutionUci, solutionSan } = validateAndTrimSolutionLine(
    candidate.fenBefore,
    rawPv
  );

  if (solutionUci.length === 0) {
    return { accepted: false, reason: "Invalid or illegal solution PV" };
  }

  const { theme, title, difficulty, rating } = inferThemeAndDifficulty(
    pv1,
    solutionSan,
    evalGapCp
  );

  const moveNum = Math.ceil(candidate.ply / 2);
  const altNote = pv2?.san
    ? ` (+${(Math.min(evalGapCp, 2000) / 100).toFixed(1)} over ${pv2.san})`
    : "";
  const explanation = `From ${candidate.sourceLabel} (move ${moveNum}): you played ${candidate.playedSan}. Stockfish verifies ${solutionSan.join(" ")}${altNote}.`;

  return {
    accepted: true,
    puzzle: {
      sourceGameId: candidate.sourceGameId,
      sourceLabel: candidate.sourceLabel,
      ply: candidate.ply,
      title,
      theme,
      difficulty,
      rating,
      fen: candidate.fenBefore,
      playedSan: candidate.playedSan,
      solutionUci,
      solutionSan,
      evalGapCp,
      explanation,
    },
  };
}

export async function generatePersonalPuzzles(
  games: DnaGameInput[],
  opts?: {
    maxCandidates?: number;
    analyzerFn?: StockfishAnalyzerFn;
    onProgress?: (p: {
      checked: number;
      total: number;
      accepted: number;
      rejected: number;
    }) => void;
  }
): Promise<{
  puzzles: GeneratedPersonalPuzzle[];
  checked: number;
  rejected: number;
}> {
  const candidates = extractCandidatePositions(games, opts?.maxCandidates ?? 18);
  const puzzles: GeneratedPersonalPuzzle[] = [];
  const seenFens = new Set<string>();
  let rejected = 0;

  for (let i = 0; i < candidates.length; i++) {
    const cand = candidates[i]!;
    if (seenFens.has(cand.fenBefore)) continue;
    seenFens.add(cand.fenBefore);

    const outcome = await verifyCandidateWithStockfish(cand, opts?.analyzerFn);
    if (outcome.accepted) {
      puzzles.push(outcome.puzzle);
    } else {
      rejected++;
    }

    opts?.onProgress?.({
      checked: i + 1,
      total: candidates.length,
      accepted: puzzles.length,
      rejected,
    });
  }

  return { puzzles, checked: candidates.length, rejected };
}
