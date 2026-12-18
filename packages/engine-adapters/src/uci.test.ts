import { describe, expect, it } from "vitest";
import { cpToWhiteWinPct, parseUciInfoLine } from "./uci.js";
import { analyzeWithLc0, buildLc0Args } from "./lc0.js";
import { analyzeWithBerserk } from "./berserk.js";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("UCI Parser & Eval Normalization", () => {
  it("parses MultiPV centipawn info lines", () => {
    const line =
      "info depth 18 seldepth 24 multipv 2 score cp 42 nodes 125000 nps 1500000 pv d2d4 d7d5 c2c4";
    const parsed = parseUciInfoLine(line);
    expect(parsed).not.toBeNull();
    expect(parsed!.multipv).toBe(2);
    expect(parsed!.depth).toBe(18);
    expect(parsed!.cp).toBe(42);
    expect(parsed!.mate).toBeNull();
    expect(parsed!.nodes).toBe(125000);
    expect(parsed!.nps).toBe(1500000);
    expect(parsed!.pv).toEqual(["d2d4", "d7d5", "c2c4"]);
  });

  it("parses mate score lines and ignores non-pv lines", () => {
    expect(parseUciInfoLine("info depth 10 currmove e2e4 currmovenumber 1")).toBeNull();
    const mateLine = "info depth 12 multipv 1 score mate -3 pv e8f7 d1h5";
    const parsed = parseUciInfoLine(mateLine);
    expect(parsed?.mate).toBe(-3);
    expect(parsed?.cp).toBeNull();
  });

  it("normalizes win percentage to White perspective", () => {
    expect(cpToWhiteWinPct(0, null, "w")).toBe(50);
    expect(cpToWhiteWinPct(300, null, "w")).toBeGreaterThan(70);
    expect(cpToWhiteWinPct(300, null, "b")).toBeLessThan(30);
    expect(cpToWhiteWinPct(null, 2, "w")).toBe(99.9);
    expect(cpToWhiteWinPct(null, 2, "b")).toBe(0.1);
  });

  it("builds CPU/GPU Lc0 args and degrades gracefully when binaries/weights are missing", async () => {
    expect(buildLc0Args({ weightsPath: "/nets/bt4.pb.gz", hardwareProfile: "gpu" })).toEqual([
      "--weights=/nets/bt4.pb.gz",
      "--backend=cuda-auto",
    ]);
    expect(buildLc0Args({ weightsPath: "/nets/small.pb.gz", hardwareProfile: "cpu" })).toEqual([
      "--weights=/nets/small.pb.gz",
      "--backend=blas",
    ]);

    const lc0Res = await analyzeWithLc0({ fen: START_FEN, modelId: "lc0" });
    expect(lc0Res.status).toBe("UNAVAILABLE");
    expect(lc0Res.depth).toBeNull();

    const berserkRes = await analyzeWithBerserk({ fen: START_FEN });
    expect(berserkRes.status).toBe("UNAVAILABLE");
  });
});
