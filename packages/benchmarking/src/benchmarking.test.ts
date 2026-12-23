import { describe, expect, it } from "vitest";
import {
  competitorLabel,
  computePercentile,
  estimateEloWithCI,
  generateRoundRobinPairings,
  parseCompetitor,
  toCsv,
} from "./index.js";

describe("Benchmarking & Tournament Utilities", () => {
  it("estimates Elo with confidence intervals and provisional flag", () => {
    const small = estimateEloWithCI(3, 1, 1, 1500);
    expect(small.isProvisional).toBe(true);
    expect(small.elo).toBeGreaterThan(1500);
    expect(small.ciLower).toBeLessThan(small.elo);
    expect(small.ciUpper).toBeGreaterThan(small.elo);

    const large = estimateEloWithCI(10, 5, 5, 1500);
    expect(large.isProvisional).toBe(false);
  });

  it("generates balanced double round-robin pairings with color alternation", () => {
    const pairings = generateRoundRobinPairings(["sf", "lc0", "laya"], true);
    expect(pairings.length).toBe(6);
    const whiteCounts = new Map<string, number>();
    for (const p of pairings) {
      whiteCounts.set(p.whiteModelId, (whiteCounts.get(p.whiteModelId) ?? 0) + 1);
    }
    expect(whiteCounts.get("sf")).toBe(2);
    expect(whiteCounts.get("lc0")).toBe(2);
    expect(whiteCounts.get("laya")).toBe(2);
  });

  it("computes percentiles and CSV export", () => {
    expect(computePercentile([10, 20, 30, 40, 100], 95)).toBe(100);
    const csv = toCsv([{ model: "laya", latencyMs: 42 }]);
    expect(csv).toContain("model,latencyMs");
    expect(csv).toContain("laya,42");
  });

  it("reads competitor ids with an optional browser skill level", () => {
    expect(parseCompetitor("lc0")).toEqual({ modelId: "lc0" });
    expect(parseCompetitor("stockfish-wasm:5")).toEqual({ modelId: "stockfish-wasm", skill: 5 });
    for (const bad of ["stockfish-wasm:21", "lc0:3", "gemini", "toString", "", null]) {
      expect(parseCompetitor(bad)).toBeNull();
    }
    expect(competitorLabel("stockfish-wasm:5")).toBe("Stockfish 19 (Skill 5)");
  });
});
