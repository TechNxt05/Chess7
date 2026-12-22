import { Chess } from "chess.js";
import type { DnaGameInput } from "./chessDna";

export type PrepConfidence = "LOW" | "MODERATE" | "HIGH";

export interface OpeningLineSummary {
  key: string;
  openingName: string;
  color: "w" | "b";
  sanLine: string;
  uciLine: string[];
  lastFen: string;
  count: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  confidence: PrepConfidence;
}

export interface PrepWeakness {
  openingName: string;
  color: "w" | "b";
  sanLine: string;
  count: number;
  winRate: number;
  confidence: PrepConfidence;
  note: string;
}

export interface OpponentPrepReport {
  targetName: string;
  totalGames: number;
  whiteGames: number;
  blackGames: number;
  overallConfidence: PrepConfidence;
  confidenceNote: string;
  whiteLines: OpeningLineSummary[];
  blackLines: OpeningLineSummary[];
  evidenceWeaknesses: PrepWeakness[];
  repertoireGaps: string[];
}

export interface MasterDatabaseComparison {
  source: "Lichess Masters" | "Lichess Open DB";
  openingName: string | null;
  totalGames: number;
  moves: Array<{
    uci: string;
    san: string;
    total: number;
    whitePct: number;
    drawPct: number;
    blackPct: number;
  }>;
}

export function getConfidenceLevel(sampleCount: number): PrepConfidence {
  if (sampleCount >= 20) return "HIGH";
  if (sampleCount >= 5) return "MODERATE";
  return "LOW";
}

function outcomeScore(result: string | null, color: "w" | "b"): "W" | "D" | "L" {
  if (!result) return "D";
  const r = result.trim();
  if (r === "1/2-1/2" || r === "0.5-0.5") return "D";
  if (r === "1-0") return color === "w" ? "W" : "L";
  if (r === "0-1") return color === "b" ? "W" : "L";
  return "D";
}

export async function fetchLichessPublicGames(
  username: string,
  maxGames = 30
): Promise<DnaGameInput[]> {
  const clean = username.trim();
  if (!clean) return [];

  const url = `https://lichess.org/api/games/user/${encodeURIComponent(clean)}?max=${Math.min(50, Math.max(5, maxGames))}&moves=true&opening=true&pgnInJson=true`;
  const res = await fetch(url, {
    headers: { Accept: "application/x-ndjson" },
  });
  if (!res.ok) {
    throw new Error(`Lichess API returned ${res.status} for user "${clean}"`);
  }

  const text = await res.text();
  const lines = text.split("\n").map((l) => l.trim()).filter(Boolean);
  const games: DnaGameInput[] = [];
  const targetLower = clean.toLowerCase();

  for (let i = 0; i < lines.length; i++) {
    try {
      const g = JSON.parse(lines[i]!) as {
        id?: string;
        winner?: "white" | "black";
        status?: string;
        opening?: { eco?: string; name?: string };
        moves?: string;
        players?: {
          white?: { user?: { name?: string } };
          black?: { user?: { name?: string } };
        };
      };
      const whiteName = g.players?.white?.user?.name ?? "White";
      const blackName = g.players?.black?.user?.name ?? "Black";
      const userColor: "w" | "b" =
        blackName.toLowerCase() === targetLower ? "b" : "w";

      const result =
        g.winner === "white"
          ? "1-0"
          : g.winner === "black"
            ? "0-1"
            : "1/2-1/2";

      const sanTokens = (g.moves ?? "").split(/\s+/).filter(Boolean);
      const chess = new Chess();
      const moves: NonNullable<DnaGameInput["moves"]> = [];
      for (let p = 0; p < sanTokens.length; p++) {
        const applied = chess.move(sanTokens[p]!);
        if (!applied) break;
        moves.push({
          ply: p + 1,
          color: applied.color,
          san: applied.san,
          uci: `${applied.from}${applied.to}${applied.promotion ?? ""}`,
        });
      }

      if (moves.length === 0) continue;

      games.push({
        id: g.id ?? `lichess-${i}`,
        userColor,
        whiteName,
        blackName,
        result,
        openingName: g.opening?.name ?? "Unclassified Opening",
        moves,
      });
    } catch {
      // skip malformed NDJSON line
    }
  }

  return games;
}

export async function fetchChessComPublicGames(
  username: string,
  maxGames = 20
): Promise<DnaGameInput[]> {
  const clean = username.trim().toLowerCase();
  if (!clean) return [];

  const archRes = await fetch(
    `https://api.chess.com/pub/player/${encodeURIComponent(clean)}/games/archives`
  );
  if (!archRes.ok) {
    throw new Error(`Chess.com API returned ${archRes.status} for user "${clean}"`);
  }
  const archData = (await archRes.json()) as { archives?: string[] };
  const archives = archData.archives ?? [];
  if (archives.length === 0) return [];

  const latestUrl = archives[archives.length - 1]!;
  const gamesRes = await fetch(latestUrl);
  if (!gamesRes.ok) {
    throw new Error(`Chess.com archive returned ${gamesRes.status}`);
  }
  const gamesData = (await gamesRes.json()) as {
    games?: Array<{
      url?: string;
      pgn?: string;
      white?: { username?: string; result?: string };
      black?: { username?: string; result?: string };
    }>;
  };

  const rawGames = (gamesData.games ?? []).slice(-Math.min(40, Math.max(5, maxGames))).reverse();
  const parsed: DnaGameInput[] = [];

  for (let i = 0; i < rawGames.length; i++) {
    const g = rawGames[i]!;
    if (!g.pgn) continue;
    try {
      const c = new Chess();
      c.loadPgn(g.pgn);
      const hist = c.history({ verbose: true });
      if (hist.length === 0) continue;

      const whiteName = g.white?.username ?? "White";
      const blackName = g.black?.username ?? "Black";
      const userColor: "w" | "b" = blackName.toLowerCase() === clean ? "b" : "w";
      const result =
        g.white?.result === "win"
          ? "1-0"
          : g.black?.result === "win"
            ? "0-1"
            : "1/2-1/2";

      parsed.push({
        id: g.url ?? `chesscom-${i}`,
        userColor,
        whiteName,
        blackName,
        result,
        openingName: "Chess.com Game",
        moves: hist.map((m, p) => ({
          ply: p + 1,
          color: m.color,
          san: m.san,
          uci: `${m.from}${m.to}${m.promotion ?? ""}`,
        })),
      });
    } catch {
      // skip malformed PGN
    }
  }

  return parsed;
}

export function buildOpeningIntelligenceReport(
  targetName: string,
  games: DnaGameInput[]
): OpponentPrepReport {
  const overallConfidence = getConfidenceLevel(games.length);
  const confidenceNote =
    games.length === 0
      ? "No games loaded yet."
      : overallConfidence === "LOW"
        ? `Low sample size (${games.length} game${games.length === 1 ? "" : "s"}). Do not treat small-sample outcomes as a reliable playing style.`
        : overallConfidence === "MODERATE"
          ? `Moderate sample size (${games.length} games). Major opening choices are visible; rarer sub-variations remain tentative.`
          : `High sample size (${games.length} games). Recurring opening tendencies and outcome rates are statistically meaningful.`;

  let whiteGames = 0;
  let blackGames = 0;

  const lineMap = new Map<
    string,
    {
      openingName: string;
      color: "w" | "b";
      sanLine: string;
      uciLine: string[];
      lastFen: string;
      count: number;
      wins: number;
      draws: number;
      losses: number;
    }
  >();

  for (const g of games) {
    if (g.userColor === "w") whiteGames++;
    else blackGames++;

    const moves = g.moves ?? [];
    if (moves.length === 0) continue;

    // Group by first 6 plies (3 full moves) to surface recurring opening setups
    const prefix = moves.slice(0, 6);
    const chess = new Chess();
    const sanTokens: string[] = [];
    const uciLine: string[] = [];

    for (let i = 0; i < prefix.length; i++) {
      const m = prefix[i]!;
      try {
        const applied = chess.move({
          from: m.uci.slice(0, 2),
          to: m.uci.slice(2, 4),
          promotion: m.uci.length > 4 ? (m.uci[4] as "q" | "r" | "b" | "n") : undefined,
        });
        if (!applied) break;
        if (i % 2 === 0) {
          sanTokens.push(`${Math.floor(i / 2) + 1}. ${applied.san}`);
        } else {
          sanTokens.push(applied.san);
        }
        uciLine.push(`${applied.from}${applied.to}${applied.promotion ?? ""}`);
      } catch {
        break;
      }
    }

    if (uciLine.length === 0) continue;
    const sanLine = sanTokens.join(" ");
    const key = `${g.userColor}:${uciLine.join("-")}`;
    const outcome = outcomeScore(g.result, g.userColor);

    const existing = lineMap.get(key) ?? {
      openingName: g.openingName?.trim() || "Custom Opening",
      color: g.userColor,
      sanLine,
      uciLine,
      lastFen: chess.fen(),
      count: 0,
      wins: 0,
      draws: 0,
      losses: 0,
    };
    existing.count++;
    if (outcome === "W") existing.wins++;
    else if (outcome === "D") existing.draws++;
    else existing.losses++;
    lineMap.set(key, existing);
  }

  const allLines: OpeningLineSummary[] = Array.from(lineMap.entries())
    .map(([key, v]) => ({
      key,
      openingName: v.openingName,
      color: v.color,
      sanLine: v.sanLine,
      uciLine: v.uciLine,
      lastFen: v.lastFen,
      count: v.count,
      wins: v.wins,
      draws: v.draws,
      losses: v.losses,
      winRate: Math.round(((v.wins + v.draws * 0.5) / v.count) * 100),
      confidence: getConfidenceLevel(v.count),
    }))
    .sort((a, b) => b.count - a.count);

  const whiteLines = allLines.filter((l) => l.color === "w");
  const blackLines = allLines.filter((l) => l.color === "b");

  // Strict anti-fabrication rule: only flag weaknesses with >= 3 games and <= 42% score
  const evidenceWeaknesses: PrepWeakness[] = allLines
    .filter((l) => l.count >= 3 && l.winRate <= 42)
    .map((l) => ({
      openingName: l.openingName,
      color: l.color,
      sanLine: l.sanLine,
      count: l.count,
      winRate: l.winRate,
      confidence: l.confidence,
      note: `Scored only ${l.winRate}% across ${l.count} games (${l.wins}W-${l.draws}D-${l.losses}L) as ${l.color === "w" ? "White" : "Black"}.`,
    }));

  const repertoireGaps: string[] = [];
  if (whiteGames >= 5) {
    const firstMoves = new Set(whiteLines.map((l) => l.uciLine[0]));
    if (firstMoves.size === 1) {
      repertoireGaps.push(
        `Predictable White repertoire: 100% of ${whiteGames} White games start with the same opening move.`
      );
    }
  }
  if (blackGames >= 5 && blackLines.length <= 2) {
    repertoireGaps.push(
      `Narrow Black repertoire: only ${blackLines.length} distinct opening setup(s) observed across ${blackGames} Black games.`
    );
  }
  if (games.length > 0 && evidenceWeaknesses.length === 0) {
    repertoireGaps.push(
      games.length < 5
        ? "Sample too small to confirm recurring opening weaknesses (need >=3 games in a specific line)."
        : "No statistically weak recurring lines (<=42% with >=3 games) detected in this sample."
    );
  }

  return {
    targetName: targetName.trim() || "Target Player",
    totalGames: games.length,
    whiteGames,
    blackGames,
    overallConfidence,
    confidenceNote,
    whiteLines,
    blackLines,
    evidenceWeaknesses,
    repertoireGaps,
  };
}

export async function compareLineWithMasters(
  fen: string
): Promise<MasterDatabaseComparison | null> {
  const query = async (
    base: string,
    source: MasterDatabaseComparison["source"]
  ): Promise<MasterDatabaseComparison | null> => {
    try {
      const res = await fetch(`${base}?fen=${encodeURIComponent(fen)}`);
      if (!res.ok) return null;
      const data = (await res.json()) as {
        opening?: { eco?: string; name?: string } | null;
        white?: number;
        draws?: number;
        black?: number;
        moves?: Array<{
          uci: string;
          san: string;
          white: number;
          draws: number;
          black: number;
        }>;
      };
      const moves = (data.moves ?? []).slice(0, 6).map((m) => {
        const total = m.white + m.draws + m.black;
        return {
          uci: m.uci,
          san: m.san,
          total,
          whitePct: total > 0 ? Math.round((m.white / total) * 100) : 0,
          drawPct: total > 0 ? Math.round((m.draws / total) * 100) : 0,
          blackPct: total > 0 ? Math.round((m.black / total) * 100) : 0,
        };
      });
      const totalGames = (data.white ?? 0) + (data.draws ?? 0) + (data.black ?? 0);
      if (totalGames === 0 && moves.length === 0) return null;
      return {
        source,
        openingName: data.opening?.name ?? null,
        totalGames,
        moves,
      };
    } catch {
      return null;
    }
  };

  const masters = await query("https://explorer.lichess.ovh/masters", "Lichess Masters");
  if (masters && masters.totalGames >= 5) return masters;
  return await query("https://explorer.lichess.ovh/lichess", "Lichess Open DB");
}
