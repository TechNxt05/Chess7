import { describe, expect, it } from "vitest";
import {
  buildCloneBotFromDna,
  computeChessDna,
  customBotToChess7Bot,
  parsePgnToDnaGames,
  type DnaGameInput,
} from "./chessDna";

const SAMPLE_MULTI_PGN = `[Event "Rated Blitz"]
[White "Amrit"]
[Black "OpponentA"]
[Result "1-0"]
[Opening "Italian Game"]

1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 1-0

[Event "Rated Blitz"]
[White "OpponentB"]
[Black "Amrit"]
[Result "0-1"]
[Opening "Sicilian Defense"]

1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 0-1
`;

describe("Chess DNA Engine", () => {
  it("handles empty game lists cleanly without inventing metrics", () => {
    const dna = computeChessDna([], 1350);
    expect(dna.measured.gamesCount).toBe(0);
    expect(dna.measured.estimatedElo).toBe(1350);
    expect(dna.measured.timeManagement.hasClockData).toBe(false);
    expect(dna.measured.hasEngineAccuracy).toBe(false);
    expect(dna.inferred.archetype).toBe("Unprofiled Player");
  });

  it("parses multi-game PGNs and detects user color", () => {
    const games = parsePgnToDnaGames(SAMPLE_MULTI_PGN, "Amrit");
    expect(games).toHaveLength(2);
    expect(games[0]!.userColor).toBe("w");
    expect(games[0]!.openingName).toBe("Italian Game");
    expect(games[1]!.userColor).toBe("b");
    expect(games[1]!.openingName).toBe("Sicilian Defense");
  });

  it("computes deterministic measured stats and clock metrics when present", () => {
    const games: DnaGameInput[] = [
      {
        id: "g1",
        userColor: "w",
        result: "1-0",
        openingName: "Ruy Lopez",
        accuracy: 88.4,
        moves: [
          { ply: 1, color: "w", san: "e4", uci: "e2e4", timeSpentMs: 1200 },
          { ply: 2, color: "b", san: "e5", uci: "e7e5" },
          { ply: 3, color: "w", san: "Nf3", uci: "g1f3", timeSpentMs: 1500 },
          { ply: 4, color: "b", san: "Nc6", uci: "b8c6" },
          { ply: 5, color: "w", san: "Bb5", uci: "f1b5", timeSpentMs: 2500 },
          { ply: 6, color: "b", san: "a6", uci: "a7a6" },
          { ply: 7, color: "w", san: "Bxc6", uci: "b5c6", timeSpentMs: 3100 },
          { ply: 8, color: "b", san: "dxc6", uci: "d7c6" },
          { ply: 9, color: "w", san: "O-O", uci: "e1g1", timeSpentMs: 1800 },
        ],
      },
      {
        id: "g2",
        userColor: "b",
        result: "1-0",
        openingName: "French Defense",
        accuracy: 71.2,
        moves: [
          { ply: 1, color: "w", san: "e4", uci: "e2e4" },
          { ply: 2, color: "b", san: "e6", uci: "e7e6", timeSpentMs: 4200 },
        ],
      },
    ];

    const dna = computeChessDna(games, 1400);
    expect(dna.measured.gamesCount).toBe(2);
    expect(dna.measured.wins).toBe(1);
    expect(dna.measured.losses).toBe(1);
    expect(dna.measured.winRate).toBe(50);
    expect(dna.measured.whiteWinRate).toBe(100);
    expect(dna.measured.blackWinRate).toBe(0);
    expect(dna.measured.hasEngineAccuracy).toBe(true);
    expect(dna.measured.avgAccuracy).toBe(79.8);
    expect(dna.measured.timeManagement.hasClockData).toBe(true);
    expect(dna.measured.timeManagement.avgMoveTimeMs).toBeGreaterThan(1000);
    expect(dna.measured.topOpenings[0]?.name).toBe("Ruy Lopez");
  });

  it("builds a valid Clone Bot payload and converts it to Chess7Bot", () => {
    const games = parsePgnToDnaGames(SAMPLE_MULTI_PGN, "Amrit");
    const dna = computeChessDna(games, 1500);
    const payload = buildCloneBotFromDna("Amrit", dna, games, true, "Amrit Prime");

    expect(payload.name).toBe("Amrit Prime");
    expect(payload.isPublic).toBe(true);
    expect(payload.gamesAnalyzed).toBe(2);
    expect(payload.openingBook.length).toBeGreaterThanOrEqual(1);
    expect(payload.openingBook[0]!.slice(0, 2)).toEqual(["e2e4", "e7e5"]);

    const bot = customBotToChess7Bot({
      id: "uuid-1",
      ownerId: "user-1",
      ownerUsername: "Amrit",
      isMine: true,
      ...payload,
    });
    expect(bot.id).toBe("custom-uuid-1");
    expect(bot.name).toContain("Public Clone");
  });
});
