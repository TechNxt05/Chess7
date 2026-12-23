"use client";

import React, { useCallback, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import {
  Activity,
  Bot,
  CheckCircle2,
  Clock,
  Dna,
  Eye,
  EyeOff,
  Flame,
  Globe,
  Lock,
  Play,
  Shield,
  Sparkles,
  Swords,
  Trash2,
  TrendingUp,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { apiFetch } from "@/lib/api";
import {
  buildCloneBotFromDna,
  computeChessDna,
  parsePgnToDnaGames,
  type CustomBotRecord,
  type DnaGameInput,
} from "@/lib/chessDna";

const SAMPLE_20_PGN = Array.from({ length: 20 }, (_, i) => {
  const openings = [
    { name: "Italian Game", result: "1-0", moves: "1. e4 e5 2. Nf3 Nc6 3. Bc4 Bc5 4. c3 Nf6 5. d4 exd4 6. cxd4 Bb4+ 7. Bd2 Bxd2+ 8. Nbxd2 d5 9. exd5 Nxd5 10. Qb3" },
    { name: "Sicilian Defense", result: i % 3 === 0 ? "0-1" : "1-0", moves: "1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6 6. Be3 e5 7. Nb3 Be6 8. f3 Be7 9. Qd2 O-O 10. O-O-O" },
    { name: "Queen's Gambit", result: i % 4 === 0 ? "1/2-1/2" : "1-0", moves: "1. d4 d5 2. c4 e6 3. Nc3 Nf6 4. Bg5 Be7 5. e3 O-O 6. Nf3 Nbd7 7. Rc1 c6 8. Bd3 dxc4 9. Bxc4 Nd5" },
    { name: "Caro-Kann Defense", result: "0-1", moves: "1. e4 c6 2. d4 d5 3. Nc3 dxe4 4. Nxe4 Bf5 5. Ng3 Bg6 6. h4 h6 7. Nf3 Nd7 8. h5 Bh7 9. Bd3 Bxd3 10. Qxd3" },
  ];
  const op = openings[i % openings.length]!;
  const isWhite = i % 2 === 0;
  return `[Event "Sample Match #${i + 1}"]
[White "${isWhite ? "You" : "Opponent"}"]
[Black "${isWhite ? "Opponent" : "You"}"]
[Result "${op.result}"]
[Opening "${op.name}"]

${op.moves} ${op.result}`;
}).join("\n\n");

export default function ChessDnaPage() {
  const { user } = useAuth();
  const [games, setGames] = useState<DnaGameInput[]>([]);
  const [rating, setRating] = useState<number>(1200);
  const [loadingGames, setLoadingGames] = useState(false);

  const [pgnInput, setPgnInput] = useState("");
  const [showPgnBox, setShowPgnBox] = useState(false);

  const [customBots, setCustomBots] = useState<CustomBotRecord[]>([]);
  const [botName, setBotName] = useState("");
  const [botIsPublic, setBotIsPublic] = useState(false);
  const [savingBot, setSavingBot] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const loadData = useCallback(async () => {
    setLoadingGames(true);
    try {
      const botsRes = await apiFetch<{ bots: CustomBotRecord[] }>("/api/bots/custom");
      setCustomBots(botsRes.bots ?? []);

      if (user) {
        const dnaRes = await apiFetch<{ games: DnaGameInput[]; rating: number }>("/api/dna/games");
        setGames(dnaRes.games ?? []);
        setRating(dnaRes.rating ?? 1200);
        setBotName((prev) => prev || `${user.username} Clone`);
      }
    } catch {
      // Offline or unauthenticated fallback
    } finally {
      setLoadingGames(false);
    }
  }, [user]);

  useEffect(() => {
    void loadData();
  }, [loadData]);

  const dna = useMemo(() => computeChessDna(games, rating), [games, rating]);

  const handleImportPgn = () => {
    setErrorMsg(null);
    const parsed = parsePgnToDnaGames(pgnInput, user?.username ?? "You");
    if (parsed.length === 0) {
      setErrorMsg("No valid chess games found in the PGN text.");
      return;
    }
    setGames((prev) => [...parsed, ...prev]);
    setPgnInput("");
    setShowPgnBox(false);
    setStatusMsg(`Imported ${parsed.length} game(s) into your Chess DNA session.`);
  };

  const handleLoadSample20 = () => {
    const parsed = parsePgnToDnaGames(SAMPLE_20_PGN, "You");
    setGames(parsed);
    setStatusMsg("Loaded 20 sample games so you can test Chess DNA & Clone Bot generation.");
    setErrorMsg(null);
  };

  const handleCreateCloneBot = async () => {
    if (!user) {
      setErrorMsg("Please log in to save a Personal or Public Clone Bot to your account.");
      return;
    }
    if (games.length === 0) {
      setErrorMsg("Load or play at least 1 completed game (20+ recommended) before generating a Clone Bot.");
      return;
    }
    setSavingBot(true);
    setErrorMsg(null);
    setStatusMsg(null);
    try {
      const payload = buildCloneBotFromDna(
        user.username,
        dna,
        games,
        botIsPublic,
        botName
      );
      await apiFetch("/api/bots/custom", {
        method: "POST",
        body: JSON.stringify(payload),
      });
      setStatusMsg(
        `Clone Bot "${payload.name}" created (${botIsPublic ? "Public" : "Private"})! Select it in Play vs Bots.`
      );
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to create Clone Bot.");
    } finally {
      setSavingBot(false);
    }
  };

  const handleToggleVisibility = async (bot: CustomBotRecord) => {
    try {
      await apiFetch(`/api/bots/custom/${bot.id}`, {
        method: "PATCH",
        body: JSON.stringify({ isPublic: !bot.isPublic }),
      });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to update bot visibility.");
    }
  };

  const handleDeleteBot = async (id: string) => {
    try {
      await apiFetch(`/api/bots/custom/${id}`, { method: "DELETE" });
      await loadData();
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : "Failed to delete Clone Bot.");
    }
  };

  const gamesProgress = Math.min(100, Math.round((dna.measured.gamesCount / 20) * 100));

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-slate-900/70 p-6 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-cyan-500/15 px-3 py-1 text-xs font-bold text-cyan-300">
            <Dna className="h-3.5 w-3.5" />
            Chess DNA &amp; Personal Clone Bot Lab
          </div>
          <h1 className="mt-2 text-2xl font-black tracking-tight text-white sm:text-3xl">
            How You Actually Play Chess
          </h1>
          <p className="mt-1 text-sm text-slate-400">
            Deterministic performance profiling from your historical PGNs — plus 1-click Clone Bot generation to play against yourself or share publicly.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setShowPgnBox((v) => !v)}
            className="inline-flex items-center gap-2 rounded-xl border border-white/15 bg-white/5 px-3.5 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
          >
            <Upload className="h-4 w-4 text-cyan-400" />
            Import PGN
          </button>
          <button
            type="button"
            onClick={handleLoadSample20}
            className="inline-flex items-center gap-2 rounded-xl bg-amber-400/15 px-3.5 py-2 text-xs font-bold text-amber-300 hover:bg-amber-400/25"
          >
            <Sparkles className="h-4 w-4" />
            Load 20-Game Sample
          </button>
        </div>
      </div>

      {statusMsg && (
        <div className="flex items-center gap-2 rounded-2xl border border-emerald-500/30 bg-emerald-500/10 px-4 py-3 text-xs font-bold text-emerald-300">
          <CheckCircle2 className="h-4 w-4 shrink-0" />
          {statusMsg}
        </div>
      )}
      {errorMsg && (
        <div className="rounded-2xl border border-rose-500/30 bg-rose-500/10 px-4 py-3 text-xs font-bold text-rose-300">
          {errorMsg}
        </div>
      )}

      {showPgnBox && (
        <div className="rounded-3xl border border-white/10 bg-slate-900/80 p-5 space-y-3">
          <div className="text-xs font-black uppercase tracking-wider text-slate-400">
            Paste Single or Multi-Game PGN
          </div>
          <textarea
            value={pgnInput}
            onChange={(e) => setPgnInput(e.target.value)}
            rows={5}
            placeholder='[Event "Rated Blitz"]&#10;[White "YourName"]&#10;[Black "Opponent"]&#10;[Result "1-0"]&#10;&#10;1. e4 e5 2. Nf3 Nc6 ...'
            className="w-full rounded-2xl border border-white/10 bg-slate-950 p-3 font-mono text-xs text-slate-200 focus:border-cyan-400 focus:outline-none"
          />
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowPgnBox(false)}
              className="rounded-xl px-3 py-1.5 text-xs font-bold text-slate-400 hover:text-white"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={handleImportPgn}
              className="rounded-xl bg-cyan-400 px-4 py-1.5 text-xs font-black text-slate-950 hover:bg-cyan-300"
            >
              Analyze PGNs
            </button>
          </div>
        </div>
      )}

      {/* Sample Size & 1-Click Clone Bot Builder */}
      <div className="grid gap-6 lg:grid-cols-3">
        <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 lg:col-span-2">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="text-[11px] font-black uppercase tracking-wider text-cyan-400">
                Measured Statistics (Deterministic)
              </span>
              <h2 className="text-lg font-black text-white">
                {loadingGames
                  ? "Loading historical games..."
                  : `${dna.measured.gamesCount} Games Analyzed`}
              </h2>
            </div>
            <div className="rounded-xl bg-white/5 px-3 py-1.5 text-xs font-bold text-slate-300">
              {dna.measured.gamesCount >= 20 ? (
                <span className="text-emerald-400">✓ 20+ Game Threshold Met</span>
              ) : (
                <span className="text-amber-300">
                  {dna.measured.gamesCount}/20 Games (20+ recommended for Clone Bot)
                </span>
              )}
            </div>
          </div>

          <div className="mt-3 h-2 w-full overflow-hidden rounded-full bg-slate-800">
            <div
              className={`h-full transition-all ${
                dna.measured.gamesCount >= 20 ? "bg-emerald-400" : "bg-amber-400"
              }`}
              style={{ width: `${gamesProgress}%` }}
            />
          </div>

          <div className="mt-5 grid grid-cols-2 gap-3 sm:grid-cols-4">
            <MetricCard
              label="Win Score"
              value={`${dna.measured.winRate}%`}
              sub={`${dna.measured.wins}W · ${dna.measured.draws}D · ${dna.measured.losses}L`}
            />
            <MetricCard
              label="Opening Survival"
              value={`${dna.measured.openingScore}/100`}
              sub={`White ${dna.measured.whiteWinRate}% · Black ${dna.measured.blackWinRate}%`}
            />
            <MetricCard
              label={dna.measured.hasEngineAccuracy ? "Avg Accuracy" : "Tactical Activity"}
              value={`${dna.measured.tacticalScore}/100`}
              sub={
                dna.measured.hasEngineAccuracy
                  ? "From Stockfish accuracy"
                  : "PGN activity heuristic"
              }
            />
            <MetricCard
              label="Endgame Conv."
              value={`${dna.measured.endgameConversion}%`}
              sub={`Resilience ${dna.measured.defensiveResilience}%`}
            />
          </div>

          {/* Time Management & Phase Breakdown */}
          <div className="mt-4 grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-xs font-black text-slate-300">
                <Clock className="h-4 w-4 text-cyan-400" />
                Time Management (Measured)
              </div>
              {dna.measured.timeManagement.hasClockData ? (
                <div className="mt-2 space-y-1 text-xs text-slate-300">
                  <div>
                    Avg Move Time:{" "}
                    <span className="font-mono font-black text-white">
                      {((dna.measured.timeManagement.avgMoveTimeMs ?? 0) / 1000).toFixed(1)}s
                    </span>
                  </div>
                  <div className="text-slate-400">
                    Fast moves (&lt;2s): {dna.measured.timeManagement.fastMovePct}% · Deep thinks (&gt;15s):{" "}
                    {dna.measured.timeManagement.slowMovePct}%
                  </div>
                </div>
              ) : (
                <p className="mt-2 text-xs text-slate-500">
                  No clock timestamps recorded in these games. Play timed Chess7 games to track move-time cadence.
                </p>
              )}
            </div>

            <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-4">
              <div className="flex items-center gap-2 text-xs font-black text-slate-300">
                <Activity className="h-4 w-4 text-amber-400" />
                Game Length Phases
              </div>
              <div className="mt-2 flex items-center gap-3 text-xs text-slate-300">
                <span>&lt;20m: <b>{dna.measured.phaseDistribution.miniaturesPct}%</b></span>
                <span>20–39m: <b>{dna.measured.phaseDistribution.middlegamePct}%</b></span>
                <span>40m+: <b>{dna.measured.phaseDistribution.endgamePct}%</b></span>
              </div>
              <div className="mt-1 text-[11px] text-slate-500">
                Avg length: {dna.measured.avgMovesPerGame} moves/game
              </div>
            </div>
          </div>
        </div>

        {/* 1-Click Clone Bot Generator */}
        <div className="rounded-3xl border border-amber-400/25 bg-gradient-to-b from-amber-500/10 to-slate-900/90 p-5 flex flex-col justify-between">
          <div className="space-y-3">
            <div className="inline-flex items-center gap-1.5 rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-black text-amber-300">
              <Bot className="h-3.5 w-3.5" />
              Play Against Yourself
            </div>
            <h2 className="text-lg font-black text-white">Generate Clone Bot</h2>
            <p className="text-xs text-slate-300">
              Packages your most-played opening lines, calibrated Elo (<b>{dna.measured.estimatedElo}</b>), and{" "}
              <b>{dna.inferred.recommendedStyle}</b> style into a playable Stockfish 19 opponent.
            </p>

            <div>
              <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
                Clone Bot Name
              </label>
              <input
                type="text"
                value={botName}
                onChange={(e) => setBotName(e.target.value)}
                placeholder="My Chess7 Clone"
                className="w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-2 text-xs font-bold text-white focus:border-amber-400 focus:outline-none"
              />
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              <button
                type="button"
                onClick={() => setBotIsPublic(false)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 font-bold transition ${
                  !botIsPublic
                    ? "bg-white/15 text-white ring-2 ring-amber-400/50"
                    : "bg-white/5 text-slate-400"
                }`}
              >
                <Lock className="h-3.5 w-3.5" />
                Private
              </button>
              <button
                type="button"
                onClick={() => setBotIsPublic(true)}
                className={`flex items-center justify-center gap-1.5 rounded-xl py-2 font-bold transition ${
                  botIsPublic
                    ? "bg-emerald-400/20 text-emerald-300 ring-2 ring-emerald-400/50"
                    : "bg-white/5 text-slate-400"
                }`}
              >
                <Globe className="h-3.5 w-3.5" />
                Public
              </button>
            </div>
          </div>

          <button
            type="button"
            disabled={savingBot}
            onClick={handleCreateCloneBot}
            className="mt-4 w-full rounded-2xl bg-amber-400 py-3 text-xs font-black text-slate-950 shadow-lg hover:bg-amber-300 disabled:opacity-50"
          >
            {savingBot ? "Building Clone Bot..." : "1-Click Build Clone Bot"}
          </button>
        </div>
      </div>

      {/* Top Openings & Recurring Patterns + Inferred Style */}
      <div className="grid gap-6 lg:grid-cols-2">
        <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
          <div className="flex flex-wrap items-center justify-between gap-1">
            <h3 className="text-sm font-black text-white">Most Played Openings (Measured)</h3>
            <span className="text-[11px] font-bold text-slate-400">Used for Clone Book</span>
          </div>
          {dna.measured.topOpenings.length === 0 ? (
            <p className="text-xs text-slate-500">No opening lines extracted yet.</p>
          ) : (
            <div className="space-y-2">
              {dna.measured.topOpenings.map((op) => (
                <div
                  key={op.name}
                  className="flex items-center justify-between rounded-2xl bg-slate-950/60 px-3.5 py-2.5 text-xs"
                >
                  <div>
                    <div className="font-bold text-white">{op.name}</div>
                    <div className="text-[11px] text-slate-400">
                      {op.count} games · {op.wins}W-{op.draws}D-{op.losses}L
                    </div>
                  </div>
                  <span
                    className={`rounded-lg px-2 py-1 font-mono text-xs font-black ${
                      op.winRate >= 55
                        ? "bg-emerald-500/15 text-emerald-300"
                        : op.winRate >= 45
                          ? "bg-amber-500/15 text-amber-300"
                          : "bg-rose-500/15 text-rose-300"
                    }`}
                  >
                    {op.winRate}%
                  </span>
                </div>
              ))}
            </div>
          )}

          {dna.measured.recurringPatterns.length > 0 && (
            <div className="pt-2 space-y-2">
              <div className="text-xs font-black uppercase tracking-wider text-rose-300">
                Recurring Weaknesses Detected
              </div>
              {dna.measured.recurringPatterns.map((p) => (
                <div
                  key={p.id}
                  className="rounded-2xl border border-rose-500/20 bg-rose-500/5 px-3.5 py-2.5 text-xs"
                >
                  <div className="font-bold text-rose-200">{p.label}</div>
                  <div className="text-slate-400">{p.detail}</div>
                </div>
              ))}
            </div>
          )}
        </div>

        {/* Inferred Playing Style */}
        <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-black uppercase tracking-wider text-purple-300">
              Inferred Playing Style (Heuristic)
            </span>
            <span className="rounded-full bg-purple-500/15 px-2.5 py-0.5 text-[11px] font-black text-purple-300">
              {dna.inferred.archetype}
            </span>
          </div>
          <p className="text-xs leading-relaxed text-slate-300">{dna.inferred.summary}</p>

          <div className="grid gap-3 sm:grid-cols-2">
            <div className="rounded-2xl bg-emerald-500/5 p-3.5 border border-emerald-500/15">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-black text-emerald-300">
                <Swords className="h-3.5 w-3.5" />
                Strengths
              </div>
              <ul className="space-y-1 text-xs text-slate-300">
                {dna.inferred.strengths.map((s) => (
                  <li key={s}>• {s}</li>
                ))}
              </ul>
            </div>
            <div className="rounded-2xl bg-amber-500/5 p-3.5 border border-amber-500/15">
              <div className="mb-1.5 flex items-center gap-1.5 text-xs font-black text-amber-300">
                <Shield className="h-3.5 w-3.5" />
                Growth Areas
              </div>
              <ul className="space-y-1 text-xs text-slate-300">
                {(dna.inferred.weaknesses.length > 0
                  ? dna.inferred.weaknesses
                  : ["No major phase imbalances detected yet."]
                ).map((w) => (
                  <li key={w}>• {w}</li>
                ))}
              </ul>
            </div>
          </div>

          <div className="rounded-2xl bg-slate-950/60 p-3.5">
            <div className="mb-1.5 flex items-center gap-1.5 text-xs font-black text-cyan-300">
              <TrendingUp className="h-3.5 w-3.5" />
              Recommended Training
            </div>
            <ul className="space-y-1 text-xs text-slate-300">
              {dna.inferred.trainingFocus.map((t) => (
                <li key={t}>• {t}</li>
              ))}
            </ul>
          </div>
        </div>
      </div>

      {/* Progress Timeline */}
      {dna.measured.progressTimeline.length > 0 && (
        <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5">
          <div className="mb-3 flex items-center justify-between">
            <div className="flex items-center gap-2 text-sm font-black text-white">
              <Flame className="h-4 w-4 text-amber-400" />
              Recent Game Progression (Measured Results)
            </div>
            <span className="text-[11px] text-slate-400">
              Latest {dna.measured.progressTimeline.length} games
            </span>
          </div>
          <div className="flex h-24 items-end gap-1.5 overflow-x-auto pt-2">
            {dna.measured.progressTimeline.slice(0, 30).map((pt) => (
              <div key={pt.index} className="flex min-w-[20px] flex-1 flex-col items-center gap-1">
                <div
                  title={`${pt.label}: ${pt.result}${pt.accuracy !== null ? ` (${pt.accuracy}% acc)` : ""}`}
                  className={`w-full rounded-t-md transition-all ${
                    pt.result === "W"
                      ? "bg-emerald-400"
                      : pt.result === "D"
                        ? "bg-amber-400"
                        : "bg-rose-500/70"
                  }`}
                  style={{ height: `${Math.max(18, pt.winScore * 0.72)}px` }}
                />
                <span className="text-[10px] font-mono text-slate-400">{pt.result}</span>
              </div>
            ))}
          </div>
        </div>
      )}

      {/* Saved & Community Clone Bots */}
      <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div>
            <h3 className="text-base font-black text-white">Clone Bots Directory</h3>
            <p className="text-xs text-slate-400">
              Play against your private clones or public community clones directly inside Play vs Bots.
            </p>
          </div>
          <Link
            href="/play?mode=bot"
            className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
          >
            Open Bot Arena →
          </Link>
        </div>

        {customBots.length === 0 ? (
          <div className="rounded-2xl border border-dashed border-white/10 p-6 text-center text-xs text-slate-400">
            No Clone Bots created yet. Build yours above with 1 click!
          </div>
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {customBots.map((bot) => (
              <div
                key={bot.id}
                className="flex flex-col justify-between rounded-2xl border border-white/10 bg-slate-950/70 p-4"
              >
                <div>
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-center gap-2">
                      <span className="text-2xl">{bot.avatar || "🧬"}</span>
                      <div>
                        <div className="text-sm font-black text-white">{bot.name}</div>
                        <div className="text-[11px] text-slate-400">
                          by {bot.ownerUsername} · {bot.elo} Elo · {bot.style}
                        </div>
                      </div>
                    </div>
                    <span
                      className={`rounded-full px-2 py-0.5 text-[10px] font-black ${
                        bot.isPublic
                          ? "bg-emerald-500/15 text-emerald-300"
                          : "bg-slate-700 text-slate-300"
                      }`}
                    >
                      {bot.isPublic ? "Public" : "Private"}
                    </span>
                  </div>
                  <p className="mt-2 text-xs text-slate-400">{bot.bio}</p>
                </div>

                <div className="mt-4 flex items-center gap-2">
                  <Link
                    href={`/play?mode=bot&customBotId=${bot.id}`}
                    className="flex flex-1 items-center justify-center gap-1.5 rounded-xl bg-amber-400 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                  >
                    <Play className="h-3.5 w-3.5" />
                    Challenge
                  </Link>
                  {bot.isMine && (
                    <>
                      <button
                        type="button"
                        title={bot.isPublic ? "Make Private" : "Make Public"}
                        onClick={() => handleToggleVisibility(bot)}
                        className="rounded-xl bg-white/10 p-2 text-slate-300 hover:bg-white/20 hover:text-white"
                      >
                        {bot.isPublic ? <EyeOff className="h-4 w-4" /> : <Eye className="h-4 w-4" />}
                      </button>
                      <button
                        type="button"
                        title="Delete Clone Bot"
                        onClick={() => handleDeleteBot(bot.id)}
                        className="rounded-xl bg-rose-500/15 p-2 text-rose-300 hover:bg-rose-500/30"
                      >
                        <Trash2 className="h-4 w-4" />
                      </button>
                    </>
                  )}
                </div>
              </div>
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

function MetricCard({ label, value, sub }: { label: string; value: string; sub: string }) {
  return (
    <div className="rounded-2xl border border-white/10 bg-slate-950/60 p-3.5">
      <div className="text-[11px] font-bold uppercase text-slate-400">{label}</div>
      <div className="mt-1 text-xl font-black text-white">{value}</div>
      <div className="mt-0.5 text-[11px] text-slate-400">{sub}</div>
    </div>
  );
}
