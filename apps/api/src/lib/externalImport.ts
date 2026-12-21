export interface ExternalImportResult {
  source: "lichess" | "lichess-study" | "chess.com" | "chess7";
  kind: "pgn";
  pgn: string;
  ply?: number;
  title?: string;
}

const CHESS_COM_TCN_CHARS =
  "abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789!?{~}(^)[_]@#$,./&-*++=";

/**
 * Decodes Chess.com's compact TCN moveList string into UCI-like { from, to, promotion? } steps.
 * Reference: standard Chess.com 2-char-per-ply TCN encoding.
 */
export function decodeChessComTcn(
  encoded: string
): Array<{ from: string; to: string; promotion?: string }> {
  const moves: Array<{ from: string; to: string; promotion?: string }> = [];
  if (!encoded || encoded.length % 2 !== 0) return moves;
  const files = "abcdefgh";
  const promoPieces = "qnrbp";

  for (let i = 0; i < encoded.length; i += 2) {
    const a = CHESS_COM_TCN_CHARS.indexOf(encoded[i]);
    const b = CHESS_COM_TCN_CHARS.indexOf(encoded[i + 1]);
    if (a < 0 || b < 0) continue;

    let toIdx = b;
    let promotion: string | undefined;

    if (toIdx > 63) {
      // Promotion encoded in high indices
      const promoIdx = Math.floor((toIdx - 64) / 3);
      const dir = (toIdx - 64) % 3; // 0 = left, 1 = straight, 2 = right (relative)
      promotion = promoPieces[promoIdx] ?? "q";
      const fromFile = a % 8;
      const fromRank = Math.floor(a / 8);
      const toRank = fromRank === 6 ? 7 : 0;
      const deltaFile = dir === 0 ? -1 : dir === 2 ? 1 : 0;
      const toFile = Math.max(0, Math.min(7, fromFile + deltaFile));
      toIdx = toRank * 8 + toFile;
    }

    const from = `${files[a % 8]}${Math.floor(a / 8) + 1}`;
    const to = `${files[toIdx % 8]}${Math.floor(toIdx / 8) + 1}`;
    moves.push({ from, to, promotion });
  }
  return moves;
}

export type ParsedExternalTarget =
  | { provider: "lichess"; gameId: string; ply?: number }
  | { provider: "lichess-study"; studyId: string; chapterId?: string }
  | { provider: "chess.com"; gameType: "live" | "daily"; gameId: string }
  | { provider: "chess7-game"; gameId: string }
  | { provider: "chess7-analysis"; pgn?: string; fen?: string; ply?: number };

export function extractFirstUrl(text: string): string | null {
  const m = text.match(/https?:\/\/[^\s"'<>]+/i);
  return m ? m[0].replace(/[),.;!]+$/, "") : null;
}

export function parseExternalChessUrl(rawInput: string): ParsedExternalTarget | null {
  const urlStr = extractFirstUrl(rawInput.trim()) ?? rawInput.trim();
  let url: URL;
  try {
    url = new URL(urlStr);
  } catch {
    return null;
  }

  const host = url.hostname.toLowerCase().replace(/^www\./, "");
  const path = url.pathname;

  if (host === "lichess.org") {
    const studyMatch = path.match(/^\/study\/([a-zA-Z0-9]{8})(?:\/([a-zA-Z0-9]{8}))?/);
    if (studyMatch) {
      return {
        provider: "lichess-study",
        studyId: studyMatch[1],
        chapterId: studyMatch[2],
      };
    }

    const exportMatch = path.match(/^\/game\/export\/([a-zA-Z0-9]{8})/);
    if (exportMatch) {
      const ply = url.hash ? Number.parseInt(url.hash.replace("#", ""), 10) : NaN;
      return {
        provider: "lichess",
        gameId: exportMatch[1],
        ply: Number.isFinite(ply) && ply >= 0 ? ply : undefined,
      };
    }

    const gameMatch = path.match(/^\/([a-zA-Z0-9]{8,12})(?:\/(?:white|black))?$/);
    if (gameMatch) {
      const ply = url.hash ? Number.parseInt(url.hash.replace("#", ""), 10) : NaN;
      return {
        provider: "lichess",
        gameId: gameMatch[1].slice(0, 8),
        ply: Number.isFinite(ply) && ply >= 0 ? ply : undefined,
      };
    }
  }

  if (host === "chess.com") {
    const m = path.match(
      /^\/(?:analysis\/)?(?:game\/(live|daily)\/|(live|daily)\/game\/)(\d+)/
    );
    if (m) {
      const gameType = (m[1] || m[2] || "live") as "live" | "daily";
      return {
        provider: "chess.com",
        gameType,
        gameId: m[3],
      };
    }
  }

  if (host === "chess7-one.vercel.app" || host === "localhost") {
    const gameMatch = path.match(/^\/game\/([^/]+)/);
    if (gameMatch) {
      return { provider: "chess7-game", gameId: gameMatch[1] };
    }
    if (path.startsWith("/analysis")) {
      const pgn = url.searchParams.get("pgn") ?? undefined;
      const fen = url.searchParams.get("fen") ?? undefined;
      const plyStr = url.searchParams.get("ply");
      const ply = plyStr !== null ? Number.parseInt(plyStr, 10) : NaN;
      if (pgn || fen) {
        return {
          provider: "chess7-analysis",
          pgn,
          fen,
          ply: Number.isFinite(ply) && ply >= 0 ? ply : undefined,
        };
      }
    }
  }

  return null;
}

const USER_AGENT = "Chess7/1.0 (https://chess7-one.vercel.app)";

export async function fetchExternalChessPgn(
  target: ParsedExternalTarget
): Promise<ExternalImportResult> {
  if (target.provider === "lichess") {
    const endpoint = `https://lichess.org/game/export/${target.gameId}?clocks=true&evals=false&opening=true`;
    const res = await fetch(endpoint, {
      headers: { Accept: "application/x-chess-pgn", "User-Agent": USER_AGENT },
    });
    if (!res.ok) {
      throw new Error(`Lichess returned HTTP ${res.status} for game ${target.gameId}.`);
    }
    const pgn = (await res.text()).trim();
    if (!pgn) throw new Error("Lichess returned an empty PGN.");
    return {
      source: "lichess",
      kind: "pgn",
      pgn,
      ply: target.ply,
      title: `Lichess Game ${target.gameId}`,
    };
  }

  if (target.provider === "lichess-study") {
    const path = target.chapterId
      ? `${target.studyId}/${target.chapterId}.pgn`
      : `${target.studyId}.pgn`;
    const res = await fetch(`https://lichess.org/api/study/${path}?clocks=true`, {
      headers: { Accept: "application/x-chess-pgn", "User-Agent": USER_AGENT },
    });
    if (!res.ok) {
      throw new Error(`Lichess Study returned HTTP ${res.status} (study may be private).`);
    }
    const pgn = (await res.text()).trim();
    if (!pgn) throw new Error("Lichess Study returned an empty PGN.");
    return {
      source: "lichess-study",
      kind: "pgn",
      pgn,
      title: `Lichess Study ${target.studyId}`,
    };
  }

  if (target.provider === "chess.com") {
    const cbUrl = `https://www.chess.com/callback/${target.gameType}/game/${target.gameId}`;
    const cbRes = await fetch(cbUrl, {
      headers: { Accept: "application/json", "User-Agent": USER_AGENT },
    });
    if (!cbRes.ok) {
      throw new Error(
        `Chess.com returned HTTP ${cbRes.status}. Try copying the PGN directly from Chess.com Share → PGN.`
      );
    }

    const data = (await cbRes.json()) as {
      game?: {
        moveList?: string;
        pgnHeaders?: Record<string, string | number>;
      };
      players?: {
        top?: { username?: string };
        bottom?: { username?: string };
      };
    };

    const headers = data.game?.pgnHeaders ?? {};
    const white = String(headers.White ?? data.players?.bottom?.username ?? "");
    const black = String(headers.Black ?? data.players?.top?.username ?? "");
    const dateStr = String(headers.Date ?? "");
    const dateMatch = dateStr.match(/^(\d{4})\.(\d{2})\.\d{2}$/);

    // 1) Try official PubAPI monthly archive for complete PGN + clocks
    const candidateUser = white || black;
    if (candidateUser && dateMatch) {
      const archiveUrl = `https://api.chess.com/pub/player/${encodeURIComponent(
        candidateUser.toLowerCase()
      )}/games/${dateMatch[1]}/${dateMatch[2]}`;
      const archRes = await fetch(archiveUrl, {
        headers: { Accept: "application/json", "User-Agent": USER_AGENT },
      }).catch(() => null);
      if (archRes?.ok) {
        const archData = (await archRes.json()) as {
          games?: Array<{ url?: string; pgn?: string }>;
        };
        const match = archData.games?.find(
          (g) => g.url?.endsWith(`/${target.gameId}`) && g.pgn
        );
        if (match?.pgn) {
          return {
            source: "chess.com",
            kind: "pgn",
            pgn: match.pgn.trim(),
            title: `Chess.com ${white || "White"} vs ${black || "Black"}`,
          };
        }
      }
    }

    // 2) Fallback: reconstruct PGN from callback pgnHeaders + TCN moveList
    if (data.game?.moveList) {
      const { Chess } = await import("chess.js");
      const chess = new Chess(
        typeof headers.FEN === "string" ? headers.FEN : undefined
      );
      const steps = decodeChessComTcn(data.game.moveList);
      for (const s of steps) {
        try {
          chess.move({ from: s.from, to: s.to, promotion: s.promotion });
        } catch {
          break;
        }
      }
      for (const [k, v] of Object.entries(headers)) {
        chess.setHeader(k, String(v));
      }
      return {
        source: "chess.com",
        kind: "pgn",
        pgn: chess.pgn(),
        title: `Chess.com ${white || "White"} vs ${black || "Black"}`,
      };
    }

    throw new Error(
      "Could not extract moves from Chess.com game. Please copy & paste the PGN directly."
    );
  }

  if (target.provider === "chess7-analysis") {
    if (target.pgn) {
      return {
        source: "chess7",
        kind: "pgn",
        pgn: target.pgn,
        ply: target.ply,
        title: "Chess7 Analysis",
      };
    }
    if (target.fen) {
      return {
        source: "chess7",
        kind: "pgn",
        pgn: `[FEN "${target.fen}"]\n[SetUp "1"]\n\n*`,
        ply: 0,
        title: "Chess7 Position",
      };
    }
  }

  throw new Error("Unsupported external chess URL.");
}
