"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { Chess } from "chess.js";
import {
  detectChessEndgame,
  detectChessOpening,
  getLegalDestsMap,
} from "@chess7/chess-engine";
import {
  BookmarkPlus,
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  Copy,
  Download,
  GitBranch,
  RotateCcw,
  Share2,
  Sparkles,
  Undo2,
  Upload,
} from "lucide-react";
import { apiFetch } from "@/lib/api";
import { resolveUniversalChessImport } from "@/lib/importMatch";
import { Chess7Board, type SquareBadge } from "@/components/Chess7Board";
import { ChessComMoveTable } from "@/components/ChessComMoveTable";
import { KeyMomentsCoach } from "@/components/KeyMomentsCoach";
import { LabCoachWidget } from "@/components/LabCoachWidget";
import { ShareMatchModal } from "@/components/ShareMatchModal";
import {
  loadPositionBookmarks,
  removePositionBookmark,
  savePositionBookmark,
  type PositionBookmark,
} from "@/lib/starterCourses";
import {
  CLASSIFICATION_META,
  formatEvalLabel,
  useChessAnalysis,
  type AccuracyMode,
  type AnalysisEngineMode,
} from "@/lib/chessAnalysis";
import {
  evaluateRetryMove,
  markTrainingMistakeSolved,
  type KeyMoment,
  type TrainingMistakeItem,
} from "@/lib/keyMomentsCoach";
import {
  predictNextMoves,
  type MovePredictionResult,
  type PredictorRatingTier,
} from "@/lib/movePredictor";
import {
  INITIAL_STANDARD_FEN,
  addOrFollowMove,
  createMoveTreeFromMoves,
  exportMoveTreeToPgn,
  importPgnToMoveTree,
  getLastNodeInLine,
  getLineFromNode,
  getPathToNode,
  getTreeRows,
  toMoveRecords,
  type MoveTree,
} from "@/lib/moveTree";

function AnalysisContent() {
  const params = useSearchParams();
  const [moveTree, setMoveTree] = useState<MoveTree>(() =>
    createMoveTreeFromMoves(INITIAL_STANDARD_FEN, [])
  );
  const [currentNodeId, setCurrentNodeId] = useState<string>("root");

  const [flipped, setFlipped] = useState(false);
  const [engineMode, setEngineMode] = useState<AnalysisEngineMode>("STOCKFISH");
  const [analysisEnabled, setAnalysisEnabled] = useState(true);
  const [analysisDepth, setAnalysisDepth] = useState<13 | 17 | 21>(13);
  const [multiPv2, setMultiPv2] = useState(false);
  const [accuracyMode, setAccuracyMode] = useState<AccuracyMode>("STANDARD");
  const [pgnInput, setPgnInput] = useState("");
  const [predictorTier, setPredictorTier] = useState<PredictorRatingTier>("GM_2500");
  const [predictorPlayer, setPredictorPlayer] = useState("");
  const [showPredictorArrows, setShowPredictorArrows] = useState(false);
  const [prediction, setPrediction] = useState<MovePredictionResult | null>(null);
  const [predicting, setPredicting] = useState(false);

  // Post-Game Key Moments Coach Retry state
  const [activeRetryMoment, setActiveRetryMoment] = useState<KeyMoment | null>(null);
  const [activeTrainingId, setActiveTrainingId] = useState<string | null>(null);
  const [retryFeedback, setRetryFeedback] = useState<{ correct: boolean; message: string } | null>(
    null
  );
  const [retryBadge, setRetryBadge] = useState<SquareBadge | null>(null);

  // Save Branch Tree as Repertoire
  const [repName, setRepName] = useState("");
  const [repSide, setRepSide] = useState<"w" | "b">("w");
  const [repStatus, setRepStatus] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [showQuantumSplit, setShowQuantumSplit] = useState(false);
  const [moveViewMode, setMoveViewMode] = useState<"TABLE" | "TREE">("TABLE");
  const [quantumStep, setQuantumStep] = useState(1);
  const [importLoading, setImportLoading] = useState(false);
  const [importStatus, setImportStatus] = useState<{ ok: boolean; text: string } | null>(null);
  const [bookmarks, setBookmarks] = useState<PositionBookmark[]>([]);
  const [bookmarkSavedMsg, setBookmarkSavedMsg] = useState<string | null>(null);

  useEffect(() => {
    setBookmarks(loadPositionBookmarks());
  }, []);

  /** Shows another game or position. Leaves retry mode, which belongs to the old one. */
  const showTree = (tree: MoveTree, nodeId: string = tree.rootId) => {
    setMoveTree(tree);
    setCurrentNodeId(nodeId);
    setActiveRetryMoment(null);
    setActiveTrainingId(null);
    setRetryFeedback(null);
    setRetryBadge(null);
  };

  const handleSaveRepertoire = async () => {
    setRepStatus(null);
    const pgn = exportMoveTreeToPgn(moveTree);
    if (!pgn) {
      setRepStatus("Play or load moves first.");
      return;
    }
    try {
      await apiFetch("/api/repertoires", {
        method: "POST",
        body: JSON.stringify({
          name: repName.trim() || opening?.name || "My Opening Repertoire",
          side: repSide,
          tree: moveTree,
          pgn,
        }),
      });
      setRepStatus("Saved to Repertoire Trainer!");
      setRepName("");
    } catch (err) {
      setRepStatus(err instanceof Error ? err.message : "Login required to save repertoire.");
    }
  };

  const currentNode = moveTree.nodes[currentNodeId] ?? moveTree.nodes[moveTree.rootId];
  const lineNodes = useMemo(() => getLineFromNode(moveTree, currentNode.id), [moveTree, currentNode.id]);
  const lineRecords = useMemo(() => toMoveRecords(lineNodes), [lineNodes]);
  const rootPly = moveTree.nodes[moveTree.rootId]?.ply ?? 0;
  const analysis = useChessAnalysis(lineRecords, analysisDepth, engineMode, analysisEnabled, {
    multiPv2,
    accuracyMode,
    initialFen: moveTree.nodes[moveTree.rootId]?.fenAfter,
    initialPly: rootPly,
  });

  const treeRows = useMemo(() => getTreeRows(moveTree), [moveTree]);
  const mainLineRow = treeRows[0];
  const isOnMainLine = useMemo(() => {
    if (currentNode.id === moveTree.rootId) return true;
    return mainLineRow?.nodes.some((n) => n.id === currentNode.id) ?? true;
  }, [currentNode.id, moveTree.rootId, mainLineRow]);

  const applyImportedPgn = (rawPgn: string, targetPly?: number) => {
    const nextTree = importPgnToMoveTree(rawPgn);
    if (!nextTree) return false;
    const root = nextTree.nodes[nextTree.rootId];
    if (!root || (root.children.length === 0 && root.fenAfter === INITIAL_STANDARD_FEN)) return false;
    if (typeof targetPly === "number" && Number.isFinite(targetPly) && targetPly >= 0) {
      let cursor = nextTree.rootId;
      for (let i = 0; i < targetPly; i++) {
        const nextId = nextTree.nodes[cursor]?.children[0];
        if (!nextId) break;
        cursor = nextId;
      }
      showTree(nextTree, cursor);
    } else {
      showTree(nextTree, getLastNodeInLine(nextTree, nextTree.rootId));
    }
    return true;
  };

  const handleUniversalImport = async (rawInput: string) => {
    const trimmed = rawInput.trim();
    if (!trimmed) return;
    setImportLoading(true);
    setImportStatus(null);
    try {
      const res = await resolveUniversalChessImport(trimmed, (url) =>
        apiFetch<{ source: string; pgn: string; ply?: number; title?: string }>(
          "/api/games/import",
          {
            method: "POST",
            body: JSON.stringify({ input: url }),
          }
        )
      );
      if (res.pgn) {
        const ok = applyImportedPgn(res.pgn, res.ply);
        if (!ok) throw new Error("Parsed PGN had no valid moves.");
        setImportStatus({
          ok: true,
          text: `Loaded ${res.title || res.formatLabel}!`,
        });
      } else if (res.fen) {
        const nextTree = createMoveTreeFromMoves(res.fen, []);
        showTree(nextTree);
        setImportStatus({ ok: true, text: `Loaded ${res.formatLabel}!` });
      }
      setPgnInput("");
    } catch (err) {
      setImportStatus({
        ok: false,
        text: err instanceof Error ? err.message : "Failed to import match.",
      });
    } finally {
      setImportLoading(false);
    }
  };

  useEffect(() => {
    const p = params.get("pgn");
    const fenParam = params.get("fen");
    const plyParam = params.get("ply");
    const urlParam = params.get("url");
    const textParam = params.get("text");
    const targetPly = plyParam !== null ? Number.parseInt(plyParam, 10) : NaN;

    if (p) {
      let loaded = false;
      try {
        loaded = applyImportedPgn(p, Number.isNaN(targetPly) ? undefined : targetPly);
      } catch {
        // Not a readable PGN.
      }
      if (!loaded) setImportStatus({ ok: false, text: "The game in this link could not be read." });
    } else if (fenParam) {
      try {
        showTree(createMoveTreeFromMoves(new Chess(fenParam).fen(), []));
      } catch {
        setImportStatus({ ok: false, text: "The position in this link is not valid." });
      }
    } else if (urlParam || textParam) {
      void handleUniversalImport(urlParam || textParam || "");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [params]);

  const currentPly = currentNode.ply;
  const activeMove = currentNode.id === moveTree.rootId ? null : currentNode;
  const displayFen = currentNode.fenAfter;
  const currentEval = analysis.evalsByPly[currentPly];
  /** The player may leave the retry position to look around; there the board works as usual. */
  const inRetry = activeRetryMoment !== null && activeRetryMoment.fenBefore === displayFen;

  useEffect(() => {
    let cancelled = false;
    setPredicting(true);
    setPrediction(null);
    // Short wait, so stepping quickly through a game does not flood the database.
    const timer = setTimeout(() => {
      void predictNextMoves(displayFen, {
        tier: predictorTier,
        playerUsername: predictorPlayer,
      }).then((res) => {
        if (!cancelled) {
          setPrediction(res);
          setPredicting(false);
        }
      });
    }, 300);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [displayFen, predictorTier, predictorPlayer]);

  const playExploreMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (activeRetryMoment && inRetry) {
      const check = evaluateRetryMove(activeRetryMoment, from, to, promotion);
      setRetryFeedback({ correct: check.correct, message: check.message });
      if (check.legal) {
        setRetryBadge({
          square: to,
          symbol: check.correct ? "★" : "×",
          label: check.correct ? "Best Move" : "Try Again",
          bgClass: check.correct ? "bg-[#81b64c] text-white" : "bg-[#ca3431] text-white",
        });
      }
      if (check.correct && activeTrainingId) {
        markTrainingMistakeSolved(activeTrainingId);
      }
      return;
    }
    const res = addOrFollowMove(moveTree, currentNode.id, { from, to, promotion });
    if (res) {
      setMoveTree(res.tree);
      setCurrentNodeId(res.nodeId);
    }
  };

  /** Goes to a ply of the line on screen, which may be a branch. */
  const navigateToPly = (targetPly: number) => {
    if (targetPly <= rootPly) {
      setCurrentNodeId(moveTree.rootId);
      return;
    }
    const found = lineNodes.find((n) => n.ply === targetPly);
    if (found) setCurrentNodeId(found.id);
  };

  const exitVariation = () => {
    setCurrentNodeId(getLastNodeInLine(moveTree, moveTree.rootId));
  };

  const dests = getLegalDestsMap("standard", displayFen);
  // While the player is looking for the best move, the page must not show it.
  const hideAnswer = inRetry && !retryFeedback?.correct;
  const bestUci = hideAnswer ? null : currentEval?.bestMoveUci;

  // Color-coded arrows for explored branches, predictor probabilities, and Stockfish best move
  const arrows: Array<{ orig: string; dest: string; brush: string }> = [];
  if (!hideAnswer && showPredictorArrows && prediction?.predictions.length) {
    const predBrushes = ["green", "blue", "yellow"];
    prediction.predictions.slice(0, 3).forEach((pm, i) => {
      if (pm.uci.length >= 4) {
        arrows.push({
          orig: pm.uci.slice(0, 2),
          dest: pm.uci.slice(2, 4),
          brush: predBrushes[i % predBrushes.length],
        });
      }
    });
  } else if (bestUci && bestUci.length >= 4) {
    arrows.push({ orig: bestUci.slice(0, 2), dest: bestUci.slice(2, 4), brush: "green" });
  }
  currentNode.children.slice(1).forEach((childId, i) => {
    const child = moveTree.nodes[childId];
    if (!child) return;
    const brushes = ["blue", "yellow", "red"];
    arrows.push({ orig: child.from, dest: child.to, brush: brushes[i % brushes.length] });
  });

  const pathToCurrent = useMemo(() => getPathToNode(moveTree, currentNode.id), [moveTree, currentNode.id]);
  const opening = detectChessOpening(toMoveRecords(pathToCurrent));
  const endgame = detectChessEndgame(displayFen);
  const winWhite = Math.max(4, Math.min(96, currentEval?.winPctWhite ?? 50));

  // The table counts moves from the start of the line, not from the start of the original game.
  const tableAnalysis = Object.fromEntries(
    Object.entries(analysis.analyzedMoves).map(([ply, m]) => [Number(ply) - rootPly, m])
  );

  const evalPlies = Object.keys(analysis.evalsByPly)
    .map(Number)
    .sort((a, b) => a - b);
  const graphPoints =
    evalPlies.length > 1
      ? evalPlies
        .map((p, idx) => {
          const x = (idx / Math.max(1, evalPlies.length - 1)) * 280;
          const y = 56 - ((analysis.evalsByPly[p]?.winPctWhite ?? 50) / 100) * 52;
          return `${x.toFixed(1)},${y.toFixed(1)}`;
        })
        .join(" ")
      : "0,28 280,28";

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl font-black text-white">Analysis Studio</h1>
          <p className="text-xs text-slate-400">
            Stockfish 19 NNUE + Lichess Cloud Eval • Alternate Line Explorer • Opening Explorer • Syzygy 7-Piece
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setAnalysisEnabled((v) => !v)}
            className={`rounded-xl px-3 py-1.5 text-xs font-black transition ${
              analysisEnabled
                ? "bg-emerald-400/20 text-emerald-300 ring-1 ring-emerald-400/40"
                : "bg-white/10 text-slate-400"
            }`}
          >
            Analysis: {analysisEnabled ? "ON" : "OFF"}
          </button>
          <select
            value={
              engineMode === "LICHESS"
                ? "LICHESS"
                : analysisDepth === 21
                  ? "SF21"
                  : analysisDepth === 17
                    ? "SF17"
                    : "SF13"
            }
            onChange={(e) => {
              const v = e.target.value;
              if (v === "LICHESS") {
                setEngineMode("LICHESS");
              } else if (v === "SF21") {
                setEngineMode("STOCKFISH");
                setAnalysisDepth(21);
              } else if (v === "SF17") {
                setEngineMode("STOCKFISH");
                setAnalysisDepth(17);
              } else {
                setEngineMode("STOCKFISH");
                setAnalysisDepth(13);
              }
            }}
            title="Depth 13 is fast for full games. Depth 21 runs locally in browser WASM and takes much longer (3–12s per move)."
            aria-label="Analysis Engine Model"
            className="rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs font-bold text-white outline-none"
          >
            <option value="SF13">Stockfish 19 Lite (d13)</option>
            <option value="SF17">Stockfish 19 Deep (d17)</option>
            <option value="SF21">Stockfish 19 Ultra (d21 • Slow)</option>
            <option value="LICHESS">Lichess Cloud (NNUE)</option>
          </select>
          <button
            type="button"
            onClick={() => setMultiPv2((v) => !v)}
            title="Verify Great (!) & Brilliant (!!) moves with 2-line MultiPV check"
            className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
              multiPv2
                ? "bg-cyan-400 text-slate-950"
                : "border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            MultiPV-2 (! / !!)
          </button>
          <button
            type="button"
            onClick={() => setAccuracyMode((m) => (m === "STANDARD" ? "WEIGHTED" : "STANDARD"))}
            title="Toggle between Standard Lichess accuracy and Volatility-Weighted (CAPS-style) accuracy"
            className={`rounded-xl px-2.5 py-1.5 text-xs font-bold transition ${
              accuracyMode === "WEIGHTED"
                ? "bg-amber-400 text-slate-950"
                : "border border-white/15 bg-white/5 text-slate-300 hover:bg-white/10"
            }`}
          >
            Accuracy: {accuracyMode === "WEIGHTED" ? "Weighted" : "Standard"}
          </button>
          <button
            type="button"
            onClick={() => {
              const fresh = createMoveTreeFromMoves(INITIAL_STANDARD_FEN, []);
              showTree(fresh);
              setImportStatus(null);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>

      {analysisEnabled && engineMode === "STOCKFISH" && analysisDepth === 21 && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-2.5 text-xs text-amber-200">
          <span>
            ⚠️ <strong>Depth 21 (Ultra)</strong> runs locally in single-threaded browser WASM and can take{" "}
            <strong>3–12s per move</strong> (several minutes for a full game). Best for inspecting critical positions.
          </span>
          <button
            type="button"
            onClick={() => setAnalysisDepth(13)}
            className="rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950 hover:bg-amber-300"
          >
            Switch to Fast (d13)
          </button>
        </div>
      )}

      {!isOnMainLine && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-cyan-400/40 bg-cyan-500/10 px-4 py-2.5 text-xs">
          <div className="flex items-center gap-2 font-bold text-cyan-200">
            <GitBranch className="h-4 w-4 text-cyan-300" />
            Exploring Branch ({currentNode.moveNumber}
            {currentNode.color === "w" ? "." : "..."}
            {currentNode.san}) — Main line &amp; all branches are preserved!
          </div>
          <button
            type="button"
            onClick={exitVariation}
            className="inline-flex items-center gap-1 rounded-xl bg-cyan-400 px-3 py-1.5 font-black text-slate-950 hover:bg-cyan-300"
          >
            <Undo2 className="h-3.5 w-3.5" /> Return to Main Line
          </button>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="flex flex-col items-center gap-2 lg:col-span-6">
          <div className="flex w-full max-w-[512px] items-stretch gap-2">
            {/* Vertical Eval Bar — matched strictly to board height */}
            <div className="relative flex w-7 shrink-0 flex-col overflow-hidden rounded-lg border border-white/20 bg-slate-900">
              <div className="w-full flex-1 bg-slate-900" />
              <div className="w-full bg-white transition-all duration-300" style={{ height: `${winWhite}%` }} />
              <span
                className={`absolute left-0 right-0 text-center text-[9px] font-black ${winWhite >= 50 ? "bottom-1 text-slate-900" : "top-1 text-white"
                  }`}
              >
                {formatEvalLabel(currentEval)}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <Chess7Board
                fen={displayFen}
                orientation={flipped ? "black" : "white"}
                turnColor={displayFen.split(" ")[1] === "b" ? "black" : "white"}
                movableColor="both"
                dests={dests}
                arrows={arrows}
                showHeatmap={showHeatmap}
                lastMove={activeMove ? [activeMove.from, activeMove.to] : null}
                squareBadge={(() => {
                  if (inRetry && retryBadge) return retryBadge;
                  if (!activeMove) return null;
                  const analyzed = analysis.analyzedMoves[currentPly];
                  if (!analyzed) return null;
                  const meta = CLASSIFICATION_META[analyzed.classification];
                  return {
                    square: activeMove.to,
                    symbol: meta.symbol,
                    label: meta.label,
                    bgClass: meta.boardBadgeClass,
                  };
                })()}
                onMove={(from, to, promotion) => playExploreMove(from, to, promotion)}
              />
            </div>
          </div>

          {showQuantumSplit && !hideAnswer && (() => {
            const pvMoves = currentEval?.pvUci ?? (currentEval?.bestMoveUci ? [currentEval.bestMoveUci] : []);
            const qChess = new Chess(displayFen);
            let qLastMove: [string, string] | null = null;
            const qSans: string[] = [];
            for (let i = 0; i < Math.min(quantumStep, pvMoves.length); i++) {
              const uci = pvMoves[i];
              try {
                const mv = qChess.move({
                  from: uci.slice(0, 2),
                  to: uci.slice(2, 4),
                  promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
                });
                qLastMove = [mv.from, mv.to];
                qSans.push(mv.san);
              } catch {
                break;
              }
            }
            return (
              <div className="rounded-2xl border border-purple-400/35 bg-purple-500/10 p-3 text-xs">
                <div className="mb-2 flex items-center justify-between">
                  <span className="font-black text-purple-200">
                    Quantum &quot;What-If&quot; Best Line ({qSans.join(" ") || "Start"})
                  </span>
                  <div className="flex items-center gap-1.5">
                    <button
                      type="button"
                      onClick={() => setQuantumStep((s) => Math.max(0, s - 1))}
                      className="rounded bg-white/10 px-2 py-0.5 font-bold text-white"
                    >
                      &lt;
                    </button>
                    <button
                      type="button"
                      onClick={() => setQuantumStep((s) => Math.min(pvMoves.length, s + 1))}
                      className="rounded bg-white/10 px-2 py-0.5 font-bold text-white"
                    >
                      &gt;
                    </button>
                  </div>
                </div>
                <div className="mx-auto max-w-[260px]">
                  <Chess7Board
                    fen={qChess.fen()}
                    orientation={flipped ? "black" : "white"}
                    movableColor="none"
                    lastMove={qLastMove}
                  />
                </div>
              </div>
            );
          })()}

          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white"
            >
              ⇄ Flip Board
            </button>
            <button
              type="button"
              onClick={() => setShowHeatmap((h) => !h)}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold ${showHeatmap ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-white"
                }`}
            >
              {showHeatmap ? "Heatmap: ON" : "Control Heatmap"}
            </button>
            <button
              type="button"
              onClick={() => {
                setQuantumStep(1);
                setShowQuantumSplit((s) => !s);
              }}
              className={`rounded-xl px-3 py-1.5 text-xs font-bold ${showQuantumSplit ? "bg-purple-400 text-slate-950" : "bg-white/10 text-white"
                }`}
            >
              {showQuantumSplit ? "Split What-If: ON" : "Quantum Split"}
            </button>
            <Link
              href={`/play?mode=bot&fen=${encodeURIComponent(displayFen)}`}
              className="rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-300"
            >
              Play From Here vs Bot →
            </Link>
            <button
              type="button"
              onClick={() => {
                const label = opening?.name || `Position (${currentNode.san || "Start"})`;
                setBookmarks(savePositionBookmark(label, displayFen));
                setBookmarkSavedMsg("Bookmarked!");
                setTimeout(() => setBookmarkSavedMsg(null), 1800);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400/20 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400/30"
            >
              <BookmarkPlus className="h-3.5 w-3.5" />
              {bookmarkSavedMsg ?? "Bookmark"}
            </button>
            {bestUci && bestUci.length >= 4 && (
              <button
                type="button"
                onClick={() =>
                  playExploreMove(
                    bestUci.slice(0, 2),
                    bestUci.slice(2, 4),
                    (bestUci[4] as "q" | "r" | "b" | "n" | undefined)
                  )
                }
                className="inline-flex items-center gap-1 rounded-xl bg-emerald-500/20 px-3 py-1.5 text-xs font-bold text-emerald-300 hover:bg-emerald-500/30"
              >
                <Sparkles className="h-3.5 w-3.5" /> Play Best ({currentEval?.bestMoveSan})
              </button>
            )}
          </div>

          {bookmarks.length > 0 && (
            <div className="mt-2 flex flex-wrap items-center gap-1.5 rounded-xl border border-amber-400/20 bg-amber-400/5 px-3 py-2 text-[11px]">
              <span className="font-black uppercase text-amber-300">Tabiya Bookmarks:</span>
              {bookmarks.slice(0, 6).map((b) => (
                <span
                  key={b.id}
                  className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-0.5 text-slate-200"
                >
                  <button
                    type="button"
                    onClick={() => {
                      const tree = createMoveTreeFromMoves(b.fen, []);
                      showTree(tree);
                    }}
                    className="font-bold hover:text-amber-300"
                  >
                    {b.label}
                  </button>
                  <button
                    type="button"
                    onClick={() => setBookmarks(removePositionBookmark(b.id))}
                    className="text-slate-400 hover:text-rose-300"
                    title="Remove bookmark"
                  >
                    ×
                  </button>
                </span>
              ))}
            </div>
          )}
        </div>

        <div className="min-w-0 space-y-4 lg:col-span-6">
          {/* Accuracy & Opening/Endgame Badges */}
          <div className="grid grid-cols-2 gap-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs">
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">White Accuracy</div>
              <div className="text-xl font-black text-amber-300">
                {analysis.whiteAccuracy > 0 ? `${analysis.whiteAccuracy}%` : "—"}
              </div>
            </div>
            <div>
              <div className="text-[10px] font-bold uppercase text-slate-400">Black Accuracy</div>
              <div className="text-xl font-black text-cyan-300">
                {analysis.blackAccuracy > 0 ? `${analysis.blackAccuracy}%` : "—"}
              </div>
            </div>
            <div className="col-span-2 rounded-xl border border-white/10 bg-slate-950/60 p-2">
              <svg viewBox="0 0 280 60" className="h-12 w-full">
                <line x1="0" y1="30" x2="280" y2="30" stroke="rgba(255,255,255,0.15)" strokeDasharray="3 3" />
                <polyline fill="none" stroke="#fbbf24" strokeWidth="2" points={graphPoints} />
              </svg>
            </div>
            {opening && (
              <div className="col-span-2 rounded-xl bg-blue-500/15 px-3 py-1.5 font-bold text-blue-200">
                📖 {opening.eco}: {opening.name}
              </div>
            )}
            {endgame && (
              <div className="col-span-2 rounded-xl bg-purple-500/15 px-3 py-1.5 font-bold text-purple-200">
                ♟️ Endgame: {endgame}
              </div>
            )}
          </div>

          {/* Chess Branching Diagram — Main Line & Multi-Branch Variations */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="mb-2 flex flex-wrap items-center justify-between gap-2 text-xs font-bold text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-cyan-300" />
                {isOnMainLine ? "Main Line" : "Branch Line"} (
                {analysis.isAnalyzing ? `Analyzing ${analysis.progress}%` : "Complete"})
              </span>
              <div className="flex items-center gap-2">
                {!hideAnswer && currentEval?.bestMoveSan && (
                  <span className="text-emerald-400">Best: {currentEval.bestMoveSan}</span>
                )}
                <div className="inline-flex rounded-lg bg-slate-900 p-0.5 text-[10px]">
                  <button
                    type="button"
                    onClick={() => setMoveViewMode("TABLE")}
                    className={`rounded-md px-2 py-0.5 font-black ${
                      moveViewMode === "TABLE" ? "bg-amber-400 text-slate-950" : "text-slate-300"
                    }`}
                  >
                    Table
                  </button>
                  <button
                    type="button"
                    onClick={() => setMoveViewMode("TREE")}
                    className={`rounded-md px-2 py-0.5 font-black ${
                      moveViewMode === "TREE" ? "bg-amber-400 text-slate-950" : "text-slate-300"
                    }`}
                  >
                    Tree
                  </button>
                </div>
              </div>
            </div>

            {moveViewMode === "TABLE" ? (
              <ChessComMoveTable
                moves={lineNodes.map((n) => ({
                  ply: n.ply - rootPly,
                  moveNumber: n.moveNumber,
                  color: n.color,
                  san: n.san,
                  fenAfter: n.fenAfter,
                }))}
                activePly={currentNode.ply - rootPly}
                openingName={opening?.name ?? null}
                analyzedMoves={tableAnalysis}
                onSelectPly={(movesFromStart) => navigateToPly(movesFromStart + rootPly)}
              />
            ) : (
              <>
            <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1 font-mono text-xs">
              {treeRows.map((row) => (
                <div
                  key={row.id}
                  style={{ paddingLeft: `${row.depth * 14}px` }}
                  className="flex flex-wrap items-center gap-1"
                >
                  {row.isMainLine ? (
                    <button
                      type="button"
                      onClick={() => setCurrentNodeId(moveTree.rootId)}
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${currentNode.id === moveTree.rootId
                        ? "bg-amber-400 text-slate-950"
                        : "bg-white/10 text-slate-300 hover:bg-white/20"
                        }`}
                    >
                      start
                    </button>
                  ) : (
                    <span className="font-black" style={{ color: row.branchColor }}>
                      ↳
                    </span>
                  )}

                  {row.nodes.map((m) => {
                    const isOnActivePath = lineNodes.some((ln) => ln.id === m.id);
                    const am = isOnActivePath ? analysis.analyzedMoves[m.ply] : undefined;
                    const meta = am ? CLASSIFICATION_META[am.classification] : null;
                    const isSelected = currentNode.id === m.id;
                    return (
                      <React.Fragment key={m.id}>
                        <span className="text-slate-500">→</span>
                        <button
                          type="button"
                          onClick={() => setCurrentNodeId(m.id)}
                          style={!isSelected && !row.isMainLine ? { color: row.branchColor } : undefined}
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-bold transition ${isSelected
                            ? "bg-amber-400 text-slate-950"
                            : "bg-white/10 text-slate-200 hover:bg-white/20"
                            }`}
                        >
                          <span>
                            {m.moveNumber}
                            {m.color === "w" ? "." : "..."}
                            {m.san}
                          </span>
                          {meta && (
                            <span className={`rounded px-1 text-[9px] font-black ${meta.badgeClass}`}>
                              {meta.symbol}
                            </span>
                          )}
                        </button>
                      </React.Fragment>
                    );
                  })}
                </div>
              ))}
            </div>
            <div className="mt-3 grid grid-cols-4 gap-1.5">
              <button
                type="button"
                onClick={() => setCurrentNodeId(moveTree.rootId)}
                className="flex justify-center rounded-lg bg-white/10 py-1.5"
              >
                <ChevronFirst className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => currentNode.parentId && setCurrentNodeId(currentNode.parentId)}
                className="flex justify-center rounded-lg bg-white/10 py-1.5"
              >
                <ChevronLeft className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => currentNode.children[0] && setCurrentNodeId(currentNode.children[0])}
                className="flex justify-center rounded-lg bg-white/10 py-1.5"
              >
                <ChevronRight className="h-4 w-4" />
              </button>
              <button
                type="button"
                onClick={() => setCurrentNodeId(getLastNodeInLine(moveTree, currentNode.id))}
                className="flex justify-center rounded-lg bg-white/10 py-1.5"
              >
                <ChevronLast className="h-4 w-4" />
              </button>
            </div>
              </>
            )}

            {/* Save MoveTree as Spaced-Repetition Repertoire */}
            <div className="mt-3 space-y-2 border-t border-white/10 pt-3 text-xs">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="font-extrabold uppercase text-cyan-300">
                  Save Branches to Repertoire Trainer
                </span>
                <div className="flex items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => {
                      const clsMap: Record<number, string> = {};
                      for (const [k, v] of Object.entries(analysis.analyzedMoves)) {
                        clsMap[Number(k)] = v.classification;
                      }
                      const pgn = exportMoveTreeToPgn(moveTree, { classificationsByPly: clsMap });
                      if (pgn) {
                        void navigator.clipboard?.writeText(pgn);
                        setRepStatus("Multi-branch PGN copied!");
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/20"
                  >
                    <Copy className="h-3 w-3" /> Copy PGN
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const clsMap: Record<number, string> = {};
                      for (const [k, v] of Object.entries(analysis.analyzedMoves)) {
                        clsMap[Number(k)] = v.classification;
                      }
                      const pgn = exportMoveTreeToPgn(moveTree, { classificationsByPly: clsMap });
                      if (!pgn) return;
                      const blob = new Blob([pgn], { type: "application/x-chess-pgn;charset=utf-8" });
                      const url = URL.createObjectURL(blob);
                      const a = document.createElement("a");
                      a.href = url;
                      a.download = "chess7-analysis.pgn";
                      a.click();
                      URL.revokeObjectURL(url);
                      setRepStatus("Downloaded chess7-analysis.pgn!");
                    }}
                    className="inline-flex items-center gap-1 rounded-lg bg-cyan-500/20 px-2 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/30"
                  >
                    <Download className="h-3 w-3" /> Download .pgn
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowShareModal(true)}
                    className="inline-flex items-center gap-1 rounded-lg bg-amber-400/20 px-2 py-1 text-[10px] font-bold text-amber-200 hover:bg-amber-400/30"
                  >
                    <Share2 className="h-3 w-3" /> Share
                  </button>
                </div>
              </div>
              <div className="flex flex-wrap gap-1.5">
                <input
                  value={repName}
                  onChange={(e) => setRepName(e.target.value)}
                  placeholder="Repertoire name..."
                  className="w-full rounded-lg bg-slate-900 px-2.5 py-1.5 text-[11px] text-white outline-none sm:w-auto sm:flex-1"
                />
                <select
                  value={repSide}
                  onChange={(e) => setRepSide(e.target.value as "w" | "b")}
                  className="rounded-lg bg-slate-900 px-2 py-1.5 text-[11px] font-bold text-white outline-none"
                >
                  <option value="w">White</option>
                  <option value="b">Black</option>
                </select>
                <button
                  type="button"
                  onClick={() => void handleSaveRepertoire()}
                  className="inline-flex items-center gap-1 rounded-lg bg-cyan-400 px-3 py-1.5 text-[11px] font-black text-slate-950 hover:bg-cyan-300"
                >
                  <BookmarkPlus className="h-3.5 w-3.5" /> Save
                </button>
                <Link
                  href="/repertoires"
                  className="rounded-lg bg-white/10 px-2.5 py-1.5 text-[11px] font-bold text-amber-300 hover:bg-white/20"
                >
                  Train →
                </Link>
              </div>
              {repStatus && <div className="text-[11px] font-bold text-emerald-300">{repStatus}</div>}
            </div>
          </div>

          {/* Full-Match Human Move Predictor (Opening DB -> Lichess DB -> Syzygy -> Stockfish Softmax) */}
          <div className="space-y-3 rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <div className="font-extrabold uppercase text-amber-300">
                  Next Move Predictor (Full Match)
                </div>
                <div className="text-[10px] text-slate-400">
                  {predicting ? "Calculating probabilities..." : prediction?.sourceLabel ?? "Ready"}
                </div>
              </div>
              <div className="flex items-center gap-1">
                {(
                  [
                    { id: "CLUB_1400", label: "1400" },
                    { id: "EXPERT_2000", label: "2000" },
                    { id: "GM_2500", label: "2500+ GM" },
                  ] as const
                ).map((t) => (
                  <button
                    key={t.id}
                    type="button"
                    onClick={() => setPredictorTier(t.id)}
                    className={`rounded-lg px-2 py-1 text-[10px] font-black ${predictorTier === t.id
                      ? "bg-amber-400 text-slate-950"
                      : "bg-white/10 text-slate-300 hover:bg-white/20"
                      }`}
                  >
                    {t.label}
                  </button>
                ))}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              <input
                value={predictorPlayer}
                onChange={(e) => setPredictorPlayer(e.target.value)}
                placeholder="Optional Lichess player (e.g. DrNykterstein)"
                className="min-w-0 flex-1 rounded-lg bg-slate-900/90 px-2.5 py-1.5 text-[11px] text-white outline-none placeholder:text-slate-500"
              />
              <button
                type="button"
                onClick={() => setShowPredictorArrows((v) => !v)}
                className={`rounded-lg px-2.5 py-1.5 text-[10px] font-black ${showPredictorArrows
                  ? "bg-cyan-400 text-slate-950"
                  : "bg-white/10 text-slate-300 hover:bg-white/20"
                  }`}
              >
                {showPredictorArrows ? "Prob Arrows: ON" : "Prob Arrows: OFF"}
              </button>
            </div>

            {(() => {
              const actualNext = currentNode.children[0] ? moveTree.nodes[currentNode.children[0]] : null;
              const matchIdx =
                actualNext && prediction?.predictions
                  ? prediction.predictions.findIndex((p) => p.uci === actualNext.uci)
                  : -1;
              if (!actualNext || matchIdx < 0) return null;
              return (
                <div className="rounded-xl bg-emerald-500/15 px-3 py-1.5 text-[11px] font-bold text-emerald-300">
                  Actual move <strong>{actualNext.san}</strong> was #{matchIdx + 1} predicted (
                  {prediction!.predictions[matchIdx].probability.toFixed(1)}%)
                </div>
              );
            })()}

            <div className="space-y-1.5">
              {hideAnswer ? (
                <div className="text-[11px] text-slate-400">Hidden while you look for the best move.</div>
              ) : prediction?.predictions.length ? (
                prediction.predictions.map((pm, idx) => (
                  <button
                    key={pm.uci}
                    type="button"
                    onClick={() =>
                      playExploreMove(
                        pm.uci.slice(0, 2),
                        pm.uci.slice(2, 4),
                        pm.uci[4] as "q" | "r" | "b" | "n" | undefined
                      )
                    }
                    className="flex w-full items-center gap-2 rounded-lg px-2 py-1.5 text-left transition hover:bg-white/10"
                  >
                    <span className="w-4 text-[10px] font-bold text-slate-500">#{idx + 1}</span>
                    <span className="w-12 font-extrabold text-amber-300">{pm.san}</span>
                    <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                      <div
                        className={idx === 0 ? "bg-emerald-400" : idx === 1 ? "bg-cyan-400" : "bg-amber-400"}
                        style={{ width: `${Math.min(100, pm.probability)}%` }}
                      />
                    </div>
                    <span className="w-12 text-right font-mono text-[11px] font-black text-white">
                      {pm.probability.toFixed(1)}%
                    </span>
                    <span className="w-14 text-right font-mono text-[10px] text-slate-400">
                      {pm.evalLabel ?? (pm.games ? `${pm.games}g` : "")}
                    </span>
                  </button>
                ))
              ) : (
                <div className="text-[11px] text-slate-400">
                  {predicting ? "Analyzing candidate moves..." : "No legal moves available."}
                </div>
              )}
            </div>
          </div>

          {/* Universal Match / URL / PGN / FEN / UCI Importer */}
          <div
            onDragOver={(e) => e.preventDefault()}
            onDrop={(e) => {
              e.preventDefault();
              const file = e.dataTransfer.files?.[0];
              if (file) {
                void file.text().then((txt) => handleUniversalImport(txt));
              }
            }}
            className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3 text-xs"
          >
            <div className="flex items-center justify-between">
              <span className="font-extrabold uppercase tracking-wider text-amber-300">
                Import Match (URL / PGN / FEN / UCI)
              </span>
              <label className="inline-flex cursor-pointer items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/20">
                <Upload className="h-3 w-3" /> .pgn File
                <input
                  type="file"
                  accept=".pgn,.txt,application/x-chess-pgn,text/plain"
                  className="hidden"
                  onChange={(e) => {
                    const file = e.target.files?.[0];
                    if (file) {
                      void file.text().then((txt) => handleUniversalImport(txt));
                    }
                    e.target.value = "";
                  }}
                />
              </label>
            </div>
            <div className="flex gap-2">
              <input
                value={pgnInput}
                onChange={(e) => setPgnInput(e.target.value)}
                onKeyDown={(e) => {
                  if (e.key === "Enter") void handleUniversalImport(pgnInput);
                }}
                placeholder="Paste Chess.com / Lichess link, PGN, FEN, or UCI moves..."
                className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white outline-none"
              />
              <button
                type="button"
                disabled={importLoading || !pgnInput.trim()}
                onClick={() => void handleUniversalImport(pgnInput)}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 disabled:opacity-50"
              >
                {importLoading ? "Loading..." : "Analyze"}
              </button>
            </div>
            {importStatus && (
              <div
                className={`text-[11px] font-bold ${importStatus.ok ? "text-emerald-300" : "text-rose-300"
                  }`}
              >
                {importStatus.text}
              </div>
            )}
          </div>

          {/* Post-Game Key Moments Coach */}
          <KeyMomentsCoach
            moves={lineRecords}
            analysis={analysis}
            activeRetryMoment={activeRetryMoment}
            activeTrainingId={activeTrainingId}
            retryFeedback={retryFeedback}
            onNavigateToPly={navigateToPly}
            onStartRetry={(m) => {
              setActiveRetryMoment(m);
              setActiveTrainingId(null);
              setRetryFeedback(null);
              setRetryBadge(null);
            }}
            onLoadTrainingItem={(item: TrainingMistakeItem) => {
              const nextTree = createMoveTreeFromMoves(item.fen, []);
              showTree(nextTree);
              const trainingMoment: KeyMoment = {
                id: item.id,
                ply: 1,
                moveNumber: 1,
                color: item.color,
                playedSan: item.playedSan,
                playedUci: "",
                bestMoveSan: item.bestMoveSan,
                bestMoveUci: item.bestMoveUci,
                fenBefore: item.fen,
                classification: "BLUNDER",
                category: item.category,
                evalBeforeLabel: "0.0",
                evalAfterLabel: "0.0",
                winPctDrop: 0,
                educationalScore: 100,
                explanation: item.explanation,
              };
              setActiveRetryMoment(trainingMoment);
              setActiveTrainingId(item.id);
            }}
          />

          <LabCoachWidget
            fen={displayFen}
            evalSummary={hideAnswer ? undefined : `Eval: ${formatEvalLabel(currentEval)}${currentEval?.bestMoveSan ? `, Best: ${currentEval.bestMoveSan}` : ""}`}
          />
        </div>
      </div>

      <ShareMatchModal
        open={showShareModal}
        onClose={() => setShowShareModal(false)}
        shareUrl={
          typeof window !== "undefined"
            ? `${window.location.origin}/analysis?pgn=${encodeURIComponent(exportMoveTreeToPgn(moveTree) || "")}`
            : "/analysis"
        }
        fen={displayFen}
        initialFen={moveTree.nodes[moveTree.rootId]?.fenAfter}
        whiteName={moveTree.headers?.White || "White"}
        blackName={moveTree.headers?.Black || "Black"}
        result={moveTree.headers?.Result || "*"}
        variant={moveTree.headers?.Variant || "standard"}
        moves={lineNodes}
        currentPly={currentPly}
        defaultOrientation={flipped ? "black" : "white"}
      />
    </div>
  );
}

export default function AnalysisPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading Analysis Studio...</div>}>
      <AnalysisContent />
    </Suspense>
  );
}
