"use client";

import { useState } from "react";
import { ROLE_SWITCH_MAX, ROLE_SWITCH_MIN } from "@chess7/chess-engine";
import { Minus, Plus } from "lucide-react";

const valid = (n: number) => Number.isInteger(n) && n >= ROLE_SWITCH_MIN && n <= ROLE_SWITCH_MAX;

/** How many moves a team makes before its Brain and Hand trade places. */
export function MoveCountInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  // What is being typed, which may be empty or out of range for a moment.
  const [draft, setDraft] = useState<string | null>(null);
  const step = (by: number) => {
    setDraft(null);
    onChange(value + by);
  };
  const button = "rounded-lg bg-white/10 p-2 text-white hover:bg-white/20 disabled:opacity-40";
  return (
    <div className="flex items-center gap-1.5">
      <button
        type="button"
        aria-label={`Fewer moves: ${label}`}
        disabled={!valid(value - 1)}
        onClick={() => step(-1)}
        className={button}
      >
        <Minus className="h-3.5 w-3.5" />
      </button>
      <input
        type="text"
        inputMode="numeric"
        aria-label={label}
        value={draft ?? String(value)}
        onFocus={(e) => e.target.select()}
        onChange={(e) => {
          const text = e.target.value.replace(/\D/g, "").slice(0, 2);
          setDraft(text);
          if (valid(Number(text))) onChange(Number(text));
        }}
        onBlur={() => setDraft(null)}
        className="w-12 rounded-lg border border-white/15 bg-slate-900 py-1.5 text-center text-sm font-black text-white outline-none focus:border-amber-400"
      />
      <button
        type="button"
        aria-label={`More moves: ${label}`}
        disabled={!valid(value + 1)}
        onClick={() => step(1)}
        className={button}
      >
        <Plus className="h-3.5 w-3.5" />
      </button>
    </div>
  );
}
