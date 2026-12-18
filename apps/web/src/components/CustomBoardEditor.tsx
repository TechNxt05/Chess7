"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { Brain, Bot, Eraser, Link2, RotateCcw, Trash2 } from "lucide-react";

type PieceCode = "K" | "Q" | "R" | "B" | "N" | "P" | "k" | "q" | "r" | "b" | "n" | "p";
type Tool = PieceCode | "ERASE";

const PIECE_UNICODE: Record<PieceCode, string> = {
  K: "♔",
  Q: "♕",
  R: "♖",
  B: "♗",
  N: "♘",
  P: "♙",
  k: "♚",
  q: "♛",
  r: "♜",
  b: "♝",
  n: "♞",
  p: "♟",
};

const WHITE_PIECES: PieceCode[] = ["K", "Q", "R", "B", "N", "P"];
const BLACK_PIECES: PieceCode[] = ["k", "q", "r", "b", "n", "p"];
const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = [8, 7, 6, 5, 4, 3, 2, 1];

function fenToGrid(fen: string): Record<string, PieceCode> {
  const boardPart = fen.split(" ")[0] || "";
  const rows = boardPart.split("/");
  const out: Record<string, PieceCode> = {};
  for (let r = 0; r < 8 && r < rows.length; r++) {
    let f = 0;
    for (const ch of rows[r]) {
      if (ch >= "1" && ch <= "8") {
        f += Number(ch);
      } else if (ch in PIECE_UNICODE && f < 8) {
        const sq = `${FILES[f]}${8 - r}`;
        out[sq] = ch as PieceCode;
        f += 1;
      }
    }
  }
  return out;
}

function gridToFen(
  grid: Record<string, PieceCode>,
  turn: "w" | "b",
  castling: { K: boolean; Q: boolean; k: boolean; q: boolean }
): string {
  const rows: string[] = [];
  for (const rank of RANKS) {
    let row = "";
    let empty = 0;
    for (const file of FILES) {
      const p = grid[`${file}${rank}`];
      if (p) {
        if (empty > 0) {
          row += String(empty);
          empty = 0;
        }
        row += p;
      } else {
        empty += 1;
      }
    }
    if (empty > 0) row += String(empty);
    rows.push(row);
  }
  const cStr =
    `${castling.K ? "K" : ""}${castling.Q ? "Q" : ""}${castling.k ? "k" : ""}${castling.q ? "q" : ""}` ||
    "-";
  return `${rows.join("/")} ${turn} ${cStr} - 0 1`;
}

const STANDARD_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1";
const KINGS_ONLY_FEN = "4k3/8/8/8/8/8/8/4K3 w - - 0 1";
const QUEEN_ODDS_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNB1KBNR w KQkq - 0 1";
const ROOK_ODDS_FEN = "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1";
const ENDGAME_KR_FEN = "4k3/8/8/8/8/8/R7/4K3 w - - 0 1";

export function CustomBoardEditor({
  onChallengeWithFen,
  onPlayBotWithFen,
}: {
  onChallengeWithFen: (fen: string) => void;
  onPlayBotWithFen: (fen: string) => void;
}) {
  const [grid, setGrid] = useState<Record<string, PieceCode>>(() => fenToGrid(STANDARD_FEN));
  const [turn, setTurn] = useState<"w" | "b">("w");
  const [castling, setCastling] = useState({ K: true, Q: true, k: true, q: true });
  const [tool, setTool] = useState<Tool>("Q");

  const fen = useMemo(() => gridToFen(grid, turn, castling), [grid, turn, castling]);

  const validationError = useMemo(() => {
    const vals = Object.values(grid);
    if (!vals.includes("K")) return "White King (♔) is required.";
    if (!vals.includes("k")) return "Black King (♚) is required.";
    try {
      new Chess(fen);
      return null;
    } catch (e) {
      return e instanceof Error ? e.message : "Invalid chess position";
    }
  }, [grid, fen]);

  const applyPreset = (presetFen: string) => {
    setGrid(fenToGrid(presetFen));
    const parts = presetFen.split(" ");
    setTurn(parts[1] === "b" ? "b" : "w");
    const c = parts[2] || "-";
    setCastling({
      K: c.includes("K"),
      Q: c.includes("Q"),
      k: c.includes("k"),
      q: c.includes("q"),
    });
  };

  const handleSquareClick = (sq: string) => {
    setGrid((prev) => {
      const next = { ...prev };
      if (tool === "ERASE") {
        delete next[sq];
      } else if (next[sq] === tool) {
        delete next[sq];
      } else {
        next[sq] = tool;
      }
      return next;
    });
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      {/* Interactive 8x8 Piece-Setter Board */}
      <div className="lg:col-span-6">
        <div className="mx-auto aspect-square w-full max-w-[460px] overflow-hidden rounded-2xl border-2 border-amber-400/40 shadow-2xl">
          <div className="grid h-full w-full grid-cols-8 grid-rows-8">
            {RANKS.map((rank, rIdx) =>
              FILES.map((file, fIdx) => {
                const sq = `${file}${rank}`;
                const isLight = (rIdx + fIdx) % 2 === 0;
                const piece = grid[sq];
                const isWhitePiece = piece ? piece === piece.toUpperCase() : false;
                return (
                  <button
                    key={sq}
                    type="button"
                    onClick={() => handleSquareClick(sq)}
                    className={`relative flex items-center justify-center text-3xl sm:text-4xl transition hover:brightness-110 ${
                      isLight ? "bg-[#f0d9b5]" : "bg-[#b58863]"
                    }`}
                  >
                    {piece && (
                      <span
                        className={`select-none leading-none drop-shadow ${
                          isWhitePiece ? "text-white drop-shadow-[0_1px_2px_rgba(0,0,0,0.9)]" : "text-slate-950"
                        }`}
                      >
                        {PIECE_UNICODE[piece]}
                      </span>
                    )}
                    {fIdx === 0 && (
                      <span className="pointer-events-none absolute left-0.5 top-0.5 text-[9px] font-bold text-slate-700/80">
                        {rank}
                      </span>
                    )}
                    {rIdx === 7 && (
                      <span className="pointer-events-none absolute bottom-0.5 right-1 text-[9px] font-bold text-slate-700/80">
                        {file}
                      </span>
                    )}
                  </button>
                );
              })
            )}
          </div>
        </div>
      </div>

      {/* Piece Palette, Presets & Challenge Controls */}
      <div className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.03] p-5 lg:col-span-6">
        <div>
          <h2 className="text-base font-black text-white">Custom Board &amp; Piece Setter</h2>
          <p className="text-xs text-slate-400">
            Select a piece (or Eraser) and tap any square to place or remove pieces, then challenge a friend!
          </p>
        </div>

        {/* White Pieces */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase text-slate-400">White Pieces</div>
          <div className="grid grid-cols-6 gap-1.5">
            {WHITE_PIECES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setTool(p)}
                className={`rounded-xl py-2 text-2xl transition ${
                  tool === p
                    ? "bg-amber-400 text-slate-950 shadow"
                    : "border border-white/10 bg-white/5 text-white hover:bg-white/15"
                }`}
              >
                {PIECE_UNICODE[p]}
              </button>
            ))}
          </div>
        </div>

        {/* Black Pieces + Eraser */}
        <div className="space-y-2">
          <div className="text-[11px] font-bold uppercase text-slate-400">Black Pieces &amp; Remove</div>
          <div className="grid grid-cols-7 gap-1.5">
            {BLACK_PIECES.map((p) => (
              <button
                key={p}
                type="button"
                onClick={() => setTool(p)}
                className={`rounded-xl py-2 text-2xl transition ${
                  tool === p
                    ? "bg-amber-400 text-slate-950 shadow"
                    : "border border-white/10 bg-white/5 text-slate-200 hover:bg-white/15"
                }`}
              >
                {PIECE_UNICODE[p]}
              </button>
            ))}
            <button
              type="button"
              onClick={() => setTool("ERASE")}
              title="Remove piece"
              className={`flex items-center justify-center rounded-xl py-2 transition ${
                tool === "ERASE"
                  ? "bg-rose-500 text-white shadow"
                  : "border border-rose-500/30 bg-rose-500/10 text-rose-300 hover:bg-rose-500/20"
              }`}
            >
              <Eraser className="h-5 w-5" />
            </button>
          </div>
        </div>

        {/* Quick Presets */}
        <div className="flex flex-wrap gap-1.5">
          <button
            type="button"
            onClick={() => applyPreset(STANDARD_FEN)}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/20"
          >
            <RotateCcw className="h-3 w-3" /> Standard
          </button>
          <button
            type="button"
            onClick={() => applyPreset(KINGS_ONLY_FEN)}
            className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-white hover:bg-white/20"
          >
            <Trash2 className="h-3 w-3" /> Clear (Kings Only)
          </button>
          <button
            type="button"
            onClick={() => applyPreset(QUEEN_ODDS_FEN)}
            className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-white/20"
          >
            Queen Odds
          </button>
          <button
            type="button"
            onClick={() => applyPreset(ROOK_ODDS_FEN)}
            className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-white/20"
          >
            Rook Odds
          </button>
          <button
            type="button"
            onClick={() => applyPreset(ENDGAME_KR_FEN)}
            className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-cyan-300 hover:bg-white/20"
          >
            K+R vs K
          </button>
        </div>

        {/* Turn & Castling */}
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-xs">
          <div className="flex items-center gap-2">
            <span className="font-bold text-slate-400">Turn:</span>
            <button
              type="button"
              onClick={() => setTurn("w")}
              className={`rounded-lg px-2.5 py-1 font-bold ${
                turn === "w" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
              }`}
            >
              White
            </button>
            <button
              type="button"
              onClick={() => setTurn("b")}
              className={`rounded-lg px-2.5 py-1 font-bold ${
                turn === "b" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
              }`}
            >
              Black
            </button>
          </div>

          <div className="flex items-center gap-1.5">
            <span className="font-bold text-slate-400">Castle:</span>
            {(["K", "Q", "k", "q"] as const).map((flag) => (
              <button
                key={flag}
                type="button"
                onClick={() => setCastling((c) => ({ ...c, [flag]: !c[flag] }))}
                className={`h-7 w-7 rounded-lg font-mono text-xs font-bold ${
                  castling[flag] ? "bg-emerald-500/20 text-emerald-300 border border-emerald-400/40" : "bg-white/5 text-slate-500"
                }`}
              >
                {flag}
              </button>
            ))}
          </div>
        </div>

        <div className="rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 font-mono text-[10px] text-slate-300 break-all">
          {fen}
        </div>

        {validationError && (
          <p className="rounded-xl border border-rose-500/30 bg-rose-500/10 px-3 py-2 text-xs font-bold text-rose-300">
            {validationError}
          </p>
        )}

        <div className="grid gap-2 sm:grid-cols-3">
          <button
            type="button"
            disabled={Boolean(validationError)}
            onClick={() => onChallengeWithFen(fen)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl bg-amber-400 px-3 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
          >
            <Link2 className="h-3.5 w-3.5" /> Challenge Friend
          </button>
          <button
            type="button"
            disabled={Boolean(validationError)}
            onClick={() => onPlayBotWithFen(fen)}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-white/15 bg-white/10 px-3 py-2.5 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-50"
          >
            <Bot className="h-3.5 w-3.5" /> Play vs Bot
          </button>
          <Link
            href={`/analysis?fen=${encodeURIComponent(fen)}`}
            className="inline-flex items-center justify-center gap-1.5 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-2.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20"
          >
            <Brain className="h-3.5 w-3.5" /> Analyze Board
          </Link>
        </div>
      </div>
    </div>
  );
}
