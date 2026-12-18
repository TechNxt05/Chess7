"use client";

import React, { useState } from "react";
import { Check, Crown, Sparkles, Volume2 } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { useChess7Theme } from "@/components/ThemeContext";
import { playChessSound } from "@/lib/sound";
import {
  APP_THEMES,
  BOARD_THEMES,
  CHESS_LEGENDS_GALLERY,
  DHONI_TRIBUTE,
  PIECE_STYLES,
  type SoundPackId,
} from "@/lib/themes";

const SOUND_PACKS: Array<{ id: SoundPackId; name: string }> = [
  { id: "classic", name: "Classic Wood" },
  { id: "cricket", name: "Cricket Bat & Stumps" },
  { id: "space", name: "Space Sci-Fi Synth" },
  { id: "tech", name: "Tech Mechanical Click" },
  { id: "silent", name: "Silent" },
];

export default function ThemesPage() {
  const {
    appThemeId,
    themeId,
    pieceStyleId,
    soundPack,
    setPieceStyleId,
    setSoundPack,
    applyThemePreset,
    applyAppThemePreset,
  } = useChess7Theme();
  const [fen] = useState("rnbqkbnr/pppppppp/8/8/4P3/8/PPPP1PPP/RNBQKBNR b KQkq - 0 1");

  return (
    <div className="mx-auto max-w-7xl space-y-10 px-4 py-8 sm:px-6">
      <div>
        <h1 className="text-2xl font-black sm:text-3xl">
          Chess7 App, Board &amp; 3D Piece Themes Studio
        </h1>
        <p className="mt-1 text-sm text-slate-400">
          Switch full-app themes (Light, Dark, Tech, Space, Cricket, Dhoni #7, Animated Chess Legends), 15 board themes, and our sculpted <strong>Royal 3D Chaturanga</strong> piece set.
        </p>
      </div>

      {/* App-Wide Themes */}
      <section className="space-y-3">
        <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-amber-400">
          <Sparkles className="h-4 w-4" /> App-Wide Themes (7)
        </h2>
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
          {APP_THEMES.map((at) => {
            const active = appThemeId === at.id;
            return (
              <button
                key={at.id}
                type="button"
                onClick={() => applyAppThemePreset(at.id)}
                className={`rounded-2xl border p-4 text-left transition ${
                  active
                    ? "border-amber-400 bg-amber-400/15 shadow-lg shadow-amber-500/10"
                    : "border-white/10 bg-slate-900/60 hover:border-white/25"
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-sm font-black text-white">{at.name}</span>
                  {active && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
                </div>
                <p className="mt-1 text-[11px] text-slate-300">{at.tagline}</p>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid gap-8 lg:grid-cols-12">
        {/* Sticky Live Board + 3D Piece Preview */}
        <div className="lg:col-span-5">
          <div className="sticky top-20 space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-5 shadow-2xl">
            <Chess7Board fen={fen} movableColor="both" lastMove={["e2", "e4"]} />
            <div className="flex items-center justify-between text-xs text-slate-300">
              <span>Live Interactive Preview</span>
              <button
                type="button"
                onClick={() => playChessSound("capture", soundPack)}
                className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 font-bold hover:bg-white/20"
              >
                <Volume2 className="h-3.5 w-3.5" /> Test Sound
              </button>
            </div>
            <button
              type="button"
              onClick={() => setPieceStyleId("royal_3d")}
              className="w-full rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
            >
              Preview Royal 3D Pieces (Elephant Rook • Camel Bishop • Knight+Horse)
            </button>
          </div>
        </div>

        <div className="space-y-6 lg:col-span-7">
          <div>
            <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wider text-amber-400">
              Board Themes (15)
            </h2>
            <div className="grid gap-3 sm:grid-cols-2">
              {BOARD_THEMES.map((t) => {
                const active = themeId === t.id;
                return (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => applyThemePreset(t.id)}
                    className={`flex items-center gap-3 rounded-2xl border p-3 text-left transition ${
                      active
                        ? "border-amber-400 bg-amber-400/15"
                        : "border-white/10 bg-slate-900/60 hover:border-white/25"
                    }`}
                  >
                    <div className="grid h-12 w-12 shrink-0 grid-cols-2 overflow-hidden rounded-xl border border-white/20">
                      <div style={{ backgroundColor: t.lightSq }} />
                      <div style={{ backgroundColor: t.darkSq }} />
                      <div style={{ backgroundColor: t.darkSq }} />
                      <div style={{ backgroundColor: t.lightSq }} />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="flex items-center gap-1.5">
                        <span className="truncate text-sm font-extrabold text-white">{t.name}</span>
                        {active && <Check className="h-4 w-4 shrink-0 text-amber-400" />}
                      </div>
                      <div className="truncate text-[11px] text-slate-400">{t.tagline}</div>
                    </div>
                  </button>
                );
              })}
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wider text-amber-400">
              Piece Sets &amp; 3D Models
            </h2>
            <div className="grid gap-2.5 sm:grid-cols-2">
              {PIECE_STYLES.map((p) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => setPieceStyleId(p.id)}
                  className={`rounded-xl border px-3.5 py-2.5 text-left text-xs font-bold transition ${
                    pieceStyleId === p.id
                      ? "border-amber-400 bg-amber-400/15 text-amber-300"
                      : "border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25"
                  }`}
                >
                  {p.name}
                </button>
              ))}
            </div>
          </div>

          <div>
            <h2 className="mb-3 text-sm font-extrabold uppercase tracking-wider text-amber-400">
              Sound Packs
            </h2>
            <div className="flex flex-wrap gap-2">
              {SOUND_PACKS.map((s) => (
                <button
                  key={s.id}
                  type="button"
                  onClick={() => {
                    setSoundPack(s.id);
                    playChessSound("move", s.id);
                  }}
                  className={`rounded-xl border px-3.5 py-2 text-xs font-bold transition ${
                    soundPack === s.id
                      ? "border-emerald-400 bg-emerald-400/20 text-emerald-300"
                      : "border-white/10 bg-slate-900/60 text-slate-300 hover:border-white/25"
                  }`}
                >
                  {s.name}
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {/* Dhoni #7 & Chess Legends Portrait Gallery + Wikimedia Commons Credits */}
      <section className="space-y-4 rounded-3xl border border-white/10 bg-slate-900/70 p-6">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h2 className="flex items-center gap-2 text-base font-black text-white">
              <Crown className="h-4 w-4 text-amber-400" />
              Dhoni #7 &amp; Chess Legends Theme Gallery
            </h2>
            <p className="text-xs text-slate-400">
              Portraits featured in the Dhoni #7 and Chess Legends themes, with full Wikimedia Commons attribution.
            </p>
          </div>
        </div>

        <div className="grid gap-4 sm:grid-cols-2 md:grid-cols-3 lg:grid-cols-4">
          {/* Dhoni Tribute Card */}
          <div className="overflow-hidden rounded-2xl border border-amber-400/40 bg-gradient-to-b from-[#0A2259] to-slate-950">
            <img
              src={DHONI_TRIBUTE.image}
              alt={DHONI_TRIBUTE.name}
              className="h-44 w-full object-cover object-top"
            />
            <div className="p-3">
              <div className="text-sm font-black text-amber-300">{DHONI_TRIBUTE.name}</div>
              <div className="text-[11px] text-slate-300">{DHONI_TRIBUTE.subtitle}</div>
              <div className="mt-1.5 text-[10px] text-slate-400">
                Photo: {DHONI_TRIBUTE.artist} ({DHONI_TRIBUTE.license})
              </div>
            </div>
          </div>

          {/* 10 Chess Legends */}
          {CHESS_LEGENDS_GALLERY.map((gm) => (
            <div
              key={gm.id}
              className="overflow-hidden rounded-2xl border border-white/10 bg-slate-950/80"
            >
              <img
                src={gm.image}
                alt={gm.name}
                className="h-44 w-full object-cover object-top"
              />
              <div className="p-3">
                <div className="text-sm font-black text-white">{gm.name}</div>
                <div className="text-[11px] text-amber-300">{gm.title}</div>
                <div className="mt-1.5 truncate text-[10px] text-slate-400">
                  Photo: {gm.artist} ({gm.license})
                </div>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
}
