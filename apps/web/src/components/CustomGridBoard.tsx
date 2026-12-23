"use client";

import React, { useEffect, useRef, useState } from "react";
import { useChess7Theme } from "@/components/ThemeContext";
import type { CustomBoardState, CustomMove, CustomPiece } from "@/lib/customBoardEngine";

interface CustomGridBoardProps {
  state: CustomBoardState;
  lastMove?: CustomMove | null;
  checkColor?: "w" | "b" | null;
  onSquareClick?: (r: number, c: number) => void;
  onCanvasReady?: (canvas: HTMLCanvasElement | null) => void;
}

const PIECE_KEYS = ["wK", "wQ", "wR", "wB", "wN", "wP", "bK", "bQ", "bR", "bB", "bN", "bP"];

function getPieceSrc(color: "w" | "b", type: string, pieceStyleId: string) {
  const code = `${color}${type.toUpperCase()}`;
  if (pieceStyleId === "real_chaturanga") {
    return `/pieces/real-chaturanga/${code}.png`;
  }
  return `/pieces/royal-3d/${code}.svg`;
}

/** Amazon, Archbishop and Chancellor move like this piece and a knight, and are drawn that way. */
const FAIRY_BASE: Partial<Record<CustomPiece["type"], "q" | "b" | "r">> = { a: "q", h: "b", c: "r" };

/** A piece in the player's chosen set, including the Amazon, Archbishop and Chancellor. */
export function CustomPieceImage({ piece }: { piece: CustomPiece }) {
  const { pieceStyleId, pieceFilter } = useChess7Theme();
  const base = FAIRY_BASE[piece.type];
  const image = (type: string, className: string) => (
    <img
      src={getPieceSrc(piece.color, type, pieceStyleId)}
      alt=""
      draggable={false}
      style={{ filter: pieceFilter }}
      className={`select-none object-contain drop-shadow-sm ${className}`}
    />
  );
  if (!base) return image(piece.type, "h-full w-full");
  return (
    <span className="relative block h-full w-full">
      {image(base, "absolute left-0 top-0 h-[88%] w-[78%]")}
      {image("n", "absolute bottom-0 right-0 h-[62%] w-[62%]")}
    </span>
  );
}

export function CustomGridBoard({
  state,
  lastMove = null,
  checkColor = null,
  onSquareClick,
  onCanvasReady,
}: CustomGridBoardProps) {
  const { theme } = useChess7Theme();
  const { size, grid } = state;
  const [isDragging, setIsDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const spritesRef = useRef<Record<string, HTMLImageElement>>({});
  const [spritesLoaded, setSpritesLoaded] = useState(0);

  useEffect(() => {
    const stop = () => setIsDragging(false);
    window.addEventListener("pointerup", stop);
    return () => window.removeEventListener("pointerup", stop);
  }, []);

  // Preload SVG sprites for Canvas mode (size > 16)
  useEffect(() => {
    if (size <= 16) return;
    let mounted = true;
    for (const code of PIECE_KEYS) {
      const img = new Image();
      img.src = `/pieces/royal-3d/${code}.svg`;
      img.onload = () => {
        spritesRef.current[code] = img;
        if (mounted) setSpritesLoaded((n) => n + 1);
      };
    }
    return () => {
      mounted = false;
    };
  }, [size]);

  useEffect(() => {
    onCanvasReady?.(size > 16 ? canvasRef.current : null);
  }, [size, onCanvasReady]);

  // High-DPI HTML5 Canvas renderer for 24x24 .. 256x256
  useEffect(() => {
    if (size <= 16) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;

    const pxSize = 1024;
    if (canvas.width !== pxSize) canvas.width = pxSize;
    if (canvas.height !== pxSize) canvas.height = pxSize;
    const cell = pxSize / size;

    // 1. Draw board squares
    for (let r = 0; r < size; r++) {
      for (let c = 0; c < size; c++) {
        const isLight = (r + c) % 2 === 0;
        const isLast =
          lastMove &&
          ((lastMove.fromR === r && lastMove.fromC === c) ||
            (lastMove.toR === r && lastMove.toC === c));
        ctx.fillStyle = isLast ? theme.highlightLast : isLight ? theme.lightSq : theme.darkSq;
        ctx.fillRect(c * cell, r * cell, Math.ceil(cell), Math.ceil(cell));
      }
    }

    // 2. Draw pieces
    for (let r = 0; r < size; r++) {
      const row = grid[r];
      for (let c = 0; c < size; c++) {
        const p: CustomPiece | null = row[c];
        if (!p) continue;
        const x = c * cell;
        const y = r * cell;

        if (checkColor && p.type === "k" && p.color === checkColor) {
          ctx.fillStyle = "#ef4444";
          ctx.fillRect(x, y, cell, cell);
        }

        const base = FAIRY_BASE[p.type];
        const sprite = spritesRef.current[`${p.color}${(base ?? p.type).toUpperCase()}`];
        const knight = base ? spritesRef.current[`${p.color}N`] : undefined;
        if (size <= 64 && sprite && (!base || knight)) {
          const pad = cell * 0.08;
          const inner = cell - pad * 2;
          if (knight) {
            ctx.drawImage(sprite, x + pad, y + pad, inner * 0.82, inner * 0.82);
            ctx.drawImage(knight, x + cell * 0.4, y + cell * 0.4, cell * 0.58, cell * 0.58);
          } else {
            ctx.drawImage(sprite, x + pad, y + pad, inner, inner);
          }
        } else {
          // Ultra-crisp high-contrast token for 64x64 - 256x256
          const radius = Math.max(1.6, cell * 0.42);
          ctx.beginPath();
          ctx.arc(x + cell / 2, y + cell / 2, radius, 0, Math.PI * 2);
          ctx.fillStyle = p.color === "w" ? "#f8fafc" : "#0f172a";
          ctx.fill();
          ctx.lineWidth = Math.max(0.8, cell * 0.12);
          ctx.strokeStyle =
            p.type === "a"
              ? "#06b6d4"
              : p.type === "h"
                ? "#a855f7"
                : p.type === "c"
                  ? "#10b981"
                  : p.type === "q"
                    ? "#f59e0b"
                    : p.type === "k"
                      ? "#ef4444"
                      : p.color === "w"
                        ? "#334155"
                        : "#e2e8f0";
          ctx.stroke();
        }
      }
    }
  }, [size, grid, lastMove, checkColor, theme, spritesLoaded]);

  if (size > 16) {
    const handleCanvasPointer = (e: React.PointerEvent<HTMLCanvasElement>) => {
      const canvas = canvasRef.current;
      if (!canvas) return;
      const rect = canvas.getBoundingClientRect();
      const c = Math.max(0, Math.min(size - 1, Math.floor(((e.clientX - rect.left) / rect.width) * size)));
      const r = Math.max(0, Math.min(size - 1, Math.floor(((e.clientY - rect.top) / rect.height) * size)));
      onSquareClick?.(r, c);
    };

    return (
      <div className={`relative aspect-square w-full max-w-[560px] overflow-hidden rounded-2xl shadow-2xl ${theme.borderClass}`}>
        <canvas
          ref={canvasRef}
          onPointerDown={(e) => {
            setIsDragging(true);
            handleCanvasPointer(e);
          }}
          onPointerMove={(e) => {
            if (isDragging) handleCanvasPointer(e);
          }}
          className="h-full w-full cursor-crosshair touch-none"
        />
      </div>
    );
  }

  return (
    <div
      className={`relative aspect-square w-full max-w-[540px] select-none overflow-hidden rounded-2xl shadow-2xl ${theme.borderClass}`}
      style={{
        display: "grid",
        gridTemplateColumns: `repeat(${size}, minmax(0, 1fr))`,
        gridTemplateRows: `repeat(${size}, minmax(0, 1fr))`,
      }}
    >
      {grid.map((row, r) =>
        row.map((piece, c) => {
          const isLight = (r + c) % 2 === 0;
          const isLastFrom = lastMove && lastMove.fromR === r && lastMove.fromC === c;
          const isLastTo = lastMove && lastMove.toR === r && lastMove.toC === c;
          const isCheckedKing =
            checkColor && piece?.type === "k" && piece.color === checkColor;

          return (
            <button
              key={`${r}-${c}`}
              type="button"
              onPointerDown={() => {
                setIsDragging(true);
                onSquareClick?.(r, c);
              }}
              onPointerEnter={() => {
                if (isDragging) onSquareClick?.(r, c);
              }}
              style={{
                backgroundColor: isCheckedKing
                  ? "#ef4444"
                  : isLastFrom || isLastTo
                    ? theme.highlightLast
                    : isLight
                      ? theme.lightSq
                      : theme.darkSq,
              }}
              className="relative flex aspect-square w-full items-center justify-center p-[6%] transition-colors hover:brightness-110"
            >
              {piece && <CustomPieceImage piece={piece} />}
              {c === 0 && size <= 12 && (
                <span
                  style={{ color: theme.coordColor }}
                  className="pointer-events-none absolute left-0.5 top-0.5 text-[8px] font-bold leading-none opacity-75"
                >
                  {size - r}
                </span>
              )}
              {r === size - 1 && size <= 12 && (
                <span
                  style={{ color: theme.coordColor }}
                  className="pointer-events-none absolute bottom-0.5 right-0.5 text-[8px] font-bold leading-none opacity-75"
                >
                  {String.fromCharCode(97 + c)}
                </span>
              )}
            </button>
          );
        })
      )}
    </div>
  );
}
