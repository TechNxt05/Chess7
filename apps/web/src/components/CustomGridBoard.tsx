"use client";

import React from "react";
import { useChess7Theme } from "@/components/ThemeContext";
import type { CustomBoardState, CustomMove } from "@/lib/customBoardEngine";

interface CustomGridBoardProps {
  state: CustomBoardState;
  lastMove?: CustomMove | null;
  checkColor?: "w" | "b" | null;
  onSquareClick?: (r: number, c: number) => void;
}

export function CustomGridBoard({
  state,
  lastMove = null,
  checkColor = null,
  onSquareClick,
}: CustomGridBoardProps) {
  const { theme, pieceStyleId, pieceFilter } = useChess7Theme();
  const { size, grid } = state;

  const getPieceSrc = (color: "w" | "b", type: string) => {
    const code = `${color}${type.toUpperCase()}`;
    if (pieceStyleId === "real_chaturanga") {
      return `/pieces/real-chaturanga/${code}.png`;
    }
    return `/pieces/royal-3d/${code}.svg`;
  };

  return (
    <div
      className={`relative aspect-square w-full max-w-[540px] overflow-hidden rounded-2xl shadow-2xl ${theme.borderClass}`}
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
              onClick={() => onSquareClick?.(r, c)}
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
              {piece && (
                <img
                  src={getPieceSrc(piece.color, piece.type)}
                  alt={`${piece.color}${piece.type}`}
                  draggable={false}
                  style={{ filter: pieceFilter }}
                  className="h-full w-full select-none object-contain drop-shadow-sm"
                />
              )}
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
