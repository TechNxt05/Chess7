import { describe, expect, it } from "vitest";
import {
  buildEmbedIframeSnippet,
  buildShareablePgn,
  formatClkTag,
} from "./shareMatch";

describe("Match Share Utilities (Chess.com / Lichess parity)", () => {
  it("formats [%clk H:MM:SS] timestamps accurately", () => {
    expect(formatClkTag(300_000)).toBe("0:05:00");
    expect(formatClkTag(3_661_000)).toBe("1:01:01");
    expect(formatClkTag(undefined)).toBeNull();
  });

  it("builds full PGN with optional timestamps and termination headers", () => {
    const baseOpts = {
      whiteName: "Amrit",
      blackName: "Stockfish",
      result: "1-0",
      timeControl: "300+3",
      termination: "Amrit won by checkmate",
      moves: [
        { ply: 1, color: "w" as const, san: "e4", whiteTimeMs: 299_000 },
        { ply: 2, color: "b" as const, san: "e5", blackTimeMs: 301_000 },
      ],
    };

    const withoutClk = buildShareablePgn({ ...baseOpts, includeTimestamps: false });
    expect(withoutClk).toContain('[TimeControl "300+3"]');
    expect(withoutClk).toContain('[Termination "Amrit won by checkmate"]');
    expect(withoutClk).not.toContain("[%clk");
    expect(withoutClk).toContain("1. e4 e5 1-0");

    const withClk = buildShareablePgn({ ...baseOpts, includeTimestamps: true });
    expect(withClk).toContain("1. e4 {[%clk 0:04:59]} e5 {[%clk 0:05:01]} 1-0");
  });

  it("generates customizable HTML iframe embed snippets", () => {
    const html = buildEmbedIframeSnippet({
      shareUrl: "https://chess7-one.vercel.app/game/abc123",
      orientation: "black",
      coordinates: false,
      puzzleMode: true,
    });
    expect(html).toContain("<iframe");
    expect(html).toContain("orientation=black");
    expect(html).toContain("coords=0");
    expect(html).toContain("puzzle=1");
    expect(html).toContain("embed=1");
  });
});
