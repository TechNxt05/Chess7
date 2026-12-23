"use client";

import React, { useCallback, useEffect, useMemo, useState, useRef } from "react";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import {
  Award,
  BookOpen,
  CheckCircle2,
  Database,
  GraduationCap,
  Play,
  RotateCcw,
  Shield,
  Swords,
} from "lucide-react";
import { Chess7Board, type SquareBadge } from "@/components/Chess7Board";
import {
  ENDGAME_CATEGORY_LABELS,
  ENDGAME_CURRICULUM,
  queryEndgameOracle,
  type EndgameCategory,
  type EndgameLesson,
  type EndgameLessonProgress,
  type EndgameOracleResult,
} from "@/lib/endgameUniversity";

const PROGRESS_KEY = "chess7_endgame_uni_v1";

export default function EndgameUniversityPage() {
  const [catFilter, setCatFilter] = useState<"ALL" | EndgameCategory>("ALL");
  const [selectedLesson, setSelectedLesson] = useState<EndgameLesson>(ENDGAME_CURRICULUM[0]!);
  const [fen, setFen] = useState(ENDGAME_CURRICULUM[0]!.fen);
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [squareBadge, setSquareBadge] = useState<SquareBadge | null>(null);
  const [oracle, setOracle] = useState<EndgameOracleResult | null>(null);
  const [loadingOracle, setLoadingOracle] = useState(false);
  const [demoStep, setDemoStep] = useState(0);
  const [userMovesCount, setUserMovesCount] = useState(0);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [progress, setProgress] = useState<Record<string, EndgameLessonProgress>>({});

  useEffect(() => {
    try {
      const raw = localStorage.getItem(PROGRESS_KEY);
      if (raw) setProgress(JSON.parse(raw) as Record<string, EndgameLessonProgress>);
    } catch {
      // ignore
    }
  }, []);

  const updateProgress = useCallback(
    (lessonId: string, updater: (prev: EndgameLessonProgress) => EndgameLessonProgress) => {
      setProgress((prev) => {
        const cur = prev[lessonId] ?? { completed: false, attempts: 0, bestMoveHits: 0 };
        const next = { ...prev, [lessonId]: updater(cur) };
        try {
          localStorage.setItem(PROGRESS_KEY, JSON.stringify(next));
        } catch {
          // ignore
        }
        return next;
      });
    },
    []
  );

  /** Counts oracle questions and lesson starts, so late answers can be recognised and dropped. */
  const oracleQueryRef = useRef(0);
  const lessonRef = useRef(0);
  const refreshOracle = useCallback(async (targetFen: string) => {
    const query = ++oracleQueryRef.current;
    const isLatest = () => oracleQueryRef.current === query;
    setLoadingOracle(true);
    try {
      const res = await queryEndgameOracle(targetFen);
      if (isLatest()) setOracle(res);
      return res;
    } finally {
      if (isLatest()) setLoadingOracle(false);
    }
  }, []);

  const startLesson = useCallback(
    (lesson: EndgameLesson) => {
      lessonRef.current += 1;
      setSelectedLesson(lesson);
      setFen(lesson.fen);
      setLastMove(null);
      setSquareBadge(null);
      setDemoStep(0);
      setUserMovesCount(0);
      setStatusMsg(null);
      void refreshOracle(lesson.fen);
    },
    [refreshOracle]
  );

  useEffect(() => {
    void refreshOracle(selectedLesson.fen);
  }, []);

  const chess = useMemo(() => new Chess(fen), [fen]);
  const isTurnPlayer = !chess.isGameOver() && chess.turn() === selectedLesson.playerColor;
  const dests = useMemo(
    () => (isTurnPlayer ? getLegalDestsMap("standard", fen) : new Map<string, string[]>()),
    [fen, isTurnPlayer]
  );

  const handleStepDemo = () => {
    if (demoStep >= selectedLesson.demoLineSan.length) return;
    const next = new Chess(fen);
    const san = selectedLesson.demoLineSan[demoStep]!;
    try {
      const m = next.move(san);
      if (!m) return;
      setFen(next.fen());
      setLastMove([m.from, m.to]);
      setDemoStep((s) => s + 1);
      setStatusMsg(`Demo move ${demoStep + 1}: ${m.san}`);
      void refreshOracle(next.fen());
    } catch {
      // reset demo if user deviated first
      startLesson(selectedLesson);
    }
  };

  const handlePlayerMove = async (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (!isTurnPlayer || loadingOracle) return;
    const prevOracle = oracle ?? (await refreshOracle(fen));
    const next = new Chess(fen);
    let played;
    try {
      played = next.move({ from, to, promotion });
    } catch {
      return;
    }
    if (!played) return;

    const playedUci = `${played.from}${played.to}${played.promotion ?? ""}`;
    const isBest = prevOracle?.bestMoveUci === playedUci;
    const lesson = lessonRef.current;
    const nextMovesCount = userMovesCount + 1;
    setUserMovesCount(nextMovesCount);
    setFen(next.fen());
    setLastMove([from, to]);

    setSquareBadge({
      square: to,
      symbol: isBest ? "★" : "✓",
      label: isBest ? "Tablebase/Engine Best" : "Legal Move",
      bgClass: isBest ? "bg-[#81b64c] text-white" : "bg-[#5b8bb4] text-white",
    });

    updateProgress(selectedLesson.id, (p) => ({
      ...p,
      attempts: p.attempts + 1,
      bestMoveHits: p.bestMoveHits + (isBest ? 1 : 0),
    }));

    if (next.isGameOver()) {
      const won = next.isCheckmate() && next.turn() !== selectedLesson.playerColor;
      const drawn = next.isDraw();
      const succeeded =
        (selectedLesson.goal === "SOLVE_WIN" && won) ||
        (selectedLesson.goal === "DEFEND_DRAW" && drawn);
      setStatusMsg(
        succeeded
          ? `✓ Challenge Completed (${won ? "Checkmate" : "Draw Held"})!`
          : `Game ended: ${next.isCheckmate() ? "Checkmate" : "Draw"}. Retry to master the technique.`
      );
      if (succeeded) {
        updateProgress(selectedLesson.id, (p) => ({
          ...p,
          completed: true,
          lastOutcome: won ? "Won" : "Draw Held",
        }));
      }
      return;
    }

    // Oracle replies as the opponent
    const replyOracle = await refreshOracle(next.fen());
    // Another lesson (or a restart) was chosen while the reply was being worked out.
    if (lessonRef.current !== lesson) return;
    if (replyOracle?.bestMoveUci) {
      const repGame = new Chess(next.fen());
      try {
        const rep = repGame.move({
          from: replyOracle.bestMoveUci.slice(0, 2),
          to: replyOracle.bestMoveUci.slice(2, 4),
          promotion:
            replyOracle.bestMoveUci.length > 4
              ? (replyOracle.bestMoveUci[4] as "q" | "r" | "b" | "n")
              : undefined,
        });
        if (rep) {
          setFen(repGame.fen());
          setLastMove([rep.from, rep.to]);
          const postOracle = await refreshOracle(repGame.fen());

          if (repGame.isGameOver()) {
            const heldDraw = selectedLesson.goal === "DEFEND_DRAW" && repGame.isDraw();
            if (heldDraw) {
              setStatusMsg("✓ Challenge Completed!");
              updateProgress(selectedLesson.id, (p) => ({ ...p, completed: true, lastOutcome: "Draw Held" }));
            } else {
              setStatusMsg(
                `Game ended: ${repGame.isCheckmate() ? "you were checkmated" : "Draw"}. Retry to master the technique.`
              );
            }
          } else if (
            selectedLesson.goal === "DEFEND_DRAW" &&
            nextMovesCount >= 5 &&
            postOracle.categoryLabel === "draw"
          ) {
            setStatusMsg("✓ Tablebase confirms theoretical draw held across 5+ accurate moves!");
            updateProgress(selectedLesson.id, (p) => ({
              ...p,
              completed: true,
              lastOutcome: "Draw Verified",
            }));
          }
        }
      } catch {
        // ignore
      }
    }
  };

  const filteredLessons = ENDGAME_CURRICULUM.filter(
    (l) => catFilter === "ALL" || l.category === catFilter
  );
  const completedCount = Object.values(progress).filter((p) => p.completed).length;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-slate-900/70 p-6 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-emerald-500/15 px-3 py-1 text-xs font-bold text-emerald-300">
            <GraduationCap className="h-3.5 w-3.5" />
            Chess7 Endgame University
          </div>
          <h1 className="mt-2 text-2xl font-black text-white">
            Master Theoretical &amp; Practical Endgames
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Powered by Syzygy 7-Piece Tablebases (exact W/D/L &amp; DTZ) and Stockfish 19 WASM for 8+ piece positions.
          </p>
        </div>

        <div className="flex items-center gap-2 rounded-2xl bg-amber-400/15 px-4 py-2.5 text-xs font-black text-amber-300">
          <Award className="h-4 w-4" />
          Completed: {completedCount} / {ENDGAME_CURRICULUM.length}
        </div>
      </div>

      {/* Category Filter */}
      <div className="flex flex-wrap gap-2">
        {(["ALL", "KING_PAWN", "ROOK", "QUEEN", "THEORETICAL"] as const).map((c) => (
          <button
            key={c}
            type="button"
            onClick={() => setCatFilter(c)}
            className={`rounded-xl px-3.5 py-2 text-xs font-black transition ${
              catFilter === c ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300 hover:bg-white/20"
            }`}
          >
            {c === "ALL" ? "All Endgames" : ENDGAME_CATEGORY_LABELS[c]}
          </button>
        ))}
      </div>

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Curriculum Sidebar */}
        <div className="lg:col-span-5 space-y-2.5 max-h-[620px] overflow-y-auto pr-1">
          {filteredLessons.map((lesson) => {
            const p = progress[lesson.id];
            const active = selectedLesson.id === lesson.id;
            return (
              <button
                key={lesson.id}
                type="button"
                onClick={() => startLesson(lesson)}
                className={`w-full rounded-2xl border p-3.5 text-left transition ${
                  active
                    ? "border-amber-400/60 bg-amber-400/10"
                    : "border-white/10 bg-slate-900/70 hover:bg-slate-900"
                }`}
              >
                <div className="flex items-start justify-between gap-2">
                  <div>
                    <div className="flex items-center gap-1.5 text-xs font-black text-white">
                      {p?.completed && <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />}
                      <span>{lesson.title}</span>
                    </div>
                    <div className="mt-1 flex flex-wrap gap-1.5 text-[10px] font-bold">
                      <span className="rounded bg-white/10 px-2 py-0.5 text-slate-300">
                        {lesson.difficulty}
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 rounded px-2 py-0.5 ${
                          lesson.goal === "SOLVE_WIN"
                            ? "bg-emerald-500/15 text-emerald-300"
                            : "bg-cyan-500/15 text-cyan-300"
                        }`}
                      >
                        {lesson.goal === "SOLVE_WIN" ? (
                          <Swords className="h-2.5 w-2.5" />
                        ) : (
                          <Shield className="h-2.5 w-2.5" />
                        )}
                        {lesson.goal === "SOLVE_WIN" ? "Solve to Win" : "Defend Draw"}
                      </span>
                    </div>
                  </div>
                  {p && p.attempts > 0 && (
                    <span className="text-[10px] font-mono text-slate-400">
                      {p.bestMoveHits}/{p.attempts} best
                    </span>
                  )}
                </div>
              </button>
            );
          })}
        </div>

        {/* Interactive Board & Oracle */}
        <div className="lg:col-span-7 space-y-4">
          <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-base font-black text-white">{selectedLesson.title}</h2>
                <p className="text-xs text-slate-400">{selectedLesson.keyIdea}</p>
              </div>
              <div className="flex flex-wrap gap-2">
                <a
                  href={`/play?mode=bot&fen=${encodeURIComponent(fen)}`}
                  className="inline-flex items-center gap-1 rounded-xl bg-amber-400/20 px-3 py-1.5 text-xs font-black text-amber-300 hover:bg-amber-400/30"
                >
                  Play From Here vs Bot →
                </a>
                <button
                  type="button"
                  onClick={handleStepDemo}
                  disabled={demoStep >= selectedLesson.demoLineSan.length}
                  className="inline-flex items-center gap-1 rounded-xl bg-cyan-400/20 px-3 py-1.5 text-xs font-black text-cyan-300 hover:bg-cyan-400/30 disabled:opacity-40"
                >
                  <Play className="h-3.5 w-3.5" /> Step Demo ({demoStep}/{selectedLesson.demoLineSan.length})
                </button>
                <button
                  type="button"
                  onClick={() => startLesson(selectedLesson)}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> Reset
                </button>
              </div>
            </div>

            {/* Syzygy Coverage Banner */}
            {oracle && (
              <div
                className={`flex flex-wrap items-center justify-between gap-2 rounded-2xl px-3.5 py-2 text-xs font-bold ${
                  oracle.inSyzygyCoverage
                    ? "border border-emerald-500/25 bg-emerald-500/10 text-emerald-300"
                    : "border border-amber-500/25 bg-amber-500/10 text-amber-300"
                }`}
              >
                <span className="inline-flex items-center gap-1.5">
                  <Database className="h-3.5 w-3.5" />
                  {oracle.coverageNote}
                </span>
                <span className="font-mono uppercase">
                  Eval: {oracle.categoryLabel}
                  {oracle.bestMoveSan ? ` • Best: ${oracle.bestMoveSan}` : ""}
                </span>
              </div>
            )}

            <div className="mx-auto w-full max-w-[480px]">
              <Chess7Board
                fen={fen}
                orientation={selectedLesson.playerColor === "w" ? "white" : "black"}
                turnColor={chess.turn() === "w" ? "white" : "black"}
                movableColor={isTurnPlayer ? (selectedLesson.playerColor === "w" ? "white" : "black") : "none"}
                dests={dests}
                lastMove={lastMove}
                squareBadge={squareBadge}
                premovable={false}
                onMove={handlePlayerMove}
              />
            </div>

            {statusMsg && (
              <div className="rounded-2xl bg-slate-950/70 p-3 text-center text-xs font-bold text-emerald-300">
                {statusMsg}
              </div>
            )}

            {/* Top Oracle Continuations */}
            {oracle && oracle.moves.length > 0 && (
              <div className="rounded-2xl bg-slate-950/60 p-3 text-xs space-y-1.5">
                <div className="flex items-center gap-1.5 font-black uppercase text-slate-400">
                  <BookOpen className="h-3.5 w-3.5 text-cyan-400" />
                  {oracle.source === "SYZYGY" ? "Syzygy Optimal Moves" : "Stockfish 19 Top Lines"}
                </div>
                <div className="flex flex-wrap gap-2">
                  {oracle.moves.map((m) => (
                    <span
                      key={m.uci}
                      className="rounded-lg bg-white/10 px-2.5 py-1 font-mono text-[11px] text-slate-200"
                    >
                      <b className="text-white">{m.san}</b> ({m.label})
                    </span>
                  ))}
                </div>
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
