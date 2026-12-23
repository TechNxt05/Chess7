import { describe, expect, it } from "vitest";
import { parseLocalChessInput } from "./importMatch";

describe("parseLocalChessInput", () => {
  it("detects Lichess and Chess.com URLs inside share text", () => {
    const res = parseLocalChessInput(
      "Check out this game: https://www.chess.com/game/live/9876543210!"
    );
    expect(res).toEqual({
      kind: "url",
      url: "https://www.chess.com/game/live/9876543210",
      formatLabel: "External Match URL",
    });
  });

  it("parses FEN positions", () => {
    const fen = "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2";
    expect(parseLocalChessInput(fen)).toEqual({
      kind: "fen",
      fen,
      formatLabel: "FEN Position",
    });
  });

  it("converts UCI move lists and `position startpos moves` into PGN", () => {
    const res = parseLocalChessInput("position startpos moves e2e4 e7e5 g1f3 b8c6");
    expect(res?.kind).toBe("pgn");
    if (res?.kind === "pgn") {
      expect(res.pgn).toContain("1. e4 e5 2. Nf3 Nc6");
    }
  });

  it("accepts PGNs with headers and BOM", () => {
    const pgn = `\uFEFF[Event "Test"]\n[White "A"]\n[Black "B"]\n\n1. d4 d5 2. c4 *`;
    const res = parseLocalChessInput(pgn);
    expect(res?.kind).toBe("pgn");
  });

  it("accepts a FEN that only has the piece placement", () => {
    const res = parseLocalChessInput("4k3/8/8/8/8/8/4P3/4K3");
    expect(res).toMatchObject({ kind: "fen", fen: "4k3/8/8/8/8/8/4P3/4K3 w - - 0 1" });
  });
});
