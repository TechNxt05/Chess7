"use client";

import { useEffect, useMemo, useRef, useState } from "react";
import { Chess } from "chess.js";
import { detectChessOpening, toStandardCastlingUci, type Chess7MoveRecord } from "@chess7/chess-engine";
import type { Chess7Bot } from "./bots";

export type AnalysisEngineMode = "STOCKFISH" | "LICHESS";
export type AccuracyMode = "STANDARD" | "WEIGHTED";

export type MoveClassification =
  | "BRILLIANT"
  | "GREAT"
  | "BEST"
  | "EXCELLENT"
  | "GOOD"
  | "BOOK"
  | "INACCURACY"
  | "MISTAKE"
  | "BLUNDER"
  | "MISSED_WIN";

export interface PositionEval {
  fen: string;
  cp: number;
  mate: number | null;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  /** The engine's expected continuation, starting with the best move. */
  pvUci?: string[];
  depth: number;
  winPctWhite: number;
  secondBestCp?: number | null;
  source?: "STOCKFISH" | "LICHESS";
}

export interface AnalyzedMove {
  ply: number;
  moveNumber: number;
  color: "w" | "b";
  san: string;
  classification: MoveClassification;
  evalBefore: PositionEval;
  evalAfter: PositionEval;
  winPctDrop: number;
  accuracy: number;
  bestMoveSan: string | null;
}

export interface GameAnalysisSummary {
  whiteAccuracy: number;
  blackAccuracy: number;
  countsWhite: Record<MoveClassification, number>;
  countsBlack: Record<MoveClassification, number>;
  analyzedMoves: Record<number, AnalyzedMove>;
  evalsByPly: Record<number, PositionEval>;
  isAnalyzing: boolean;
  progress: number;
}

export const CLASSIFICATION_META: Record<
  MoveClassification,
  { symbol: string; label: string; badgeClass: string; boardBadgeClass: string }
> = {
  BRILLIANT: { symbol: "!!", label: "Brilliant", badgeClass: "bg-cyan-500 text-white", boardBadgeClass: "bg-[#1baaa7] text-white" },
  GREAT: { symbol: "!", label: "Great Move", badgeClass: "bg-blue-600 text-white", boardBadgeClass: "bg-[#5b8bb4] text-white" },
  BEST: { symbol: "★", label: "Best Move", badgeClass: "bg-emerald-600 text-white", boardBadgeClass: "bg-[#81b64c] text-white" },
  EXCELLENT: { symbol: "✓", label: "Excellent", badgeClass: "bg-emerald-500/20 text-emerald-300", boardBadgeClass: "bg-[#81b64c] text-white" },
  GOOD: { symbol: "○", label: "Good", badgeClass: "bg-teal-500/20 text-teal-300", boardBadgeClass: "bg-[#96af8b] text-white" },
  BOOK: { symbol: "📖", label: "Book", badgeClass: "bg-amber-500/20 text-amber-300", boardBadgeClass: "bg-[#a88865] text-white" },
  INACCURACY: { symbol: "?!", label: "Inaccuracy", badgeClass: "bg-amber-400 text-slate-950", boardBadgeClass: "bg-[#f0c15c] text-slate-950" },
  MISTAKE: { symbol: "?", label: "Mistake", badgeClass: "bg-orange-500 text-white", boardBadgeClass: "bg-[#e6912c] text-white" },
  BLUNDER: { symbol: "??", label: "Blunder", badgeClass: "bg-red-600 text-white", boardBadgeClass: "bg-[#ca3431] text-white" },
  MISSED_WIN: { symbol: "×", label: "Missed Win", badgeClass: "bg-rose-600 text-white", boardBadgeClass: "bg-[#db504a] text-white" },
};

function emptyCounts(): Record<MoveClassification, number> {
  return {
    BRILLIANT: 0, GREAT: 0, BEST: 0, EXCELLENT: 0, GOOD: 0,
    BOOK: 0, INACCURACY: 0, MISTAKE: 0, BLUNDER: 0, MISSED_WIN: 0,
  };
}

export function cpToWinPct(cp: number, mate: number | null): number {
  if (mate !== null) return mate > 0 ? 100 : 0;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1);
}

export function formatEvalLabel(ev?: PositionEval | null): string {
  if (!ev) return "0.0";
  if (ev.mate !== null) {
    if (ev.mate === 0) return ev.cp >= 0 ? "1-0" : "0-1";
    return ev.mate > 0 ? `M${ev.mate}` : `-M${Math.abs(ev.mate)}`;
  }
  const pawns = ev.cp / 100;
  return `${pawns > 0 ? "+" : ""}${pawns.toFixed(1)}`;
}

function getTerminalPositionEval(fen: string): PositionEval | null {
  try {
    const c = new Chess(fen);
    if (c.isCheckmate()) {
      // Side to move is checkmated, so the opposite side won
      const whiteWon = c.turn() === "b";
      return {
        fen,
        cp: whiteWon ? 10000 : -10000,
        mate: 0,
        bestMoveUci: null,
        bestMoveSan: null,
        depth: 0,
        winPctWhite: whiteWon ? 100 : 0,
        source: "STOCKFISH",
      };
    }
    if (c.isDraw()) {
      return {
        fen,
        cp: 0,
        mate: null,
        bestMoveUci: null,
        bestMoveSan: null,
        depth: 0,
        winPctWhite: 50,
        source: "STOCKFISH",
      };
    }
  } catch {
    // ignore non-standard FENs
  }
  return null;
}

function uciToSan(fen: string, uci: string | null): string | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const res = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
    });
    return res?.san ?? null;
  } catch {
    return null;
  }
}

function pieceMaterialValue(fen: string, color: "w" | "b"): number {
  const boardPart = fen.split(" ")[0] ?? "";
  const vals: Record<string, number> = { p: 1, n: 3, b: 3, r: 5, q: 9 };
  let total = 0;
  for (const ch of boardPart) {
    const isW = ch >= "A" && ch <= "Z";
    const lower = ch.toLowerCase();
    if (lower in vals && ((color === "w" && isW) || (color === "b" && !isW))) {
      total += vals[lower];
    }
  }
  return total;
}

export function classifyMove(
  move: Chess7MoveRecord,
  evalBefore: PositionEval,
  evalAfter: PositionEval,
  openingDetected: boolean
): AnalyzedMove {
  const winBefore = move.color === "w" ? evalBefore.winPctWhite : 100 - evalBefore.winPctWhite;
  const winAfter = move.color === "w" ? evalAfter.winPctWhite : 100 - evalAfter.winPctWhite;
  const winDrop = Math.max(0, winBefore - winAfter);
  const rawAccuracy = Math.max(0, Math.min(100, 103.1668 * Math.exp(-0.04354 * winDrop) - 3.1669));
  const isBest = evalBefore.bestMoveUci === move.uci;
  const lostMat = pieceMaterialValue(evalAfter.fen, move.color) < pieceMaterialValue(evalBefore.fen, move.color);
  const hasSecondBest =
    typeof evalBefore.secondBestCp === "number" && Number.isFinite(evalBefore.secondBestCp);
  const onlyMoveGapCp = hasSecondBest ? Math.abs(evalBefore.cp - (evalBefore.secondBestCp ?? 0)) : null;

  let classification: MoveClassification;
  if (move.isCheckmate || move.san.endsWith("#")) classification = "BEST";
  else if (move.ply <= 10 && openingDetected && winDrop <= 3.5) classification = "BOOK";
  else if (winBefore >= 82 && winAfter <= 60) classification = "MISSED_WIN";
  else if (
    move.ply > 4 &&
    (isBest || winDrop <= 1.5) &&
    lostMat &&
    winAfter >= 45 &&
    (onlyMoveGapCp === null || onlyMoveGapCp >= 80)
  )
    classification = "BRILLIANT";
  else if (onlyMoveGapCp !== null && isBest && onlyMoveGapCp >= 90 && winAfter >= 40)
    classification = "GREAT";
  else if (isBest || winDrop <= 0.5) classification = "BEST";
  else if (onlyMoveGapCp === null && winDrop <= 2.0 && Math.abs(evalBefore.cp) >= 120)
    classification = "GREAT";
  else if (winDrop <= 4.0) classification = "EXCELLENT";
  else if (winDrop <= 7.0) classification = "GOOD";
  else if (winDrop <= 13.0) classification = "INACCURACY";
  else if (winDrop <= 23.0) classification = "MISTAKE";
  else classification = "BLUNDER";

  const accuracy =
    classification === "BOOK" || classification === "BEST" || classification === "BRILLIANT"
      ? 100
      : rawAccuracy;

  return {
    ply: move.ply,
    moveNumber: move.moveNumber,
    color: move.color,
    san: move.san,
    classification,
    evalBefore,
    evalAfter,
    winPctDrop: winDrop,
    accuracy,
    bestMoveSan: evalBefore.bestMoveSan,
  };
}

async function fetchLichessCloudEval(fen: string): Promise<PositionEval | null> {
  try {
    const res = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`, {
      signal: AbortSignal.timeout(4000),
    });
    if (!res.ok) return null;
    const data = (await res.json()) as {
      depth?: number;
      pvs?: Array<{ cp?: number; mate?: number; moves?: string }>;
    };
    const pv = data.pvs?.[0];
    if (!pv) return null;
    const mate = typeof pv.mate === "number" ? pv.mate : null;
    const cp = typeof pv.cp === "number" ? pv.cp : mate !== null ? (mate > 0 ? 1500 : -1500) : 0;
    const firstMove = pv.moves?.split(" ")[0];
    // Lichess writes castling as "king takes rook" (e1h1).
    const bestMoveUci = firstMove ? toStandardCastlingUci(fen, firstMove) : null;
    return {
      fen,
      cp,
      mate,
      bestMoveUci,
      bestMoveSan: uciToSan(fen, bestMoveUci),
      pvUci: pv.moves?.split(" "),
      depth: data.depth ?? 40,
      winPctWhite: cpToWinPct(cp, mate),
      source: "LICHESS",
    };
  } catch {
    return null;
  }
}

export interface ExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}

export async function fetchOpeningExplorer(fen: string): Promise<{
  opening?: { eco: string; name: string } | null;
  moves: ExplorerMove[];
} | null> {
  try {
    const res = await fetch(`https://explorer.lichess.ovh/masters?fen=${encodeURIComponent(fen)}`);
    if (!res.ok) return null;
    return (await res.json()) as { opening?: { eco: string; name: string } | null; moves: ExplorerMove[] };
  } catch {
    return null;
  }
}

export interface TablebaseResult {
  category: string; // win, loss, draw, cursed-win, blessed-loss
  dtm?: number | null;
  dtz?: number | null;
  moves: Array<{ uci: string; san: string; category: string; dtz?: number | null }>;
}

export async function fetchSyzygyTablebase(fen: string): Promise<TablebaseResult | null> {
  try {
    const pieces = (fen.split(" ")[0] ?? "").replace(/[^pnbrqkPNBRQK]/g, "").length;
    if (pieces > 7) return null;
    const res = await fetch(`https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`);
    if (!res.ok) return null;
    return (await res.json()) as TablebaseResult;
  } catch {
    return null;
  }
}

export async function getStockfishBotMove(
  fen: string,
  skillLevel = 10,
  movetimeMs = 350
): Promise<{ from: string; to: string; promotion?: "q" | "r" | "b" | "n" } | null> {
  if (typeof window === "undefined") return null;
  return new Promise((resolve) => {
    const w = new Worker("/stockfish/stockfish-19-lite-single.js");
    let gotUci = false;
    const onMsg = (e: MessageEvent<string>) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      if (!gotUci && line.includes("uciok")) {
        gotUci = true;
        w.postMessage(`setoption name Skill Level value ${Math.max(0, Math.min(20, skillLevel))}`);
        w.postMessage("isready");
      } else if (gotUci && line.includes("readyok")) {
        w.postMessage(`position fen ${fen}`);
        w.postMessage(`go movetime ${movetimeMs}`);
      } else if (line.startsWith("bestmove ")) {
        w.removeEventListener("message", onMsg);
        w.terminate();
        const uci = line.split(" ")[1];
        if (!uci || uci === "(none)" || uci.length < 4) {
          resolve(null);
          return;
        }
        resolve({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
        });
      }
    };
    w.addEventListener("message", onMsg);
    w.postMessage("uci");
  });
}

function parseUciObj(uci: string): { from: string; to: string; promotion?: "q" | "r" | "b" | "n" } | null {
  if (!uci || uci === "(none)" || uci.length < 4) return null;
  return {
    from: uci.slice(0, 2),
    to: uci.slice(2, 4),
    promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
  };
}

function isLegalUci(fen: string, uci: string): boolean {
  const parsed = parseUciObj(uci);
  if (!parsed) return false;
  try {
    const c = new Chess(fen);
    return Boolean(c.move({ from: parsed.from, to: parsed.to, promotion: parsed.promotion }));
  } catch {
    return false;
  }
}

export async function getPersonalityBotMove(
  fen: string,
  bot: Chess7Bot,
  moveHistoryUci: string[],
  forcedOpeningMoves?: string[]
): Promise<{ from: string; to: string; promotion?: "q" | "r" | "b" | "n"; fromBook?: boolean } | null> {
  if (typeof window === "undefined") return null;

  const ply = moveHistoryUci.length;
  // 1. Practice Mode forced opening line
  if (forcedOpeningMoves && ply < forcedOpeningMoves.length) {
    const matchesPrefix = forcedOpeningMoves
      .slice(0, ply)
      .every((m, idx) => moveHistoryUci[idx] === m);
    const candidate = forcedOpeningMoves[ply];
    if (matchesPrefix && candidate && isLegalUci(fen, candidate)) {
      const parsed = parseUciObj(candidate);
      if (parsed) return { ...parsed, fromBook: true };
    }
  }

  // 2. Bot's own personality opening book
  if (bot.openingBook.length > 0) {
    const matchingLines = bot.openingBook.filter(
      (line) =>
        ply < line.length &&
        line.slice(0, ply).every((m, idx) => moveHistoryUci[idx] === m) &&
        isLegalUci(fen, line[ply])
    );
    if (matchingLines.length > 0) {
      const chosen = matchingLines[Math.floor(Math.random() * matchingLines.length)][ply];
      const parsed = parseUciObj(chosen);
      if (parsed) return { ...parsed, fromBook: true };
    }
  }

  // 3. Stockfish 19 WASM with UCI_LimitStrength / Skill Level / MultiPV style
  const useMultiPv = bot.elo < 1320 || bot.style === "AGGRESSIVE" || bot.style === "GAMBIT";
  return new Promise((resolve) => {
    const w = new Worker("/stockfish/stockfish-19-lite-single.js");
    let gotUci = false;
    const pvMoves = new Map<number, string>();
    // Never leave a game hanging on an engine that fails to load or answer.
    const giveUp = () => {
      clearTimeout(timer);
      w.terminate();
      resolve(null);
    };
    const timer = setTimeout(giveUp, 20_000);
    w.onerror = giveUp;

    const onMsg = (e: MessageEvent<string>) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      if (!gotUci && line.includes("uciok")) {
        gotUci = true;
        if (bot.elo >= 1320 && bot.elo < 3100) {
          w.postMessage(`setoption name Skill Level value ${Math.max(0, Math.min(20, bot.skill))}`);
          w.postMessage("setoption name UCI_LimitStrength value true");
          w.postMessage(`setoption name UCI_Elo value ${bot.elo}`);
        } else {
          w.postMessage(`setoption name Skill Level value ${Math.max(0, Math.min(20, bot.skill))}`);
        }
        if (useMultiPv) {
          w.postMessage("setoption name MultiPV value 4");
        }
        w.postMessage("isready");
      } else if (gotUci && line.includes("readyok")) {
        const effectiveThinkMs = bot.elo >= 1400 ? Math.max(bot.thinkMs, 520) : bot.thinkMs;
        w.postMessage(`position fen ${fen}`);
        w.postMessage(`go movetime ${effectiveThinkMs}`);
      } else if (line.startsWith("info ") && line.includes(" pv ")) {
        const pvIdxMatch = line.match(/multipv (\d+)/);
        const pvMatch = line.match(/ pv ([a-h][1-8][a-h][1-8][qrbn]?)/);
        if (pvMatch) {
          const idx = pvIdxMatch ? Number(pvIdxMatch[1]) : 1;
          pvMoves.set(idx, pvMatch[1]);
        }
      } else if (line.startsWith("bestmove ")) {
        clearTimeout(timer);
        w.removeEventListener("message", onMsg);
        w.terminate();
        const bestUci = line.split(" ")[1];
        let chosenUci = bestUci;

        if (useMultiPv && pvMoves.size > 1) {
          const candidates = Array.from(pvMoves.entries())
            .sort((a, b) => a[0] - b[0])
            .map((x) => x[1]);
          if (bot.elo < 600) {
            chosenUci = candidates[Math.floor(Math.random() * candidates.length)] ?? bestUci;
          } else if (bot.elo < 1200 && Math.random() < 0.35) {
            chosenUci = candidates[Math.min(candidates.length - 1, 1 + Math.floor(Math.random() * 2))] ?? bestUci;
          } else if (bot.style === "AGGRESSIVE" || bot.style === "GAMBIT") {
            // Prefer checks or captures among top 3 lines
            const sharp = candidates.slice(0, 3).find((uci) => {
              const parsed = parseUciObj(uci);
              if (!parsed) return false;
              try {
                const c = new Chess(fen);
                const mv = c.move({ from: parsed.from, to: parsed.to, promotion: parsed.promotion });
                return Boolean(mv && (mv.captured || c.inCheck()));
              } catch {
                return false;
              }
            });
            if (sharp) chosenUci = sharp;
          }
        }

        resolve(parseUciObj(chosenUci));
      }
    };
    w.addEventListener("message", onMsg);
    w.postMessage("uci");
  });
}

export async function getSinglePositionAssist(fen: string, depth = 13): Promise<PositionEval | null> {
  if (typeof window === "undefined") return null;
  const terminal = getTerminalPositionEval(fen);
  if (terminal) return terminal;
  return new Promise((resolve) => {
    const w = new Worker("/stockfish/stockfish-19-lite-single.js");
    let gotUci = false;
    let latestCp = 0;
    let latestMate: number | null = null;
    let latestDepth = 0;
    const turn = fen.split(" ")[1] === "b" ? "b" : "w";

    const onMsg = (e: MessageEvent<string>) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      if (!gotUci && line.includes("uciok")) {
        gotUci = true;
        w.postMessage("isready");
      } else if (gotUci && line.includes("readyok")) {
        w.postMessage(`position fen ${fen}`);
        w.postMessage(`go depth ${depth}`);
      } else if (line.startsWith("info ") && line.includes(" score ")) {
        const dM = line.match(/depth (\d+)/);
        if (dM) latestDepth = Number(dM[1]);
        const mM = line.match(/score mate (-?\d+)/);
        const cM = line.match(/score cp (-?\d+)/);
        if (mM) {
          latestMate = turn === "b" ? -Number(mM[1]) : Number(mM[1]);
          latestCp = latestMate > 0 ? 10000 : -10000;
        } else if (cM) {
          latestMate = null;
          latestCp = turn === "b" ? -Number(cM[1]) : Number(cM[1]);
        }
      } else if (line.startsWith("bestmove ")) {
        w.removeEventListener("message", onMsg);
        w.terminate();
        const uci = line.split(" ")[1];
        const cleanUci = uci && uci !== "(none)" ? uci : null;
        resolve({
          fen,
          cp: latestCp,
          mate: latestMate,
          bestMoveUci: cleanUci,
          bestMoveSan: uciToSan(fen, cleanUci),
          depth: latestDepth,
          winPctWhite: cpToWinPct(latestCp, latestMate),
          source: "STOCKFISH",
        });
      }
    };
    w.addEventListener("message", onMsg);
    w.postMessage("uci");
  });
}

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

/** Stockfish and the Lichess cloud only understand normal chess rules. */
export function canAnalyzeVariant(variant: string | undefined): boolean {
  return !variant || variant === "standard" || variant === "chess960";
}

export function useChessAnalysis(
  moves: Chess7MoveRecord[],
  depth = 12,
  engineMode: AnalysisEngineMode = "STOCKFISH",
  enabled = true,
  options?: {
    multiPv2?: boolean;
    accuracyMode?: AccuracyMode;
    initialFen?: string;
    /** Ply of the starting position; above 0 when it comes from a FEN later in a game. */
    initialPly?: number;
  }
): GameAnalysisSummary {
  const multiPv2 = Boolean(options?.multiPv2);
  const accuracyMode: AccuracyMode = options?.accuracyMode ?? "STANDARD";
  const startFen = options?.initialFen || START_FEN;
  const startPly = options?.initialPly ?? 0;
  /** The search in progress. The engine handles one at a time, so the next one waits for it. */
  const searchRef = useRef<Promise<unknown>>(Promise.resolve());
  const cacheRef = useRef<Map<string, PositionEval>>(new Map());
  const workerRef = useRef<Worker | null>(null);
  const readyRef = useRef<Promise<Worker> | null>(null);
  const [evalVersion, setEvalVersion] = useState(0);
  const [isAnalyzing, setIsAnalyzing] = useState(false);

  const fensToAnalyze = useMemo(() => {
    const list: string[] = [startFen];
    for (const m of moves) list.push(m.fenAfter);
    return list;
  }, [moves, startFen]);

  useEffect(() => {
    if (typeof window === "undefined" || !enabled) return;
    const keyFn = (f: string) => `${engineMode}:${depth}:${multiPv2 ? 2 : 1}:${f}`;
    const missing = fensToAnalyze.filter((f) => !cacheRef.current.has(keyFn(f)));
    if (missing.length === 0) {
      setIsAnalyzing(false);
      return;
    }
    let cancelled = false;
    setIsAnalyzing(true);

    const ensureWorker = (): Promise<Worker> => {
      if (readyRef.current) return readyRef.current;
      const p = new Promise<Worker>((resolve, reject) => {
        const w = new Worker("/stockfish/stockfish-19-lite-single.js");
        workerRef.current = w;
        w.onerror = () => {
          w.terminate();
          if (workerRef.current === w) workerRef.current = null;
          readyRef.current = null;
          reject(new Error("The analysis engine could not start"));
        };
        let uciOk = false;
        const onInit = (e: MessageEvent<string>) => {
          const line = typeof e.data === "string" ? e.data : String(e.data);
          if (!uciOk && line.includes("uciok")) {
            uciOk = true;
            w.postMessage("isready");
          } else if (uciOk && line.includes("readyok")) {
            w.removeEventListener("message", onInit);
            resolve(w);
          }
        };
        w.addEventListener("message", onInit);
        w.postMessage("uci");
      });
      readyRef.current = p;
      return p;
    };

    const evalSf = (worker: Worker, fen: string): Promise<PositionEval> => {
      const terminal = getTerminalPositionEval(fen);
      if (terminal) return Promise.resolve(terminal);
      return new Promise((resolve, reject) => {
        // Stockfish crashes on impossible positions, such as one with nine pawns.
        worker.addEventListener("error", () => reject(new Error("The analysis engine stopped")), { once: true });
        const turn = fen.split(" ")[1] === "b" ? "b" : "w";
        let latestCp = 0;
        let latestMate: number | null = null;
        let latestDepth = 0;
        let latestPv: string[] = [];
        let secondBestCp: number | null = null;
        const onMsg = (e: MessageEvent<string>) => {
          const line = typeof e.data === "string" ? e.data : String(e.data);
          if (line.startsWith("info ") && line.includes(" score ")) {
            if (line.includes("upperbound") || line.includes("lowerbound")) return;
            const pvM = /\bmultipv (\d+)/.exec(line);
            const pvIdx = pvM ? Number(pvM[1]) : 1;
            const dM = /\bdepth (\d+)/.exec(line);
            const dV = dM ? Number(dM[1]) : 0;
            const mM = /\bscore mate (-?\d+)/.exec(line);
            const cM = /\bscore cp (-?\d+)/.exec(line);
            let parsedMate: number | null = null;
            let parsedCp = 0;
            if (mM) {
              const rm = Number(mM[1]);
              parsedMate = turn === "b" ? -rm : rm;
              parsedCp = parsedMate > 0 ? 1500 : -1500;
            } else if (cM) {
              parsedCp = turn === "b" ? -Number(cM[1]) : Number(cM[1]);
            }
            if (pvIdx === 2) {
              if (dV >= latestDepth - 1) secondBestCp = parsedCp;
              return;
            }
            if (dV < latestDepth) return;
            latestDepth = dV;
            latestPv = line.split(" pv ")[1]?.trim().split(/\s+/) ?? latestPv;
            latestMate = parsedMate;
            latestCp = parsedCp;
          } else if (line.startsWith("bestmove ")) {
            worker.removeEventListener("message", onMsg);
            const uci = line.split(" ")[1];
            const cleanUci = uci && uci !== "(none)" ? uci : null;
            resolve({
              fen,
              cp: latestCp,
              mate: latestMate,
              bestMoveUci: cleanUci,
              bestMoveSan: uciToSan(fen, cleanUci),
              pvUci: latestPv[0] === cleanUci ? latestPv : cleanUci ? [cleanUci] : [],
              depth: latestDepth,
              winPctWhite: cpToWinPct(latestCp, latestMate),
              secondBestCp: multiPv2 ? secondBestCp : null,
              source: "STOCKFISH",
            });
          }
        };
        worker.addEventListener("message", onMsg);
        worker.postMessage(`setoption name MultiPV value ${multiPv2 ? 2 : 1}`);
        worker.postMessage(`position fen ${fen}`);
        worker.postMessage(`go depth ${depth}`);
      });
    };

    const run = async () => {
      for (const fen of missing) {
        if (cancelled) break;
        const key = keyFn(fen);
        if (cacheRef.current.has(key)) continue;
        let res: PositionEval | null = engineMode === "LICHESS" ? await fetchLichessCloudEval(fen) : null;
        if (!res && !cancelled) {
          const w = await ensureWorker();
          // Wait for a cancelled search to finish, or its answer would be taken for this position's.
          await searchRef.current;
          if (cancelled) break;
          const search = evalSf(w, fen);
          searchRef.current = search.catch(() => undefined);
          res = await search;
        }
        if (cancelled || !res) break;
        cacheRef.current.set(key, res);
        setEvalVersion((v) => v + 1);
      }
      if (!cancelled) setIsAnalyzing(false);
    };
    run().catch(() => {
      if (!cancelled) setIsAnalyzing(false);
    });
    return () => {
      cancelled = true;
      workerRef.current?.postMessage("stop");
    };
  }, [fensToAnalyze, depth, engineMode, enabled, multiPv2]);

  useEffect(() => {
    return () => {
      workerRef.current?.terminate();
      workerRef.current = null;
      readyRef.current = null;
      searchRef.current = Promise.resolve();
    };
  }, []);

  return useMemo(() => {
    void evalVersion;
    const keyFn = (f: string) => `${engineMode}:${depth}:${multiPv2 ? 2 : 1}:${f}`;
    const evalsByPly: Record<number, PositionEval> = {};
    const sEv = cacheRef.current.get(keyFn(startFen));
    if (sEv) evalsByPly[startPly] = sEv;

    const analyzedMoves: Record<number, AnalyzedMove> = {};
    const countsWhite = emptyCounts();
    const countsBlack = emptyCounts();
    const accW: Array<{ acc: number; weight: number }> = [];
    const accB: Array<{ acc: number; weight: number }> = [];
    const hasOpening = Boolean(detectChessOpening(moves));

    for (let i = 0; i < moves.length; i++) {
      const m = moves[i];
      const fenBefore = i === 0 ? startFen : moves[i - 1].fenAfter;
      const evB = cacheRef.current.get(keyFn(fenBefore));
      const evA = cacheRef.current.get(keyFn(m.fenAfter));
      if (evA) evalsByPly[m.ply] = evA;
      if (evB && evA) {
        const am = classifyMove(m, evB, evA, hasOpening);
        analyzedMoves[m.ply] = am;
        const weight =
          accuracyMode === "WEIGHTED"
            ? 1 + Math.min(1.5, Math.abs(evB.cp - evA.cp) / 150 + (am.winPctDrop > 5 ? 0.5 : 0))
            : 1;
        if (m.color === "w") {
          countsWhite[am.classification] += 1;
          accW.push({ acc: am.accuracy, weight });
        } else {
          countsBlack[am.classification] += 1;
          accB.push({ acc: am.accuracy, weight });
        }
      }
    }

    const avg = (a: Array<{ acc: number; weight: number }>) => {
      if (a.length === 0) return 0;
      const wSum = a.reduce((s, v) => s + v.weight, 0);
      const total = a.reduce((s, v) => s + v.acc * v.weight, 0);
      return Math.round((total / Math.max(1, wSum)) * 10) / 10;
    };
    const doneCount = fensToAnalyze.filter((f) => cacheRef.current.has(keyFn(f))).length;
    return {
      whiteAccuracy: avg(accW),
      blackAccuracy: avg(accB),
      countsWhite,
      countsBlack,
      analyzedMoves,
      evalsByPly,
      isAnalyzing,
      progress: fensToAnalyze.length === 0 ? 100 : Math.round((doneCount / fensToAnalyze.length) * 100),
    };
  }, [moves, fensToAnalyze, isAnalyzing, evalVersion, engineMode, depth, multiPv2, accuracyMode, startFen, startPly]);
}
