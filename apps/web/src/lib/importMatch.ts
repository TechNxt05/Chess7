import { Chess } from "chess.js";

export type LocalParsedImport =
  | { kind: "pgn"; pgn: string; ply?: number; formatLabel: string }
  | { kind: "fen"; fen: string; formatLabel: string }
  | { kind: "url"; url: string; formatLabel: string };

/**
 * Parses PGN, FEN, UCI move list (including `position startpos moves ...`),
 * loose SAN moves, or external Chess.com / Lichess / Chess7 URLs.
 */
export function parseLocalChessInput(rawInput: string): LocalParsedImport | null {
  const clean = rawInput.replace(/^\uFEFF/, "").replace(/\r\n/g, "\n").trim();
  if (!clean) return null;

  // 1. URL (possibly wrapped in mobile share text)
  const urlMatch = clean.match(/https?:\/\/[^\s"'<>]+/i);
  if (urlMatch) {
    const candidate = urlMatch[0].replace(/[),.;!]+$/, "");
    if (/chess\.com|lichess\.org|chess7-one\.vercel\.app|localhost/i.test(candidate)) {
      return { kind: "url", url: candidate, formatLabel: "External Match URL" };
    }
  }

  // 2. Direct FEN
  if (/^([pnbrqkPNBRQK1-8]{1,8}\/){7}[pnbrqkPNBRQK1-8]{1,8}(\s+[wb]\s+[KQkq-]+\s+[a-h1-8-]+(\s+\d+\s+\d+)?)?$/.test(clean)) {
    try {
      // A position copied without the rest of the FEN: assume White to move, no castling.
      const c = new Chess(clean.includes(" ") ? clean : `${clean} w - - 0 1`);
      return { kind: "fen", fen: c.fen(), formatLabel: "FEN Position" };
    } catch {
      // fall through
    }
  }

  // 3. UCI `position startpos moves ...` or space-separated UCI moves (`e2e4 e7e5 g1f3`)
  let uciStartFen: string | undefined;
  let uciBody = clean;
  const posFenMatch = clean.match(/^position\s+fen\s+(.+?)\s+moves\s+(.+)$/i);
  const posStartMatch = clean.match(/^position\s+startpos\s+moves\s+(.+)$/i);
  if (posFenMatch) {
    uciStartFen = posFenMatch[1].trim();
    uciBody = posFenMatch[2].trim();
  } else if (posStartMatch) {
    uciBody = posStartMatch[1].trim();
  }

  const tokens = uciBody.split(/\s+/).filter(Boolean);
  if (
    tokens.length > 0 &&
    tokens.every((t) => /^[a-h][1-8][a-h][1-8][qrbn]?$/i.test(t))
  ) {
    try {
      const c = new Chess(uciStartFen);
      for (const tok of tokens) {
        c.move({
          from: tok.slice(0, 2).toLowerCase(),
          to: tok.slice(2, 4).toLowerCase(),
          promotion: tok.length === 5 ? tok[4].toLowerCase() : undefined,
        });
      }
      return { kind: "pgn", pgn: c.pgn(), formatLabel: "UCI Move List" };
    } catch {
      // fall through to PGN/SAN
    }
  }

  // 4. Full PGN or SAN move sequence
  try {
    const c = new Chess();
    c.loadPgn(clean);
    if (c.history().length > 0 || clean.includes("[FEN ")) {
      return { kind: "pgn", pgn: clean, formatLabel: "PGN / SAN" };
    }
  } catch {
    // Also allow branching PGNs with variations (...) or non-standard headers via MoveTree
    if (/\[\s*\w+\s+"[^"]*"\s*\]/.test(clean) || /\b1\.\s*[KQRBN]?[a-h]?[1-8]?x?[a-h][1-8]/.test(clean)) {
      return { kind: "pgn", pgn: clean, formatLabel: "PGN" };
    }
  }

  return null;
}

export async function resolveUniversalChessImport(
  rawInput: string,
  apiPostImport: (input: string) => Promise<{
    source: string;
    pgn: string;
    ply?: number;
    title?: string;
  }>
): Promise<{ pgn?: string; fen?: string; ply?: number; title?: string; formatLabel: string }> {
  const parsed = parseLocalChessInput(rawInput);
  if (!parsed) {
    throw new Error(
      "Could not recognize input. Paste a Chess.com/Lichess URL, PGN, FEN, or UCI moves (e.g. e2e4 e7e5)."
    );
  }
  if (parsed.kind === "pgn") {
    return { pgn: parsed.pgn, ply: parsed.ply, formatLabel: parsed.formatLabel };
  }
  if (parsed.kind === "fen") {
    return { fen: parsed.fen, formatLabel: parsed.formatLabel };
  }
  const res = await apiPostImport(parsed.url);
  return {
    pgn: res.pgn,
    ply: res.ply,
    title: res.title,
    formatLabel: `${res.source} URL`,
  };
}
