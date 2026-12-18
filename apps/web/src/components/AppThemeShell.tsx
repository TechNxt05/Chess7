"use client";

import React from "react";
import { useChess7Theme } from "@/components/ThemeContext";

const FLOATING_PIECES = [
  { glyph: "♔", left: "4%", top: "12%", delay: "0s", size: "text-5xl" },
  { glyph: "♕", left: "92%", top: "18%", delay: "1.2s", size: "text-6xl" },
  { glyph: "♖", left: "8%", top: "58%", delay: "2.4s", size: "text-5xl" },
  { glyph: "♗", left: "88%", top: "62%", delay: "0.7s", size: "text-5xl" },
  { glyph: "♘", left: "14%", top: "84%", delay: "3.1s", size: "text-6xl" },
  { glyph: "♙", left: "84%", top: "86%", delay: "1.9s", size: "text-4xl" },
];

export function AppThemeShell({ children }: { children: React.ReactNode }) {
  const { appTheme, appThemeId } = useChess7Theme();

  return (
    <div
      data-app-theme={appThemeId}
      className={`relative min-h-screen overflow-x-hidden transition-colors duration-300 ${appTheme.bodyBgClass}`}
    >
      {appThemeId === "chess_legends" && (
        <div className="pointer-events-none fixed inset-0 z-0 overflow-hidden opacity-[0.07]">
          {FLOATING_PIECES.map((p, idx) => (
            <span
              key={idx}
              style={{ left: p.left, top: p.top, animationDelay: p.delay }}
              className={`animate-float-piece absolute select-none font-serif text-amber-300 ${p.size}`}
            >
              {p.glyph}
            </span>
          ))}
        </div>
      )}

      {appThemeId === "dhoni" && (
        <div className="pointer-events-none fixed right-6 bottom-6 z-0 select-none text-[140px] font-black tracking-tighter text-amber-400/[0.04]">
          #7
        </div>
      )}

      <div className="relative z-10">{children}</div>
    </div>
  );
}
