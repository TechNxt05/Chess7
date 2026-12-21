import { describe, expect, it } from "vitest";
import { createBughouseRoom, playBughouseRoomMove } from "./routes.js";

describe("Bughouse 2v2 room logic", () => {
  it("transfers captures across boards and ends entire match when either board checkmates", () => {
    const room = createBughouseRoom({ baseSeconds: 180, incrementSeconds: 0 });
    room.seats.aWhite = { playerId: "a1", name: "A1", rating: 1400, isBot: false };
    room.seats.aBlack = { playerId: "b1", name: "B1", rating: 1400, isBot: false };
    room.seats.bBlack = { playerId: "a2", name: "A2", rating: 1400, isBot: false };
    room.seats.bWhite = { playerId: "b2", name: "B2", rating: 1400, isBot: false };
    room.status = "LIVE";

    // Play 1. e4 d5 2. exd5 on Board A -> A1 captures pawn -> A2 (Board B Black) gets +1 pawn
    expect(playBughouseRoomMove(room, "a1", "A", { kind: "normal", from: "e2", to: "e4" }).ok).toBe(true);
    expect(playBughouseRoomMove(room, "b1", "A", { kind: "normal", from: "d7", to: "d5" }).ok).toBe(true);
    expect(playBughouseRoomMove(room, "a1", "A", { kind: "normal", from: "e4", to: "d5" }).ok).toBe(true);

    expect(room.boardB.pockets.black.pawn).toBe(1);
    expect(room.boardA.pockets.white.pawn).toBe(0);

    // Fool's mate on Board B -> Team A (A2) wins entire match
    expect(playBughouseRoomMove(room, "b2", "B", { kind: "normal", from: "f2", to: "f3" }).ok).toBe(true);
    expect(playBughouseRoomMove(room, "a2", "B", { kind: "normal", from: "e7", to: "e5" }).ok).toBe(true);
    expect(playBughouseRoomMove(room, "b2", "B", { kind: "normal", from: "g2", to: "g4" }).ok).toBe(true);
    expect(playBughouseRoomMove(room, "a2", "B", { kind: "normal", from: "d8", to: "h4" }).ok).toBe(true);

    expect(room.status).toBe("COMPLETED");
    expect(room.winnerTeam).toBe("A");
    expect(room.decidedOnBoard).toBe("B");
  });
});
