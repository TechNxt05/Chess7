"use client";

import Link from "next/link";
import { usePathname } from "next/navigation";
import { CHESS_LAB_SECTION_INFO } from "@chess7/chess-engine";
import { FlaskConical } from "lucide-react";
import { isActivePath, LAB_GROUPS, LAB_HOME } from "@/lib/navigation";

export default function ChessLabLayout({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const slug = pathname?.replace(/^\/chess-lab\/?/, "").split("/")[0] || "overview";
  const sectionInfo = CHESS_LAB_SECTION_INFO[slug] ?? CHESS_LAB_SECTION_INFO.overview;

  const group = LAB_GROUPS.find((g) => g.items.some((it) => isActivePath(pathname, it.href)));
  const tabs = [
    { id: "overview", label: LAB_HOME.label, href: LAB_HOME.href, active: pathname === LAB_HOME.href },
    ...LAB_GROUPS.map((g) => ({ id: g.id, label: g.label, href: g.items[0]!.href, active: g === group })),
  ];

  return (
    <div className="mx-auto max-w-7xl px-4 py-6 sm:px-6">
      <div className="mb-6 rounded-2xl border border-cyan-500/20 bg-gradient-to-r from-[#0b1120] via-[#0e172f] to-[#0b1120] p-4 shadow-2xl">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-cyan-400/15 text-cyan-300 ring-1 ring-cyan-400/30">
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
              <p className="hidden text-xs text-slate-400 sm:block">
                Multi-paradigm chess intelligence: Search Engines, Neural Nets, System-1 Decision Models &amp; Hybrid Orchestration
              </p>
            </div>
          </div>
        </div>

        <nav className="mt-4 space-y-2 border-t border-white/[0.08] pt-3" aria-label="Chess Lab">
          <div className="flex justify-between gap-0.5 overflow-x-auto sm:justify-start">
            {tabs.map((tab) => (
              <Link
                key={tab.id}
                href={tab.href}
                className={`shrink-0 rounded-xl px-1.5 py-1.5 text-[11px] font-black sm:px-3 sm:text-xs transition ${
                  tab.active ? "bg-cyan-400 text-slate-950" : "text-slate-300 hover:bg-white/[0.08] hover:text-white"
                }`}
              >
                {tab.label}
              </Link>
            ))}
          </div>
          {group && group.items.length > 1 && (
            <div className="flex flex-wrap gap-1.5">
              {group.items.map(({ href, label, icon: Icon }) => (
                <Link
                  key={href}
                  href={href}
                  className={`inline-flex items-center gap-1.5 rounded-xl border px-2.5 py-1.5 text-xs font-bold transition ${
                    isActivePath(pathname, href)
                      ? "border-cyan-400/60 bg-cyan-400/15 text-cyan-200"
                      : "border-white/[0.08] bg-white/[0.03] text-slate-300 hover:bg-white/[0.08] hover:text-white"
                  }`}
                >
                  <Icon className="h-3.5 w-3.5" />
                  {label}
                </Link>
              ))}
            </div>
          )}
        </nav>

        <div className="mt-3 rounded-xl border border-cyan-400/20 bg-cyan-500/10 px-3 py-2 text-xs">
          <span className="font-black text-cyan-300">{sectionInfo.title}:</span>{" "}
          <span className="text-slate-200">{sectionInfo.summary}</span>
        </div>
      </div>

      {children}
    </div>
  );
}
