import { describe, expect, it } from "vitest";
import { parsePgnToDnaGames } from "./chessDna";
import {
  buildOpeningIntelligenceReport,
  getConfidenceLevel,
} from "./opponentPrep";

describe("Opening Repertoire Intelligence & Opponent Prep", () => {
  it("computes strict sample-size confidence tiers", () => {
    expect(getConfidenceLevel(0)).toBe("LOW");
    expect(getConfidenceLevel(4)).toBe("LOW");
    expect(getConfidenceLevel(5)).toBe("MODERATE");
    expect(getConfidenceLevel(19)).toBe("MODERATE");
    expect(getConfidenceLevel(20)).toBe("HIGH");
  });

  it("never fabricates weaknesses from 1-2 game samples", () => {
    const pgn = `[Event "One-off"]
[White "Target"]
[Black "Opp"]
[Result "0-1"]
[Opening "King's Gambit"]

1. e4 e5 2. f4 exf4 0-1`;

    const games = parsePgnToDnaGames(pgn, "Target");
    const report = buildOpeningIntelligenceReport("Target", games);

    expect(report.totalGames).toBe(1);
    expect(report.overallConfidence).toBe("LOW");
    expect(report.evidenceWeaknesses).toHaveLength(0);
    expect(report.repertoireGaps[0]).toContain("Sample too small");
  });

  it("identifies recurring weaknesses only when sample >= 3 and score <= 42%", () => {
    const pgn = Array.from({ length: 4 }, (_, i) => `[Event "G${i}"]
[White "Opponent"]
[Black "Target"]
[Result "1-0"]
[Opening "French Defense"]

1. e4 e6 2. d4 d5 3. Nc3 Bb4 1-0`).join("\n\n");

    const games = parsePgnToDnaGames(pgn, "Target");
    const report = buildOpeningIntelligenceReport("Target", games);

    expect(report.blackGames).toBe(4);
    expect(report.blackLines).toHaveLength(1);
    expect(report.blackLines[0]?.winRate).toBe(0);
    expect(report.evidenceWeaknesses).toHaveLength(1);
    expect(report.evidenceWeaknesses[0]?.openingName).toBe("French Defense");
    expect(report.evidenceWeaknesses[0]?.count).toBe(4);
  });
});
