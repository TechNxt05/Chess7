import { describe, expect, it } from "vitest";
import { parseSpokenChessMove } from "./voiceChess";

describe("parseSpokenChessMove", () => {
  const startFen = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

  it("parses pawn and knight spoken moves", () => {
    expect(parseSpokenChessMove("e4", startFen)).toEqual({
      from: "e2",
      to: "e4",
      promotion: undefined,
      san: "e4",
    });
    expect(parseSpokenChessMove("knight f3", startFen)).toEqual({
      from: "g1",
      to: "f3",
      promotion: undefined,
      san: "Nf3",
    });
  });

  it("parses castling phrases", () => {
    const castleFen = "r3k2r/8/8/8/8/8/8/R3K2R w KQkq - 0 1";
    expect(parseSpokenChessMove("castle kingside", castleFen)?.san).toBe("O-O");
    expect(parseSpokenChessMove("castle queenside", castleFen)?.san).toBe("O-O-O");
  });
});
