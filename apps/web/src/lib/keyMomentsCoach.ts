import { Chess } from "chess.js";
import type { Chess7MoveRecord } from "@chess7/chess-engine";
import {
  formatEvalLabel,
  type AnalyzedMove,
  type GameAnalysisSummary,
  type MoveClassification,
} from "./chessAnalysis";

export type KeyMomentCategory =
  | "MISSED_WIN"
  | "BLUNDER"
  | "MISSED_TACTIC"
  | "MISTAKE"
  | "BRILLIANT";

export interface KeyMoment {
  id: string;
  ply: number; // 1-based ply of the played move
  moveNumber: number;
  color: "w" | "b";
  playedSan: string;
  playedUci: string;
  bestMoveSan: string | null;
  bestMoveUci: string | null;
  fenBefore: string;
  classification: MoveClassification;
  category: KeyMomentCategory;
  evalBeforeLabel: string;
  evalAfterLabel: string;
  winPctDrop: number;
  educationalScore: number;
  explanation: string;
}

export interface TrainingMistakeItem {
  id: string;
  fen: string;
  color: "w" | "b";
  playedSan: string;
  bestMoveSan: string;
  bestMoveUci: string;
  category: KeyMomentCategory;
  explanation: string;
  solvedCount: number;
  createdAt: string;
}

const TRAINING_STORAGE_KEY = "chess7_training_mistakes_v1";

export function computeEducationalScore(am: AnalyzedMove): number {
  const winBefore = am.color === "w" ? am.evalBefore.winPctWhite : 100 - am.evalBefore.winPctWhite;
  const winAfter = am.color === "w" ? am.evalAfter.winPctWhite : 100 - am.evalAfter.winPctWhite;

  let base = am.winPctDrop * 1.4;

  // Reward competitive, turning-point positions over already-decided garbage time
  const isCompetitive = winBefore >= 18 && winBefore <= 88;
  const competitiveMultiplier = isCompetitive ? 1.5 : 0.45;

  if (am.classification === "MISSED_WIN") {
    base = Math.max(base, 42);
  } else if (am.classification === "BLUNDER") {
    base += 18;
  } else if (am.classification === "MISTAKE") {
    base += 10;
  } else if (am.classification === "BRILLIANT") {
    return 68 + (isCompetitive ? 18 : 0);
  } else if (am.classification === "GREAT") {
    return 44 + (isCompetitive ? 12 : 0);
  }

  // Bonus if the missed best move was a forcing check or capture
  const bestSan = am.bestMoveSan ?? "";
  const tacticalBonus =
    bestSan.includes("#") ? 35 : bestSan.includes("+") || bestSan.includes("x") ? 14 : 0;

  // Extra educational bonus when a mistake flips a winning/equal game to losing
  const flippedOutcome = winBefore >= 45 && winAfter <= 30 ? 20 : 0;

  return Math.round(base * competitiveMultiplier + tacticalBonus + flippedOutcome);
}

function classifyMomentCategory(am: AnalyzedMove): KeyMomentCategory | null {
  if (am.classification === "MISSED_WIN") return "MISSED_WIN";
  if (am.classification === "BRILLIANT" || am.classification === "GREAT") return "BRILLIANT";
  if (am.classification === "BLUNDER") {
    const bestSan = am.bestMoveSan ?? "";
    if (bestSan.includes("+") || bestSan.includes("#") || bestSan.includes("x")) {
      return "MISSED_TACTIC";
    }
    return "BLUNDER";
  }
  if (am.classification === "MISTAKE") {
    const bestSan = am.bestMoveSan ?? "";
    if (bestSan.includes("+") || bestSan.includes("x")) {
      return "MISSED_TACTIC";
    }
    return "MISTAKE";
  }
  return null;
}

function buildGroundedExplanation(am: AnalyzedMove, category: KeyMomentCategory): string {
  const side = am.color === "w" ? "White" : "Black";
  const before = formatEvalLabel(am.evalBefore);
  const after = formatEvalLabel(am.evalAfter);
  const best = am.bestMoveSan;

  if (category === "BRILLIANT") {
    return `${side} found ${am.san} (${am.classification.toLowerCase()}), maintaining ${after} evaluation.`;
  }
  if (category === "MISSED_WIN") {
    return `${side} played ${am.san}, letting a winning advantage slip (${before} → ${after}).${
      best ? ` ${best} kept the decisive edge.` : ""
    }`;
  }
  if (category === "MISSED_TACTIC") {
    return `${side} missed a tactical shot with ${am.san} (${before} → ${after}).${
      best ? ` ${best} was the forcing engine move.` : ""
    }`;
  }
  if (category === "BLUNDER") {
    return `${am.san} was a major blunder, dropping ${am.winPctDrop.toFixed(1)}% win probability (${before} → ${after}).${
      best ? ` ${best} kept the position solid.` : ""
    }`;
  }
  return `${am.san} was a mistake (${before} → ${after}, -${am.winPctDrop.toFixed(1)}% win chance).${
    best ? ` ${best} was stronger.` : ""
  }`;
}

export function extractKeyMoments(
  moves: Chess7MoveRecord[],
  summary: GameAnalysisSummary,
  maxMoments = 6
): KeyMoment[] {
  const candidates: KeyMoment[] = [];

  for (const mv of moves) {
    const am = summary.analyzedMoves[mv.ply];
    if (!am) continue;
    const category = classifyMomentCategory(am);
    if (!category) continue;

    const educationalScore = computeEducationalScore(am);
    candidates.push({
      id: `km-${mv.ply}-${mv.uci}`,
      ply: mv.ply,
      moveNumber: mv.moveNumber,
      color: mv.color,
      playedSan: mv.san,
      playedUci: mv.uci,
      bestMoveSan: am.bestMoveSan,
      bestMoveUci: am.evalBefore.bestMoveUci,
      fenBefore: am.evalBefore.fen,
      classification: am.classification,
      category,
      evalBeforeLabel: formatEvalLabel(am.evalBefore),
      evalAfterLabel: formatEvalLabel(am.evalAfter),
      winPctDrop: am.winPctDrop,
      educationalScore,
      explanation: buildGroundedExplanation(am, category),
    });
  }

  // Rank by educational relevance first, then spread across the game (no duplicate plies)
  const ranked = [...candidates].sort((a, b) => b.educationalScore - a.educationalScore);
  return ranked.slice(0, maxMoments).sort((a, b) => a.ply - b.ply);
}

export function evaluateRetryMove(
  moment: KeyMoment,
  from: string,
  to: string,
  promotion?: "q" | "r" | "b" | "n"
): { correct: boolean; legal: boolean; san?: string; message: string } {
  try {
    const c = new Chess(moment.fenBefore);
    const mv = c.move({ from, to, promotion });
    if (!mv) {
      return { correct: false, legal: false, message: "Illegal move." };
    }
    const playedUci = `${from}${to}${promotion ?? ""}`;
    if (moment.bestMoveUci && playedUci === moment.bestMoveUci) {
      return {
        correct: true,
        legal: true,
        san: mv.san,
        message: `Spot on! ${mv.san} is the engine's top move.`,
      };
    }
    if (c.isCheckmate()) {
      return {
        correct: true,
        legal: true,
        san: mv.san,
        message: `Checkmate! ${mv.san} wins immediately.`,
      };
    }
    if (playedUci === moment.playedUci) {
      return {
        correct: false,
        legal: true,
        san: mv.san,
        message: `${mv.san} was the ${moment.classification.toLowerCase()} played in the game — find a stronger move!`,
      };
    }
    return {
      correct: false,
      legal: true,
      san: mv.san,
      message: `${mv.san} is not the best continuation here — look for ${
        moment.bestMoveSan?.includes("+") || moment.bestMoveSan?.includes("#")
          ? "a forcing check"
          : "a sharper move"
      }.`,
    };
  } catch {
    return { correct: false, legal: false, message: "Illegal move." };
  }
}

export function getTrainingMistakes(): TrainingMistakeItem[] {
  if (typeof window === "undefined") return [];
  try {
    const raw = localStorage.getItem(TRAINING_STORAGE_KEY);
    return raw ? (JSON.parse(raw) as TrainingMistakeItem[]) : [];
  } catch {
    return [];
  }
}

export function saveTrainingMistake(moment: KeyMoment): TrainingMistakeItem[] {
  if (typeof window === "undefined" || !moment.bestMoveUci || !moment.bestMoveSan) {
    return getTrainingMistakes();
  }
  const existing = getTrainingMistakes();
  if (existing.some((x) => x.fen === moment.fenBefore && x.bestMoveUci === moment.bestMoveUci)) {
    return existing;
  }
  const next: TrainingMistakeItem[] = [
    {
      id: `tm-${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
      fen: moment.fenBefore,
      color: moment.color,
      playedSan: moment.playedSan,
      bestMoveSan: moment.bestMoveSan,
      bestMoveUci: moment.bestMoveUci,
      category: moment.category,
      explanation: moment.explanation,
      solvedCount: 0,
      createdAt: new Date().toISOString(),
    },
    ...existing,
  ].slice(0, 50);

  try {
    localStorage.setItem(TRAINING_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore storage quota errors
  }
  return next;
}

export function markTrainingMistakeSolved(id: string): TrainingMistakeItem[] {
  const existing = getTrainingMistakes();
  const next = existing.map((item) =>
    item.id === id ? { ...item, solvedCount: item.solvedCount + 1 } : item
  );
  try {
    localStorage.setItem(TRAINING_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}

export function removeTrainingMistake(id: string): TrainingMistakeItem[] {
  const next = getTrainingMistakes().filter((item) => item.id !== id);
  try {
    localStorage.setItem(TRAINING_STORAGE_KEY, JSON.stringify(next));
  } catch {
    // ignore
  }
  return next;
}
