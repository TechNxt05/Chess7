import { describe, expect, it } from "vitest";
import { CURATED_PUZZLES } from "./curatedSeed.js";
import {
  classifyDifficulty,
  computePuzzleRatingUpdate,
  evaluateRushTimer,
  rankLeaderboardEntries,
  validatePuzzleDefinition,
} from "./puzzleLogic.js";

describe("Chess7 Puzzle Library & Rush Logic", () => {
  it("validates every curated puzzle FEN and solution sequence with chess.js and has no duplicate FENs", () => {
    const seenFens = new Set<string>();
    expect(CURATED_PUZZLES.length).toBeGreaterThanOrEqual(45);

    for (const puzzle of CURATED_PUZZLES) {
      expect(seenFens.has(puzzle.fen)).toBe(false);
      seenFens.add(puzzle.fen);

      const res = validatePuzzleDefinition(puzzle.fen, puzzle.solutionUci);
      expect(res.valid, `Puzzle ${puzzle.id} (${puzzle.title}) failed: ${res.reason}`).toBe(true);
      if (puzzle.primaryTheme === "mateIn1") {
        expect(res.isCheckmate, `Mate in 1 puzzle ${puzzle.id} did not end in checkmate`).toBe(true);
      }
    }
  });

  it("classifies difficulty tiers accurately", () => {
    expect(classifyDifficulty(750)).toBe("BEGINNER");
    expect(classifyDifficulty(1250)).toBe("INTERMEDIATE");
    expect(classifyDifficulty(1650)).toBe("ADVANCED");
    expect(classifyDifficulty(2150)).toBe("MASTER");
  });

  it("computes Elo puzzle rating updates reliably on solve and miss", () => {
    const win = computePuzzleRatingUpdate(1200, 1500, true);
    expect(win.delta).toBeGreaterThanOrEqual(5);
    expect(win.newRating).toBeGreaterThan(1200);

    const loss = computePuzzleRatingUpdate(1500, 1200, false);
    expect(loss.delta).toBeLessThanOrEqual(-5);
    expect(loss.newRating).toBeLessThan(1500);

    const floor = computePuzzleRatingUpdate(400, 400, false);
    expect(floor.newRating).toBeGreaterThanOrEqual(400);
  });

  it("evaluates 3m, 5m, Survival (3-strike), and Speedrun timers properly", () => {
    expect(evaluateRushTimer("RUSH_3M", 120_000, 0)).toEqual({
      expired: false,
      remainingMs: 60_000,
    });
    expect(evaluateRushTimer("RUSH_3M", 180_000, 0)).toEqual({
      expired: true,
      remainingMs: 0,
      reason: "TIME_UP",
    });
    expect(evaluateRushTimer("RUSH_5M", 299_000, 3)).toEqual({
      expired: true,
      remainingMs: 1_000,
      reason: "STRIKES",
    });
    expect(evaluateRushTimer("SURVIVAL", 999_999, 2)).toEqual({
      expired: false,
      remainingMs: 0,
    });
    expect(evaluateRushTimer("SURVIVAL", 999_999, 3)).toEqual({
      expired: true,
      remainingMs: 0,
      reason: "STRIKES",
    });
    expect(evaluateRushTimer("SPEEDRUN", 999_999, 10)).toEqual({
      expired: false,
      remainingMs: 0,
    });
  });

  it("ranks leaderboard entries by score desc, bestStreak desc, durationMs asc", () => {
    const ranked = rankLeaderboardEntries([
      { playerName: "B", mode: "RUSH_3M", score: 18, bestStreak: 10, durationMs: 170_000 },
      { playerName: "A", mode: "RUSH_3M", score: 22, bestStreak: 12, durationMs: 180_000 },
      { playerName: "C", mode: "RUSH_3M", score: 18, bestStreak: 10, durationMs: 150_000 },
      { playerName: "D", mode: "RUSH_3M", score: 18, bestStreak: 14, durationMs: 175_000 },
    ]);
    expect(ranked.map((r) => r.playerName)).toEqual(["A", "D", "C", "B"]);
  });
});
