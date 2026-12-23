export type TournamentFormat = "SWISS" | "ARENA" | "ROUND_ROBIN";

export interface PairingPlayer {
  id: string;
  score: number;
}
export interface PlayedGame {
  whitePlayerId: string;
  /** Null for a bye. */
  blackPlayerId: string | null;
}
export interface Pairing {
  white: string;
  /** Null for a bye. */
  black: string | null;
}

/** Rounds that will really be played: a round robin is fixed by the number of players. */
export function roundCount(format: TournamentFormat, rounds: number, players: number): number {
  const everyoneOnce = players % 2 === 0 ? players - 1 : players;
  if (format === "ROUND_ROBIN") return everyoneOnce;
  // A Swiss longer than a round robin would only repeat opponents.
  return format === "SWISS" ? Math.min(rounds, everyoneOnce) : rounds;
}

export function pairRound(
  format: TournamentFormat,
  round: number,
  players: PairingPlayer[],
  history: PlayedGame[]
): Pairing[] {
  const whites = new Map<string, number>();
  for (const g of history) {
    if (!g.blackPlayerId) continue;
    whites.set(g.whitePlayerId, (whites.get(g.whitePlayerId) ?? 0) + 1);
    whites.set(g.blackPlayerId, (whites.get(g.blackPlayerId) ?? 0) - 1);
  }
  /** The player who has had White less often gets it now. */
  const colors = (a: string, b: string): Pairing => {
    const diff = (whites.get(a) ?? 0) - (whites.get(b) ?? 0);
    const aWhite = diff === 0 ? round % 2 === 1 : diff < 0;
    return aWhite ? { white: a, black: b } : { white: b, black: a };
  };

  if (format === "ROUND_ROBIN") {
    const ids: Array<string | null> = players.map((p) => p.id);
    if (ids.length % 2) ids.push(null);
    // Circle method: the first player stays, everyone else rotates one step per round.
    const rest = ids.slice(1);
    const shift = (round - 1) % rest.length;
    const order = [ids[0]!, ...rest.slice(shift), ...rest.slice(0, shift)];
    const out: Pairing[] = [];
    for (let i = 0; i < order.length / 2; i++) {
      const a = order[i] ?? null;
      const b = order[order.length - 1 - i] ?? null;
      if (a && b) out.push(colors(a, b));
      else out.push({ white: (a ?? b)!, black: null });
    }
    return out;
  }

  const met = new Set(history.flatMap((g) => (g.blackPlayerId ? [`${g.whitePlayerId}|${g.blackPlayerId}`, `${g.blackPlayerId}|${g.whitePlayerId}`] : [])));
  const byes = new Map<string, number>();
  for (const g of history) if (!g.blackPlayerId) byes.set(g.whitePlayerId, (byes.get(g.whitePlayerId) ?? 0) + 1);

  const ranked = [...players].sort((a, b) => b.score - a.score);
  const out: Pairing[] = [];
  if (ranked.length % 2) {
    // The bye goes to the lowest-ranked player who has had the fewest.
    const fewest = Math.min(...ranked.map((p) => byes.get(p.id) ?? 0));
    const idx = ranked.map((p) => (byes.get(p.id) ?? 0) === fewest).lastIndexOf(true);
    out.push({ white: ranked.splice(idx, 1)[0]!.id, black: null });
  }

  // Backtrack to avoid rematches, with a budget so large fields stay fast.
  let budget = 20_000;
  const solve = (pool: PairingPlayer[]): Array<[string, string]> | null => {
    if (pool.length === 0) return [];
    if (budget-- <= 0) return null;
    const [first, ...others] = pool;
    for (let i = 0; i < others.length; i++) {
      if (met.has(`${first!.id}|${others[i]!.id}`)) continue;
      const tail = solve([...others.slice(0, i), ...others.slice(i + 1)]);
      if (tail) return [[first!.id, others[i]!.id], ...tail];
    }
    return null;
  };
  let pairs = solve(ranked);
  if (!pairs) {
    pairs = [];
    for (let i = 0; i < ranked.length; i += 2) pairs.push([ranked[i]!.id, ranked[i + 1]!.id]);
  }
  return [...pairs.map(([a, b]) => colors(a, b)), ...out];
}
