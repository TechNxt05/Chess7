import { describe, expect, it } from "vitest";
import {
  applyBrainPick,
  applyHandMove,
  createHandBrainRoom,
} from "./routes.js";

describe("Hand & Brain 2v2 state machine", () => {
  it("enforces Brain pick -> Hand move filtering and rejects wrong piece types", () => {
    const room = createHandBrainRoom({ baseSeconds: 300, incrementSeconds: 3 });
    room.seats.wBrain = { playerId: "wb", name: "Alice", rating: 1400, isBot: false };
    room.seats.wHand = { playerId: "wh", name: "Bob", rating: 1420, isBot: false };
    room.seats.bBrain = { playerId: "bb", name: "Cara", rating: 1390, isBot: false };
    room.seats.bHand = { playerId: "bh", name: "Dan", rating: 1410, isBot: false };
    room.status = "LIVE";

    // Hand cannot move before Brain picks
    expect(applyHandMove(room, "wh", "e2", "e4").ok).toBe(false);

    // Brain cannot pick Queen from starting position (no legal Queen moves)
    expect(applyBrainPick(room, "wb", "q").ok).toBe(false);

    // Brain picks Knight ('n') -> g1/b1 highlighted
    expect(applyBrainPick(room, "wb", "n").ok).toBe(true);
    expect(room.phase).toBe("HAND");
    expect(room.highlightedSquares).toEqual(["b1", "g1"]);

    // Hand cannot play a pawn move when Brain picked Knight
    expect(applyHandMove(room, "wh", "e2", "e4").ok).toBe(false);

    // Hand plays Nf3 -> turn switches to Black Brain
    expect(applyHandMove(room, "wh", "g1", "f3").ok).toBe(true);
    expect(room.turn).toBe("b");
    expect(room.phase).toBe("BRAIN");
    expect(room.selectedPieceType).toBeNull();
  });
});
