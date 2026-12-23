import { Chess } from "chessops/chess";
import { makeBoardFen, parseFen } from "chessops/fen";
import type { Move, NormalMove, Role, Square } from "chessops/types";
import { makeUci } from "chessops/util";
import { analyzeOnDevice } from "./engine";

export type MobileBotLevel = "BEGINNER" | "INTERMEDIATE" | "CLUB" | "MASTER" | "STOCKFISH";

interface BotProfile {
  label: string;
  elo: number;
  depth: number;
  randomness: number;
  /** Played by Stockfish when it is available; the built-in engine is the offline stand-in. */
  skill?: number;
}
export const MOBILE_BOT_PROFILES: Record<MobileBotLevel, BotProfile> = {
  BEGINNER: { label: "Pappu Pawn", elo: 600, depth: 1, randomness: 160 },
  INTERMEDIATE: { label: "Vikram Club", elo: 1000, depth: 2, randomness: 60 },
  CLUB: { label: "Captain Cool", elo: 1400, depth: 3, randomness: 15 },
  MASTER: { label: "Anand Tactician", elo: 2000, depth: 4, randomness: 0, skill: 8 },
  STOCKFISH: { label: "Stockfish 19", elo: 3200, depth: 4, randomness: 0, skill: 20 },
};

const VALUE: Record<Role, number> = { pawn: 100, knight: 320, bishop: 330, rook: 500, queen: 900, king: 0 };
const MATE = 100_000;
class OutOfTime extends Error {}

/** Material plus a small bonus for good squares, from the side to move. */
function evaluate(pos: Chess): number {
  const endgame = pos.board.queen.isEmpty() || pos.board.occupied.size() <= 12;
  let score = 0;
  for (const [sq, piece] of pos.board) {
    const file = sq & 7;
    const rank = piece.color === "white" ? sq >> 3 : 7 - (sq >> 3);
    const centre = 3 - Math.max(Math.abs(file - 3.5), Math.abs((sq >> 3) - 3.5)) + 0.5;
    let value = VALUE[piece.role];
    if (piece.role === "pawn") value += rank * (endgame ? 14 : 5) + (file >= 2 && file <= 5 ? rank * 3 : 0);
    else if (piece.role === "knight") value += centre * 12 - (rank === 0 ? 12 : 0);
    else if (piece.role === "bishop") value += centre * 6 - (rank === 0 ? 12 : 0);
    else if (piece.role === "rook") value += rank === 6 ? 18 : 0;
    else if (piece.role === "queen") value += centre * 2;
    else value += endgame ? centre * 12 : rank === 0 && (file <= 2 || file >= 6) ? 35 : -rank * 18;
    score += piece.color === pos.turn ? value : -value;
  }
  return score;
}

function movesOf(pos: Chess, capturesOnly: boolean): NormalMove[] {
  const scored: Array<{ move: NormalMove; order: number }> = [];
  const ctx = pos.ctx();
  for (const from of pos.board[pos.turn]) {
    const role = pos.board.getRole(from)!;
    for (const to of pos.dests(from, ctx)) {
      const victim = pos.board.get(to);
      const captures = victim && victim.color !== pos.turn;
      const promotes = role === "pawn" && (to >> 3 === 0 || to >> 3 === 7);
      if (capturesOnly && !captures && !promotes) continue;
      const order = (captures ? 10_000 + VALUE[victim.role] * 10 - VALUE[role] : 0) + (promotes ? 9000 : 0);
      if (!promotes) scored.push({ move: { from, to }, order });
      else {
        scored.push({ move: { from, to, promotion: "queen" }, order });
        if (!capturesOnly) scored.push({ move: { from, to, promotion: "knight" }, order: 0 });
      }
    }
  }
  return scored.sort((a, b) => b.order - a.order).map((s) => s.move);
}

function negamax(pos: Chess, depth: number, alpha: number, beta: number, ply: number, deadline: number): number {
  if (Date.now() > deadline) throw new OutOfTime();
  if (pos.isInsufficientMaterial() || pos.halfmoves >= 100) return 0;
  const quiet = depth <= 0;
  const inCheck = pos.isCheck();
  const moves = movesOf(pos, quiet && !inCheck);
  if (moves.length === 0) {
    if (inCheck) return ply - MATE;
    if (!quiet) return 0;
  }
  if (quiet) {
    const stand = evaluate(pos);
    if (ply > 10 || (!inCheck && stand >= beta)) return stand;
    if (!inCheck) alpha = Math.max(alpha, stand);
  }
  for (const move of moves) {
    const next = pos.clone();
    next.play(move);
    const score = -negamax(next, depth - 1, -beta, -alpha, ply + 1, deadline);
    if (score >= beta) return score;
    alpha = Math.max(alpha, score);
  }
  return alpha;
}

const positionKey = (fen: string) => fen.split(" ").slice(0, 2).join(" ");

/**
 * The built-in engine: needs no internet, and never thinks longer than `budgetMs`.
 * `history` holds the FENs already seen, so a winning bot does not repeat moves into a draw.
 */
export function pickOfflineBotMove(
  fen: string,
  level: MobileBotLevel = "CLUB",
  budgetMs = 900,
  history: string[] = []
): string | null {
  const setup = parseFen(fen);
  if (setup.isErr) return null;
  const parsed = Chess.fromSetup(setup.value);
  if (parsed.isErr) return null;
  const pos = parsed.value;
  const { depth, randomness } = MOBILE_BOT_PROFILES[level];
  const seen = new Set(history.map(positionKey));
  let ranked = movesOf(pos, false).map((move) => ({ move, score: 0 }));
  if (ranked.length === 0) return null;
  const noise = ranked.map(() => (Math.random() - 0.5) * randomness);
  const noiseOf = new Map(ranked.map((r, i) => [r.move, noise[i]!]));
  const deadline = Date.now() + budgetMs;

  let done = ranked;
  try {
    for (let d = 1; d <= depth; d++) {
      let alpha = -Infinity;
      const scores: typeof ranked = [];
      for (const { move } of ranked) {
        const next = pos.clone();
        next.play(move);
        // The window is widened by the noise, so a weakened bot's choice is still a fair one.
        const repeats = seen.has(`${makeBoardFen(next.board)} ${next.turn[0]}`);
        const raw = repeats ? 0 : -negamax(next, d - 1, -Infinity, -(alpha - randomness), 1, deadline);
        scores.push({ move, score: raw + noiseOf.get(move)! });
        alpha = Math.max(alpha, raw);
      }
      ranked = scores.sort((a, b) => b.score - a.score);
      done = ranked;
    }
  } catch (err) {
    if (!(err instanceof OutOfTime)) throw err;
  }
  return toStandardUci(pos, done[0]!.move);
}

/** chessops castles by moving the king onto the rook; everything else here expects e1g1. */
function toStandardUci(pos: Chess, move: Move): string {
  if ("from" in move && pos.board.getRole(move.from) === "king" && pos.board.get(move.to)?.color === pos.turn) {
    const to = ((move.from & 56) | (move.to > move.from ? 6 : 2)) as Square;
    return makeUci({ from: move.from, to });
  }
  return makeUci(move);
}

/** A bot's move: Stockfish for the strong bots, otherwise (or when it is unavailable) the built-in engine. */
export async function pickBotMove(
  fen: string,
  level: MobileBotLevel,
  options: { skill?: number; signal?: AbortSignal; history?: string[] } = {}
): Promise<string | null> {
  const skill = options.skill ?? MOBILE_BOT_PROFILES[level].skill;
  if (skill !== undefined) {
    const best = await analyzeOnDevice(fen, { moveTimeMs: 500, skill, signal: options.signal });
    if (best?.bestUci) return best.bestUci;
    if (options.signal?.aborted) return null;
  }
  return pickOfflineBotMove(fen, level, 900, options.history);
}

export interface CloudEval {
  cp: number;
  mate: number | null;
  bestUci: string | null;
}

/** Lichess keeps deep evaluations of common positions; null for the many it does not have. */
export async function fetchLichessCloudMobile(fen: string): Promise<CloudEval | null> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), 4000);
  try {
    const res = await fetch(`https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=1`, {
      signal: controller.signal,
    });
    if (!res.ok) return null;
    const data = (await res.json()) as { pvs?: Array<{ cp?: number; mate?: number; moves?: string }> };
    const top = data.pvs?.[0];
    if (!top) return null;
    const mate = typeof top.mate === "number" ? top.mate : null;
    return {
      mate,
      cp: top.cp ?? (mate !== null ? (mate > 0 ? 10_000 : -10_000) : 0),
      bestUci: top.moves?.split(" ")[0] ?? null,
    };
  } catch {
    return null;
  } finally {
    clearTimeout(timer);
  }
}
