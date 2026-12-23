"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CHESS_LAB_SECTION_INFO } from "@chess7/chess-engine";
import {
  Activity,
  Bot,
  Cpu,
  FlaskConical,
  GitCompare,
  Layers,
  MessageSquareCode,
  Microscope,
  Settings,
  Sparkles,
  Swords,
  Trophy,
} from "lucide-react";

const LAB_NAV_ITEMS = [
  { href: "/chess-lab", label: "Lab Overview", icon: FlaskConical, exact: true },
  { href: "/chess-lab/play", label: "Play AI", icon: Bot },
  { href: "/chess-lab/compare", label: "Compare", icon: GitCompare },
  { href: "/chess-lab/debate", label: "AI Debate", icon: MessageSquareCode },
  { href: "/chess-lab/battles", label: "AI Battles", icon: Swords },
  { href: "/chess-lab/scenarios", label: "Hypotheticals", icon: Sparkles },
  { href: "/chess-lab/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/chess-lab/explorer", label: "Explorer", icon: Microscope },
  { href: "/chess-lab/disagreements", label: "Disagreements", icon: Activity },
  { href: "/chess-lab/benchmarks", label: "Benchmarks", icon: Cpu },
  { href: "/chess-lab/hybrid", label: "Hybrid AI", icon: Layers },
  { href: "/chess-lab/leaderboard", label: "Leaderboard", icon: Sparkles },
  { href: "/chess-lab/settings", label: "AI Config", icon: Settings },
];

export default function ChessLabLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const slug = pathname?.replace(/^\/chess-lab\/?/, "").split("/")[0] || "overview";
  const sectionInfo = CHESS_LAB_SECTION_INFO[slug] ?? CHESS_LAB_SECTION_INFO.overview;

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-6 rounded-2xl border border-cyan-500/20 bg-gradient-to-r from-[#0b1120] via-[#0e172f] to-[#0b1120] p-4 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-400/30">
              <FlaskConical className="h-5 w-5" />
            </div>
            <div>
              <div className="flex items-center gap-2">
                <h1 className="text-base font-black tracking-tight text-white sm:text-lg">
                  Chess Lab
                </h1>
                <span className="rounded-full border border-cyan-400/30 bg-cyan-400/10 px-2 py-0.5 text-[10px] font-extrabold uppercase tracking-wider text-cyan-300">
                  AI Research Studio
                </span>
              </div>
              <p className="text-xs text-slate-400">
                Multi-paradigm chess intelligence: Search Engines, Neural Nets, System-1 Decision Models &amp; Hybrid Orchestration
              </p>
            </div>
          </div>
        </div>

        <nav className="mt-4 flex flex-wrap gap-1.5 border-t border-white/[0.08] pt-3">
          {LAB_NAV_ITEMS.map((item) => {
            const Icon = item.icon;
            const active = item.exact ? pathname === item.href : pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`inline-flex items-center gap-1.5 rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
                  active
                    ? "bg-cyan-400 text-slate-950 shadow-sm shadow-cyan-400/20"
                    : "border border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                <Icon className="h-3.5 w-3.5" />
                {item.label}
              </Link>
            );
          })}
        </nav>

        <div className="mt-3 flex items-start gap-2 rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-3 py-2 text-xs">
          <span className="shrink-0 font-black text-cyan-300">{sectionInfo.title}:</span>
          <span className="text-slate-200">{sectionInfo.summary}</span>
        </div>
      </div>

      {children}
    </div>
  );
}
