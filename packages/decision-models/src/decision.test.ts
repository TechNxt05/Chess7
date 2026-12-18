import { describe, expect, it } from "vitest";
import { analyzeWithJev } from "./jev.js";
import { analyzeWithLaya } from "./laya.js";
import { getLegalMoveOptions, validateModelSelectedMove } from "./legal.js";

const START_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";

describe("Decision Model Adapters (Jev & Laya)", () => {
  it("generates legal moves and rejects illegal moves", () => {
    const { moves } = getLegalMoveOptions(START_FEN);
    expect(moves.length).toBe(20);
    expect(validateModelSelectedMove("e2e4", moves)?.san).toBe("e4");
    expect(validateModelSelectedMove("Nf3", moves)?.uci).toBe("g1f3");
    expect(validateModelSelectedMove("e1e8", moves)).toBeNull();
  });

  it("keeps Jev deactivated when JEV_API_KEY is missing", async () => {
    const res = await analyzeWithJev(START_FEN, {});
    expect(res.status).toBe("UNAVAILABLE");
    expect(res.error).toContain("Deactivated");
  });

  it("parses valid Jev choice & probabilities and rejects illegal Jev moves", async () => {
    const okRes = await analyzeWithJev(START_FEN, {
      apiKey: "test-key",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            choice: "e2e4",
            probabilities: { e2e4: 0.55, d2d4: 0.35, e1e8: 0.1 },
            usage: { input_tokens: 500 },
          }),
          { status: 200 }
        )) as typeof fetch,
    });

    expect(okRes.status).toBe("OK");
    expect(okRes.selectedMoveUci).toBe("e2e4");
    expect(okRes.selectedMoveSan).toBe("e4");
    expect(okRes.winPctWhite).toBeNull();
    expect(okRes.candidates.map((c) => c.uci)).toEqual(["e2e4", "d2d4"]);

    const illegalRes = await analyzeWithJev(START_FEN, {
      apiKey: "test-key",
      fetchImpl: (async () =>
        new Response(JSON.stringify({ choice: "e1e8" }), { status: 200 })) as typeof fetch,
    });
    expect(illegalRes.status).toBe("ERROR");
    expect(illegalRes.selectedMoveUci).toBeNull();
  });

  it("handles Laya endpoint availability and response normalization", async () => {
    const unavail = await analyzeWithLaya(START_FEN, {});
    expect(unavail.status).toBe("UNAVAILABLE");

    const okRes = await analyzeWithLaya(START_FEN, {
      endpointUrl: "http://localhost:5000/predict",
      fetchImpl: (async () =>
        new Response(
          JSON.stringify({
            move: "g1f3",
            candidates: [
              { move: "g1f3", probability: 0.62 },
              { move: "e2e4", probability: 0.31 },
            ],
          }),
          { status: 200 }
        )) as typeof fetch,
    });
    expect(okRes.status).toBe("OK");
    expect(okRes.selectedMoveSan).toBe("Nf3");
    expect(okRes.candidates[0].preferenceProb).toBe(0.62);
  });
});
