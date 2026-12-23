"use client";

import React, { useCallback, useEffect, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import {
  BookOpen,
  CalendarClock,
  CheckCircle2,
  Copy,
  Download,
  Flame,
  Plus,
  RotateCcw,
  Trash2,
  Upload,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Chess7Board, type SquareBadge } from "@/components/Chess7Board";
import { useChess7Theme } from "@/components/ThemeContext";
import { apiFetch } from "@/lib/api";
import {
  INITIAL_STANDARD_FEN,
  createMoveTreeFromMoves,
  exportMoveTreeToPgn,
} from "@/lib/moveTree";
import {
  fetchChessComPublicGames,
  fetchLichessPublicGames,
} from "@/lib/opponentPrep";
import {
  STARTER_OPENING_COURSES,
  loadPositionBookmarks,
  removePositionBookmark,
  type PositionBookmark,
  type StarterCourse,
} from "@/lib/starterCourses";
import { playChessSound } from "@/lib/sound";

interface RepertoireStats {
  totalCards: number;
  dueCards: number;
  masteredCards: number;
  forgottenCards: number;
  completionPct: number;
  retentionPct: number;
}

interface RepertoireSummary {
  id: string;
  name: string;
  side: "w" | "b";
  pgn: string;
  stats: RepertoireStats;
}

interface QuizCard {
  id: string;
  fenBefore: string;
  expectedUci: string;
  expectedSan: string;
  lineLabel: string;
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  lapses: number;
}

export default function RepertoiresPage() {
  const { user } = useAuth();
  const { soundPack } = useChess7Theme();

  const [repertoires, setRepertoires] = useState<RepertoireSummary[]>([]);
  const [selectedId, setSelectedId] = useState<string | null>(null);
  const [activeRep, setActiveRep] = useState<{ id: string; name: string; side: "w" | "b"; pgn: string } | null>(null);
  const [activeStats, setActiveStats] = useState<RepertoireStats | null>(null);
  const [cards, setCards] = useState<QuizCard[]>([]);
  const [cardIdx, setCardIdx] = useState(0);
  const [practiceAll, setPracticeAll] = useState(false);

  const [badge, setBadge] = useState<SquareBadge | null>(null);
  const [quizFeedback, setQuizFeedback] = useState<{
    correct: boolean;
    message: string;
  } | null>(null);
  const [sessionStreak, setSessionStreak] = useState(0);
  const [isAdvancing, setIsAdvancing] = useState(false);

  // Import PGN form
  const [showImport, setShowImport] = useState(false);
  const [importName, setImportName] = useState("");
  const [importSide, setImportSide] = useState<"w" | "b">("w");
  const [importPgn, setImportPgn] = useState("");
  const [importError, setImportError] = useState<string | null>(null);
  const [copiedId, setCopiedId] = useState<string | null>(null);
  const [scheduler, setScheduler] = useState<"FSRS" | "SM2">("FSRS");
  const [viewMode, setViewMode] = useState<"DRILL" | "READ">("DRILL");
  const [readPly, setReadPly] = useState(0);
  const [showCourses, setShowCourses] = useState(false);
  const [forkingId, setForkingId] = useState<string | null>(null);
  const [bookmarks, setBookmarks] = useState<PositionBookmark[]>([]);
  const [deviationSource, setDeviationSource] = useState<"CHESS7" | "LICHESS" | "CHESSCOM">("CHESS7");
  const [extUsername, setExtUsername] = useState("");
  const [deviationDrill, setDeviationDrill] = useState<{
    fen: string;
    expectedSan: string;
    expectedUci: string;
    opponent: string;
    ply: number;
  } | null>(null);
  const [deviations, setDeviations] = useState<
    Array<{
      gameId: string;
      opponent: string;
      ply: number;
      expected: string;
      played: string;
      fenBefore: string;
      expectedUci: string;
    }>
  >([]);
  const [checkingDeviations, setCheckingDeviations] = useState(false);

  useEffect(() => {
    setBookmarks(loadPositionBookmarks());
  }, []);

  const handleForkStarterCourse = async (course: StarterCourse) => {
    setForkingId(course.id);
    try {
      const c = new Chess();
      c.loadPgn(course.pgn);
      const hist = c.history({ verbose: true });
      const replay = new Chess();
      const builtMoves: Array<{
        from: string;
        to: string;
        promotion?: "q" | "r" | "b" | "n";
        san: string;
        fenAfter: string;
      }> = [];
      for (const mv of hist) {
        const played = replay.move({
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion as "q" | "r" | "b" | "n" | undefined,
        });
        if (played) {
          builtMoves.push({
            from: played.from,
            to: played.to,
            promotion: played.promotion as "q" | "r" | "b" | "n" | undefined,
            san: played.san,
            fenAfter: replay.fen(),
          });
        }
      }
      const tree = createMoveTreeFromMoves(INITIAL_STANDARD_FEN, builtMoves);
      const res = await apiFetch<{ repertoire: { id: string } }>("/api/repertoires", {
        method: "POST",
        body: JSON.stringify({
          name: course.name,
          side: course.side,
          tree,
          pgn: course.pgn,
        }),
      });
      setShowCourses(false);
      await loadRepertoires();
      setSelectedId(res.repertoire.id);
    } catch {
      // ignore
    } finally {
      setForkingId(null);
    }
  };

  const checkRepertoireDeviations = async () => {
    if (!activeRep) return;
    setCheckingDeviations(true);
    try {
      const c = new Chess();
      c.loadPgn(activeRep.pgn);
      const repVerbose = c.history({ verbose: true });
      const repMoves = repVerbose.map((m) => m.san);

      let gameSequences: Array<{ id: string; opponent: string; moves: string[] }> = [];
      if (deviationSource === "CHESS7") {
        const res = await apiFetch<{
          games: Array<{ id: string; pgn: string; whiteName: string; blackName: string; userColor?: "w" | "b" }>;
        }>("/api/dna/games");
        for (const g of res.games ?? []) {
          if (g.userColor && g.userColor !== activeRep.side) continue;
          try {
            const gc = new Chess();
            gc.loadPgn(g.pgn);
            gameSequences.push({
              id: g.id,
              opponent: activeRep.side === "w" ? g.blackName : g.whiteName,
              moves: gc.history(),
            });
          } catch {
            // ignore
          }
        }
      } else if (extUsername.trim()) {
        const extGames =
          deviationSource === "LICHESS"
            ? await fetchLichessPublicGames(extUsername.trim(), 20)
            : await fetchChessComPublicGames(extUsername.trim(), 20);
        gameSequences = extGames
          .filter((g) => g.userColor === activeRep.side)
          .map((g) => ({
            id: g.id,
            opponent: (activeRep.side === "w" ? g.blackName : g.whiteName) ?? "Opponent",
            moves: (g.moves ?? []).map((m) => m.san),
          }));
      }

      const found: Array<{
        gameId: string;
        opponent: string;
        ply: number;
        expected: string;
        played: string;
        fenBefore: string;
        expectedUci: string;
      }> = [];

      for (const g of gameSequences) {
        const maxCheck = Math.min(repMoves.length, g.moves.length, 14);
        const replay = new Chess();
        for (let i = 0; i < maxCheck; i++) {
          const isRepSideMove =
            (i % 2 === 0 && activeRep.side === "w") || (i % 2 === 1 && activeRep.side === "b");
          if (g.moves[i] !== repMoves[i]) {
            if (isRepSideMove && repVerbose[i]) {
              found.push({
                gameId: g.id,
                opponent: g.opponent,
                ply: i + 1,
                expected: repMoves[i]!,
                played: g.moves[i]!,
                fenBefore: replay.fen(),
                expectedUci: `${repVerbose[i]!.from}${repVerbose[i]!.to}${repVerbose[i]!.promotion ?? ""}`,
              });
            }
            break;
          }
          replay.move(repVerbose[i]!);
        }
      }
      setDeviations(found.slice(0, 8));
    } catch {
      setDeviations([]);
    } finally {
      setCheckingDeviations(false);
    }
  };

  const loadRepertoires = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ repertoires: RepertoireSummary[] }>("/api/repertoires");
      setRepertoires(res.repertoires);
      if (!selectedId && res.repertoires.length > 0) {
        setSelectedId(res.repertoires[0].id);
      }
    } catch {
      // ignore
    }
  }, [user, selectedId]);

  useEffect(() => {
    void loadRepertoires();
  }, [loadRepertoires]);

  const loadQuiz = useCallback(
    async (repId: string, allFlag: boolean) => {
      if (!user) return;
      try {
        const res = await apiFetch<{
          repertoire: { id: string; name: string; side: "w" | "b"; pgn: string };
          stats: RepertoireStats;
          cards: QuizCard[];
        }>(`/api/repertoires/${encodeURIComponent(repId)}/quiz?all=${allFlag ? "1" : "0"}`);
        setActiveRep(res.repertoire);
        setActiveStats(res.stats);
        setCards(res.cards);
        setCardIdx(0);
        setBadge(null);
        setQuizFeedback(null);
        setIsAdvancing(false);
      } catch {
        // ignore
      }
    },
    [user]
  );

  useEffect(() => {
    if (selectedId) {
      void loadQuiz(selectedId, practiceAll);
    }
  }, [selectedId, practiceAll, loadQuiz]);

  const handleImportPgn = async () => {
    setImportError(null);
    if (!importName.trim() || !importPgn.trim()) {
      setImportError("Enter a repertoire name and PGN.");
      return;
    }
    try {
      const c = new Chess();
      c.loadPgn(importPgn);
      const hist = c.history({ verbose: true });
      const replay = new Chess();
      const builtMoves: Array<{
        from: string;
        to: string;
        promotion?: "q" | "r" | "b" | "n";
        san: string;
        fenAfter: string;
      }> = [];
      for (const mv of hist) {
        const played = replay.move({
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion as "q" | "r" | "b" | "n" | undefined,
        });
        if (played) {
          builtMoves.push({
            from: played.from,
            to: played.to,
            promotion: played.promotion as "q" | "r" | "b" | "n" | undefined,
            san: played.san,
            fenAfter: replay.fen(),
          });
        }
      }
      const tree = createMoveTreeFromMoves(INITIAL_STANDARD_FEN, builtMoves);
      const pgnOut = exportMoveTreeToPgn(tree);
      const res = await apiFetch<{ repertoire: { id: string } }>("/api/repertoires", {
        method: "POST",
        body: JSON.stringify({
          name: importName.trim(),
          side: importSide,
          tree,
          pgn: pgnOut,
        }),
      });
      setShowImport(false);
      setImportName("");
      setImportPgn("");
      await loadRepertoires();
      setSelectedId(res.repertoire.id);
    } catch (err) {
      setImportError(err instanceof Error ? err.message : "Failed to import PGN");
    }
  };

  const handleDelete = async (id: string) => {
    try {
      await apiFetch(`/api/repertoires/${encodeURIComponent(id)}`, { method: "DELETE" });
      if (selectedId === id) {
        setSelectedId(null);
        setActiveRep(null);
        setCards([]);
      }
      await loadRepertoires();
    } catch {
      // ignore
    }
  };

  const curCard = cards[cardIdx] ?? null;

  const handleQuizMove = async (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (!curCard || isAdvancing) return;
    const playedUci = `${from}${to}${promotion ?? ""}`;
    const isCorrect =
      playedUci === curCard.expectedUci || `${from}${to}` === curCard.expectedUci.slice(0, 4);

    if (isCorrect) {
      playChessSound("capture", soundPack);
      setBadge({
        square: to,
        symbol: "★",
        label: "Recalled!",
        bgClass: "bg-[#81b64c] text-white",
      });
      setSessionStreak((s) => s + 1);
      setIsAdvancing(true);

      try {
        const res = await apiFetch<{ intervalDays: number }>(
          `/api/repertoires/cards/${encodeURIComponent(curCard.id)}/review`,
          {
            method: "POST",
            body: JSON.stringify({ recalled: true, quality: 4, scheduler }),
          }
        );
        setQuizFeedback({
          correct: true,
          message: `Correct! ${curCard.expectedSan} recalled — next review in ${res.intervalDays} day(s).`,
        });
      } catch {
        setQuizFeedback({
          correct: true,
          message: `Correct! ${curCard.expectedSan} recalled.`,
        });
      }

      setTimeout(() => {
        setBadge(null);
        setQuizFeedback(null);
        setIsAdvancing(false);
        if (cardIdx + 1 < cards.length) {
          setCardIdx((i) => i + 1);
        } else if (selectedId) {
          void loadQuiz(selectedId, practiceAll);
          void loadRepertoires();
        }
      }, 900);
    } else {
      playChessSound("move", soundPack);
      setBadge({
        square: to,
        symbol: "×",
        label: "Forgotten",
        bgClass: "bg-[#ca3431] text-white",
      });
      setSessionStreak(0);
      setQuizFeedback({
        correct: false,
        message: `Not quite — your prepared move is ${curCard.expectedSan}. Scheduled for earlier review.`,
      });
      try {
        await apiFetch(`/api/repertoires/cards/${encodeURIComponent(curCard.id)}/review`, {
          method: "POST",
          body: JSON.stringify({ recalled: false, quality: 1, scheduler }),
        });
      } catch {
        // ignore
      }
      setTimeout(() => setBadge(null), 650);
    }
  };

  if (!user) {
    return (
      <div className="mx-auto max-w-2xl px-4 py-16 text-center">
        <BookOpen className="mx-auto mb-3 h-10 w-10 text-amber-400" />
        <h1 className="text-2xl font-black text-white">Opening Repertoire Trainer</h1>
        <p className="mt-2 text-xs text-slate-400">
          Sign in to save your Analysis Studio branching trees as personal White &amp; Black repertoires with SM-2 spaced repetition.
        </p>
        <div className="mt-5 flex justify-center gap-3">
          <Link href="/login" className="rounded-xl bg-amber-400 px-5 py-2.5 text-xs font-black text-slate-950">
            Login
          </Link>
          <Link href="/analysis" className="rounded-xl bg-white/10 px-5 py-2.5 text-xs font-bold text-white">
            Open Analysis Studio
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="mx-auto w-full max-w-7xl space-y-6 overflow-x-hidden px-4 py-8 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-white">Spaced-Repetition Repertoire Trainer</h1>
          <p className="text-xs text-slate-400">
            Practice branches saved from Analysis Studio or imported via PGN using SM-2 review scheduling.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <span className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-3 py-1.5 text-xs font-black text-amber-300">
            <Flame className="h-3.5 w-3.5" /> Recall Streak: {sessionStreak}
          </span>
          <button
            type="button"
            onClick={() => setScheduler((s) => (s === "FSRS" ? "SM2" : "FSRS"))}
            title="Switch spaced-repetition algorithm"
            className="rounded-xl border border-emerald-400/30 bg-emerald-500/15 px-3 py-2 text-xs font-black text-emerald-200 hover:bg-emerald-500/25"
          >
            Scheduler: {scheduler}
          </button>
          <button
            type="button"
            onClick={() => setShowCourses((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
          >
            <BookOpen className="h-3.5 w-3.5" /> Starter Courses
          </button>
          <button
            type="button"
            onClick={() => setShowImport((s) => !s)}
            className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-3.5 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300"
          >
            <Plus className="h-3.5 w-3.5" /> Import PGN Repertoire
          </button>
          <Link
            href="/analysis"
            className="rounded-xl bg-white/10 px-3.5 py-2 text-xs font-bold text-white hover:bg-white/20"
          >
            Build in Analysis Studio →
          </Link>
        </div>
      </div>

      {showCourses && (
        <div className="space-y-3 rounded-3xl border border-amber-400/25 bg-slate-900/80 p-5 text-xs">
          <div className="flex items-center justify-between">
            <span className="font-extrabold uppercase text-amber-300">
              Curated Starter Courses (1-Click Fork)
            </span>
            <button
              type="button"
              onClick={() => setShowCourses(false)}
              className="rounded-lg bg-white/10 px-2.5 py-1 font-bold text-slate-300"
            >
              Close
            </button>
          </div>
          <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {STARTER_OPENING_COURSES.map((course) => (
              <div
                key={course.id}
                className="flex flex-col justify-between space-y-2 rounded-2xl border border-white/10 bg-slate-950/70 p-3.5"
              >
                <div className="space-y-1">
                  <div className="flex items-center justify-between gap-2">
                    <span className="rounded bg-amber-400/15 px-1.5 py-0.5 font-mono text-[10px] font-bold text-amber-300">
                      {course.eco} • {course.side === "w" ? "♔ White" : "♚ Black"}
                    </span>
                    <span className="text-[10px] text-slate-400">{course.level}</span>
                  </div>
                  <div className="text-sm font-black text-white">{course.name}</div>
                  <p className="text-[11px] text-slate-400">{course.summary}</p>
                </div>
                <button
                  type="button"
                  disabled={forkingId === course.id}
                  onClick={() => void handleForkStarterCourse(course)}
                  className="w-full rounded-xl bg-amber-400 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
                >
                  {forkingId === course.id ? "Forking..." : "Fork to My Repertoires →"}
                </button>
              </div>
            ))}
          </div>
        </div>
      )}

      {showImport && (
        <div className="space-y-3 rounded-3xl bg-slate-900/70 p-5 text-xs">
          <div className="flex items-center gap-2 font-extrabold uppercase text-cyan-300">
            <Upload className="h-4 w-4" /> Create Repertoire from PGN
          </div>
          <div className="grid gap-3 sm:grid-cols-3">
            <input
              value={importName}
              onChange={(e) => setImportName(e.target.value)}
              placeholder="Repertoire Name (e.g. Sicilian Najdorf)"
              className="rounded-xl bg-slate-950 px-3 py-2 text-white outline-none sm:col-span-2"
            />
            <select
              value={importSide}
              onChange={(e) => setImportSide(e.target.value as "w" | "b")}
              className="rounded-xl bg-slate-950 px-3 py-2 font-bold text-white outline-none"
            >
              <option value="w">♔ White Repertoire</option>
              <option value="b">♚ Black Repertoire</option>
            </select>
          </div>
          <textarea
            value={importPgn}
            onChange={(e) => setImportPgn(e.target.value)}
            rows={3}
            placeholder="Paste PGN lines (e.g. 1. e4 c5 2. Nf3 d6 3. d4 cxd4 4. Nxd4 Nf6 5. Nc3 a6)..."
            className="w-full rounded-xl bg-slate-950 p-3 font-mono text-white outline-none"
          />
          {importError && <div className="text-rose-300">{importError}</div>}
          <div className="flex justify-end gap-2">
            <button
              type="button"
              onClick={() => setShowImport(false)}
              className="rounded-xl bg-white/10 px-4 py-2 font-bold text-slate-300"
            >
              Cancel
            </button>
            <button
              type="button"
              onClick={() => void handleImportPgn()}
              className="rounded-xl bg-amber-400 px-4 py-2 font-black text-slate-950"
            >
              Save Repertoire
            </button>
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Saved Repertoires Sidebar */}
        <div className="min-w-0 space-y-3 lg:col-span-4">
          <div className="rounded-3xl bg-slate-900/70 p-4 space-y-3">
            <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
              Your Repertoires ({repertoires.length})
            </h2>
            {repertoires.length === 0 ? (
              <p className="text-xs text-slate-400">
                No repertoires saved yet. Build lines in Analysis Studio and click &ldquo;Save Tree as Repertoire&rdquo;, or import a PGN above.
              </p>
            ) : (
              <div className="space-y-2">
                {repertoires.map((r) => (
                  <div
                    key={r.id}
                    className={`rounded-2xl p-3 transition ${
                      selectedId === r.id
                        ? "bg-amber-400/15 ring-2 ring-amber-400/60"
                        : "bg-white/5 hover:bg-white/10"
                    }`}
                  >
                    <div className="flex items-start justify-between gap-2">
                      <button
                        type="button"
                        onClick={() => setSelectedId(r.id)}
                        className="min-w-0 flex-1 text-left"
                      >
                        <div className="flex items-center gap-1.5 font-black text-white">
                          <span>{r.side === "w" ? "♔" : "♚"}</span>
                          <span className="truncate">{r.name}</span>
                        </div>
                        <div className="mt-1 flex flex-wrap gap-2 text-[10px] text-slate-300">
                          <span>{r.stats.dueCards} due</span>
                          <span>• {r.stats.completionPct}% complete</span>
                          <span>• {r.stats.retentionPct}% retention</span>
                          {r.stats.forgottenCards > 0 && (
                            <span className="text-rose-300">• {r.stats.forgottenCards} forgotten</span>
                          )}
                        </div>
                      </button>
                      <div className="flex shrink-0 items-center gap-1">
                        {r.pgn && (
                          <button
                            type="button"
                            title="Copy PGN"
                            onClick={() => {
                              void navigator.clipboard?.writeText(r.pgn);
                              setCopiedId(r.id);
                              setTimeout(() => setCopiedId(null), 1500);
                            }}
                            className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:text-white"
                          >
                            {copiedId === r.id ? <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" /> : <Copy className="h-3.5 w-3.5" />}
                          </button>
                        )}
                        <button
                          type="button"
                          title="Delete Repertoire"
                          onClick={() => void handleDelete(r.id)}
                          className="rounded-lg bg-white/10 p-1.5 text-slate-300 hover:text-rose-300"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  </div>
                ))}
              </div>
            )}
          </div>

          {/* Tabiya Position Bookmarks */}
          {bookmarks.length > 0 && (
            <div className="rounded-3xl bg-slate-900/70 p-4 space-y-2">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-cyan-300">
                Position Bookmarks ({bookmarks.length})
              </h2>
              <div className="space-y-1.5">
                {bookmarks.map((b) => (
                  <div
                    key={b.id}
                    className="flex items-center justify-between gap-2 rounded-xl bg-white/5 px-3 py-2 text-[11px]"
                  >
                    <Link
                      href={`/analysis?fen=${encodeURIComponent(b.fen)}`}
                      className="min-w-0 flex-1 truncate font-bold text-white hover:text-amber-300"
                    >
                      {b.label}
                    </Link>
                    <Link
                      href={`/play?mode=bot&fen=${encodeURIComponent(b.fen)}`}
                      className="rounded bg-emerald-400/15 px-1.5 py-0.5 text-[10px] font-bold text-emerald-300 hover:bg-emerald-400/25"
                    >
                      vs Bot
                    </Link>
                    <button
                      type="button"
                      onClick={() => setBookmarks(removePositionBookmark(b.id))}
                      className="text-slate-400 hover:text-rose-300"
                      title="Remove bookmark"
                    >
                      ×
                    </button>
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>

        {/* Active Move-Recall Quiz / Read / Deviation Drill Board */}
        <div className="min-w-0 lg:col-span-8">
          {activeRep ? (
            <div className="grid gap-6 rounded-3xl bg-slate-900/70 p-5 md:grid-cols-12">
              <div className="min-w-0 md:col-span-7">
                {deviationDrill ? (
                  <div className="space-y-2">
                    <div className="flex items-center justify-between rounded-xl bg-rose-500/15 px-3 py-2 text-xs text-rose-200">
                      <span>
                        Deviation Drill vs <strong>{deviationDrill.opponent}</strong> (ply {deviationDrill.ply})
                      </span>
                      <button
                        type="button"
                        onClick={() => {
                          setDeviationDrill(null);
                          setBadge(null);
                        }}
                        className="rounded bg-white/10 px-2 py-0.5 font-bold text-white"
                      >
                        Exit Drill
                      </button>
                    </div>
                    <Chess7Board
                      key={`dev-${deviationDrill.fen}`}
                      fen={deviationDrill.fen}
                      orientation={activeRep.side === "w" ? "white" : "black"}
                      turnColor={activeRep.side === "w" ? "white" : "black"}
                      movableColor={activeRep.side === "w" ? "white" : "black"}
                      dests={getLegalDestsMap("standard", deviationDrill.fen)}
                      squareBadge={badge}
                      onMove={(f, t, p) => {
                        const played = `${f}${t}${p ?? ""}`;
                        const ok =
                          played === deviationDrill.expectedUci ||
                          `${f}${t}` === deviationDrill.expectedUci.slice(0, 4);
                        setBadge({
                          square: t,
                          symbol: ok ? "★" : "×",
                          label: ok ? "Fixed!" : `Play ${deviationDrill.expectedSan}`,
                          bgClass: ok ? "bg-[#81b64c] text-white" : "bg-[#ca3431] text-white",
                        });
                        setQuizFeedback({
                          correct: ok,
                          message: ok
                            ? `Nice! ${deviationDrill.expectedSan} fixes the deviation.`
                            : `Try ${deviationDrill.expectedSan} here to stay in your repertoire.`,
                        });
                      }}
                    />
                  </div>
                ) : viewMode === "READ" ? (() => {
                  const rc = new Chess();
                  try {
                    rc.loadPgn(activeRep.pgn);
                  } catch {
                    // ignore
                  }
                  const allMoves = rc.history({ verbose: true });
                  const stepChess = new Chess();
                  let lastM: [string, string] | null = null;
                  for (let i = 0; i < Math.min(readPly, allMoves.length); i++) {
                    const mv = stepChess.move(allMoves[i]!);
                    lastM = [mv.from, mv.to];
                  }
                  const matchedCourse = STARTER_OPENING_COURSES.find(
                    (sc) => sc.name.toLowerCase() === activeRep.name.toLowerCase()
                  );
                  const note =
                    matchedCourse?.notesByPly[readPly] ??
                    (readPly === 0
                      ? "Step forward to read move-by-move ideas in your repertoire."
                      : `Move ${Math.ceil(readPly / 2)}${readPly % 2 === 1 ? "." : "..."} ${allMoves[readPly - 1]?.san ?? ""}`);
                  return (
                    <div className="space-y-3">
                      <Chess7Board
                        fen={stepChess.fen()}
                        orientation={activeRep.side === "w" ? "white" : "black"}
                        movableColor="none"
                        lastMove={lastM}
                      />
                      <div className="flex items-center justify-between gap-2 rounded-xl bg-slate-950/70 p-3 text-xs">
                        <button
                          type="button"
                          onClick={() => setReadPly((p) => Math.max(0, p - 1))}
                          className="rounded-lg bg-white/10 px-3 py-1 font-bold text-white"
                        >
                          ← Prev
                        </button>
                        <span className="font-mono text-amber-300">
                          Ply {readPly} / {allMoves.length}
                        </span>
                        <button
                          type="button"
                          onClick={() => setReadPly((p) => Math.min(allMoves.length, p + 1))}
                          className="rounded-lg bg-white/10 px-3 py-1 font-bold text-white"
                        >
                          Next →
                        </button>
                      </div>
                      <div className="rounded-xl border border-cyan-400/25 bg-cyan-500/10 p-3 text-xs text-cyan-100">
                        {note}
                      </div>
                    </div>
                  );
                })() : curCard ? (
                  <Chess7Board
                    key={curCard.id}
                    fen={curCard.fenBefore}
                    orientation={activeRep.side === "w" ? "white" : "black"}
                    turnColor={activeRep.side === "w" ? "white" : "black"}
                    movableColor={isAdvancing ? "none" : activeRep.side === "w" ? "white" : "black"}
                    dests={getLegalDestsMap("standard", curCard.fenBefore)}
                    squareBadge={badge}
                    onMove={(f, t, p) => void handleQuizMove(f, t, p)}
                  />
                ) : (
                  <div className="flex aspect-square items-center justify-center rounded-2xl bg-white/5 p-6 text-center">
                    <div>
                      <CheckCircle2 className="mx-auto mb-2 h-10 w-10 text-emerald-400" />
                      <div className="text-base font-black text-white">All Due Reviews Complete!</div>
                      <p className="mt-1 text-xs text-slate-400">
                        Great job! Switch to &ldquo;Practice All Cards&rdquo; to drill anytime.
                      </p>
                      <button
                        type="button"
                        onClick={() => setPracticeAll(true)}
                        className="mt-4 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
                      >
                        Practice All Cards
                      </button>
                    </div>
                  </div>
                )}
              </div>

              <div className="min-w-0 space-y-4 text-xs md:col-span-5">
                <div>
                  <span className="rounded-full bg-amber-400/15 px-2.5 py-0.5 text-[10px] font-black uppercase text-amber-300">
                    {activeRep.side === "w" ? "White" : "Black"} Repertoire
                  </span>
                  <h2 className="mt-1 text-xl font-black text-white">{activeRep.name}</h2>
                </div>

                {activeStats && (
                  <div className="grid grid-cols-2 gap-2 rounded-2xl bg-white/5 p-3">
                    <div>
                      <div className="text-[10px] text-slate-400">Completion</div>
                      <div className="text-lg font-black text-emerald-300">
                        {activeStats.completionPct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Retention</div>
                      <div className="text-lg font-black text-cyan-300">
                        {activeStats.retentionPct}%
                      </div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Due Now</div>
                      <div className="font-bold text-amber-300">{activeStats.dueCards}</div>
                    </div>
                    <div>
                      <div className="text-[10px] text-slate-400">Forgotten</div>
                      <div className="font-bold text-rose-300">{activeStats.forgottenCards}</div>
                    </div>
                  </div>
                )}

                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={() => {
                      setDeviationDrill(null);
                      setReadPly(0);
                      setViewMode((m) => (m === "DRILL" ? "READ" : "DRILL"));
                    }}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold ${
                      viewMode === "READ" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200"
                    }`}
                  >
                    <BookOpen className="h-3.5 w-3.5" />
                    {viewMode === "READ" ? "Read Mode (Notes)" : "Drill Mode"}
                  </button>
                  <button
                    type="button"
                    onClick={() => setPracticeAll((v) => !v)}
                    className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold ${
                      practiceAll ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-slate-200"
                    }`}
                  >
                    <CalendarClock className="h-3.5 w-3.5" />
                    {practiceAll ? "Practicing All Cards" : "Due Cards Only"}
                  </button>
                  {activeRep.pgn && (
                    <button
                      type="button"
                      onClick={() => {
                        const blob = new Blob([activeRep.pgn], { type: "text/plain" });
                        const url = URL.createObjectURL(blob);
                        const a = document.createElement("a");
                        a.href = url;
                        a.download = `${activeRep.name.toLowerCase().replace(/\s+/g, "-")}.pgn`;
                        a.click();
                        URL.revokeObjectURL(url);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 font-bold text-white hover:bg-white/20"
                    >
                      <Download className="h-3.5 w-3.5" /> Export PGN
                    </button>
                  )}
                </div>

                {curCard && (
                  <div className="space-y-2 rounded-2xl bg-slate-950/70 p-3">
                    <div className="flex items-center justify-between text-[10px] font-bold uppercase text-slate-400">
                      <span>Card {cardIdx + 1} of {cards.length}</span>
                      <span>Interval: {curCard.intervalDays}d • Lapses: {curCard.lapses}</span>
                    </div>
                    <div className="font-mono text-[11px] text-amber-200">
                      Line: {curCard.lineLabel}
                    </div>
                    <p className="text-slate-300">
                      Play your prepared move for{" "}
                      <strong className="text-white">
                        {activeRep.side === "w" ? "White" : "Black"}
                      </strong>
                      .
                    </p>
                  </div>
                )}

                {quizFeedback && (
                  <div
                    className={`rounded-2xl p-3 font-bold ${
                      quizFeedback.correct
                        ? "bg-emerald-500/20 text-emerald-200"
                        : "bg-rose-500/20 text-rose-200"
                    }`}
                  >
                    {quizFeedback.message}
                  </div>
                )}

                {/* Opening Sunburst & Deviation Detector */}
                <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/60 p-3">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-[11px] font-black uppercase text-amber-300">
                      Opening Sunburst &amp; Deviations
                    </span>
                    <button
                      type="button"
                      onClick={() => void checkRepertoireDeviations()}
                      disabled={checkingDeviations}
                      className="rounded-lg bg-cyan-400/20 px-2.5 py-1 text-[10px] font-black text-cyan-200 hover:bg-cyan-400/30 disabled:opacity-50"
                    >
                      {checkingDeviations ? "Scanning..." : "Scan Games"}
                    </button>
                  </div>

                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: "CHESS7", label: "Chess7" },
                        { id: "LICHESS", label: "Lichess" },
                        { id: "CHESSCOM", label: "Chess.com" },
                      ] as const
                    ).map((src) => (
                      <button
                        key={src.id}
                        type="button"
                        onClick={() => setDeviationSource(src.id)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                          deviationSource === src.id
                            ? "bg-amber-400 text-slate-950"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {src.label}
                      </button>
                    ))}
                    {deviationSource !== "CHESS7" && (
                      <input
                        value={extUsername}
                        onChange={(e) => setExtUsername(e.target.value)}
                        placeholder={`${deviationSource === "LICHESS" ? "Lichess" : "Chess.com"} username`}
                        className="min-w-0 flex-1 rounded-lg bg-slate-900 px-2 py-1 text-[11px] text-white outline-none"
                      />
                    )}
                  </div>

                  {(() => {
                    const c = new Chess();
                    try {
                      c.loadPgn(activeRep.pgn);
                    } catch {
                      // ignore
                    }
                    const moves = c.history().slice(0, 6);
                    if (moves.length === 0) return null;
                    const colors = ["#fbbf24", "#22d3ee", "#34d399", "#a78bfa", "#fb7185", "#60a5fa"];
                    return (
                      <div className="flex items-center gap-3">
                        <svg viewBox="0 0 120 120" className="h-24 w-24 shrink-0">
                          {moves.map((m, idx) => {
                            const r = 16 + idx * 8;
                            return (
                              <g key={`${idx}-${m}`}>
                                <circle
                                  cx="60"
                                  cy="60"
                                  r={r}
                                  fill="none"
                                  stroke={colors[idx % colors.length]}
                                  strokeOpacity={0.75}
                                  strokeWidth="6"
                                  strokeDasharray={`${Math.max(12, 2 * Math.PI * r * 0.72)} ${2 * Math.PI * r}`}
                                  transform={`rotate(${idx * 35 - 90} 60 60)`}
                                />
                              </g>
                            );
                          })}
                          <text
                            x="60"
                            y="63"
                            textAnchor="middle"
                            className="fill-white text-[10px] font-black"
                          >
                            {activeRep.side === "w" ? "♔" : "♚"}
                          </text>
                        </svg>
                        <div className="min-w-0 space-y-1 text-[11px]">
                          <div className="font-bold text-slate-300">Main Line Plies (1–6):</div>
                          <div className="flex flex-wrap gap-1">
                            {moves.map((m, idx) => (
                              <span
                                key={`${idx}-${m}`}
                                className="rounded bg-white/10 px-1.5 py-0.5 font-mono text-[10px] text-white"
                              >
                                {Math.floor(idx / 2) + 1}
                                {idx % 2 === 0 ? "." : "..."}
                                {m}
                              </span>
                            ))}
                          </div>
                        </div>
                      </div>
                    );
                  })()}

                  {deviations.length > 0 && (
                    <div className="space-y-1 border-t border-white/10 pt-2">
                      <div className="text-[10px] font-black uppercase text-rose-300">
                        Deviations Found in Your Games:
                      </div>
                      {deviations.map((d) => (
                        <div
                          key={`${d.gameId}-${d.ply}`}
                          className="flex items-center justify-between gap-2 rounded-lg bg-rose-500/10 px-2 py-1 text-[11px] text-rose-200"
                        >
                          <span className="min-w-0 truncate">
                            vs {d.opponent} (ply {d.ply}): played <strong>{d.played}</strong> →{" "}
                            <strong className="text-emerald-300">{d.expected}</strong>
                          </span>
                          <button
                            type="button"
                            onClick={() => {
                              setBadge(null);
                              setQuizFeedback(null);
                              setDeviationDrill({
                                fen: d.fenBefore,
                                expectedSan: d.expected,
                                expectedUci: d.expectedUci,
                                opponent: d.opponent,
                                ply: d.ply,
                              });
                            }}
                            className="shrink-0 rounded bg-amber-400 px-2 py-0.5 text-[10px] font-black text-slate-950 hover:bg-amber-300"
                          >
                            Practice
                          </button>
                        </div>
                      ))}
                    </div>
                  )}
                </div>
              </div>
            </div>
          ) : (
            <div className="rounded-3xl bg-slate-900/70 p-10 text-center text-xs text-slate-400">
              Select a repertoire on the left or import a PGN to start spaced-repetition training.
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
