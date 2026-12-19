import { describe, expect, it } from "vitest";
import { extractCardsFromTree, type RepertoireTree } from "./routes.js";
import { computeRepertoireStats, computeSm2Next } from "./sm2.js";

describe("SM-2 Spaced-Repetition & Repertoire Extraction", () => {
  it("schedules 1d -> 6d -> interval*EF on consecutive recalls and resets on lapse", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const r1 = computeSm2Next({ repetitions: 0, intervalDays: 0, easeFactor: 2.5, lapses: 0 }, 4, now);
    expect(r1.repetitions).toBe(1);
    expect(r1.intervalDays).toBe(1);

    const r2 = computeSm2Next(r1, 4, now);
    expect(r2.repetitions).toBe(2);
    expect(r2.intervalDays).toBe(6);

    const r3 = computeSm2Next(r2, 5, now);
    expect(r3.repetitions).toBe(3);
    expect(r3.intervalDays).toBeGreaterThanOrEqual(14);

    // Forgotten move resets repetitions to 0 and increments lapses
    const lapse = computeSm2Next(r3, 1, now);
    expect(lapse.repetitions).toBe(0);
    expect(lapse.intervalDays).toBe(1);
    expect(lapse.lapses).toBe(1);
    expect(lapse.easeFactor).toBeLessThan(r3.easeFactor);
  });

  it("extracts White and Black recall cards from multi-branch MoveTree", () => {
    const tree: RepertoireTree = {
      rootId: "root",
      nodes: {
        root: {
          id: "root",
          ply: 0,
          moveNumber: 0,
          color: "b",
          san: "start",
          uci: "",
          fenAfter: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1",
          parentId: null,
          children: ["n1"],
        },
        n1: {
          id: "n1",
          ply: 1,
          moveNumber: 1,
          color: "w",
          san: "e4",
          uci: "e2e4",
          fenAfter: "rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1",
          parentId: "root",
          children: ["n2", "n2b"],
        },
        n2: {
          id: "n2",
          ply: 2,
          moveNumber: 1,
          color: "b",
          san: "e5",
          uci: "e7e5",
          fenAfter: "rnbqkbnr/pppp1ppp/8/4p3/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
          parentId: "n1",
          children: ["n3"],
        },
        n2b: {
          id: "n2b",
          ply: 2,
          moveNumber: 1,
          color: "b",
          san: "c5",
          uci: "c7c5",
          fenAfter: "rnbqkbnr/pp1ppppp/8/2p5/4P3/8/PPPP1PPP/RNBQKBNR w KQkq - 0 2",
          parentId: "n1",
          children: [],
        },
        n3: {
          id: "n3",
          ply: 3,
          moveNumber: 2,
          color: "w",
          san: "Nf3",
          uci: "g1f3",
          fenAfter: "rnbqkbnr/pppp1ppp/8/4p3/4P3/5N2/PPPP1PPP/RNBQKB1R b KQkq - 1 2",
          parentId: "n2",
          children: [],
        },
      },
    };

    const whiteCards = extractCardsFromTree(tree, "w");
    expect(whiteCards.map((c) => c.expectedSan)).toEqual(["e4", "Nf3"]);

    const blackCards = extractCardsFromTree(tree, "b");
    expect(blackCards.map((c) => c.expectedSan)).toEqual(["e5", "c5"]);
  });

  it("computes repertoire completion, due count, forgotten count, and retention %", () => {
    const now = new Date("2026-12-19T12:00:00Z");
    const past = new Date("2026-12-18T12:00:00Z");
    const future = new Date("2026-12-22T12:00:00Z");

    const stats = computeRepertoireStats(
      [
        { repetitions: 2, lapses: 0, lastCorrect: true, dueAt: future },
        { repetitions: 0, lapses: 1, lastCorrect: false, dueAt: past },
        { repetitions: 1, lapses: 0, lastCorrect: true, dueAt: past },
        { repetitions: 0, lapses: 0, lastCorrect: null, dueAt: past },
      ],
      now
    );

    expect(stats.totalCards).toBe(4);
    expect(stats.dueCards).toBe(3);
    expect(stats.masteredCards).toBe(2);
    expect(stats.forgottenCards).toBe(1);
    expect(stats.completionPct).toBe(50);
    expect(stats.retentionPct).toBe(67);
  });
});
