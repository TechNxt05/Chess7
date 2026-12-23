import { describe, expect, it } from "vitest";
import { pairRound, roundCount, type PlayedGame, type TournamentFormat } from "./pairing.js";

function run(format: TournamentFormat, n: number, rounds: number) {
  const players = Array.from({ length: n }, (_, i) => ({ id: `p${i}`, score: 0 }));
  const history: PlayedGame[] = [];
  const perRound: PlayedGame[][] = [];
  for (let r = 1; r <= roundCount(format, rounds, n); r++) {
    const games = pairRound(format, r, players, history).map((p) => ({
      whitePlayerId: p.white,
      blackPlayerId: p.black,
    }));
    for (const g of games) players.find((p) => p.id === g.whitePlayerId)!.score += 1;
    history.push(...games);
    perRound.push(games);
  }
  return { history, perRound };
}
const key = (g: PlayedGame) => [g.whitePlayerId, g.blackPlayerId].sort().join("-");

describe("tournament pairings", () => {
  it.each([2, 3, 4, 5, 8, 9])("round robin with %i players: everyone meets once", (n) => {
    const { history, perRound } = run("ROUND_ROBIN", n, 1);
    const real = history.filter((g) => g.blackPlayerId);
    expect(real).toHaveLength((n * (n - 1)) / 2);
    expect(new Set(real.map(key)).size).toBe(real.length);
    for (const round of perRound) {
      const seen = round.flatMap((g) => [g.whitePlayerId, g.blackPlayerId]).filter(Boolean);
      expect(new Set(seen).size).toBe(n);
    }
  });

  it.each([[8, 5], [7, 5], [6, 5], [16, 7]])("swiss with %i players, %i rounds: no rematches, byes shared", (n, r) => {
    const { history } = run("SWISS", n, r);
    const real = history.filter((g) => g.blackPlayerId);
    expect(new Set(real.map(key)).size).toBe(real.length);
    const byes = history.filter((g) => !g.blackPlayerId).map((g) => g.whitePlayerId);
    expect(new Set(byes).size).toBe(byes.length);
  });

  it("arena keeps pairing everyone even when rematches are unavoidable", () => {
    const { perRound } = run("ARENA", 4, 8);
    expect(perRound).toHaveLength(8);
    expect(perRound.every((g) => g.length === 2)).toBe(true);
  });
});
