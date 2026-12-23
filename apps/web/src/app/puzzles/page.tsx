"use client";

import React, { useCallback, useEffect, useRef, useState } from "react";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import {
  Award,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  Clock,
  Flame,
  Lightbulb,
  RotateCcw,
  ShieldAlert,
  Sparkles,
  Trophy,
  X,
  Zap,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Chess7Board, type SquareBadge } from "@/components/Chess7Board";
import { PersonalPuzzlesPanel } from "@/components/PersonalPuzzlesPanel";
import { useChess7Theme } from "@/components/ThemeContext";
import { apiFetch } from "@/lib/api";
import { playChessSound } from "@/lib/sound";

type PuzzleDifficulty = "BEGINNER" | "INTERMEDIATE" | "ADVANCED" | "MASTER";
type PuzzleRushMode = "RUSH_3M" | "RUSH_5M" | "SURVIVAL" | "SPEEDRUN";
type ArenaTab = "LIBRARY" | PuzzleRushMode | "LEADERBOARD" | "PERSONAL";

interface TacticalPuzzle {
  id: string;
  title: string;
  theme?: string;
  primaryTheme?: string;
  themes?: string[];
  difficulty?: PuzzleDifficulty;
  rating: number;
  fen: string;
  solutionUci: string[];
}

interface PuzzleStats {
  rating: number;
  currentStreak: number;
  bestStreak: number;
  totalSolved: number;
  bestRush3m: number;
  bestRush5m: number;
  bestSurvival: number;
  bestSpeedrun: number;
}

interface LeaderboardEntry {
  id: string;
  playerName: string;
  mode: PuzzleRushMode;
  score: number;
  bestStreak: number;
  strikes: number;
  durationMs: number;
  highestPuzzleRating: number;
}

const FALLBACK_PUZZLES: TacticalPuzzle[] = [
  {
    id: "c7-fk-01",
    title: "Royal Knight Fork",
    primaryTheme: "fork",
    difficulty: "BEGINNER",
    rating: 950,
    fen: "q3k3/8/8/3N4/8/8/8/4K3 w - - 0 1",
    solutionUci: ["d5c7", "e8d7", "c7a8"],
  },
  {
    id: "c7-m1-01",
    title: "Back-Rank Rook Strike",
    primaryTheme: "mateIn1",
    difficulty: "BEGINNER",
    rating: 720,
    fen: "6k1/5ppp/8/8/8/8/5PPP/3R2K1 w - - 0 1",
    solutionUci: ["d1d8"],
  },
  {
    id: "c7-m1-02",
    title: "Smothered Knight Finish",
    primaryTheme: "smotheredMate",
    difficulty: "BEGINNER",
    rating: 980,
    fen: "6rk/5Npp/8/8/8/8/8/6K1 w - - 0 1",
    solutionUci: ["f7h6"],
  },
];

const THEME_OPTIONS = [
  { id: "", label: "All Themes" },
  { id: "mateIn1", label: "Mate in 1" },
  { id: "mateIn2", label: "Mate in 2" },
  { id: "mateIn3", label: "Mate in 3" },
  { id: "fork", label: "Fork" },
  { id: "pin", label: "Pin" },
  { id: "skewer", label: "Skewer" },
  { id: "discoveredAttack", label: "Discovered Attack" },
  { id: "deflection", label: "Deflection" },
  { id: "sacrifice", label: "Sacrifice" },
  { id: "endgame", label: "Endgame" },
  { id: "backRankMate", label: "Back-Rank Mate" },
  { id: "smotheredMate", label: "Smothered Mate" },
  { id: "defensiveMove", label: "Defensive / Save the Draw" },
  { id: "stalemate", label: "Stalemate Trap" },
];

const DIFFICULTY_OPTIONS: Array<{ id: "" | PuzzleDifficulty; label: string }> = [
  { id: "", label: "All Levels" },
  { id: "BEGINNER", label: "Beginner (<1050)" },
  { id: "INTERMEDIATE", label: "Intermediate (1050–1499)" },
  { id: "ADVANCED", label: "Advanced (1500–1899)" },
  { id: "MASTER", label: "Master (1900+)" },
];

function formatClock(ms: number): string {
  const totalSec = Math.max(0, Math.ceil(ms / 1000));
  const m = Math.floor(totalSec / 60);
  const s = totalSec % 60;
  return `${m}:${String(s).padStart(2, "0")}`;
}

export default function PuzzlesPage() {
  const { user } = useAuth();
  const { soundPack } = useChess7Theme();

  const [tab, setTab] = useState<ArenaTab>("LIBRARY");

  // Library pagination & filters
  const [themeFilter, setThemeFilter] = useState("");
  const [difficultyFilter, setDifficultyFilter] = useState<"" | PuzzleDifficulty>("");
  const [page, setPage] = useState(1);
  const [totalPages, setTotalPages] = useState(1);
  const [totalCount, setTotalCount] = useState(0);
  const [puzzles, setPuzzles] = useState<TacticalPuzzle[]>(FALLBACK_PUZZLES);
  const [dailyPuzzle, setDailyPuzzle] = useState<TacticalPuzzle | null>(null);

  // Active board state
  const [idx, setIdx] = useState(0);
  const [step, setStep] = useState(0);
  const [fen, setFen] = useState(FALLBACK_PUZZLES[0].fen);
  const [status, setStatus] = useState<"SOLVING" | "WRONG" | "SOLVED">("SOLVING");
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [squareBadge, setSquareBadge] = useState<SquareBadge | null>(null);
  const [isReplying, setIsReplying] = useState(false);
  const [showHint, setShowHint] = useState(false);
  const [showSolvedModal, setShowSolvedModal] = useState(false);
  const [solvedCountdown, setSolvedCountdown] = useState(10);
  const [puzzleStartTs, setPuzzleStartTs] = useState<number>(() => Date.now());
  const [puzzleAttemptsCount, setPuzzleAttemptsCount] = useState(0);

  // User Stats & Personal Records
  const [stats, setStats] = useState<PuzzleStats>({
    rating: 1200,
    currentStreak: 0,
    bestStreak: 0,
    totalSolved: 0,
    bestRush3m: 0,
    bestRush5m: 0,
    bestSurvival: 0,
    bestSpeedrun: 0,
  });

  // Rush / Survival / Speedrun session state
  const [rushActive, setRushActive] = useState(false);
  const [rushScore, setRushScore] = useState(0);
  const [rushStreak, setRushStreak] = useState(0);
  const [rushBestStreak, setRushBestStreak] = useState(0);
  const [rushStrikes, setRushStrikes] = useState(0);
  const [rushElapsedMs, setRushElapsedMs] = useState(0);
  const [rushHighestRating, setRushHighestRating] = useState(1200);
  const [rushSummary, setRushSummary] = useState<{
    mode: PuzzleRushMode;
    score: number;
    bestStreak: number;
    durationMs: number;
    reason: string;
    isNewBest?: boolean;
  } | null>(null);

  // Leaderboard state
  const [lbMode, setLbMode] = useState<PuzzleRushMode>("RUSH_3M");
  const [lbEntries, setLbEntries] = useState<LeaderboardEntry[]>([]);

  const actionTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const clearActionTimer = () => {
    if (actionTimerRef.current) {
      clearTimeout(actionTimerRef.current);
      actionTimerRef.current = null;
    }
  };
  useEffect(() => () => clearActionTimer(), []);

  // Load user stats
  useEffect(() => {
    if (!user) return;
    void apiFetch<PuzzleStats>("/api/puzzles/stats")
      .then((s) => setStats(s))
      .catch(() => {});
  }, [user]);

  // Fetch Lichess Daily Puzzle once
  useEffect(() => {
    void fetch("https://lichess.org/api/puzzle/daily")
      .then((r) => (r.ok ? r.json() : null))
      .then((data: { game?: { pgn?: string }; puzzle?: { id: string; rating: number; solution: string[]; themes: string[] } } | null) => {
        if (!data?.game?.pgn || !data?.puzzle?.solution?.length) return;
        const c = new Chess();
        c.loadPgn(data.game.pgn);
        setDailyPuzzle({
          id: `daily-${data.puzzle.id}`,
          title: "Lichess Daily Puzzle",
          primaryTheme: data.puzzle.themes[0] ?? "tactics",
          themes: data.puzzle.themes,
          rating: data.puzzle.rating,
          fen: c.fen(),
          solutionUci: data.puzzle.solution,
        });
      })
      .catch(() => {});
  }, []);

  // Fetch paginated Library puzzles whenever filters/page change in LIBRARY mode
  useEffect(() => {
    if (tab !== "LIBRARY") return;
    const qs = new URLSearchParams({
      page: String(page),
      limit: "12",
      ...(themeFilter ? { theme: themeFilter } : {}),
      ...(difficultyFilter ? { difficulty: difficultyFilter } : {}),
    });
    void apiFetch<{
      puzzles: TacticalPuzzle[];
      total: number;
      totalPages: number;
    }>(`/api/puzzles?${qs.toString()}`)
      .then((res) => {
        if (res.puzzles.length > 0) {
          setPuzzles(res.puzzles);
          setTotalCount(res.total);
          setTotalPages(res.totalPages);
          setIdx(0);
          setStep(0);
          setFen(res.puzzles[0].fen);
          setLastMove(null);
          setSquareBadge(null);
          setStatus("SOLVING");
          setShowHint(false);
          setShowSolvedModal(false);
          setPuzzleStartTs(Date.now());
          setPuzzleAttemptsCount(0);
        } else {
          setPuzzles([]);
          setTotalCount(0);
          setTotalPages(1);
        }
      })
      .catch(() => {});
  }, [tab, page, themeFilter, difficultyFilter]);

  // Fetch leaderboard
  const loadLeaderboard = useCallback((modeToLoad: PuzzleRushMode) => {
    void apiFetch<{ entries: LeaderboardEntry[] }>(`/api/puzzles/leaderboard?mode=${modeToLoad}`)
      .then((res) => setLbEntries(res.entries))
      .catch(() => setLbEntries([]));
  }, []);

  useEffect(() => {
    if (tab === "LEADERBOARD") {
      loadLeaderboard(lbMode);
    }
  }, [tab, lbMode, loadLeaderboard]);

  // 10s auto-close for Solved modal in Library mode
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

  const finishRushSession = useCallback(
    (mode: PuzzleRushMode, finalScore: number, finalBestStreak: number, finalStrikes: number, finalElapsed: number, highestRating: number, reason: string) => {
      setRushActive(false);
      clearActionTimer();
      void apiFetch<{ isNewBest?: boolean }>("/api/puzzles/rush/finish", {
        method: "POST",
        body: JSON.stringify({
          mode,
          score: finalScore,
          bestStreak: finalBestStreak,
          strikes: finalStrikes,
          durationMs: finalElapsed,
          highestPuzzleRating: highestRating,
          playerName: user?.username || "Guest",
        }),
      })
        .then((res) => {
          setRushSummary({
            mode,
            score: finalScore,
            bestStreak: finalBestStreak,
            durationMs: finalElapsed,
            reason,
            isNewBest: res.isNewBest,
          });
          setStats((prev) => ({
            ...prev,
            bestRush3m: mode === "RUSH_3M" ? Math.max(prev.bestRush3m, finalScore) : prev.bestRush3m,
            bestRush5m: mode === "RUSH_5M" ? Math.max(prev.bestRush5m, finalScore) : prev.bestRush5m,
            bestSurvival: mode === "SURVIVAL" ? Math.max(prev.bestSurvival, finalScore) : prev.bestSurvival,
            bestSpeedrun: mode === "SPEEDRUN" ? Math.max(prev.bestSpeedrun, finalScore) : prev.bestSpeedrun,
          }));
        })
        .catch(() => {
          setRushSummary({
            mode,
            score: finalScore,
            bestStreak: finalBestStreak,
            durationMs: finalElapsed,
            reason,
          });
        });
    },
    [user?.username]
  );

  // Rush / Survival / Speedrun Clock Tick
  useEffect(() => {
    if (!rushActive || tab === "LIBRARY" || tab === "LEADERBOARD" || tab === "PERSONAL") return;
    const mode = tab;
    const limitMs =
      mode === "RUSH_3M" ? 180_000 : mode === "RUSH_5M" ? 300_000 : null;
    const startedAt = Date.now() - rushElapsedMs;

    const timer = setInterval(() => {
      const elapsed = Date.now() - startedAt;
      setRushElapsedMs(elapsed);
      if (limitMs !== null && elapsed >= limitMs) {
        clearInterval(timer);
        finishRushSession(
          mode,
          rushScore,
          rushBestStreak,
          rushStrikes,
          limitMs,
          rushHighestRating,
          "Time Expired!"
        );
      }
    }, 250);

    return () => clearInterval(timer);
  }, [rushActive, tab, rushScore, rushBestStreak, rushStrikes, rushHighestRating, finishRushSession]);

  const startRushMode = async (mode: PuzzleRushMode) => {
    clearActionTimer();
    setTab(mode);
    setRushSummary(null);
    setRushScore(0);
    setRushStreak(0);
    setRushBestStreak(0);
    setRushStrikes(0);
    setRushElapsedMs(0);
    setRushHighestRating(1200);
    setIsReplying(false);

    const qs = new URLSearchParams({
      limit: "50",
      ...(themeFilter ? { theme: themeFilter } : {}),
    });
    try {
      const res = await apiFetch<{ puzzles: TacticalPuzzle[] }>(`/api/puzzles/rush-deck?${qs.toString()}`);
      const deck = res.puzzles.length > 0 ? res.puzzles : FALLBACK_PUZZLES;
      setPuzzles(deck);
      setIdx(0);
      setStep(0);
      setFen(deck[0].fen);
      setLastMove(null);
      setSquareBadge(null);
      setStatus("SOLVING");
      setShowHint(false);
      setShowSolvedModal(false);
      setRushActive(true);
    } catch {
      setPuzzles(FALLBACK_PUZZLES);
      selectPuzzle(0, FALLBACK_PUZZLES);
      setRushActive(true);
    }
  };

  const cur = puzzles[idx] ?? FALLBACK_PUZZLES[0];
  const puzzleColor = cur.fen.split(" ")[1] === "b" ? "black" : "white";
  const dests = getLegalDestsMap("standard", fen);
  const turnColor = fen.split(" ")[1] === "b" ? "black" : "white";

  const selectPuzzle = (nextIdx: number, customList?: TacticalPuzzle[]) => {
    clearActionTimer();
    const list = customList ?? puzzles;
    const p = list[nextIdx] ?? list[0];
    if (!p) return;
    setIdx(nextIdx);
    setFen(p.fen);
    setStep(0);
    setLastMove(null);
    setSquareBadge(null);
    setIsReplying(false);
    setShowSolvedModal(false);
    setStatus("SOLVING");
    setShowHint(false);
    setPuzzleStartTs(Date.now());
    setPuzzleAttemptsCount(0);
  };

  const recordLibraryAttempt = (solved: boolean) => {
    if (tab !== "LIBRARY" || cur.id.startsWith("daily-")) return;
    void apiFetch<{
      ratingAfter: number;
      currentStreak: number;
      bestStreak: number;
      totalSolved: number;
    }>(`/api/puzzles/${encodeURIComponent(cur.id)}/attempt`, {
      method: "POST",
      body: JSON.stringify({
        solved,
        attempts: puzzleAttemptsCount + 1,
        timeMs: Date.now() - puzzleStartTs,
      }),
    })
      .then((res) => {
        setStats((prev) => ({
          ...prev,
          rating: res.ratingAfter,
          currentStreak: res.currentStreak,
          bestStreak: Math.max(prev.bestStreak, res.bestStreak),
          totalSolved: solved ? prev.totalSolved + 1 : prev.totalSolved,
        }));
      })
      .catch(() => {});
  };

  const handlePuzzleSolved = () => {
    setStatus("SOLVED");
    if (tab === "LIBRARY") {
      setShowSolvedModal(true);
      recordLibraryAttempt(true);
      return;
    }
    if (rushActive && tab !== "LEADERBOARD" && tab !== "PERSONAL") {
      const nextScore = rushScore + 1;
      const nextStreak = rushStreak + 1;
      const nextBest = Math.max(rushBestStreak, nextStreak);
      const nextHighest = Math.max(rushHighestRating, cur.rating);
      setRushScore(nextScore);
      setRushStreak(nextStreak);
      setRushBestStreak(nextBest);
      setRushHighestRating(nextHighest);

      clearActionTimer();
      actionTimerRef.current = setTimeout(() => {
        const nextIdx = idx + 1;
        if (nextIdx >= puzzles.length) {
          finishRushSession(
            tab,
            nextScore,
            nextBest,
            rushStrikes,
            rushElapsedMs,
            nextHighest,
            "Deck Cleared!"
          );
        } else {
          selectPuzzle(nextIdx);
        }
      }, 320);
    }
  };

  const handleMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (status === "SOLVED" || isReplying) return;
    const expected = cur.solutionUci[step];
    const played = `${from}${to}${promotion ?? ""}`;
    const prevFen = fen;
    const prevLastMove = lastMove;

    // Several moves can give mate at the end of a puzzle. Any of them is right.
    let alsoMates = false;
    if (expected && step === cur.solutionUci.length - 1 && played !== expected) {
      try {
        const alt = new Chess(fen);
        alt.move({ from, to, promotion });
        alsoMates = alt.isCheckmate();
      } catch {
        // not legal: handled below
      }
    }

    if (expected && (played === expected || alsoMates || (!promotion && `${from}${to}` === expected.slice(0, 4)))) {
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
        handlePuzzleSolved();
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
              handlePuzzleSolved();
            }
          } finally {
            setIsReplying(false);
          }
        }, 400);
      }
    } else {
      // Allow legal move visually, show red × badge, then revert
      const wrongGame = new Chess(prevFen);
      try {
        wrongGame.move({ from, to, promotion });
      } catch {
        return;
      }
      setPuzzleAttemptsCount((n) => n + 1);
      setFen(wrongGame.fen());
      setLastMove([from, to]);
      setSquareBadge({
        square: to,
        symbol: "×",
        label: "Wrong Move",
        bgClass: "bg-[#ca3431] text-white",
      });
      setStatus("WRONG");
      setIsReplying(true);

      if (tab === "LIBRARY") {
        recordLibraryAttempt(false);
        clearActionTimer();
        actionTimerRef.current = setTimeout(() => {
          setFen(prevFen);
          setLastMove(prevLastMove);
          setSquareBadge(null);
          setIsReplying(false);
        }, 650);
      } else if (rushActive && tab !== "LEADERBOARD") {
        const nextStrikes = rushStrikes + 1;
        setRushStrikes(nextStrikes);
        setRushStreak(0);
        const maxStrikes = tab === "SPEEDRUN" ? Infinity : 3;
        clearActionTimer();
        actionTimerRef.current = setTimeout(() => {
          setSquareBadge(null);
          setIsReplying(false);
          if (nextStrikes >= maxStrikes && tab !== "PERSONAL") {
            finishRushSession(
              tab,
              rushScore,
              rushBestStreak,
              nextStrikes,
              rushElapsedMs,
              rushHighestRating,
              "3 Strikes!"
            );
          } else {
            // Advance to next puzzle in Rush/Speedrun on strike
            const nextIdx = idx + 1;
            if (nextIdx >= puzzles.length && tab !== "PERSONAL") {
              finishRushSession(
                tab,
                rushScore,
                rushBestStreak,
                nextStrikes,
                rushElapsedMs,
                rushHighestRating,
                "Deck Cleared!"
              );
            } else {
              selectPuzzle(nextIdx);
            }
          }
        }, 550);
      }
    }
  };

  const hintMove = cur.solutionUci[step];
  const rushRemainingMs =
    tab === "RUSH_3M"
      ? Math.max(0, 180_000 - rushElapsedMs)
      : tab === "RUSH_5M"
        ? Math.max(0, 300_000 - rushElapsedMs)
        : rushElapsedMs;

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      {/* Header & Personal Stats */}
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white">Chess7 Puzzle Arena</h1>
          <p className="text-xs text-slate-400">
            Categorized CC0 Tactical Library • 3-Min &amp; 5-Min Rush • 3-Strike Survival • Speedrun
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2 text-xs font-extrabold">
          <span className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-3 py-1.5 text-amber-300">
            <Flame className="h-3.5 w-3.5" /> Streak: {stats.currentStreak} (Best: {stats.bestStreak})
          </span>
          <span className="rounded-xl bg-white/10 px-3 py-1.5 text-white">
            Puzzle Rating: {stats.rating}
          </span>
          <span className="rounded-xl bg-emerald-500/15 px-3 py-1.5 text-emerald-300">
            Solved: {stats.totalSolved}
          </span>
        </div>
      </div>

      {/* Mode Switcher */}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => {
            clearActionTimer();
            setIsReplying(false);
            setRushActive(false);
            setRushSummary(null);
            setTab("LIBRARY");
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            tab === "LIBRARY" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" /> Library ({totalCount || puzzles.length})
        </button>
        <button
          type="button"
          onClick={() => void startRushMode("RUSH_3M")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            tab === "RUSH_3M" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <Clock className="h-3.5 w-3.5" /> 3-Min Rush {stats.bestRush3m > 0 ? `(PB: ${stats.bestRush3m})` : ""}
        </button>
        <button
          type="button"
          onClick={() => void startRushMode("RUSH_5M")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            tab === "RUSH_5M" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <Clock className="h-3.5 w-3.5" /> 5-Min Rush {stats.bestRush5m > 0 ? `(PB: ${stats.bestRush5m})` : ""}
        </button>
        <button
          type="button"
          onClick={() => void startRushMode("SURVIVAL")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            tab === "SURVIVAL" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <ShieldAlert className="h-3.5 w-3.5" /> Survival (3 Strikes) {stats.bestSurvival > 0 ? `(PB: ${stats.bestSurvival})` : ""}
        </button>
        <button
          type="button"
          onClick={() => void startRushMode("SPEEDRUN")}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            tab === "SPEEDRUN" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <Zap className="h-3.5 w-3.5" /> Speedrun {stats.bestSpeedrun > 0 ? `(PB: ${stats.bestSpeedrun})` : ""}
        </button>
        <button
          type="button"
          onClick={() => {
            setRushActive(false);
            setTab("LEADERBOARD");
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            tab === "LEADERBOARD" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <Trophy className="h-3.5 w-3.5" /> Leaderboards
        </button>
        <button
          type="button"
          onClick={() => {
            setRushActive(false);
            setTab("PERSONAL");
          }}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            tab === "PERSONAL" ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-cyan-300 hover:bg-white/20"
          }`}
        >
          <Sparkles className="h-3.5 w-3.5" /> My Mistakes
        </button>
      </div>

      {tab === "PERSONAL" ? (
        <PersonalPuzzlesPanel />
      ) : tab === "LEADERBOARD" ? (
        <div className="space-y-4 rounded-3xl bg-slate-900/70 p-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <h2 className="flex items-center gap-2 text-lg font-black text-white">
              <Trophy className="h-5 w-5 text-amber-400" /> Puzzle Rush Leaderboards
            </h2>
            <div className="flex flex-wrap gap-1.5 text-xs font-bold">
              {(["RUSH_3M", "RUSH_5M", "SURVIVAL", "SPEEDRUN"] as const).map((m) => (
                <button
                  key={m}
                  type="button"
                  onClick={() => setLbMode(m)}
                  className={`rounded-lg px-3 py-1.5 ${
                    lbMode === m ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                  }`}
                >
                  {m === "RUSH_3M"
                    ? "3-Min Rush"
                    : m === "RUSH_5M"
                      ? "5-Min Rush"
                      : m === "SURVIVAL"
                        ? "Survival"
                        : "Speedrun"}
                </button>
              ))}
            </div>
          </div>

          {lbEntries.length === 0 ? (
            <p className="py-8 text-center text-xs text-slate-400">
              No runs recorded yet for this mode. Start a run to claim #1!
            </p>
          ) : (
            <div className="overflow-x-auto">
              <table className="w-full text-left text-xs">
                <thead className="text-[11px] uppercase text-slate-400">
                  <tr>
                    <th className="py-2 pr-3">#</th>
                    <th className="py-2 pr-3">Player</th>
                    <th className="py-2 pr-3">Score</th>
                    <th className="py-2 pr-3">Best Streak</th>
                    <th className="py-2 pr-3">Top Puzzle</th>
                    <th className="py-2">Time</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-white/5">
                  {lbEntries.map((e, i) => (
                    <tr key={e.id} className="text-slate-200">
                      <td className="py-2.5 pr-3 font-black text-amber-300">#{i + 1}</td>
                      <td className="py-2.5 pr-3 font-bold text-white">{e.playerName}</td>
                      <td className="py-2.5 pr-3 font-black text-emerald-300">{e.score}</td>
                      <td className="py-2.5 pr-3">{e.bestStreak}</td>
                      <td className="py-2.5 pr-3">{e.highestPuzzleRating}</td>
                      <td className="py-2.5 font-mono">{formatClock(e.durationMs)}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="min-w-0 lg:col-span-6">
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

          <div className="min-w-0 space-y-4 rounded-3xl bg-slate-900/70 p-5 lg:col-span-6">
            {/* Rush HUD */}
            {tab !== "LIBRARY" && (
              <div className="grid grid-cols-3 gap-2 rounded-2xl bg-white/5 p-3 text-center text-xs">
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {tab === "SURVIVAL" || tab === "SPEEDRUN" ? "Elapsed" : "Time Left"}
                  </div>
                  <div className="font-mono text-lg font-black text-amber-300">
                    {formatClock(rushRemainingMs)}
                  </div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">Score</div>
                  <div className="text-lg font-black text-emerald-300">{rushScore}</div>
                </div>
                <div>
                  <div className="text-[10px] font-bold uppercase text-slate-400">
                    {tab === "SPEEDRUN" ? "Mistakes" : "Strikes"}
                  </div>
                  <div className="text-lg font-black text-rose-300">
                    {tab === "SPEEDRUN" ? rushStrikes : `${rushStrikes} / 3`}
                  </div>
                </div>
              </div>
            )}

            <div className="flex items-center justify-between gap-2">
              <div className="min-w-0">
                <span className="rounded-full bg-cyan-500/20 px-2.5 py-0.5 text-[10px] font-extrabold uppercase text-cyan-300">
                  {cur.primaryTheme || cur.theme || "Tactics"} • {cur.rating}
                </span>
                <h2 className="mt-1 break-words text-xl font-black text-white">{cur.title}</h2>
                <p className="text-xs text-slate-400">
                  Find the best move for <strong className="text-white">{puzzleColor.toUpperCase()}</strong>
                </p>
              </div>
              <button
                type="button"
                onClick={() => selectPuzzle(idx)}
                title="Retry current puzzle"
                className="rounded-xl bg-white/10 p-2 text-white hover:bg-white/20"
              >
                <RotateCcw className="h-4 w-4" />
              </button>
            </div>

            {status === "SOLVED" && tab === "LIBRARY" && (
              <div className="flex items-center justify-between rounded-2xl bg-emerald-500/15 p-3 text-xs font-bold text-emerald-200">
                <span className="inline-flex items-center gap-1.5">
                  <CheckCircle2 className="h-4 w-4" /> Puzzle Solved!
                </span>
                <button
                  type="button"
                  onClick={() => selectPuzzle((idx + 1) % Math.max(1, puzzles.length))}
                  className="rounded-xl bg-emerald-400 px-3 py-1.5 font-black text-slate-950"
                >
                  Next Puzzle →
                </button>
              </div>
            )}

            {status === "WRONG" && (
              <div className="rounded-2xl bg-red-500/15 p-3 text-xs font-bold text-red-200">
                {isReplying ? "Wrong move — reverting..." : "Not the best move — try again or use a Hint!"}
              </div>
            )}

            <div className="flex flex-wrap gap-2">
              {tab === "LIBRARY" && (
                <>
                  <button
                    type="button"
                    onClick={() => setShowHint(true)}
                    className="inline-flex items-center gap-1.5 rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-amber-300 hover:bg-white/20"
                  >
                    <Lightbulb className="h-3.5 w-3.5" /> Show Hint
                  </button>
                  <button
                    type="button"
                    onClick={() => selectPuzzle((idx + 1) % Math.max(1, puzzles.length))}
                    className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
                  >
                    Next Puzzle →
                  </button>
                  {dailyPuzzle && (
                    <button
                      type="button"
                      onClick={() => {
                        setPuzzles((prev) => [dailyPuzzle, ...prev.filter((x) => x.id !== dailyPuzzle.id)]);
                        selectPuzzle(0, [dailyPuzzle, ...puzzles.filter((x) => x.id !== dailyPuzzle.id)]);
                      }}
                      className="rounded-xl bg-cyan-500/20 px-3 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/30"
                    >
                      Lichess Daily
                    </button>
                  )}
                </>
              )}
              {tab !== "LIBRARY" && rushActive && (
                <button
                  type="button"
                  onClick={() =>
                    finishRushSession(
                      tab,
                      rushScore,
                      rushBestStreak,
                      rushStrikes,
                      rushElapsedMs,
                      rushHighestRating,
                      "Ended Early"
                    )
                  }
                  className="rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200 hover:bg-rose-500/30"
                >
                  End Run
                </button>
              )}
            </div>

            {/* Filters & Paginated Library */}
            {tab === "LIBRARY" && (
              <div className="space-y-3 border-t border-white/10 pt-3">
                <div className="flex flex-wrap gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      setThemeFilter(themeFilter === "defensiveMove" ? "" : "defensiveMove");
                      setPage(1);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                      themeFilter === "defensiveMove"
                        ? "bg-emerald-400 text-slate-950"
                        : "bg-emerald-500/15 text-emerald-300 hover:bg-emerald-500/25"
                    }`}
                  >
                    🛡️ Save the Draw (Only-Move)
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setThemeFilter(themeFilter === "stalemate" ? "" : "stalemate");
                      setPage(1);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-black transition ${
                      themeFilter === "stalemate"
                        ? "bg-cyan-400 text-slate-950"
                        : "bg-cyan-500/15 text-cyan-300 hover:bg-cyan-500/25"
                    }`}
                  >
                    ⚖️ Stalemate Trap
                  </button>
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <select
                    value={themeFilter}
                    onChange={(e) => {
                      setThemeFilter(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-xl bg-slate-950 px-3 py-2 text-xs font-bold text-white outline-none"
                  >
                    {THEME_OPTIONS.map((t) => (
                      <option key={t.id} value={t.id}>
                        {t.label}
                      </option>
                    ))}
                  </select>
                  <select
                    value={difficultyFilter}
                    onChange={(e) => {
                      setDifficultyFilter(e.target.value as "" | PuzzleDifficulty);
                      setPage(1);
                    }}
                    className="rounded-xl bg-slate-950 px-3 py-2 text-xs font-bold text-white outline-none"
                  >
                    {DIFFICULTY_OPTIONS.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.label}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="grid max-h-60 gap-1.5 overflow-y-auto pr-1 sm:grid-cols-2">
                  {puzzles.map((p, i) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => selectPuzzle(i)}
                      className={`rounded-xl px-3 py-2 text-left text-xs transition ${
                        i === idx
                          ? "bg-amber-400/20 text-white ring-2 ring-amber-400/60"
                          : "bg-white/5 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      <div className="truncate font-bold">{p.title}</div>
                      <div className="text-[10px] text-slate-400">
                        {p.primaryTheme || p.theme} • {p.rating}
                      </div>
                    </button>
                  ))}
                </div>

                <div className="flex items-center justify-between text-xs text-slate-400">
                  <span>
                    Page {page} of {totalPages} ({totalCount} puzzles)
                  </span>
                  <div className="flex gap-1.5">
                    <button
                      type="button"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                      className="rounded-lg bg-white/10 p-1.5 text-white disabled:opacity-40"
                    >
                      <ChevronLeft className="h-4 w-4" />
                    </button>
                    <button
                      type="button"
                      disabled={page >= totalPages}
                      onClick={() => setPage((p) => Math.min(totalPages, p + 1))}
                      className="rounded-lg bg-white/10 p-1.5 text-white disabled:opacity-40"
                    >
                      <ChevronRight className="h-4 w-4" />
                    </button>
                  </div>
                </div>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Solved Popup Modal (10s auto-close + X button) */}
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
              Rating: <strong className="text-white">{stats.rating}</strong> • Streak:{" "}
              <strong className="text-amber-300">{stats.currentStreak}</strong>
            </p>
            <div className="mt-5 flex items-center justify-center gap-2">
              <button
                type="button"
                onClick={() => selectPuzzle((idx + 1) % Math.max(1, puzzles.length))}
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

      {/* Rush / Survival / Speedrun Summary Modal */}
      {rushSummary && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-sm rounded-3xl bg-slate-900 p-6 text-center shadow-2xl">
            <button
              type="button"
              aria-label="Close run summary"
              onClick={() => setRushSummary(null)}
              className="absolute right-4 top-4 rounded-xl bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Award className="h-7 w-7" />
            </div>
            <h3 className="text-xl font-black text-white">{rushSummary.reason}</h3>
            {rushSummary.isNewBest && (
              <div className="mt-1 inline-block rounded-full bg-emerald-500/20 px-3 py-0.5 text-[11px] font-black text-emerald-300">
                New Personal Best!
              </div>
            )}
            <div className="mt-4 grid grid-cols-3 gap-2 rounded-2xl bg-white/5 p-3 text-xs">
              <div>
                <div className="text-[10px] text-slate-400">Score</div>
                <div className="text-lg font-black text-emerald-300">{rushSummary.score}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Best Streak</div>
                <div className="text-lg font-black text-amber-300">{rushSummary.bestStreak}</div>
              </div>
              <div>
                <div className="text-[10px] text-slate-400">Time</div>
                <div className="font-mono text-lg font-black text-white">
                  {formatClock(rushSummary.durationMs)}
                </div>
              </div>
            </div>
            <div className="mt-5 flex justify-center gap-2">
              <button
                type="button"
                onClick={() => void startRushMode(rushSummary.mode)}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                Play Again
              </button>
              <button
                type="button"
                onClick={() => {
                  setLbMode(rushSummary.mode);
                  setRushSummary(null);
                  setTab("LEADERBOARD");
                }}
                className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
              >
                View Leaderboard
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
