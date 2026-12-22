import { describe, expect, it } from "vitest";
import { computeBoardControlHeatmap } from "./heatmap.js";

describe("computeBoardControlHeatmap", () => {
  it("computes square control and detects hanging pieces", () => {
    // White Queen on d1/d4? Place undefended Black Knight on e5 attacked by White Rook on e1
    const fen = "4k3/8/8/4n3/8/8/8/4R2K w - - 0 1";
    const map = computeBoardControlHeatmap(fen);
    const e5 = map.find((s) => s.square === "e5")!;
    expect(e5.whiteAttackers).toBe(1);
    expect(e5.blackAttackers).toBe(0);
    expect(e5.isHanging).toBe(true);
  });
});
