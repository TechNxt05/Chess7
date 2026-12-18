"use client";

import React from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Brain,
  Compass,
  Crown,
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

const NAV_ITEMS = [
  { href: "/play", label: "Play", icon: Swords },
  { href: "/friends", label: "Friends", icon: Users },
  { href: "/analysis", label: "Analysis", icon: Brain },
  { href: "/chess-lab", label: "Chess Lab", icon: FlaskConical },
  { href: "/puzzles", label: "Puzzles", icon: Puzzle },
  { href: "/learn", label: "Learn", icon: Compass },
  { href: "/tournaments", label: "Tournaments", icon: Trophy },
  { href: "/themes", label: "Themes", icon: Palette },
];

const MOBILE_TABS = [
  { href: "/play", label: "Play", icon: Swords },
  { href: "/chess-lab", label: "Chess Lab", icon: FlaskConical },
  { href: "/puzzles", label: "Puzzles", icon: Puzzle },
  { href: "/analysis", label: "Analysis", icon: Brain },
  { href: "/friends", label: "Friends", icon: Users },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, pendingFriendCount, logout } = useAuth();
  const { onlineCount } = usePresence();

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

          {/* Desktop Navigation */}
          <nav className="hidden items-center gap-1 rounded-2xl border border-white/[0.07] bg-white/[0.02] p-1 md:flex">
            {NAV_ITEMS.map((item) => {
              const Icon = item.icon;
              const active = pathname?.startsWith(item.href);
              const isFriends = item.href === "/friends";
              const isLab = item.href === "/chess-lab";
              return (
                <Link
                  key={item.href}
                  href={item.href}
                  className={`relative inline-flex shrink-0 items-center gap-1.5 rounded-xl px-3 py-1.5 text-xs font-bold transition ${
                    active
                      ? isLab
                        ? "bg-cyan-400 text-slate-950 shadow-sm"
                        : "bg-amber-400 text-slate-950 shadow-sm"
                      : isLab
                        ? "text-cyan-300 hover:bg-cyan-400/10 hover:text-cyan-200"
                        : "text-slate-300 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {item.label}
                  {isFriends && user && (onlineCount > 0 || pendingFriendCount > 0) && (
                    <span className="ml-0.5 inline-flex items-center gap-1 rounded-full bg-emerald-500/20 px-1.5 py-0.5 text-[10px] font-black text-emerald-300">
                      {pendingFriendCount > 0 ? `+${pendingFriendCount}` : onlineCount}
                    </span>
                  )}
                </Link>
              );
            })}
          </nav>

          {/* User Profile / Auth Actions (PC & Mobile Header) */}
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
            const isFriends = item.href === "/friends";
            return (
              <Link
                key={item.href}
                href={item.href}
                className={`relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold transition ${
                  active ? "text-amber-400" : "text-slate-400 hover:text-white"
                }`}
              >
                <div className="relative">
                  <Icon className="h-4 w-4" />
                  {isFriends && user && (onlineCount > 0 || pendingFriendCount > 0) && (
                    <span className="absolute -right-2.5 -top-1.5 flex h-4 min-w-[16px] items-center justify-center rounded-full bg-emerald-500 px-1 text-[9px] font-black text-slate-950">
                      {pendingFriendCount > 0 ? pendingFriendCount : onlineCount}
                    </span>
                  )}
                </div>
                <span>{item.label}</span>
              </Link>
            );
          })}
        </div>
      </nav>
    </>
  );
}
