"use client";

import React, { useState } from "react";
import { Chess } from "chess.js";
import { OPENING_BOOK } from "@chess7/chess-engine";
import { Chess7Board } from "@/components/Chess7Board";

const ENDGAME_DRILLS = [
  {
    name: "Lucena Position (Rook + Pawn)",
    fen: "1K1k4/1P6/8/8/8/8/r7/4R3 w - - 0 1",
    plan: "Build a bridge with Re4! White wins by shielding the King from checks.",
  },
  {
    name: "Philidor Defense (Rook Endgame Draw)",
    fen: "4k3/8/4P3/4K3/8/8/8/r6R b - - 0 1",
    plan: "Keep the Rook on the 6th rank until the pawn advances, then check from behind.",
  },
  {
    name: "King & Pawn Opposition",
    fen: "4k3/8/4K3/4P3/8/8/8/8 w - - 0 1",
    plan: "Take distant/direct opposition to escort the passed pawn to promotion.",
  },
  {
    name: "Two Bishops Checkmate",
    fen: "4k3/8/8/8/8/8/2BB4/4K3 w - - 0 1",
    plan: "Use both Bishops together to drive the enemy King into a corner.",
  },
];

const MIDDLEGAME_PLANS = [
  { title: "Knight Outpost", desc: "Anchor a Knight on d5/e5 where enemy pawns can no longer attack it." },
  { title: "Minority Attack", desc: "Advance a- and b-pawns against a queenside majority to create a backward c6 pawn." },
  { title: "Opposite-Side Castling", desc: "Launch a pawn storm (g4-h4) toward the enemy King while keeping your center closed." },
  { title: "Prophylaxis", desc: "Ask 'What is my opponent threatening?' and neutralize their counterplay before attacking." },
];

export default function LearnPage() {
  const [tab, setTab] = useState<"OPENINGS" | "MIDDLEGAME" | "ENDGAMES">("OPENINGS");
  const [fen, setFen] = useState("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const [selectedTitle, setSelectedTitle] = useState("Select an Opening or Endgame");
  const [selectedNote, setSelectedNote] = useState("");

  const loadOpening = (eco: string, name: string, prefix: string) => {
    const c = new Chess();
    for (const san of prefix.split(" ")) {
      c.move(san);
    }
    setFen(c.fen());
    setSelectedTitle(`${eco}: ${name}`);
    setSelectedNote(`Line: ${prefix}`);
  };

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Chess7 Mastery Academy</h1>
          <p className="text-xs text-slate-400">
            ECO Openings • Middlegame Strategy • Syzygy Endgame Drills
          </p>
        </div>
        <div className="flex rounded-2xl border border-white/10 bg-white/5 p-1 text-xs font-bold">
          {(["OPENINGS", "MIDDLEGAME", "ENDGAMES"] as const).map((t) => (
            <button
              key={t}
              type="button"
              onClick={() => setTab(t)}
              className={`rounded-xl px-3 py-2 sm:px-4 ${
                tab === t ? "bg-amber-400 text-slate-950" : "text-slate-300"
              }`}
            >
              {t}
            </button>
          ))}
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-6">
          <Chess7Board fen={fen} movableColor="none" />
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="text-sm font-extrabold text-amber-300">{selectedTitle}</div>
            {selectedNote && <div className="mt-1 text-xs text-slate-300">{selectedNote}</div>}
          </div>
        </div>

        <div className="space-y-3 lg:col-span-6">
          {tab === "OPENINGS" && (
            <div className="max-h-[480px] space-y-2 overflow-y-auto pr-1">
              {OPENING_BOOK.map((op) => (
                <button
                  key={`${op.eco}-${op.prefix}`}
                  type="button"
                  onClick={() => loadOpening(op.eco, op.name, op.prefix)}
                  className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-left text-xs hover:border-amber-400/50 hover:bg-white/[0.07]"
                >
                  <div>
                    <span className="mr-2 font-black text-amber-300">{op.eco}</span>
                    <span className="font-bold text-white">{op.name}</span>
                  </div>
                  <span className="font-mono text-[11px] text-slate-400">{op.prefix}</span>
                </button>
              ))}
            </div>
          )}

          {tab === "MIDDLEGAME" && (
            <div className="space-y-3">
              {MIDDLEGAME_PLANS.map((mp) => (
                <div key={mp.title} className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
                  <div className="text-sm font-extrabold text-cyan-300">{mp.title}</div>
                  <p className="mt-1 text-xs text-slate-300">{mp.desc}</p>
                </div>
              ))}
            </div>
          )}

          {tab === "ENDGAMES" && (
            <div className="space-y-2">
              {ENDGAME_DRILLS.map((ed) => (
                <button
                  key={ed.name}
                  type="button"
                  onClick={() => {
                    setFen(ed.fen);
                    setSelectedTitle(ed.name);
                    setSelectedNote(ed.plan);
                  }}
                  className="w-full rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-left hover:border-purple-400/50"
                >
                  <div className="text-sm font-extrabold text-purple-300">{ed.name}</div>
                  <p className="mt-1 text-xs text-slate-300">{ed.plan}</p>
                </button>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
