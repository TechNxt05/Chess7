"use client";

import React, { useEffect, useRef, useState } from "react";
import { Chessground } from "chessground";
import type { Api } from "chessground/api";
import type { Config } from "chessground/config";
import type { Key } from "chessground/types";
import type { DrawShape } from "chessground/draw";
import { useChess7Theme } from "./ThemeContext";

export interface SquareBadge {
  square: string;
  symbol: string;
  label?: string;
  bgClass?: string;
}

interface Chess7BoardProps {
  fen: string;
  orientation?: "white" | "black";
  turnColor?: "white" | "black";
  movableColor?: "white" | "black" | "both" | "none";
  dests?: Map<string, string[]>;
  lastMove?: [string, string] | null;
  checkColor?: "white" | "black" | false;
  arrows?: Array<{ orig: string; dest: string; brush?: string }>;
  squareBadge?: SquareBadge | null;
  onMove?: (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => void;
  premovable?: boolean;
  showCoordinates?: boolean;
  blindfoldMode?: "OFF" | "FULL" | "OPPONENT_ONLY";
  fogVisibleSquares?: Set<string> | null;
}

export function Chess7Board({
  fen,
  orientation = "white",
  turnColor = "white",
  movableColor = "both",
  dests,
  lastMove = null,
  checkColor = false,
  arrows = [],
  squareBadge = null,
  onMove,
  premovable = true,
  showCoordinates = true,
  blindfoldMode = "OFF",
  fogVisibleSquares = null,
}: Chess7BoardProps) {
  const containerRef = useRef<HTMLDivElement | null>(null);
  const apiRef = useRef<Api | null>(null);
  const { theme, pieceFilter, pieceStyleId } = useChess7Theme();
  const [pendingPromo, setPendingPromo] = useState<{ from: string; to: string } | null>(null);
  const onMoveRef = useRef(onMove);
  onMoveRef.current = onMove;

  useEffect(() => {
    if (!containerRef.current) return;
    const cg = Chessground(containerRef.current, {
      fen,
      orientation,
      turnColor,
      coordinates: showCoordinates,
      premovable: { enabled: premovable },
      draggable: { enabled: true, showGhost: true },
      highlight: { lastMove: true, check: true },
      movable: {
        free: !dests,
        color: movableColor === "none" ? undefined : movableColor,
        dests: dests as Map<Key, Key[]> | undefined,
        showDests: true,
        events: {
          after: (orig, dest) => {
            const rank = dest[1];
            const piece = cg.state.pieces.get(dest as Key);
            if (piece?.role === "pawn" && (rank === "8" || rank === "1")) {
              setPendingPromo({ from: orig, to: dest });
              return;
            }
            onMoveRef.current?.(orig, dest);
          },
        },
      },
    });
    apiRef.current = cg;
    const ro = new ResizeObserver(() => {
      cg.redrawAll();
    });
    ro.observe(containerRef.current);
    return () => {
      ro.disconnect();
      cg.destroy();
      apiRef.current = null;
    };
  }, []);

  useEffect(() => {
    const cg = apiRef.current;
    if (!cg) return;
    const shapes: DrawShape[] = arrows.map((a) => ({
      orig: a.orig as Key,
      dest: a.dest as Key,
      brush: a.brush || "green",
    }));
    const cfg: Config = {
      fen,
      orientation,
      turnColor,
      coordinates: showCoordinates,
      check: checkColor === false ? false : checkColor,
      lastMove: lastMove ? [lastMove[0] as Key, lastMove[1] as Key] : undefined,
      premovable: { enabled: premovable },
      movable: {
        free: !dests,
        color: movableColor === "none" ? undefined : movableColor,
        dests: dests as Map<Key, Key[]> | undefined,
        showDests: true,
      },
      drawable: { autoShapes: shapes },
    };
    cg.set(cfg);
    if (premovable && movableColor !== "none" && turnColor === movableColor) {
      cg.playPremove();
    }
  }, [fen, orientation, turnColor, movableColor, dests, lastMove, checkColor, arrows, premovable, showCoordinates]);

  const svgUrl = `data:image/svg+xml;utf8,${encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 8 8" shape-rendering="crispEdges">${Array.from(
      { length: 64 }
    )
      .map((_, idx) => {
        const x = idx % 8;
        const y = Math.floor(idx / 8);
        const isLight = (x + y) % 2 === 0;
        return `<rect x="${x}" y="${y}" width="1" height="1" fill="${isLight ? theme.lightSq : theme.darkSq}"/>`;
      })
      .join("")}</svg>`
  )}`;

  return (
    <div className="relative mx-auto w-full min-w-0 max-w-[480px] select-none">
      <style>{`
        .chess7-cg-wrap, .chess7-cg-wrap cg-container {
          max-width: 100% !important;
        }
        .chess7-cg-wrap cg-board {
          background-image: url("${svgUrl}") !important;
          background-size: 100% 100% !important;
        }
        .chess7-cg-wrap cg-board square.last-move {
          background-color: ${theme.highlightLast} !important;
        }
        .chess7-cg-wrap cg-board square.selected {
          background-color: rgba(34, 197, 94, 0.42) !important;
        }
        .chess7-cg-wrap cg-board square.move-dest {
          background: radial-gradient(rgba(15, 23, 42, 0.36) 22%, rgba(0, 0, 0, 0) 24%) !important;
        }
        .chess7-cg-wrap cg-board square.oc.move-dest {
          background: radial-gradient(transparent 0%, transparent 76%, rgba(15, 23, 42, 0.38) 78%) !important;
        }
        .chess7-cg-wrap cg-board square.move-dest:hover {
          background: rgba(34, 197, 94, 0.28) !important;
        }
        .chess7-cg-wrap piece {
          filter: ${pieceFilter};
        }
        .chess7-cg-wrap coords {
          color: ${theme.coordColor} !important;
          font-weight: 700;
        }
        ${
          blindfoldMode === "FULL"
            ? `.chess7-cg-wrap piece { opacity: 0 !important; }`
            : blindfoldMode === "OPPONENT_ONLY"
              ? `.chess7-cg-wrap piece.${orientation === "white" ? "black" : "white"} { opacity: 0 !important; }`
              : ""
        }
        ${
          pieceStyleId === "real_chaturanga"
            ? `
          .chess7-cg-wrap piece { background-size: contain !important; background-repeat: no-repeat !important; background-position: center !important; }
          .chess7-cg-wrap piece.king.white { background-image: url("/pieces/real-chaturanga/wK.png") !important; }
          .chess7-cg-wrap piece.queen.white { background-image: url("/pieces/real-chaturanga/wQ.png") !important; }
          .chess7-cg-wrap piece.rook.white { background-image: url("/pieces/real-chaturanga/wR.png") !important; }
          .chess7-cg-wrap piece.bishop.white { background-image: url("/pieces/real-chaturanga/wB.png") !important; }
          .chess7-cg-wrap piece.knight.white { background-image: url("/pieces/real-chaturanga/wN.png") !important; }
          .chess7-cg-wrap piece.pawn.white { background-image: url("/pieces/real-chaturanga/wP.png") !important; }
          .chess7-cg-wrap piece.king.black { background-image: url("/pieces/real-chaturanga/bK.png") !important; }
          .chess7-cg-wrap piece.queen.black { background-image: url("/pieces/real-chaturanga/bQ.png") !important; }
          .chess7-cg-wrap piece.rook.black { background-image: url("/pieces/real-chaturanga/bR.png") !important; }
          .chess7-cg-wrap piece.bishop.black { background-image: url("/pieces/real-chaturanga/bB.png") !important; }
          .chess7-cg-wrap piece.knight.black { background-image: url("/pieces/real-chaturanga/bN.png") !important; }
          .chess7-cg-wrap piece.pawn.black { background-image: url("/pieces/real-chaturanga/bP.png") !important; }
        `
            : pieceStyleId === "royal_3d"
            ? `
          .chess7-cg-wrap piece.king.white { background-image: url("/pieces/royal-3d/wK.svg") !important; }
          .chess7-cg-wrap piece.queen.white { background-image: url("/pieces/royal-3d/wQ.svg") !important; }
          .chess7-cg-wrap piece.rook.white { background-image: url("/pieces/royal-3d/wR.svg") !important; }
          .chess7-cg-wrap piece.bishop.white { background-image: url("/pieces/royal-3d/wB.svg") !important; }
          .chess7-cg-wrap piece.knight.white { background-image: url("/pieces/royal-3d/wN.svg") !important; }
          .chess7-cg-wrap piece.pawn.white { background-image: url("/pieces/royal-3d/wP.svg") !important; }
          .chess7-cg-wrap piece.king.black { background-image: url("/pieces/royal-3d/bK.svg") !important; }
          .chess7-cg-wrap piece.queen.black { background-image: url("/pieces/royal-3d/bQ.svg") !important; }
          .chess7-cg-wrap piece.rook.black { background-image: url("/pieces/royal-3d/bR.svg") !important; }
          .chess7-cg-wrap piece.bishop.black { background-image: url("/pieces/royal-3d/bB.svg") !important; }
          .chess7-cg-wrap piece.knight.black { background-image: url("/pieces/royal-3d/bN.svg") !important; }
          .chess7-cg-wrap piece.pawn.black { background-image: url("/pieces/royal-3d/bP.svg") !important; }
        `
            : ""
        }
      `}</style>

      <div
        className={`chess7-cg-wrap relative aspect-square w-full min-w-0 max-w-full overflow-hidden rounded-2xl ${theme.borderClass}`}
      >
        {theme.watermark && (
          <div className="pointer-events-none absolute inset-0 z-10 flex items-center justify-center text-7xl font-black tracking-tighter text-white/[0.08]">
            {theme.watermark}
          </div>
        )}
        <div ref={containerRef} className="aspect-square w-full" />
        {fogVisibleSquares && (
          <div className="pointer-events-none absolute inset-0 z-10 grid grid-cols-8 grid-rows-8">
            {Array.from({ length: 64 }, (_, i) => {
              const row = Math.floor(i / 8);
              const col = i % 8;
              const fileIdx = orientation === "white" ? col : 7 - col;
              const rankNum = orientation === "white" ? 8 - row : row + 1;
              const sq = `${String.fromCharCode(97 + fileIdx)}${rankNum}`;
              const visible = fogVisibleSquares.has(sq);
              return (
                <div
                  key={sq}
                  aria-hidden="true"
                  className={visible ? "bg-transparent" : "bg-slate-950/95 border border-slate-900/50"}
                />
              );
            })}
          </div>
        )}
        {squareBadge && (() => {
          const sq = squareBadge.square;
          const fileIdx = sq.charCodeAt(0) - 97;
          const rankIdx = Number(sq[1]) - 1;
          if (fileIdx < 0 || fileIdx > 7 || rankIdx < 0 || rankIdx > 7) return null;
          const col = orientation === "white" ? fileIdx : 7 - fileIdx;
          const row = orientation === "white" ? 7 - rankIdx : rankIdx;
          return (
            <div
              className="pointer-events-none absolute z-20"
              style={{
                left: `${col * 12.5}%`,
                top: `${row * 12.5}%`,
                width: "12.5%",
                height: "12.5%",
              }}
              title={squareBadge.label}
            >
              <span
                className={`absolute right-0.5 top-0.5 flex h-5 w-5 items-center justify-center rounded-full text-[10px] font-black leading-none shadow-md ring-2 ring-white/90 sm:h-6 sm:w-6 sm:text-[11px] ${
                  squareBadge.bgClass ?? "bg-[#81b64c] text-white"
                }`}
              >
                {squareBadge.symbol}
              </span>
            </div>
          );
        })()}
      </div>

      {pendingPromo && (
        <div className="mt-2 flex items-center justify-center gap-2 rounded-xl border border-amber-400/40 bg-slate-900 p-2 text-white shadow-lg">
          <span className="text-xs font-bold text-amber-300">Promote:</span>
          {(["q", "r", "b", "n"] as const).map((p) => (
            <button
              key={p}
              type="button"
              onClick={() => {
                onMoveRef.current?.(pendingPromo.from, pendingPromo.to, p);
                setPendingPromo(null);
              }}
              className="rounded-lg bg-white/10 px-3 py-1 text-sm font-black uppercase hover:bg-white/25"
            >
              {p}
            </button>
          ))}
        </div>
      )}
    </div>
  );
}
