"use client";

import React from "react";
import type { Chess7DropRole } from "@chess7/chess-engine";

const ITEMS: Array<{ role: Chess7DropRole; w: string; b: string; label: string }> = [
  { role: "pawn", w: "♙", b: "♟", label: "Pawn" },
  { role: "knight", w: "♘", b: "♞", label: "Knight" },
  { role: "bishop", w: "♗", b: "♝", label: "Bishop" },
  { role: "rook", w: "♖", b: "♜", label: "Rook" },
  { role: "queen", w: "♕", b: "♛", label: "Queen" },
];

/** Reserve pieces. With `onSelect` they can be tapped, then dropped on a highlighted square. */
export function PocketBar({
  color,
  counts,
  selected = null,
  onSelect,
}: {
  color: "w" | "b";
  counts: Record<Chess7DropRole, number>;
  selected?: Chess7DropRole | null;
  onSelect?: (role: Chess7DropRole | null) => void;
}) {
  return (
    <div
      className="mx-auto grid max-w-[520px] grid-cols-5 gap-1.5"
      data-testid={onSelect ? "my-pocket" : "opponent-pocket"}
    >
      {ITEMS.map((p) => {
        const count = counts[p.role];
        const usable = Boolean(onSelect) && count > 0;
        const active = selected === p.role;
        return (
          <button
            key={p.role}
            type="button"
            disabled={!usable}
            aria-pressed={active}
            aria-label={`${p.label}, ${count} in reserve`}
            onClick={() => onSelect?.(active ? null : p.role)}
            className={`flex min-h-10 items-center justify-center gap-1 rounded-xl border text-sm font-black transition ${
              active
                ? "border-emerald-400 bg-emerald-400 text-slate-950"
                : usable
                  ? "border-amber-400/50 bg-slate-900 text-white hover:bg-amber-400/20"
                  : `border-white/10 bg-slate-900/40 ${count > 0 ? "text-slate-200" : "text-slate-500 opacity-50"}`
            }`}
          >
            <span className="text-lg leading-none">{color === "w" ? p.w : p.b}</span>
            <span className="text-xs">×{count}</span>
          </button>
        );
      })}
    </div>
  );
}
