"use client";

import React, { useState } from "react";
import Link from "next/link";
import { usePathname } from "next/navigation";
import {
  Brain,
  ChevronDown,
  FlaskConical,
  Home,
  LogIn,
  LogOut,
  Menu,
  Palette,
  Puzzle,
  Swords,
  User,
  Users,
  X,
  type LucideIcon,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { usePresence } from "@/components/PresenceAndInvitesProvider";
import {
  isActivePath,
  LAB_GROUPS,
  LAB_HOME,
  PLAY_ITEMS,
  REVIEW_ITEMS,
  TRAIN_ITEMS,
  type NavGroup,
} from "@/lib/navigation";

const DROPDOWN_MENUS: Array<{
  id: string;
  label: string;
  icon: LucideIcon;
  isLab?: boolean;
  groups: NavGroup[];
}> = [
  { id: "play", label: "Play", icon: Swords, groups: [{ id: "play", label: "", items: PLAY_ITEMS }] },
  { id: "train", label: "Train", icon: Puzzle, groups: [{ id: "train", label: "", items: TRAIN_ITEMS }] },
  { id: "review", label: "Review", icon: Brain, groups: [{ id: "review", label: "", items: REVIEW_ITEMS }] },
  {
    id: "lab",
    label: "Chess Lab",
    icon: FlaskConical,
    isLab: true,
    groups: [{ id: "lab-home", label: "", items: [LAB_HOME] }, ...LAB_GROUPS],
  },
];

/** The phone menu shows everything, including what the desktop bar shows as separate buttons. */
const MOBILE_MENU: NavGroup[] = [
  { id: "play", label: "Play", items: PLAY_ITEMS },
  { id: "train", label: "Train", items: TRAIN_ITEMS },
  { id: "review", label: "Review", items: REVIEW_ITEMS },
  { id: "lab", label: "Chess Lab", items: [LAB_HOME, ...LAB_GROUPS.flatMap((g) => g.items)] },
  {
    id: "you",
    label: "You",
    items: [
      { href: "/friends", label: "Friends", desc: "", icon: Users },
      { href: "/themes", label: "Themes", desc: "", icon: Palette },
      { href: "/profile", label: "Profile", desc: "", icon: User },
    ],
  },
];

const MOBILE_TABS = [
  { href: "/", label: "Home", icon: Home },
  { href: "/play", label: "Play", icon: Swords },
  { href: "/puzzles", label: "Puzzles", icon: Puzzle },
  { href: "/analysis", label: "Analysis", icon: Brain },
  { href: "/chess-lab", label: "Lab", icon: FlaskConical },
];

export function Navbar() {
  const pathname = usePathname();
  const { user, pendingFriendCount, logout } = useAuth();
  const { onlineCount } = usePresence();
  const [openMenu, setOpenMenu] = useState<string | null>(null);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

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
              const active = menu.groups.some((g) => g.items.some((it) => isActivePath(pathname, it.href)));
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
                    aria-expanded={isOpen}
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
                      <div className="max-h-[calc(100vh-80px)] overflow-y-auto rounded-2xl border border-white/15 bg-[#0e1526] p-1.5 shadow-2xl">
                        {menu.groups.map((group) => (
                          <div key={group.id}>
                            {group.label && (
                              <div className="px-3 pb-0.5 pt-2 text-[10px] font-black uppercase tracking-wider text-slate-500">
                                {group.label}
                              </div>
                            )}
                            {group.items.map((item) => (
                              <Link
                                key={item.href}
                                href={item.href}
                                onClick={() => setOpenMenu(null)}
                                className={`block rounded-xl px-3 ${menu.isLab ? "py-1" : "py-2"} transition ${
                                  pathname === item.href
                                    ? "bg-amber-400/15 text-amber-300"
                                    : "text-slate-200 hover:bg-white/[0.07]"
                                }`}
                              >
                                <div className="text-xs font-bold">{item.label}</div>
                                <div className="text-[10px] text-slate-400">{item.desc}</div>
                              </Link>
                            ))}
                          </div>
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
          <div className="flex min-w-0 items-center gap-2">
            {user ? (
              <div className="flex min-w-0 items-center gap-2">
                <Link
                  href="/profile"
                  className="flex min-w-0 items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-2.5 py-1.5 text-xs hover:bg-white/10"
                >
                  <span className="h-2 w-2 shrink-0 rounded-full bg-emerald-400" />
                  <span className="shrink-0 rounded bg-amber-400 px-1.5 py-0.5 text-[10px] font-black text-slate-950">
                    Lv.{user.level ?? 1}
                  </span>
                  <span className="truncate font-bold text-white">{user.username}</span>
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

      {mobileMenuOpen && (
        <div className="fixed inset-0 z-50 overflow-y-auto bg-[#090d16] p-4 pb-24 md:hidden" role="dialog" aria-label="Menu">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-lg font-black text-white">Menu</span>
            <button
              type="button"
              aria-label="Close menu"
              onClick={() => setMobileMenuOpen(false)}
              className="rounded-xl border border-white/15 p-2 text-slate-200"
            >
              <X className="h-5 w-5" />
            </button>
          </div>
          {MOBILE_MENU.map((group) => (
            <section key={group.id} className="mb-4">
              <h2 className="mb-1.5 text-[11px] font-black uppercase tracking-wider text-slate-400">{group.label}</h2>
              <div className="grid grid-cols-2 gap-2">
                {group.items.map(({ href, label, icon: Icon }) => (
                  <Link
                    key={href}
                    href={href}
                    onClick={() => setMobileMenuOpen(false)}
                    className={`flex min-h-[44px] items-center gap-2 rounded-xl border px-3 py-2 text-xs font-bold ${
                      pathname === href
                        ? "border-amber-400/50 bg-amber-400/15 text-amber-300"
                        : "border-white/10 bg-white/[0.04] text-slate-200"
                    }`}
                  >
                    <Icon className="h-4 w-4 shrink-0" />
                    {label}
                  </Link>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* Mobile Fixed Bottom Navigation Bar */}
      <nav className="fixed inset-x-0 bottom-0 z-40 border-t border-white/10 bg-slate-950/95 backdrop-blur md:hidden">
        <div className="grid grid-cols-6">
          {MOBILE_TABS.map((item) => {
            const Icon = item.icon;
            const active = isActivePath(pathname, item.href);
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
          <button
            type="button"
            onClick={() => setMobileMenuOpen(true)}
            className="relative flex min-h-[54px] flex-col items-center justify-center gap-0.5 text-[10px] font-bold text-slate-400 transition hover:text-white"
          >
            <Menu className="h-4 w-4" />
            <span>Menu</span>
            {user && pendingFriendCount > 0 && (
              <span className="absolute right-3 top-2 h-2 w-2 rounded-full bg-emerald-400" />
            )}
          </button>
        </div>
      </nav>
    </>
  );
}
