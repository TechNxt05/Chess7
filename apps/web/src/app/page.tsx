"use client";

import React, { useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import {
  Bot,
  BookOpen,
  Brain,
  ChevronRight,
  Crown,
  Dna,
  Eye,
  FlaskConical,
  GraduationCap,
  Hand,
  Palette,
  Puzzle,
  RotateCcw,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";

const QUICK_PAIR_CONTROLS = [
  { tc: "1+0", label: "Bullet" },
  { tc: "2+1", label: "Bullet" },
  { tc: "3+0", label: "Blitz" },
  { tc: "3+2", label: "Blitz" },
  { tc: "5+0", label: "Blitz" },
  { tc: "10+0", label: "Rapid" },
  { tc: "15+10", label: "Rapid" },
  { tc: "30+0", label: "Classical" },
  { tc: "All 9", label: "Variants" },
];

const MORE_LINKS = [
  { icon: Hand, label: "Hand & Brain", sub: "2v2 team mode", href: "/hand-brain" },
  { icon: Users, label: "Bughouse", sub: "2v2 dual-board", href: "/bughouse" },
  { icon: BookOpen, label: "Repertoires", sub: "Opening drills", href: "/repertoires" },
  { icon: Crown, label: "Endgames", sub: "Tablebase drills", href: "/endgames" },
  { icon: Eye, label: "Vision", sub: "Blindfold & fog", href: "/vision" },
  { icon: Trophy, label: "Tournaments", sub: "Arena & Swiss", href: "/tournaments" },
  { icon: Dna, label: "Chess DNA", sub: "Clone bots", href: "/dna" },
  { icon: GraduationCap, label: "Learn", sub: "Openings & endgames", href: "/learn" },
  { icon: Users, label: "Friends", sub: "Invites & challenges", href: "/friends" },
  { icon: Palette, label: "Themes", sub: "Boards, 3D & sounds", href: "/themes" },
];

export default function HomePage() {
  const [fen, setFen] = useState("rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/RNBQKBNR w KQkq - 0 1");
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);

  const chess = useMemo(() => {
    try {
      return new Chess(fen);
    } catch {
      return new Chess();
    }
  }, [fen]);

  const dests = useMemo(() => getLegalDestsMap("standard", chess.fen()), [chess]);

  const handleMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    const next = new Chess(chess.fen());
    try {
      const m = next.move({ from, to, promotion: promotion ?? "q" });
      if (!m) return;
      setFen(next.fen());
      setLastMove([from, to]);
    } catch {
      // illegal move
    }
  };

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Main Chess Lobby: Interactive Board + Quick Pairing Grid */}
      <div className="grid items-start gap-6 lg:grid-cols-12">
        {/* Left: Playable Scratchpad Board */}
        <div className="lg:col-span-6">
          <div className="rounded-xl border border-white/10 bg-[#111722] p-3">
            <div className="mb-2 flex items-center justify-between px-1 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-300">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-700 ring-1 ring-white/20" />
                <span>Black</span>
              </div>
              <button
                type="button"
                onClick={() => {
                  setFen(new Chess().fen());
                  setLastMove(null);
                }}
                className="inline-flex items-center gap-1 rounded-md px-2 py-0.5 text-[11px] font-medium text-slate-400 hover:bg-white/5 hover:text-white"
              >
                <RotateCcw className="h-3 w-3" /> Reset
              </button>
            </div>

            <Chess7Board
              fen={chess.fen()}
              turnColor={chess.turn() === "w" ? "white" : "black"}
              movableColor={chess.turn() === "w" ? "white" : "black"}
              dests={dests}
              lastMove={lastMove}
              onMove={handleMove}
              premovable={false}
            />

            <div className="mt-2 flex items-center justify-between px-1 text-xs">
              <div className="flex items-center gap-2 font-semibold text-slate-200">
                <span className="h-2.5 w-2.5 rounded-sm bg-slate-100" />
                <span>White</span>
              </div>
              <span className="tabular-chess font-mono text-[11px] text-slate-400">
                {chess.turn() === "w" ? "White to move" : "Black to move"}
              </span>
            </div>
          </div>
        </div>

        {/* Right: Quick-Pair Grid + Direct Actions */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-xl border border-white/10 bg-[#111722] p-5">
            <div className="mb-3 flex items-baseline justify-between">
              <h1 className="text-lg font-bold tracking-tight text-white">Quick Pairing</h1>
              <span className="text-xs text-slate-400">Pick a time control</span>
            </div>

            <div className="grid grid-cols-3 gap-2">
              {QUICK_PAIR_CONTROLS.map((item) => (
                <Link
                  key={item.tc}
                  href={item.tc.includes("+") ? `/play?tc=${encodeURIComponent(item.tc)}` : "/play"}
                  className="group flex flex-col items-center justify-center rounded-lg border border-white/10 bg-[#182030] py-3.5 transition hover:border-amber-400/50 hover:bg-[#1f293d]"
                >
                  <span className="tabular-chess text-base font-bold text-white group-hover:text-amber-300">
                    {item.tc}
                  </span>
                  <span className="text-[11px] font-medium text-slate-400">{item.label}</span>
                </Link>
              ))}
            </div>
          </div>

          <div className="divide-y divide-white/[0.07] overflow-hidden rounded-xl border border-white/10 bg-[#111722]">
            {[
              {
                icon: Swords,
                title: "Play Online or With a Friend",
                sub: "Live games, ratings & invite links",
                href: "/play",
              },
              {
                icon: Bot,
                title: "Play Stockfish 19 Bots",
                sub: "Offline browser bots from 250 to 3200 Elo",
                href: "/play?mode=bot",
              },
              {
                icon: Brain,
                title: "Analysis Studio",
                sub: "Stockfish 19 WASM, Lichess Cloud & move accuracy",
                href: "/analysis",
              },
              {
                icon: FlaskConical,
                title: "Chess Lab",
                sub: "Compare AI architectures, run battles & benchmarks",
                href: "/chess-lab",
              },
              {
                icon: Puzzle,
                title: "Tactical Puzzles",
                sub: "Sharpen calculation with forks, pins & mates",
                href: "/puzzles",
              },
            ].map((row) => {
              const Icon = row.icon;
              return (
                <Link
                  key={row.title}
                  href={row.href}
                  className="flex items-center justify-between gap-3 px-4 py-3 transition hover:bg-white/[0.04]"
                >
                  <div className="flex items-center gap-3">
                    <Icon className="h-4 w-4 shrink-0 text-amber-400" />
                    <div>
                      <div className="text-sm font-semibold text-white">{row.title}</div>
                      <div className="text-xs text-slate-400">{row.sub}</div>
                    </div>
                  </div>
                  <ChevronRight className="h-4 w-4 shrink-0 text-slate-500" />
                </Link>
              );
            })}
          </div>
        </div>
      </div>

      {/* Everything else, in the same order as the mobile app's home screen */}
      <section>
        <h2 className="mb-3 text-base font-bold text-white">Training, Arena &amp; Customization</h2>
        <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-5">
          {MORE_LINKS.map(({ icon: Icon, label, sub, href }) => (
            <Link
              key={href}
              href={href}
              className="flex items-center gap-2.5 rounded-lg border border-white/10 bg-[#111722] px-3 py-3 transition hover:border-white/25"
            >
              <Icon className="h-4 w-4 text-amber-400" />
              <div className="min-w-0">
                <div className="text-xs font-semibold text-slate-100">{label}</div>
                <div className="text-[11px] leading-snug text-slate-400">{sub}</div>
              </div>
            </Link>
          ))}
        </div>
      </section>
    </div>
  );
}
