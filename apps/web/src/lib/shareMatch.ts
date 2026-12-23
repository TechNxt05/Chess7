import { parseFenPieces } from "@chess7/chess-engine";

export interface ShareMoveItem {
  ply: number;
  moveNumber?: number;
  color: "w" | "b";
  san: string;
  from?: string;
  to?: string;
  whiteTimeMs?: number;
  blackTimeMs?: number;
}

export interface SharePgnOptions {
  event?: string;
  site?: string;
  date?: string;
  whiteName: string;
  blackName: string;
  whiteElo?: number | string;
  blackElo?: number | string;
  result?: string;
  timeControl?: string;
  termination?: string | null;
  variant?: string;
  initialFen?: string;
  moves: ShareMoveItem[];
  includeTimestamps?: boolean;
}

export function formatClkTag(ms: number | undefined): string | null {
  if (typeof ms !== "number" || !Number.isFinite(ms) || ms < 0) return null;
  const totalSec = Math.floor(ms / 1000);
  const h = Math.floor(totalSec / 3600);
  const m = Math.floor((totalSec % 3600) / 60);
  const s = totalSec % 60;
  return `${h}:${String(m).padStart(2, "0")}:${String(s).padStart(2, "0")}`;
}

export function buildShareablePgn(opts: SharePgnOptions): string {
  const dateStr = opts.date ?? new Date().toISOString().slice(0, 10).replace(/-/g, ".");
  const result = opts.result ?? "*";
  const headers: string[] = [
    `[Event "${opts.event ?? "Live Chess"}"]`,
    `[Site "${opts.site ?? "Chess7"}"]`,
    `[Date "${dateStr}"]`,
    `[Round "?"]`,
    `[White "${opts.whiteName}"]`,
    `[Black "${opts.blackName}"]`,
    `[Result "${result}"]`,
  ];

  if (opts.timeControl) headers.push(`[TimeControl "${opts.timeControl}"]`);
  if (opts.whiteElo !== undefined) headers.push(`[WhiteElo "${opts.whiteElo}"]`);
  if (opts.blackElo !== undefined) headers.push(`[BlackElo "${opts.blackElo}"]`);
  if (opts.termination) headers.push(`[Termination "${opts.termination}"]`);
  if (opts.variant && opts.variant.toLowerCase() !== "standard") {
    headers.push(`[Variant "${opts.variant}"]`);
  }
  if (
    opts.initialFen &&
    opts.initialFen !== "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1"
  ) {
    headers.push(`[SetUp "1"]`);
    headers.push(`[FEN "${opts.initialFen}"]`);
  }

  const tokens: string[] = [];
  for (let i = 0; i < opts.moves.length; i++) {
    const m = opts.moves[i]!;
    const num = m.moveNumber ?? Math.ceil(m.ply / 2);
    if (m.color === "w") {
      tokens.push(`${num}. ${m.san}`);
    } else if (i === 0) {
      tokens.push(`${num}... ${m.san}`);
    } else {
      tokens.push(m.san);
    }

    if (opts.includeTimestamps) {
      const clk = formatClkTag(m.color === "w" ? m.whiteTimeMs : m.blackTimeMs);
      if (clk) {
        tokens.push(`{[%clk ${clk}]}`);
      }
    }
  }

  const body = tokens.length > 0 ? `${tokens.join(" ")} ${result}` : result;
  return `${headers.join("\n")}\n\n${body}`;
}

export function buildEmbedIframeSnippet(opts: {
  shareUrl: string;
  orientation?: "white" | "black";
  coordinates?: boolean;
  puzzleMode?: boolean;
  width?: number;
  height?: number;
}): string {
  // While rendering on the server there is no page address yet, only a path.
  const url = new URL(opts.shareUrl, "https://chess7-one.vercel.app");
  if (opts.orientation) url.searchParams.set("orientation", opts.orientation);
  if (opts.coordinates === false) url.searchParams.set("coords", "0");
  if (opts.puzzleMode) url.searchParams.set("puzzle", "1");
  url.searchParams.set("embed", "1");

  const w = opts.width ?? 520;
  const h = opts.height ?? 580;
  return `<iframe src="${url.toString()}" width="${w}" height="${h}" style="border:0;border-radius:12px;overflow:hidden;" allowtransparency="true" loading="lazy"></iframe>`;
}

const UNICODE_PIECES: Record<string, string> = {
  wk: "♔", wq: "♕", wr: "♖", wb: "♗", wn: "♘", wp: "♙",
  bk: "♚", bq: "♛", br: "♜", bb: "♝", bn: "♞", bp: "♟",
};

export function drawChessDiagramOnCanvas(
  canvas: HTMLCanvasElement,
  opts: {
    fen: string;
    orientation?: "white" | "black";
    lightSq?: string;
    darkSq?: string;
    highlightSq?: string;
    lastMove?: [string, string] | null;
    whiteName?: string;
    blackName?: string;
    result?: string;
    coordinates?: boolean;
  }
): void {
  const w = 720;
  const headerH = 44;
  const footerH = 44;
  const boardSize = 720;
  canvas.width = w;
  canvas.height = boardSize + headerH + footerH;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  const lightSq = opts.lightSq ?? "#eeeed2";
  const darkSq = opts.darkSq ?? "#769656";
  const highlightSq = opts.highlightSq ?? "rgba(246, 246, 105, 0.72)";
  const flipped = opts.orientation === "black";
  const sq = boardSize / 8;

  // Background
  ctx.fillStyle = "#0f172a";
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  // Top & bottom player bars
  ctx.fillStyle = "#f8fafc";
  ctx.font = "bold 18px sans-serif";
  const topName = flipped ? opts.whiteName ?? "White" : opts.blackName ?? "Black";
  const botName = flipped ? opts.blackName ?? "Black" : opts.whiteName ?? "White";
  ctx.fillText(topName, 18, 28);
  ctx.fillText(botName, 18, headerH + boardSize + 28);

  if (opts.result) {
    ctx.fillStyle = "#fbbf24";
    ctx.font = "bold 16px monospace";
    ctx.textAlign = "right";
    ctx.fillText(opts.result, w - 18, headerH + boardSize + 28);
    ctx.textAlign = "left";
  }

  // Reads the placement only, so every variant works (reserves, no kings, extra pawns...).
  const pieces = parseFenPieces(opts.fen);

  for (let r = 0; r < 8; r++) {
    for (let c = 0; c < 8; c++) {
      const boardR = flipped ? 7 - r : r;
      const boardC = flipped ? 7 - c : c;
      const sqName = `${String.fromCharCode(97 + boardC)}${8 - boardR}`;
      const isLight = (boardR + boardC) % 2 === 0;
      const x = c * sq;
      const y = headerH + r * sq;

      ctx.fillStyle = isLight ? lightSq : darkSq;
      ctx.fillRect(x, y, sq, sq);

      if (opts.lastMove && (opts.lastMove[0] === sqName || opts.lastMove[1] === sqName)) {
        ctx.fillStyle = highlightSq;
        ctx.fillRect(x, y, sq, sq);
      }

      if (opts.coordinates !== false) {
        ctx.fillStyle = isLight ? darkSq : lightSq;
        ctx.font = "bold 12px monospace";
        if (c === 0) ctx.fillText(String(8 - boardR), x + 4, y + 14);
        if (r === 7) ctx.fillText(String.fromCharCode(97 + boardC), x + sq - 12, y + sq - 5);
      }

      const piece = pieces.get(sqName);
      if (piece) {
        const key = `${piece.color}${piece.type}`;
        ctx.font = `${Math.round(sq * 0.74)}px serif`;
        ctx.textAlign = "center";
        ctx.textBaseline = "middle";
        if (piece.color === "w") {
          ctx.lineWidth = 2.5;
          ctx.strokeStyle = "#0f172a";
          ctx.strokeText(UNICODE_PIECES[key] ?? "", x + sq / 2, y + sq / 2 + 2);
          ctx.fillStyle = "#ffffff";
        } else {
          ctx.fillStyle = "#0f172a";
        }
        ctx.fillText(UNICODE_PIECES[key] ?? "", x + sq / 2, y + sq / 2 + 2);
        ctx.textAlign = "left";
        ctx.textBaseline = "alphabetic";
      }
    }
  }
}
