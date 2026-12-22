"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Brain,
  ChevronDown,
  Compass,
  FlaskConical,
  LogIn,
  LogOut,
  Palette,
  Puzzle,
  Swords,
  Trophy,
  Users,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { usePresence } from "@/components/PresenceAndInvitesProvider";

interface NavDropdownItem {
  href: string;
  label: string;
  desc?: string;
}

const DROPDOWN_MENUS: Array<{
  id: string;
  label: string;
  href: string;
  icon: React.ComponentType<{ className?: string }>;
  isLab?: boolean;
  items: NavDropdownItem[];
}> = [
  {
    id: "play",
    label: "Play",
    href: "/play",
    icon: Swords,
    items: [
      { href: "/play", label: "Online & Bots", desc: "Matchmaking, 9 variants & Stockfish bots" },
      { href: "/hand-brain", label: "Hand & Brain (2v2)", desc: "Team chess: Brain picks piece, Hand moves" },
      { href: "/bughouse", label: "Bughouse (2v2 Dual-Board)", desc: "Captures transfer to your partner's pocket" },
      { href: "/friends", label: "Friends & Invites", desc: "Challenge friends & share links" },
      { href: "/tournaments", label: "Tournaments", desc: "Swiss, Arena & Round-Robin" },
    ],
  },
  {
    id: "lab",
    label: "Chess Lab",
    href: "/chess-lab",
    icon: FlaskConical,
    isLab: true,
    items: [
      { href: "/chess-lab", label: "Lab Overview", desc: "Model registry & health" },
      { href: "/chess-lab/compare", label: "Compare AIs", desc: "Multi-model consensus & arrows" },
      { href: "/chess-lab/debate", label: "AI Debate Arena", desc: "3-round cross-model deliberation" },
      { href: "/chess-lab/play", label: "Play Against AI", desc: "Challenge lab models" },
      { href: "/chess-lab/battles", label: "AI Battles", desc: "Live AI-vs-AI matches" },
      { href: "/chess-lab/scenarios", label: "Hypotheticals (8×8–16×16)", desc: "4 Queens vs 20 Pawns & custom boards" },
      { href: "/chess-lab/benchmarks", label: "Benchmarks", desc: "Suites & CSV/JSON export" },
      { href: "/chess-lab/hybrid", label: "Hybrid AI", desc: "Blunder-shielded orchestrator" },
      { href: "/chess-lab/explorer", label: "Explorer & Coach", desc: "Grounded LLM coaching" },
      { href: "/chess-lab/settings", label: "AI Config", desc: "Provider & worker status" },
    ],
  },
  {
    id: "study",
    label: "Study",
    href: "/analysis",
    icon: Brain,
    items: [
      { href: "/analysis", label: "Analysis Studio", desc: "Stockfish 19 + Lichess + AI Coach" },
      { href: "/guess-master", label: "Guess the Master Move", desc: "Play famous GM games move-by-move" },
      { href: "/repertoires", label: "Repertoire Trainer", desc: "SM-2 spaced-repetition opening drill" },
      { href: "/prep", label: "Opponent Prep", desc: "Public/PGN scouting vs Master DB" },
      { href: "/dna", label: "Chess DNA & Clones", desc: "Personal style profile & Clone Bots" },
      { href: "/vision", label: "Blindfold & Fog", desc: "Visualization, Fog-of-War & drills" },
      { href: "/puzzles", label: "Tactical Puzzles", desc: "Library, Rush, Survival & Speedrun" },
      { href: "/learn", label: "Mastery Academy", desc: "ECO openings & endgame drills" },
      { href: "/endgames", label: "Endgame University", desc: "Syzygy 7-piece & Stockfish drills" },
      { href: "/themes", label: "Themes & 3D Pieces", desc: "App, board & 3D character sets" },
    ],
  },
];

const MOBILE_TABS = [
  { href: "/play", label: "Play", icon: Swords },
  { href: "/chess-lab", label: "Chess Lab", icon: FlaskConical },
  { href: "/puzzles", label: "Puzzles", icon: Puzzle },
  { href: "/analysis", label: "Analysis", icon: Brain },
  { href: "/themes", label: "Themes", icon: Palette },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, pendingFriendCount, logout } = useAuth();
  const { onlineCount } = usePresence();
  const [openMenu, setOpenMenu] = useState<string | null>(null);

  return (
    <>
      <header className="sticky top-0 z-40 border-b border-white/[0.08] bg-[#090d16]/90 backdrop-blur-md">
        <div className="mx-auto flex max-w-7xl items-center justify-between gap-3 px-4 py-2.5 sm:px-6">
          <Link href="/" className="flex shrink-0 items-center gap-2.5 text-lg font-black tracking-tight text-white">
            <img
              src="/images/chess7-logo.jpg"
              alt="Chess7 Logo"
              className="h-8 w-8 rounded-xl border border-amber-400/40 object-cover shadow-lg shadow-amber-500/20"
            />
            <span>
              Chess<span className="text-amber-400">7</span>
            </span>
          </Link>

          {/* Desktop Navigation with Dropdowns */}
          <nav className="hidden items-center gap-1 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-1 md:flex">
            {DROPDOWN_MENUS.map((menu) => {
              const Icon = menu.icon;
              const active =
                pathname?.startsWith(menu.href) ||
                menu.items.some((it) => pathname?.startsWith(it.href));
              const isOpen = openMenu === menu.id;
              return (
                <div
                  key={menu.id}
                  className="relative"
                  onMouseEnter={() => setOpenMenu(menu.id)}
                  onMouseLeave={() => setOpenMenu(null)}
                >
                  <button
                    type="button"
                    onClick={() => setOpenMenu(isOpen ? null : menu.id)}
                    className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                      active
                        ? menu.isLab
                          ? "bg-cyan-400 text-slate-950 shadow-sm"
                          : "bg-amber-400 text-slate-950 shadow-sm"
                        : menu.isLab
                          ? "text-cyan-300 hover:bg-cyan-400/10 hover:text-cyan-200"
                          : "text-slate-300 hover:bg-white/[0.08] hover:text-white"
                    }`}
                  >
                    <Icon className="h-3.5 w-3.5" />
                    {menu.label}
                    <ChevronDown className="h-3 w-3 opacity-75" />
                  </button>

                  {isOpen && (
                    <div className="absolute left-0 top-full z-50 w-64 pt-1.5">
                      <div className="rounded-2xl border border-white/15 bg-[#0e1526] p-1.5 shadow-2xl">
                        {menu.items.map((item) => (
                          <Link
                            key={item.href}
                            href={item.href}
                            onClick={() => setOpenMenu(null)}
                            className={`block rounded-xl px-3 py-2 transition ${
                              pathname === item.href
                                ? "bg-amber-400/15 text-amber-300"
                                : "text-slate-200 hover:bg-white/[0.07]"
                            }`}
                          >
                            <div className="text-xs font-bold">{item.label}</div>
                            {item.desc && (
                              <div className="text-[10px] text-slate-400">{item.desc}</div>
                            )}
                          </Link>
                        ))}
                      </div>
                    </div>
                  )}
                </div>
              );
            })}

            <Link
              href="/friends"
              className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                pathname?.startsWith("/friends")
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              <Users className="h-3.5 w-3.5" />
              Friends
              {user && (onlineCount > 0 || pendingFriendCount > 0) && (
                <span className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                  {pendingFriendCount > 0 ? `+${pendingFriendCount}` : onlineCount}
                </span>
              )}
            </Link>

            <Link
              href="/themes"
              className={`inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                pathname?.startsWith("/themes")
                  ? "bg-amber-400 text-slate-950 shadow-sm"
                  : "text-slate-300 hover:bg-white/[0.08] hover:text-white"
              }`}
            >
              <Palette className="h-3.5 w-3.5" />
              Themes
            </Link>
          </nav>

          {/* User Profile / Auth Actions */}
          <div className="flex items-center gap-2">
            {user ? (
              <div className="flex items-center gap-2">
                <Link
                  href="/profile"
                  className="flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs hover:bg-white/10"
                >
                  <span className="h-2 w-2 rounded-full bg-emerald-400" />
                  <span className="rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                    Lv.{user.level ?? 1}
                  </span>
                  <span className="font-bold text-white">{user.username}</span>
                  <span className="hidden rounded bg-amber-400/20 px-1.5 py-0.5 text-[10px] font-black text-amber-300 sm:inline">
                    {user.friendCode}
                  </span>
                </Link>
                <button
                  onClick={logout}
                  title="Log out"
                  className="inline-flex items-center gap-1 rounded-xl border border-white/10 bg-white/5 p-2 text-xs font-bold text-slate-300 hover:bg-rose-500/20 hover:text-rose-200"
                >
                  <LogOut className="h-3.5 w-3.5" />
                </button>
              </div>
            ) : (
              <div className="flex items-center gap-1.5">
                <Link
                  href="/login"
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/10"
                >
                  <LogIn className="h-3.5 w-3.5" /> Login
                </Link>
                <Link
                  href="/register"
                  className="inline-flex items-center rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300"
                >
                  Register
                </Link>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-slate-950/95 backdrop-blur md:hidden">
        <div className="grid grid-cols-5">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active = pathname?.startsWith(item.href);
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
                  active ? "text-amber-400" : "text-slate-400 hover:text-white"
                }`}
              >
                <Icon className="h-4 w-4" />
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
