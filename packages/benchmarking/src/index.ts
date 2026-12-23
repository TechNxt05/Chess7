export interface EloEstimate {
  elo: number;
  ciLower: number;
  ciUpper: number;
  isProvisional: boolean;
  scorePct: number;
}

export function estimateEloWithCI(
  wins: number,
  draws: number,
  losses: number,
  baselineElo = 1500
): EloEstimate {
  const total = wins + draws + losses;
  if (total === 0) {
    return { elo: baselineElo, ciLower: baselineElo - 400, ciUpper: baselineElo + 400, isProvisional: true, scorePct: 0 };
  }
  const score = (wins + 0.5 * draws) / total;
  const clamped = Math.max(0.01, Math.min(0.99, score));
  const diff = -400 * Math.log10(1 / clamped - 1);
  const elo = Math.round(baselineElo + diff);

  // Wald-style standard error approximation for score -> Elo margin
  const se = Math.sqrt((clamped * (1 - clamped)) / total);
  const lowScore = Math.max(0.01, clamped - 1.96 * se);
  const highScore = Math.min(0.99, clamped + 1.96 * se);
  const ciLower = Math.round(baselineElo - 400 * Math.log10(1 / lowScore - 1));
  const ciUpper = Math.round(baselineElo - 400 * Math.log10(1 / highScore - 1));

  return {
    elo,
    ciLower,
    ciUpper,
    isProvisional: total < 15,
    scorePct: Math.round(score * 1000) / 10,
  };
}

export interface TournamentPairing {
  round: number;
  whiteModelId: string;
  blackModelId: string;
}

export function generateRoundRobinPairings(
  modelIds: string[],
  doubleRoundRobin = true
): TournamentPairing[] {
  const list = [...modelIds];
  if (list.length < 2) return [];
  if (list.length % 2 === 1) list.push("__BYE__");

  const n = list.length;
  const rounds = n - 1;
  const pairings: TournamentPairing[] = [];

  for (let r = 0; r < rounds; r++) {
    for (let i = 0; i < n / 2; i++) {
      const a = list[i];
      const b = list[n - 1 - i];
      if (a === "__BYE__" || b === "__BYE__") continue;
      const swap = (r + i) % 2 === 1;
      pairings.push({
        round: r + 1,
        whiteModelId: swap ? b : a,
        blackModelId: swap ? a : b,
      });
    }
    const fixed = list[0];
    const rotated = [fixed, list[n - 1], ...list.slice(1, n - 1)];
    for (let k = 0; k < n; k++) list[k] = rotated[k];
  }

  if (doubleRoundRobin) {
    const firstLegCount = pairings.length;
    for (let i = 0; i < firstLegCount; i++) {
      const p = pairings[i];
      pairings.push({
        round: p.round + rounds,
        whiteModelId: p.blackModelId,
        blackModelId: p.whiteModelId,
      });
    }
  }

  return pairings;
}

export function computePercentile(values: number[], pct: number): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const idx = Math.min(sorted.length - 1, Math.max(0, Math.ceil((pct / 100) * sorted.length) - 1));
  return sorted[idx];
}

export function toCsv(rows: Array<Record<string, unknown>>): string {
  if (rows.length === 0) return "";
  const headers = Object.keys(rows[0]);
  const escape = (v: unknown) => {
    const s = v == null ? "" : String(v);
    return s.includes(",") || s.includes('"') || s.includes("\n")
      ? `"${s.replace(/"/g, '""')}"`
      : s;
  };
  return [
    headers.join(","),
    ...rows.map((row) => headers.map((h) => escape(row[h])).join(",")),
  ].join("\n");
}

/** Models that can play whole games. Chat models (Gemini, Groq, OpenRouter) only comment. */
export const COMPETITOR_MODELS: Record<string, string> = {
  "stockfish-wasm": "Stockfish 19 (Browser)",
  laya: "Laya",
  jev: "Jev",
  "stockfish-native": "Stockfish 19 (Worker)",
  lc0: "Lc0",
  maia: "Maia",
  berserk: "Berserk",
};

/**
 * A competitor id is a model id. The browser engine may carry a skill level from 0 to 20
 * ("stockfish-wasm:5"), so opponents of different strength exist without any server engine.
 */
export function parseCompetitor(id: unknown): { modelId: string; skill?: number } | null {
  if (typeof id !== "string") return null;
  if (Object.hasOwn(COMPETITOR_MODELS, id)) return { modelId: id };
  const m = /^stockfish-wasm:(\d|1\d|20)$/.exec(id);
  return m ? { modelId: "stockfish-wasm", skill: Number(m[1]) } : null;
}

export function competitorLabel(id: string): string {
  const parsed = parseCompetitor(id);
  if (!parsed) return id;
  const name = COMPETITOR_MODELS[parsed.modelId];
  return parsed.skill === undefined ? name : `Stockfish 19 (Skill ${parsed.skill})`;
}
