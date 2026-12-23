import { describe, expect, it } from "vitest";
import {
  applyVariantMove,
  buildGamePgn,
  createInitialGameState,
  getDropDests,
  getFilteredLegalDestsForPieceType,
  getInitialFenForVariant,
  getLegalDestsMap,
  getPockets,
  hasWinningMaterial,
  isPlayableFen,
  parseFenPieces,
  undoLastMove,
  VARIANT_META,
  type Chess7GameState,
  type ChessVariant,
} from "./index.js";

const VARIANTS = Object.keys(VARIANT_META) as ChessVariant[];
const start = (variant: ChessVariant, extra: Partial<Parameters<typeof createInitialGameState>[0]> = {}) =>
  createInitialGameState({ id: "t", variant, whiteName: "W", blackName: "B", ...extra });
const play = (s: Chess7GameState, ...ucis: string[]) =>
  ucis.reduce((acc, u) => {
    const next = applyVariantMove(acc, { from: u.slice(0, 2), to: u.slice(2, 4), promotion: u[4] as "q" });
    if (!next) throw new Error(`illegal ${u} in ${acc.fen}`);
    return next;
  }, s);

describe("online rules across all formats", () => {
  it.each(VARIANTS)("%s: random games only ever end through a recorded result", (variant) => {
    let seed = 7;
    const rnd = (n: number) => (seed = (seed * 1103515245 + 12345) % 2147483648) % n;
    let s = start(variant);
    for (let i = 0; i < 160 && s.status === "LIVE"; i++) {
      const options = [...getLegalDestsMap(variant, s.fen)].flatMap(([from, tos]) => tos.map((to) => ({ from, to })));
      if (options.length === 0) {
        const drops = getDropDests(variant, s.fen, "pawn");
        expect(drops.length).toBeGreaterThan(0);
        s = applyVariantMove(s, { from: "", to: drops[0]!, drop: "pawn" })!;
        continue;
      }
      const m = options[rnd(options.length)]!;
      const next = applyVariantMove(s, { ...m, promotion: "q" });
      expect(next, `${variant} ${m.from}${m.to} ${s.fen}`).not.toBeNull();
      expect(parseFenPieces(next!.fen).size).toBeGreaterThan(0);
      s = next!;
    }
    if (s.status === "COMPLETED") {
      expect(s.result).not.toBe("*");
      expect(s.resultReason).toBeTruthy();
    }
  });

  it.each(["standard", "chess960", "kingofthehill", "threecheck", "crazyhouse", "atomic"] as const)(
    "%s: threefold repetition is a draw",
    (variant) => {
      const s = play(
        start(variant, { initialFen: variant === "chess960" ? getInitialFenForVariant("standard") : undefined }),
        "g1f3", "g8f6", "f3g1", "f6g8", "g1f3", "g8f6", "f3g1", "f6g8"
      );
      expect([s.status, s.result, s.resultReason]).toEqual(["COMPLETED", "1/2-1/2", "Threefold Repetition"]);
    }
  );

  it("crazyhouse: a captured piece can be dropped and leaves the pocket", () => {
    let s = play(start("crazyhouse"), "e2e4", "d7d5", "e4d5", "d8d5");
    expect(getPockets("crazyhouse", s.fen)).toMatchObject({ white: { pawn: 1 }, black: { pawn: 1 } });
    expect(getDropDests("crazyhouse", s.fen, "pawn")).toContain("e4");
    expect(applyVariantMove(s, { from: "", to: "e4", drop: "queen" })).toBeNull();
    s = applyVariantMove(s, { from: "", to: "e4", drop: "pawn" })!;
    expect(s.moves.at(-1)).toMatchObject({ uci: "P@e4", to: "e4", color: "w" });
    expect(getPockets("crazyhouse", s.fen)!.white.pawn).toBe(0);
    expect(applyVariantMove(start("standard"), { from: "", to: "e4", drop: "pawn" })).toBeNull();
  });

  it("castles in standard and Chess960, and Hand & Brain counts castling as a King move", () => {
    const s = play(start("standard"), "e2e4", "e7e5", "g1f3", "b8c6", "f1c4", "f8c5", "e1g1");
    expect(s.moves.at(-1)!.san).toBe("O-O");
    const fen960 = "bqnr1krn/pppppppp/8/8/8/8/PPPPPPPP/1R3KR1 w KQkq - 0 1";
    const c = applyVariantMove(start("chess960", { initialFen: fen960 }), { from: "f1", to: "b1" });
    expect(c!.moves[0]!.san).toBe("O-O-O");
    expect(getFilteredLegalDestsForPieceType(fen960, "k").get("f1")).toContain("b1");
  });

  it("takeback to move zero restores both clocks, including Armageddon odds", () => {
    let s = start("standard", { baseSeconds: 300, isArmageddon: true });
    s = applyVariantMove(s, { from: "e2", to: "e4", elapsedMs: 9000 })!;
    expect(undoLastMove(s)).toMatchObject({ whiteTimeMs: 300_000, blackTimeMs: 240_000, moves: [] });
  });

  it("ignores a stray promotion piece but still requires one to promote", () => {
    expect(applyVariantMove(start("standard"), { from: "e2", to: "e4", promotion: "q" })!.moves[0]!.uci).toBe("e2e4");
    const s = start("standard", { initialFen: "7k/P7/8/8/8/8/8/K7 w - - 0 1" });
    expect(applyVariantMove(s, { from: "a7", to: "a8" })).toBeNull();
    expect(applyVariantMove(s, { from: "a7", to: "a8", promotion: "n" })!.moves[0]!.san).toBe("a8=N");
  });

  it("numbers moves and exports a replayable PGN when Black starts", () => {
    const fen = "4k3/8/8/8/8/8/4P3/4K3 b - - 0 1";
    const s = play(start("standard", { initialFen: fen }), "e8e7", "e2e4");
    expect(s.pgn).toBe("1... Ke7 2. e4");
    expect(buildGamePgn(s)).toContain(`[FEN "${fen}"]`);
  });

  it("knows who can still win on time and rejects unusable start positions", () => {
    expect(hasWinningMaterial("standard", "4k3/8/8/8/8/8/8/4K2R w - - 0 1", "b")).toBe(false);
    expect(hasWinningMaterial("standard", "4k3/8/8/8/8/8/8/4K2R w - - 0 1", "w")).toBe(true);
    expect(isPlayableFen("standard", "not a fen")).toBe(false);
    expect(isPlayableFen("standard", "8/8/8/8/8/8/8/8 w - - 0 1")).toBe(false);
    expect(isPlayableFen("horde", getInitialFenForVariant("horde"))).toBe(true);
  });
});
