import { describe, expect, it } from "vitest";
import {
  applyBughouseMove,
  createInitialBughouseBoard,
  getBughouseLegalMoves,
} from "./bughouse.js";

describe("Bughouse dual-board rules", () => {
  it("transfers captured pieces from Board A White to Board B Black (partner)", () => {
    // Board A: White Queen on d4 can capture Black Knight on f6
    const boardAFen = "4k3/8/5n2/8/3Q4/8/8/4K3 w - - 0 1";
    const boardB = createInitialBughouseBoard();

    const res = applyBughouseMove({
      sourceFen: boardAFen,
      partnerFen: boardB.fen,
      move: { kind: "normal", from: "d4", to: "f6" },
    });

    expect(res).not.toBeNull();
    expect(res!.transferredRole).toBe("knight");
    // Board A White pocket remains 0; Board B Black pocket gets +1 knight!
    expect(res!.sourceBoard.pockets.white.knight).toBe(0);
    expect(res!.partnerBoard.pockets.black.knight).toBe(1);
  });

  it("transfers a captured promoted Queen (~) as a Pawn", () => {
    // Black Queen on f6 is a promoted pawn (q~ in Crazyhouse FEN)
    const boardAFen = "4k3/8/5q~2/8/3Q4/8/8/4K3 w - - 0 1";
    const boardB = createInitialBughouseBoard();

    const res = applyBughouseMove({
      sourceFen: boardAFen,
      partnerFen: boardB.fen,
      move: { kind: "normal", from: "d4", to: "f6" },
    });

    expect(res).not.toBeNull();
    expect(res!.transferredRole).toBe("pawn");
    expect(res!.partnerBoard.pockets.black.pawn).toBe(1);
    expect(res!.partnerBoard.pockets.black.queen).toBe(0);
  });

  it("forbids dropping pawns on rank 1 or 8 and allows blocking check with a drop", () => {
    // White King on e1 is in check from Black Rook on e8; White has 1 pawn & 1 bishop in pocket
    const fen = "4r2k/8/8/8/8/8/8/4K3[PB] w - - 0 1";
    const legal = getBughouseLegalMoves(fen);

    // Only drops on e2..e7 block the check; e8/rank1 are excluded for pawns
    expect(legal.dropDests.pawn).not.toContain("e8");
    expect(legal.dropDests.pawn).not.toContain("a1");
    expect(legal.dropDests.pawn).toContain("e2");
    expect(legal.dropDests.bishop).toContain("e5");
  });
});

describe("Bughouse castling", () => {
  const start = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR[] w KQkq - 0 1";
  const play = (fen: string, from: string, to: string) =>
    applyBughouseMove({ sourceFen: fen, partnerFen: start, move: { kind: "normal", from, to } })!;

  it("castling onto the rook does not send that rook to the partner", () => {
    const r = play("4k3/8/8/8/8/8/8/4K2R[] w K - 0 1", "e1", "h1");
    expect(r.san).toBe("O-O");
    expect(r.transferredRole).toBeNull();
  });
});
