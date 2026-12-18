"use client";

import Link from "next/link";
import {
  Brain,
  Cpu,
  Crown,
  FlaskConical,
  Globe,
  Puzzle,
  Sparkles,
  Swords,
  Trophy,
  WifiOff,
  Zap,
} from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { useChess7Theme } from "@/components/ThemeContext";

export default function HomePage() {
  const { theme, applyThemePreset } = useChess7Theme();

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-6 sm:px-6 sm:py-8">
      {/* Pro Tournament & Command Center Hero */}
      <section
        className={`relative overflow-hidden rounded-3xl border border-white/10 bg-gradient-to-br ${theme.frameBg} p-6 shadow-2xl sm:p-10`}
      >
        <div className="grid items-center gap-8 lg:grid-cols-12">
          <div className="space-y-6 lg:col-span-7">
            <div className="flex flex-wrap items-center gap-2">
              <span className="inline-flex items-center gap-1.5 rounded-full border border-amber-400/30 bg-amber-400/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                <Crown className="h-3.5 w-3.5" /> Chess7 Pro Ecosystem
              </span>
              <span className="inline-flex items-center gap-1.5 rounded-full border border-cyan-400/30 bg-cyan-400/10 px-3 py-1 text-[11px] font-extrabold uppercase tracking-wider text-cyan-300">
                <FlaskConical className="h-3.5 w-3.5" /> Chess Lab AI Division
              </span>
            </div>

            <h1 className="text-3xl font-black tracking-tight text-white sm:text-5xl sm:leading-[1.08]">
              Play, Analyze &amp; Benchmark{" "}
              <span className="bg-gradient-to-r from-amber-300 via-amber-400 to-yellow-200 bg-clip-text text-transparent">
                Every Move
              </span>
            </h1>

            <p className="max-w-2xl text-sm leading-relaxed text-slate-300 sm:text-base">
              Built on Lichess&apos;s Chessground &amp; Chessops, Stockfish 19 NNUE WASM, Lichess
              Cloud Eval, and our multi-paradigm <strong>Chess Lab</strong> — featuring{" "}
              <strong>Dhoni (#7), Space, Cricket, Tech &amp; AI</strong> signature board themes.
            </p>

            {/* Primary Actions */}
            <div className="flex flex-wrap gap-3">
              <Link
                href="/play"
                className="inline-flex items-center gap-2 rounded-2xl bg-amber-400 px-5 py-3 text-sm font-black text-slate-950 shadow-lg shadow-amber-500/20 transition hover:bg-amber-300"
              >
                <Swords className="h-4 w-4" /> Play Online / Offline
              </Link>
              <Link
                href="/chess-lab"
                className="inline-flex items-center gap-2 rounded-2xl border border-cyan-400/40 bg-cyan-400/15 px-5 py-3 text-sm font-black text-cyan-200 transition hover:bg-cyan-400/25"
              >
                <FlaskConical className="h-4 w-4" /> Open Chess Lab
              </Link>
              <Link
                href="/analysis"
                className="inline-flex items-center gap-2 rounded-2xl border border-white/15 bg-white/5 px-5 py-3 text-sm font-bold text-white transition hover:bg-white/10"
              >
                <Brain className="h-4 w-4" /> Analysis Studio
              </Link>
            </div>

            {/* Quick-Launch Time Controls (Chess.com / Lichess style) */}
            <div className="flex flex-wrap items-center gap-2 pt-1">
              <span className="inline-flex items-center gap-1 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                <Zap className="h-3.5 w-3.5 text-amber-400" /> Quick Launch:
              </span>
              {[
                { label: "1+0 Bullet", href: "/play" },
                { label: "3+2 Blitz", href: "/play" },
                { label: "10+0 Rapid", href: "/play" },
                { label: "Compare AIs", href: "/chess-lab/compare" },
              ].map((q) => (
                <Link
                  key={q.label}
                  href={q.href}
                  className="tabular-chess rounded-xl border border-white/10 bg-slate-950/50 px-2.5 py-1 text-xs font-bold text-slate-200 transition hover:border-amber-400/40 hover:text-amber-300"
                >
                  {q.label}
                </Link>
              ))}
            </div>

            {/* Instant Signature Theme Preview Switcher */}
            <div className="border-t border-white/10 pt-4">
              <div className="mb-2 text-[11px] font-bold uppercase tracking-wider text-slate-400">
                Signature Board Themes:
              </div>
              <div className="flex flex-wrap gap-2">
                {[
                  { id: "dhoni" as const, label: "🦁 Dhoni #7" },
                  { id: "space" as const, label: "🚀 Space" },
                  { id: "cricket" as const, label: "🏏 Cricket" },
                  { id: "tech" as const, label: "💻 Tech" },
                  { id: "ai" as const, label: "🤖 AI" },
                ].map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyThemePreset(t.id)}
                    className={`rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      theme.id === t.id
                        ? "bg-amber-400 text-slate-950 shadow"
                        : "border border-white/15 bg-white/5 text-slate-200 hover:bg-white/15"
                    }`}
                  >
                    {t.label}
                  </button>
                ))}
                <Link
                  href="/themes"
                  className="rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-300 hover:bg-amber-400/20"
                >
                  All 15 Themes →
                </Link>
              </div>
            </div>
          </div>

          {/* Right: Broadcast-Styled Board Preview + Mini Eval Bar */}
          <div className="lg:col-span-5">
            <div className="rounded-2xl border border-white/15 bg-slate-950/75 p-3 shadow-2xl backdrop-blur">
              <div className="mb-2 flex items-center justify-between px-1 text-[11px]">
                <span className="font-bold text-slate-300">
                  C50 • Italian Game (Giuoco Piano)
                </span>
                <span className="tabular-chess rounded-md bg-emerald-500/20 px-2 py-0.5 font-mono font-bold text-emerald-300">
                  +0.28 • SF19
                </span>
              </div>
              <div className="flex items-stretch gap-2">
                <div className="relative flex w-3.5 shrink-0 flex-col overflow-hidden rounded-md border border-white/15 bg-slate-900">
                  <div className="w-full bg-slate-900" style={{ height: "46%" }} />
                  <div className="w-full flex-1 bg-slate-100" />
                </div>
                <div className="flex-1">
                  <Chess7Board
                    fen="r1bqk2r/pppp1ppp/2n2n2/2b1p3/2B1P3/2NP1N2/PPP2PPP/R1BQK2R w KQkq - 4 5"
                    movableColor="none"
                    arrows={[
                      { orig: "c4", dest: "f7", brush: "green" },
                      { orig: "f3", dest: "g5", brush: "blue" },
                    ]}
                  />
                </div>
              </div>
            </div>
          </div>
        </div>
      </section>

      {/* Feature Matrix */}
      <section className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
        {[
          {
            icon: FlaskConical,
            title: "Chess Lab AI Intelligence",
            desc: "Compare Stockfish 19, Laya, Jev, Lc0, Maia, Berserk & Grounded LLM Coaches side-by-side with consensus arrows & benchmarks.",
            href: "/chess-lab",
            accent: "bg-cyan-400/15 text-cyan-300 group-hover:text-cyan-300",
          },
          {
            icon: Globe,
            title: "Multiplayer + Friend Links",
            desc: "Real-time Socket.IO matchmaking, server-authoritative clocks, premoves, rematches & Glicko-2 ratings.",
            href: "/play",
            accent: "bg-amber-400/15 text-amber-400 group-hover:text-amber-300",
          },
          {
            icon: WifiOff,
            title: "100% Offline Play & Bots",
            desc: "Pass & Play + Stockfish 19 NNUE bots (250–3200 Elo) running natively in your browser Web Worker.",
            href: "/play",
            accent: "bg-amber-400/15 text-amber-400 group-hover:text-amber-300",
          },
          {
            icon: Cpu,
            title: "All 9 Chess Variants",
            desc: "Standard, Chess960, Crazyhouse, King of the Hill, Three-Check, Atomic, Antichess, Horde & Racing Kings.",
            href: "/play",
            accent: "bg-amber-400/15 text-amber-400 group-hover:text-amber-300",
          },
          {
            icon: Brain,
            title: "Stockfish 19 + Lichess Analysis",
            desc: "Eval bar, clickable advantage graph, accuracy %, Brilliant/Blunder badges, Opening Explorer & AI Coach.",
            href: "/analysis",
            accent: "bg-emerald-400/15 text-emerald-300 group-hover:text-emerald-300",
          },
          {
            icon: Trophy,
            title: "Puzzles, Learn & Tournaments",
            desc: "Daily tactics, guided ECO opening drills, endgame trainers, and Swiss/Arena/Round-Robin tournaments.",
            href: "/tournaments",
            accent: "bg-amber-400/15 text-amber-400 group-hover:text-amber-300",
          },
        ].map((card) => {
          const Icon = card.icon;
          return (
            <Link
              key={card.title}
              href={card.href}
              className="group rounded-2xl border border-white/[0.08] bg-[#111827]/80 p-5 transition hover:-translate-y-0.5 hover:border-white/20 hover:bg-[#172033]"
            >
              <div className={`mb-3 inline-flex rounded-xl p-2.5 ${card.accent.split(" group-hover")[0]}`}>
                <Icon className="h-5 w-5" />
              </div>
              <h3 className="flex items-center gap-1.5 text-base font-extrabold text-white group-hover:text-amber-300">
                {card.title}
                {card.href === "/chess-lab" && (
                  <Sparkles className="h-3.5 w-3.5 text-cyan-300" />
                )}
              </h3>
              <p className="mt-1.5 text-xs leading-relaxed text-slate-400">{card.desc}</p>
            </Link>
          );
        })}
      </section>
    </div>
  );
}
