"use client";

import React, { useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import { CheckCircle2, Flame, Lightbulb, RotateCcw, X } from "lucide-react";
import { Chess7Board, type SquareBadge } from "@/components/Chess7Board";
import { useChess7Theme } from "@/components/ThemeContext";
import { playChessSound } from "@/lib/sound";

interface TacticalPuzzle {
  id: string;
  title: string;
  theme: string;
  rating: number;
  fen: string;
  solutionUci: string[]; // alternating player, opponent, player...
}

const PUZZLE_PACK: TacticalPuzzle[] = [
  {
    id: "p1",
    title: "Royal Knight Fork",
    theme: "Fork",
    rating: 1150,
    fen: "q3k3/8/8/3N4/8/8/8/4K3 w - - 0 1",
    solutionUci: ["d5c7", "e8d7", "c7a8"],
  },
  {
    id: "p2",
    title: "Back-Rank Tactical Strike",
    theme: "Back-Rank Mate",
    rating: 1250,
    fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
    solutionUci: ["d1d8"],
  },
  {
    id: "p3",
    title: "Smothered Mate Pattern",
    theme: "Smothered Mate",
    rating: 1550,
    fen: "6rk/5Npp/8/8/8/8/8/6K1 w - - 0 1",
    solutionUci: ["f7h6"],
  },
  {
    id: "p4",
    title: "Pin & Win the Queen",
    theme: "Pin",
    rating: 1300,
    fen: "4k3/4q3/8/8/8/8/4R3/4K3 w - - 0 1",
    solutionUci: ["e2e7"],
  },
  {
    id: "p5",
    title: "Greek Gift Sacrifice",
    theme: "Sacrifice",
    rating: 1650,
    fen: "r1bq1rk1/pppn1ppp/4pn2/3p4/1bPP4/2NBPN2/PP3PPP/R1BQK2R w KQ - 0 7",
    solutionUci: ["d3h7"],
  },
];

export default function PuzzlesPage() {
  const { soundPack } = useChess7Theme();
  const [puzzles, setPuzzles] = useState<TacticalPuzzle[]>(PUZZLE_PACK);
  const [idx, setIdx] = useState(0);
  const [step, setStep] = useState(0);
  const [fen, setFen] = useState(PUZZLE_PACK[0].fen);
  const [status, setStatus] = useState<"SOLVING" | "WRONG" | "SOLVED">("SOLVING");
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [squareBadge, setSquareBadge] = useState<SquareBadge | null>(null);
  const [isReplying, setIsReplying] = useState(false);
  const [showSolvedModal, setShowSolvedModal] = useState(false);
  const [solvedCountdown, setSolvedCountdown] = useState(10);
  const [streak, setStreak] = useState(0);
  const [rating, setRating] = useState(1200);
  const [showHint, setShowHint] = useState(false);
  const actionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const clearActionTimer = () => {
    if (actionTimerRef.current) {
      clearTimeout(actionTimerRef.current);
      actionTimerRef.current = null;
    }
  };

  useEffect(() => () => clearActionTimer(), []);

  useEffect(() => {
    if (!showSolvedModal) return;
    setSolvedCountdown(10);
    const interval = setInterval(() => {
      setSolvedCountdown((c) => (c <= 1 ? 0 : c - 1));
    }, 1000);
    const timer = setTimeout(() => {
      setShowSolvedModal(false);
    }, 10000);
    return () => {
      clearInterval(interval);
      clearTimeout(timer);
    };
  }, [showSolvedModal]);

  useEffect(() => {
    void fetch("https://lichess.org/api/puzzle/daily")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { game?: { pgn?: string }; puzzle?: { id: string; rating: number; solution: string[]; themes: string[]; initialPly: number } } | null) => {
        if (!data?.game?.pgn || !data?.puzzle?.solution?.length) return;
        const c = new Chess();
        c.loadPgn(data.game.pgn);
        const daily: TacticalPuzzle = {
          id: `daily-${data.puzzle.id}`,
          title: `Lichess Daily Puzzle`,
          theme: data.puzzle.themes.slice(0, 2).join(" • ") || "Tactics",
          rating: data.puzzle.rating,
          fen: c.fen(),
          solutionUci: data.puzzle.solution,
        };
        setPuzzles([daily, ...PUZZLE_PACK]);
        setFen(daily.fen);
        setIdx(0);
        setStep(0);
        setLastMove(null);
        setSquareBadge(null);
        setIsReplying(false);
        setStatus("SOLVING");
        setShowHint(false);
      })
      .catch(() => {});
  }, []);

  const cur = puzzles[idx] ?? PUZZLE_PACK[0];
  const puzzleColor = cur.fen.split(" ")[1] === "b" ? "black" : "white";
  const dests = getLegalDestsMap("standard", fen);
  const turnColor = fen.split(" ")[1] === "b" ? "black" : "white";

  const selectPuzzle = (nextIdx: number) => {
    clearActionTimer();
    const p = puzzles[nextIdx];
    setIdx(nextIdx);
    setFen(p.fen);
    setStep(0);
    setLastMove(null);
    setSquareBadge(null);
    setIsReplying(false);
    setShowSolvedModal(false);
    setStatus("SOLVING");
    setShowHint(false);
  };

  const markSolved = () => {
    setStatus("SOLVED");
    setShowSolvedModal(true);
    setStreak((s) => s + 1);
    setRating((r) => r + 15);
  };

  const handleMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (status === "SOLVED" || isReplying) return;
    const expected = cur.solutionUci[step];
    const played = `${from}${to}${promotion ?? ""}`;
    const prevFen = fen;
    const prevLastMove = lastMove;

    if (expected && (played === expected || `${from}${to}` === expected.slice(0, 4))) {
      const c = new Chess(fen);
      try {
        c.move({
          from,
          to,
          promotion: promotion ?? (expected.length > 4 ? (expected[4] as "q" | "r" | "b" | "n") : undefined),
        });
      } catch {
        return;
      }
      playChessSound("capture", soundPack);
      const afterPlayerFen = c.fen();
      setFen(afterPlayerFen);
      setLastMove([from, to]);
      setStatus("SOLVING");
      setShowHint(false);

      const nextStep = step + 1;
      setSquareBadge({
        square: to,
        symbol: nextStep >= cur.solutionUci.length ? "★" : "✓",
        label: nextStep >= cur.solutionUci.length ? "Best Move" : "Correct",
        bgClass: "bg-[#81b64c] text-white",
      });

      if (nextStep >= cur.solutionUci.length) {
        markSolved();
      } else {
        const oppUci = cur.solutionUci[nextStep];
        setIsReplying(true);
        clearActionTimer();
        actionTimerRef.current = setTimeout(() => {
          const replyGame = new Chess(afterPlayerFen);
          try {
            replyGame.move({
              from: oppUci.slice(0, 2),
              to: oppUci.slice(2, 4),
              promotion: oppUci.length > 4 ? (oppUci[4] as "q" | "r" | "b" | "n") : undefined,
            });
            playChessSound("move", soundPack);
            setFen(replyGame.fen());
            setLastMove([oppUci.slice(0, 2), oppUci.slice(2, 4)]);
            setSquareBadge(null);
            setStep(nextStep + 1);
            if (nextStep + 1 >= cur.solutionUci.length) {
              markSolved();
            }
          } finally {
            setIsReplying(false);
          }
        }, 420);
      }
    } else {
      // Allow the legal move visually first, indicate wrong on piece, then revert back
      const wrongGame = new Chess(prevFen);
      try {
        wrongGame.move({ from, to, promotion });
      } catch {
        return;
      }
      setFen(wrongGame.fen());
      setLastMove([from, to]);
      setSquareBadge({
        square: to,
        symbol: "×",
        label: "Wrong Move",
        bgClass: "bg-[#ca3431] text-white",
      });
      setStatus("WRONG");
      setStreak(0);
      setRating((r) => Math.max(800, r - 10));
      setIsReplying(true);
      clearActionTimer();
      actionTimerRef.current = setTimeout(() => {
        setFen(prevFen);
        setLastMove(prevLastMove);
        setSquareBadge(null);
        setIsReplying(false);
      }, 650);
    }
  };

  const hintMove = cur.solutionUci[step];

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Tactics &amp; Puzzle Arena</h1>
          <p className="text-xs text-slate-400">
            Lichess Daily Puzzle + Fork, Pin, Back-Rank, Smothered Mate &amp; Sacrifice Drills
          </p>
        </div>
        <div className="flex items-center gap-3 text-xs font-extrabold">
          <span className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-3 py-1.5 text-amber-300">
            <Flame className="h-3.5 w-3.5" /> Streak: {streak}
          </span>
          <span className="rounded-xl bg-white/10 px-3 py-1.5 text-white">
            Puzzle Rating: {rating}
          </span>
        </div>
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="lg:col-span-6">
          <Chess7Board
            key={cur.id}
            fen={fen}
            orientation={puzzleColor}
            turnColor={turnColor}
            movableColor={status === "SOLVED" || isReplying ? "none" : puzzleColor}
            dests={dests}
            lastMove={lastMove}
            squareBadge={squareBadge}
            arrows={
              showHint && hintMove
                ? [{ orig: hintMove.slice(0, 2), dest: hintMove.slice(2, 4), brush: "blue" }]
                : []
            }
            onMove={handleMove}
          />
        </div>

        <div className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.03] p-5 lg:col-span-6">
          <div className="flex items-center justify-between">
            <div>
              <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-cyan-300">
                {cur.theme} • {cur.rating}
              </span>
              <h2 className="mt-1 text-xl font-black text-white">{cur.title}</h2>
              <p className="text-xs text-slate-400">
                Find the best move for <strong className="text-white">{puzzleColor.toUpperCase()}</strong>
              </p>
            </div>
            <button
              type="button"
              onClick={() => selectPuzzle(idx)}
              className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
            >
              <RotateCcw className="h-4 w-4" />
            </button>
          </div>

          {status === "SOLVED" && (
            <div className="flex items-center justify-between rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-3 text-xs font-bold text-emerald-200">
              <span className="inline-flex items-center gap-1.5">
                <CheckCircle2 className="h-4 w-4" /> Puzzle Solved! (+15 Rating)
              </span>
              <button
                type="button"
                onClick={() => selectPuzzle((idx + 1) % puzzles.length)}
                className="rounded-xl bg-emerald-400 px-3 py-1.5 font-black text-slate-950"
              >
                Next Puzzle →
              </button>
            </div>
          )}

          {status === "WRONG" && (
            <div className="rounded-2xl border border-red-400/40 bg-red-500/15 p-3 text-xs font-bold text-red-200">
              {isReplying ? "Wrong move — reverting..." : "Not the best move — try again or use a Hint!"}
            </div>
          )}

          <div className="flex gap-2">
            <button
              type="button"
              onClick={() => setShowHint(true)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-white/20"
            >
              <Lightbulb className="h-3.5 w-3.5" /> Show Hint
            </button>
            <button
              type="button"
              onClick={() => selectPuzzle((idx + 1) % puzzles.length)}
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
            >
              Next Puzzle →
            </button>
          </div>

          <div className="space-y-1.5 border-t border-white/10 pt-3">
            <div className="text-[11px] font-bold uppercase text-slate-400">Tactical Drills</div>
            <div className="grid gap-1.5 sm:grid-cols-2">
              {puzzles.map((p, i) => (
                <button
                  key={p.id}
                  type="button"
                  onClick={() => selectPuzzle(i)}
                  className={`rounded-xl border px-3 py-2 text-left text-xs ${
                    i === idx
                      ? "border-amber-400 bg-amber-400/15 text-white"
                      : "border-white/10 bg-white/5 text-slate-300"
                  }`}
                >
                  <div className="font-bold">{p.title}</div>
                  <div className="text-[10px] text-slate-400">{p.theme}</div>
                </button>
              ))}
            </div>
          </div>
        </div>
      </div>

      {showSolvedModal && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/55 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-sm rounded-3xl bg-slate-900 p-6 text-center shadow-2xl">
            <button
              type="button"
              aria-label="Close solved popup"
              onClick={() => setShowSolvedModal(false)}
              className="absolute right-4 top-4 rounded-xl bg-white/10 p-1.5 text-slate-300 transition hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-emerald-500/20 text-emerald-300">
              <CheckCircle2 className="h-7 w-7" />
            </div>
            <h3 className="text-xl font-black text-white">Puzzle Solved!</h3>
            <p className="mt-1 text-xs text-slate-300">
              +15 Rating • Current Streak: <strong className="text-amber-300">{streak}</strong>
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => selectPuzzle((idx + 1) % puzzles.length)}
                className="rounded-xl bg-emerald-400 px-5 py-2.5 text-xs font-black text-slate-950 transition hover:bg-emerald-300"
              >
                Next Puzzle →
              </button>
            </div>
            <p className="mt-3 text-[11px] text-slate-400">
              Auto-closing in {solvedCountdown}s
            </p>
          </div>
        </div>
      )}
    </div>
  );
}
