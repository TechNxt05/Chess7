import { describe, expect, it } from "vitest";
import {
  addOrFollowMove,
  createMoveTreeFromMoves,
  exportMoveTreeToPgn,
  importPgnToMoveTree,
  INITIAL_STANDARD_FEN,
  updateNodeAnnotation,
} from "./moveTree";

describe("MoveTree Multi-Branch PGN Export & Round-Trip Import", () => {
  it("exports nested variations, comments, NAGs, and classifications without flattening", () => {
    let tree = createMoveTreeFromMoves(INITIAL_STANDARD_FEN, [], {
      headers: {
        Event: "World Championship Analysis",
        White: "Gukesh",
        Black: "Ding",
        Result: "1-0",
      },
      result: "1-0",
    });

    // 1. e4
    const m1 = addOrFollowMove(tree, tree.rootId, { from: "e2", to: "e4" })!;
    tree = updateNodeAnnotation(m1.tree, m1.nodeId, {
      comment: "King's pawn opening",
      classification: "BOOK",
    });

    // 1... e5 (main)
    const m2 = addOrFollowMove(tree, m1.nodeId, { from: "e7", to: "e5" })!;
    tree = m2.tree;

    // 1... c5 (variation 1)
    const m2Alt = addOrFollowMove(tree, m1.nodeId, { from: "c7", to: "c5" })!;
    tree = updateNodeAnnotation(m2Alt.tree, m2Alt.nodeId, {
      nags: [5, 14], // !? and arbitrary NAG $14
      comment: "Sicilian Defense",
    });

    // 2. Nf3 inside variation 1
    const m2AltCont = addOrFollowMove(tree, m2Alt.nodeId, { from: "g1", to: "f3" })!;
    tree = m2AltCont.tree;

    // 2. c3 (nested sub-variation inside Sicilian)
    const m2AltNested = addOrFollowMove(tree, m2Alt.nodeId, { from: "c2", to: "c3" })!;
    tree = updateNodeAnnotation(m2AltNested.tree, m2AltNested.nodeId, {
      classification: "INTERESTING",
      comment: "Alapin",
    });

    // 2. Nf3 on main line
    const m3 = addOrFollowMove(tree, m2.nodeId, { from: "g1", to: "f3" })!;
    tree = updateNodeAnnotation(m3.tree, m3.nodeId, {
      classification: "BRILLIANT",
    });

    const pgn = exportMoveTreeToPgn(tree);
    expect(pgn).toContain('[Event "World Championship Analysis"]');
    expect(pgn).toContain("1. e4 {[%cls BOOK] King's pawn opening} 1... e5");
    expect(pgn).toContain("(1... c5 $5 $14 {Sicilian Defense} 2. Nf3 (2. c3 $5 {Alapin}))");
    expect(pgn).toContain("2. Nf3 $3 1-0");

    // Round-trip import
    const reimported = importPgnToMoveTree(pgn);
    expect(reimported).not.toBeNull();
    const reExported = exportMoveTreeToPgn(reimported!);

    expect(reExported).toContain("1. e4 {[%cls BOOK] King's pawn opening} 1... e5");
    expect(reExported).toContain("(1... c5 $5 $14 {Sicilian Defense} 2. Nf3 (2. c3 $5 {Alapin}))");
    expect(reExported).toContain("2. Nf3 $3 1-0");
  });

  it("preserves custom FEN, SetUp, and Variant headers across round-trip", () => {
    const customFen = "r1bqkbnr/pppp1ppp/2n5/4p3/2B1P3/5N2/PPPP1PPP/RNBQK2R b KQkq - 3 3";
    let tree = createMoveTreeFromMoves(customFen, [], {
      variant: "Chess960",
      result: "*",
    });
    const m1 = addOrFollowMove(tree, tree.rootId, { from: "g8", to: "f6" })!;
    tree = updateNodeAnnotation(m1.tree, m1.nodeId, {
      classification: "BLUNDER",
      nags: [4, 146],
    });

    const pgn = exportMoveTreeToPgn(tree);
    expect(pgn).toContain('[SetUp "1"]');
    expect(pgn).toContain(`[FEN "${customFen}"]`);
    expect(pgn).toContain('[Variant "Chess960"]');
    expect(pgn).toContain("3... Nf6 $4 $146");

    const reimported = importPgnToMoveTree(pgn)!;
    expect(reimported.nodes[reimported.rootId]?.fenAfter).toBe(customFen);
    expect(reimported.variant).toBe("Chess960");
    const firstMoveId = reimported.nodes[reimported.rootId]?.children[0]!;
    expect(reimported.nodes[firstMoveId]?.nags).toEqual([4, 146]);
    expect(reimported.nodes[firstMoveId]?.classification).toBe("BLUNDER");
  });
});
