import { describe, expect, it } from "vitest";
import { decodeChessComTcn, parseExternalChessUrl } from "./externalImport.js";

describe("parseExternalChessUrl", () => {
  it("parses Lichess game URLs with optional color and ply hash", () => {
    expect(parseExternalChessUrl("https://lichess.org/AbCdEfGh/black#24")).toEqual({
      provider: "lichess",
      gameId: "AbCdEfGh",
      ply: 24,
    });
  });

  it("parses Lichess study URLs", () => {
    expect(parseExternalChessUrl("https://lichess.org/study/Study123/Chap4567")).toEqual({
      provider: "lichess-study",
      studyId: "Study123",
      chapterId: "Chap4567",
    });
  });

  it("extracts Chess.com URLs wrapped in mobile share text", () => {
    const shareText =
      "Check out this #chess game: Hikaru vs Magnus - https://www.chess.com/game/live/1234567890";
    expect(parseExternalChessUrl(shareText)).toEqual({
      provider: "chess.com",
      gameType: "live",
      gameId: "1234567890",
    });
  });

  it("parses Chess7 game URLs", () => {
    expect(parseExternalChessUrl("https://chess7-one.vercel.app/game/abc-123")).toEqual({
      provider: "chess7-game",
      gameId: "abc-123",
    });
  });
});

describe("decodeChessComTcn", () => {
  it("decodes e2e4 e7e5 from TCN pairs", () => {
    // e2 = index 12 ('m'), e4 = index 28 ('C'); e7 = index 52 ('0'), e5 = index 36 ('K')
    expect(decodeChessComTcn("mC0K")).toEqual([
      { from: "e2", to: "e4", promotion: undefined },
      { from: "e7", to: "e5", promotion: undefined },
    ]);
  });
});
