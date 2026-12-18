"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import { useSearchParams } from "next/navigation";
import { Chess } from "chess.js";
import {
  detectChessEndgame,
  detectChessOpening,
  getLegalDestsMap,
} from "@chess7/chess-engine";
import {
  ChevronFirst,
  ChevronLast,
  ChevronLeft,
  ChevronRight,
  GitBranch,
  RotateCcw,
  Sparkles,
  Undo2,
} from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { LabCoachWidget } from "@/components/LabCoachWidget";
import {
  CLASSIFICATION_META,
  fetchOpeningExplorer,
  fetchSyzygyTablebase,
  formatEvalLabel,
  useChessAnalysis,
  type AnalysisEngineMode,
  type ExplorerMove,
  type TablebaseResult,
} from "@/lib/chessAnalysis";
import {
  INITIAL_STANDARD_FEN,
  addOrFollowMove,
  createMoveTreeFromMoves,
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
  const [pgnInput, setPgnInput] = useState("");
  const [explorerMoves, setExplorerMoves] = useState<ExplorerMove[]>([]);
  const [tablebase, setTablebase] = useState<TablebaseResult | null>(null);

  const currentNode = moveTree.nodes[currentNodeId] ?? moveTree.nodes[moveTree.rootId];
  const lineNodes = useMemo(() => getLineFromNode(moveTree, currentNode.id), [moveTree, currentNode.id]);
  const lineRecords = useMemo(() => toMoveRecords(lineNodes), [lineNodes]);
  const analysis = useChessAnalysis(lineRecords, 13, engineMode);

  const treeRows = useMemo(() => getTreeRows(moveTree), [moveTree]);
  const mainLineRow = treeRows[0];
  const isOnMainLine = useMemo(() => {
    if (currentNode.id === moveTree.rootId) return true;
    return mainLineRow?.nodes.some((n) => n.id === currentNode.id) ?? true;
  }, [currentNode.id, moveTree.rootId, mainLineRow]);

  const loadPgnText = (raw: string) => {
    try {
      const c = new Chess();
      c.loadPgn(raw);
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
      const nextTree = createMoveTreeFromMoves(INITIAL_STANDARD_FEN, builtMoves);
      setMoveTree(nextTree);
      setCurrentNodeId(getLastNodeInLine(nextTree, nextTree.rootId));
    } catch {
      // ignore invalid PGN
    }
  };

  useEffect(() => {
    const p = params.get("pgn");
    const fenParam = params.get("fen");
    if (p) {
      loadPgnText(p);
    } else if (fenParam) {
      const nextTree = createMoveTreeFromMoves(fenParam, []);
      setMoveTree(nextTree);
      setCurrentNodeId(nextTree.rootId);
    }
  }, [params]);

  const currentPly = currentNode.ply;
  const activeMove = currentNode.id === moveTree.rootId ? null : currentNode;
  const displayFen = currentNode.fenAfter;
  const currentEval = analysis.evalsByPly[currentPly];

  useEffect(() => {
    let cancelled = false;
    void fetchOpeningExplorer(displayFen).then((res) => {
      if (!cancelled) setExplorerMoves(res?.moves?.slice(0, 6) ?? []);
    });
    void fetchSyzygyTablebase(displayFen).then((tb) => {
      if (!cancelled) setTablebase(tb);
    });
    return () => {
      cancelled = true;
    };
  }, [displayFen]);

  const playExploreMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    const res = addOrFollowMove(moveTree, currentNode.id, { from, to, promotion });
    if (res) {
      setMoveTree(res.tree);
      setCurrentNodeId(res.nodeId);
    }
  };

  const exitVariation = () => {
    setCurrentNodeId(getLastNodeInLine(moveTree, moveTree.rootId));
  };

  const dests = getLegalDestsMap("standard", displayFen);
  const bestUci = currentEval?.bestMoveUci;

  // Color-coded arrows for explored branches from the current position + Stockfish best move
  const arrows: Array<{ orig: string; dest: string; brush: string }> = [];
  if (bestUci && bestUci.length >= 4) {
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
        <div className="flex items-center gap-2">
          <div className="flex rounded-xl border border-white/10 bg-white/5 p-0.5 text-xs font-bold">
            <button
              type="button"
              onClick={() => setEngineMode("STOCKFISH")}
              className={`rounded-lg px-3 py-1.5 ${
                engineMode === "STOCKFISH" ? "bg-amber-400 text-slate-950" : "text-slate-300"
              }`}
            >
              Stockfish 19
            </button>
            <button
              type="button"
              onClick={() => setEngineMode("LICHESS")}
              className={`rounded-lg px-3 py-1.5 ${
                engineMode === "LICHESS" ? "bg-amber-400 text-slate-950" : "text-slate-300"
              }`}
            >
              Lichess Cloud
            </button>
          </div>
          <button
            type="button"
            onClick={() => {
              const fresh = createMoveTreeFromMoves(INITIAL_STANDARD_FEN, []);
              setMoveTree(fresh);
              setCurrentNodeId(fresh.rootId);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white"
          >
            <RotateCcw className="h-3.5 w-3.5" /> Reset
          </button>
        </div>
      </div>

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
                className={`absolute left-0 right-0 text-center text-[9px] font-black ${
                  winWhite >= 50 ? "bottom-1 text-slate-900" : "top-1 text-white"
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
                lastMove={activeMove ? [activeMove.from, activeMove.to] : null}
                squareBadge={(() => {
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

          <div className="flex flex-wrap justify-center gap-2">
            <button
              type="button"
              onClick={() => setFlipped((f) => !f)}
              className="rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white"
            >
              ⇄ Flip Board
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
        </div>

        <div className="space-y-4 lg:col-span-6">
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
            <div className="mb-2 flex items-center justify-between text-xs font-bold text-slate-400">
              <span className="inline-flex items-center gap-1.5">
                <GitBranch className="h-3.5 w-3.5 text-cyan-300" />
                {isOnMainLine ? "Main Line" : "Branch Line"} (
                {analysis.isAnalyzing ? `Analyzing ${analysis.progress}%` : "Complete"})
              </span>
              {currentEval?.bestMoveSan && (
                <span className="text-emerald-400">Best: {currentEval.bestMoveSan}</span>
              )}
            </div>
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
                      className={`rounded-md px-1.5 py-0.5 text-[11px] font-bold ${
                        currentNode.id === moveTree.rootId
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
                          className={`inline-flex items-center gap-1 rounded-md px-1.5 py-0.5 font-bold transition ${
                            isSelected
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
          </div>

          {/* Clickable Opening Explorer / Syzygy Tablebase to Test Alternate Moves */}
          {tablebase ? (
            <div className="rounded-2xl border border-purple-400/30 bg-purple-500/10 p-4 text-xs">
              <div className="mb-2 font-extrabold uppercase text-purple-200">
                Syzygy 7-Piece Tablebase (Click to Explore): {tablebase.category.toUpperCase()}
              </div>
              <div className="flex flex-wrap gap-2">
                {tablebase.moves.slice(0, 6).map((tm) => (
                  <button
                    key={tm.uci}
                    type="button"
                    onClick={() =>
                      playExploreMove(
                        tm.uci.slice(0, 2),
                        tm.uci.slice(2, 4),
                        tm.uci[4] as "q" | "r" | "b" | "n" | undefined
                      )
                    }
                    className="rounded-lg bg-white/10 px-2.5 py-1 font-bold text-white hover:bg-purple-400/30"
                  >
                    {tm.san} ({tm.category})
                  </button>
                ))}
              </div>
            </div>
          ) : explorerMoves.length > 0 ? (
            <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-4 text-xs">
              <div className="mb-2 font-extrabold uppercase text-slate-400">
                Lichess Masters Opening Explorer (Click a move to explore)
              </div>
              <div className="space-y-1.5">
                {explorerMoves.map((em) => {
                  const tot = Math.max(1, em.white + em.draws + em.black);
                  return (
                    <button
                      key={em.uci}
                      type="button"
                      onClick={() =>
                        playExploreMove(
                          em.uci.slice(0, 2),
                          em.uci.slice(2, 4),
                          em.uci[4] as "q" | "r" | "b" | "n" | undefined
                        )
                      }
                      className="flex w-full items-center gap-2 rounded-lg px-1.5 py-1 text-left hover:bg-white/10"
                    >
                      <span className="w-12 font-extrabold text-amber-300">{em.san}</span>
                      <div className="flex h-2.5 flex-1 overflow-hidden rounded-full bg-slate-800">
                        <div className="bg-white" style={{ width: `${(em.white / tot) * 100}%` }} />
                        <div className="bg-slate-400" style={{ width: `${(em.draws / tot) * 100}%` }} />
                        <div className="bg-slate-950" style={{ width: `${(em.black / tot) * 100}%` }} />
                      </div>
                      <span className="w-16 text-right text-[10px] text-slate-400">{tot} gms</span>
                    </button>
                  );
                })}
              </div>
            </div>
          ) : null}

          {/* PGN Import */}
          <div className="flex gap-2">
            <input
              value={pgnInput}
              onChange={(e) => setPgnInput(e.target.value)}
              placeholder="Paste PGN to analyze..."
              className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white outline-none"
            />
            <button
              type="button"
              onClick={() => loadPgnText(pgnInput)}
              className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
            >
              Load PGN
            </button>
          </div>

          <LabCoachWidget
            fen={displayFen}
            evalSummary={`Eval: ${formatEvalLabel(currentEval)}${currentEval?.bestMoveSan ? `, Best: ${currentEval.bestMoveSan}` : ""}`}
          />
        </div>
      </div>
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
