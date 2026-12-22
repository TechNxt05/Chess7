import type { FastifyInstance } from "fastify";
import { Chess } from "chess.js";

export interface ParsedMasterGame {
  id: string;
  event: string;
  date: string;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  pgn: string;
  moveCount: number;
}

/**
 * Splits a multi-game PGN bundle (from Lichess Broadcasts) into individual verified GM games,
 * preserving exact header names without ever guessing or fabricating player names.
 */
export function parseMultiGameBroadcastPgn(rawPgn: string, maxGames = 30): ParsedMasterGame[] {
  const clean = rawPgn.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  if (!clean) return [];

  const chunks = clean.split(/\n{2,}(?=\[Event\s+")/);
  const games: ParsedMasterGame[] = [];

  for (let i = 0; i < chunks.length && games.length < maxGames; i++) {
    const chunk = chunks[i].trim();
    if (!chunk) continue;
    try {
      const c = new Chess();
      c.loadPgn(chunk);
      const history = c.history();
      if (history.length < 10) continue;
      const headers = c.header();
      const white = headers.White?.trim();
      const black = headers.Black?.trim();
      if (!white || !black || white === "?" || black === "?") continue;

      games.push({
        id: `gm_${i}_${white.slice(0, 6)}_${black.slice(0, 6)}`.replace(/[^a-zA-Z0-9_]/g, ""),
        event: headers.Event || "Official GM Broadcast",
        date: headers.Date || "",
        white,
        black,
        whiteElo: headers.WhiteElo || undefined,
        blackElo: headers.BlackElo || undefined,
        result: headers.Result || "*",
        pgn: chunk,
        moveCount: history.length,
      });
    } catch {
      // skip malformed game chunk
    }
  }
  return games;
}

const USER_AGENT = "Chess7/1.0 (https://chess7-one.vercel.app)";

export async function registerMasterGamesRoutes(app: FastifyInstance): Promise<void> {
  app.get("/api/master-games/broadcasts", async (_req, reply) => {
    try {
      const res = await fetch("https://lichess.org/api/broadcast?nb=12", {
        headers: { Accept: "application/x-ndjson, application/json", "User-Agent": USER_AGENT },
      });
      if (!res.ok) {
        return reply.code(502).send({ error: `Lichess Broadcast API returned HTTP ${res.status}` });
      }
      const text = await res.text();
      // Lichess returns NDJSON lines
      const broadcasts: Array<{
        id: string;
        name: string;
        roundId?: string;
        roundName?: string;
        url?: string;
      }> = [];

      for (const line of text.split("\n")) {
        const trimmed = line.trim();
        if (!trimmed) continue;
        try {
          const obj = JSON.parse(trimmed) as {
            tour?: { id?: string; name?: string; url?: string };
            rounds?: Array<{ id?: string; name?: string; finished?: boolean; ongoing?: boolean }>;
          };
          if (!obj.tour?.id || !obj.tour?.name) continue;
          const activeRound =
            obj.rounds?.find((r) => r.finished || r.ongoing) ?? obj.rounds?.[0];
          if (!activeRound?.id) continue;
          broadcasts.push({
            id: obj.tour.id,
            name: obj.tour.name,
            roundId: activeRound.id,
            roundName: activeRound.name,
            url: obj.tour.url,
          });
        } catch {
          // ignore malformed line
        }
      }
      return { broadcasts };
    } catch (err) {
      return reply.code(500).send({
        error: err instanceof Error ? err.message : "Failed to load broadcasts",
      });
    }
  });

  app.get("/api/master-games/round/:roundId", async (req, reply) => {
    const { roundId } = req.params as { roundId: string };
    try {
      const res = await fetch(
        `https://lichess.org/api/broadcast/round/${encodeURIComponent(roundId)}.pgn`,
        {
          headers: { Accept: "application/x-chess-pgn", "User-Agent": USER_AGENT },
        }
      );
      if (!res.ok) {
        return reply.code(502).send({ error: `Lichess returned HTTP ${res.status}` });
      }
      const pgnText = await res.text();
      const games = parseMultiGameBroadcastPgn(pgnText, 30);
      return { roundId, games };
    } catch (err) {
      return reply.code(500).send({
        error: err instanceof Error ? err.message : "Failed to fetch round PGN",
      });
    }
  });
}
