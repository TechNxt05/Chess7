"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { Award, Brain, ChevronRight, Globe, RotateCcw, Sparkles, Upload } from "lucide-react";
import { Chess7Board, type SquareBadge } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";
import { getSinglePositionAssist } from "@/lib/chessAnalysis";
import { resolveUniversalChessImport } from "@/lib/importMatch";

interface BroadcastSummary {
  id: string;
  name: string;
  roundId?: string;
  roundName?: string;
}

interface MasterGameItem {
  id: string;
  event: string;
  date: string;
  white: string;
  black: string;
  whiteElo?: string;
  blackElo?: string;
  result: string;
  pgn: string;
  moveCount: number;
}

interface ParsedStep {
  ply: number;
  san: string;
  from: string;
  to: string;
  color: "w" | "b";
  fenBefore: string;
  fenAfter: string;
}

function buildStepsFromPgn(pgn: string): {
  steps: ParsedStep[];
  white: string;
  black: string;
  event: string;
} | null {
  try {
    const c = new Chess();
    c.loadPgn(pgn);
    const hist = c.history({ verbose: true });
    if (hist.length < 4) return null;
    const headers = c.header();
    const replay = new Chess(headers.FEN || undefined);
    const steps: ParsedStep[] = [];
    for (let i = 0; i < hist.length; i++) {
      const fenBefore = replay.fen();
      const mv = replay.move(hist[i]);
      steps.push({
        ply: i + 1,
        san: mv.san,
        from: mv.from,
        to: mv.to,
        color: mv.color,
        fenBefore,
        fenAfter: replay.fen(),
      });
    }
    return {
      steps,
      white: headers.White || "White GM",
      black: headers.Black || "Black GM",
      event: headers.Event || "Master Game",
    };
  } catch {
    return null;
  }
}

export default function GuessMasterPage() {
  const [broadcasts, setBroadcasts] = useState<BroadcastSummary[]>([]);
  const [selectedRoundId, setSelectedRoundId] = useState<string | null>(null);
  const [games, setGames] = useState<MasterGameItem[]>([]);
  const [loadingList, setLoadingList] = useState(false);

  const [activeGame, setActiveGame] = useState<{
    white: string;
    black: string;
    event: string;
    steps: ParsedStep[];
  } | null>(null);
  const [playAs, setPlayAs] = useState<"w" | "b">("w");
  const [currentIdx, setCurrentIdx] = useState(0);
  const [score, setScore] = useState(0);
  const [guessesCount, setGuessesCount] = useState(0);
  const [intuitionRating, setIntuitionRating] = useState(1200);
  const [evaluating, setEvaluating] = useState(false);
  const [feedback, setFeedback] = useState<{
    points: number;
    title: string;
    detail: string;
  } | null>(null);
  const [badge, setBadge] = useState<SquareBadge | null>(null);
  const [importText, setImportText] = useState("");
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    try {
      const saved = localStorage.getItem("chess7_intuition_rating");
      if (saved) setIntuitionRating(Number(saved) || 1200);
    } catch {
      // ignore
    }
    setLoadingList(true);
    void apiFetch<{ broadcasts: BroadcastSummary[] }>("/api/master-games/broadcasts")
      .then((res) => {
        setBroadcasts(res.broadcasts ?? []);
        const firstRound = res.broadcasts?.[0]?.roundId;
        if (firstRound) {
          setSelectedRoundId(firstRound);
          return apiFetch<{ games: MasterGameItem[] }>(`/api/master-games/round/${firstRound}`);
        }
        return null;
      })
      .then((r) => {
        if (r?.games) {
          setGames(r.games);
          if (r.games[0]) loadMasterPgn(r.games[0].pgn);
        }
      })
      .catch((err) => setError(err instanceof Error ? err.message : "Could not load broadcasts"))
      .finally(() => setLoadingList(false));
  }, []);

  const loadBroadcastRound = async (roundId: string) => {
    setSelectedRoundId(roundId);
    setLoadingList(true);
    setError(null);
    try {
      const res = await apiFetch<{ games: MasterGameItem[] }>(`/api/master-games/round/${roundId}`);
      setGames(res.games ?? []);
      if (res.games?.[0]) loadMasterPgn(res.games[0].pgn);
    } catch (err) {
      setError(err instanceof Error ? err.message : "Failed to load round");
    } finally {
      setLoadingList(false);
    }
  };

  const loadMasterPgn = (pgn: string, side: "w" | "b" = playAs) => {
    const parsed = buildStepsFromPgn(pgn);
    if (!parsed) {
      setError("Could not parse PGN.");
      return;
    }
    setActiveGame(parsed);
    // Skip opening book's first 6 plies (moves 1-3) so user starts in interesting positions, or start at first turn of side
    const startIdx = Math.min(6, parsed.steps.length - 1);
    const firstTurnIdx =
      parsed.steps[startIdx]?.color === side
        ? startIdx
        : Math.min(startIdx + 1, parsed.steps.length - 1);
    setCurrentIdx(firstTurnIdx);
    setScore(0);
    setGuessesCount(0);
    setFeedback(null);
    setBadge(null);
  };

  const handleImportCustom = async () => {
    if (!importText.trim()) return;
    setError(null);
    try {
      const res = await resolveUniversalChessImport(importText, (url) =>
        apiFetch<{ source: string; pgn: string }>("/api/games/import", {
          method: "POST",
          body: JSON.stringify({ input: url }),
        })
      );
      if (res.pgn) {
        loadMasterPgn(res.pgn);
        setImportText("");
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : "Import failed");
    }
  };

  const currentStep = activeGame?.steps[currentIdx] ?? null;
  const isFinished = Boolean(activeGame && currentIdx >= activeGame.steps.length);
  const dests = useMemo(
    () => (currentStep ? getLegalDestsMap("standard", currentStep.fenBefore) : new Map()),
    [currentStep]
  );

  const handleGuessMove = async (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (!activeGame || !currentStep || evaluating || currentStep.color !== playAs) return;
    setEvaluating(true);
    setFeedback(null);

    try {
      const c = new Chess(currentStep.fenBefore);
      const userMove = c.move({ from, to, promotion: promotion ?? "q" });
      const userFenAfter = c.fen();

      if (userMove.san === currentStep.san) {
        const nextScore = score + 100;
        const nextCount = guessesCount + 1;
        setScore(nextScore);
        setGuessesCount(nextCount);
        setBadge({ square: to, symbol: "!!", bgClass: "bg-amber-400 text-slate-950" });
        setFeedback({
          points: 100,
          title: `Exact GM Move! (${currentStep.san})`,
          detail: `You matched ${playAs === "w" ? activeGame.white : activeGame.black}'s exact choice!`,
        });
        const newRating = Math.round(intuitionRating + 4);
        setIntuitionRating(newRating);
        localStorage.setItem("chess7_intuition_rating", String(newRating));
      } else {
        // Score with Stockfish 19 WASM
        const [gmEval, userEval] = await Promise.all([
          getSinglePositionAssist(currentStep.fenAfter, 11),
          getSinglePositionAssist(userFenAfter, 11),
        ]);
        const sign = playAs === "w" ? 1 : -1;
        const gmCp = (gmEval?.cp ?? 0) * sign;
        const userCp = (userEval?.cp ?? 0) * sign;
        const diff = Math.max(0, gmCp - userCp);

        let pts = 0;
        let title = `Inaccuracy (${userMove.san})`;
        let badgeSym = "?!";
        let badgeCls = "bg-amber-500 text-slate-950";
        if (diff <= 25) {
          pts = 80;
          title = `Strong Alternative! (${userMove.san})`;
          badgeSym = "!";
          badgeCls = "bg-emerald-500 text-slate-950";
        } else if (diff <= 75) {
          pts = 40;
          title = `Reasonable (${userMove.san})`;
          badgeSym = "✓";
          badgeCls = "bg-cyan-400 text-slate-950";
        } else {
          badgeSym = "?";
          badgeCls = "bg-rose-500 text-white";
        }

        const nextScore = score + pts;
        const nextCount = guessesCount + 1;
        setScore(nextScore);
        setGuessesCount(nextCount);
        setBadge({ square: to, symbol: badgeSym, bgClass: badgeCls });
        setFeedback({
          points: pts,
          title,
          detail: `GM played ${currentStep.san} (eval diff: ${(diff / 100).toFixed(2)} pawns).`,
        });
        const delta = pts >= 80 ? 2 : pts === 40 ? 0 : -3;
        const newRating = Math.max(600, intuitionRating + delta);
        setIntuitionRating(newRating);
        localStorage.setItem("chess7_intuition_rating", String(newRating));
      }
    } finally {
      setEvaluating(false);
    }
  };

  const advanceToNextGmTurn = () => {
    if (!activeGame) return;
    setFeedback(null);
    setBadge(null);
    let next = currentIdx + 1;
    // Step past opponent reply automatically to reach next turn for `playAs`
    if (next < activeGame.steps.length && activeGame.steps[next].color !== playAs) {
      next++;
    }
    setCurrentIdx(next);
  };

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-white sm:text-3xl">Guess the Master Move</h1>
          <p className="text-xs text-slate-400 sm:text-sm">
            Step through verified GM tournament broadcasts (exact player names &amp; moves) and get
            scored by Stockfish 19 WASM.
          </p>
        </div>
        <div className="flex items-center gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-xs">
          <Award className="h-4 w-4 text-amber-300" />
          <div>
            <div className="text-[10px] font-bold uppercase text-amber-300">Intuition Rating</div>
            <div className="text-base font-black text-white">{intuitionRating}</div>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Left: Board */}
        <div className="space-y-3 lg:col-span-7">
          {activeGame && currentStep ? (
            <>
              <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
                <div>
                  <span className="font-black text-white">{activeGame.white}</span>
                  <span className="mx-1.5 text-slate-400">vs</span>
                  <span className="font-black text-white">{activeGame.black}</span>
                  <span className="ml-2 text-[10px] text-amber-300">({activeGame.event})</span>
                </div>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => loadMasterPgn(games.find((g) => g.white === activeGame.white)?.pgn || "", "w")}
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                      playAs === "w" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                    }`}
                  >
                    Play White
                  </button>
                  <button
                    type="button"
                    onClick={() => loadMasterPgn(games.find((g) => g.white === activeGame.white)?.pgn || "", "b")}
                    className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                      playAs === "b" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                    }`}
                  >
                    Play Black
                  </button>
                </div>
              </div>

              <Chess7Board
                fen={currentStep.fenBefore}
                orientation={playAs === "b" ? "black" : "white"}
                turnColor={currentStep.color === "w" ? "white" : "black"}
                movableColor={
                  !feedback && !evaluating && currentStep.color === playAs
                    ? playAs === "w"
                      ? "white"
                      : "black"
                    : "none"
                }
                dests={dests}
                squareBadge={badge}
                onMove={(f, t, p) => void handleGuessMove(f, t, p)}
              />

              <div className="flex items-center justify-between rounded-xl border border-white/10 bg-white/[0.03] px-4 py-2.5 text-xs">
                <span>
                  Move {Math.ceil(currentStep.ply / 2)} • Guessing as{" "}
                  <strong className="text-amber-300">
                    {playAs === "w" ? activeGame.white : activeGame.black}
                  </strong>
                </span>
                <span className="font-mono font-black text-emerald-300">
                  Score: {score} / {guessesCount * 100 || 100}
                </span>
              </div>

              {feedback && (
                <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/35 bg-cyan-500/15 p-3.5 text-xs">
                  <div>
                    <div className="font-black text-white">
                      {feedback.title} (+{feedback.points} pts)
                    </div>
                    <div className="text-cyan-100">{feedback.detail}</div>
                  </div>
                  <button
                    type="button"
                    onClick={advanceToNextGmTurn}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
                  >
                    Next Move <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </>
          ) : isFinished && activeGame ? (
            <div className="rounded-3xl border border-emerald-400/40 bg-emerald-500/15 p-8 text-center">
              <Sparkles className="mx-auto h-8 w-8 text-amber-300" />
              <div className="mt-2 text-xl font-black text-white">Game Complete!</div>
              <div className="mt-1 text-sm text-emerald-200">
                Final Score: {score} / {guessesCount * 100} (
                {guessesCount ? Math.round((score / (guessesCount * 100)) * 100) : 0}% GM Alignment)
              </div>
              <button
                type="button"
                onClick={() => setCurrentIdx(Math.min(6, activeGame.steps.length - 1))}
                className="mt-4 inline-flex items-center gap-1 rounded-xl bg-amber-400 px-5 py-2 text-xs font-black text-slate-950"
              >
                <RotateCcw className="h-3.5 w-3.5" /> Replay Game
              </button>
            </div>
          ) : (
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-12 text-center text-sm text-slate-400">
              {loadingList ? "Loading official GM Broadcasts..." : "Select a GM game or import any PGN."}
            </div>
          )}
        </div>

        {/* Right: Verified GM Broadcasts + Import */}
        <div className="space-y-4 lg:col-span-5">
          <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-amber-300">
              <Upload className="h-3.5 w-3.5" /> Import Any PGN / Chess.com / Lichess Game
            </div>
            <div className="flex gap-2">
              <input
                value={importText}
                onChange={(e) => setImportText(e.target.value)}
                placeholder="Paste URL or PGN..."
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                onClick={() => void handleImportCustom()}
                className="rounded-xl bg-amber-400 px-3 py-2 text-xs font-black text-slate-950"
              >
                Load
              </button>
            </div>
          </div>

          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center gap-1.5 text-xs font-extrabold uppercase text-cyan-300">
              <Globe className="h-3.5 w-3.5" /> Official GM Broadcasts (Lichess)
            </div>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto">
              {broadcasts.map((b) => (
                <button
                  key={b.id}
                  type="button"
                  onClick={() => b.roundId && void loadBroadcastRound(b.roundId)}
                  className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    selectedRoundId === b.roundId
                      ? "bg-cyan-400 text-slate-950"
                      : "bg-white/5 text-slate-300 hover:bg-white/10"
                  }`}
                >
                  {b.name}
                </button>
              ))}
            </div>

            <div className="max-h-72 space-y-1.5 overflow-y-auto pt-2">
              {games.map((g) => (
                <button
                  key={g.id}
                  type="button"
                  onClick={() => loadMasterPgn(g.pgn)}
                  className="flex w-full items-center justify-between rounded-xl border border-white/10 bg-slate-900/60 px-3 py-2 text-left text-xs hover:border-amber-400/40"
                >
                  <div className="min-w-0">
                    <div className="truncate font-bold text-white">
                      {g.white} {g.whiteElo ? `(${g.whiteElo})` : ""} vs {g.black}{" "}
                      {g.blackElo ? `(${g.blackElo})` : ""}
                    </div>
                    <div className="truncate text-[10px] text-slate-400">
                      {g.event} • {Math.ceil(g.moveCount / 2)} moves
                    </div>
                  </div>
                  <span className="ml-2 shrink-0 font-mono font-bold text-amber-300">
                    {g.result}
                  </span>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}
