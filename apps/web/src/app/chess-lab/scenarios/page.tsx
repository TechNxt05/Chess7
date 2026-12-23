"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  Eraser,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CustomGridBoard, CustomPieceImage } from "@/components/CustomGridBoard";
import { useChess7Theme } from "@/components/ThemeContext";
import {
  HYPOTHETICAL_PRESETS,
  applyCustomMove,
  buildArmyScenario,
  canUseStockfish8x8,
  cloneCustomBoard,
  computeMaterialScore,
  createEmptyCustomBoard,
  findBestCustomAlphaBetaMove,
  findBestStockfish8x8Move,
  formatCustomMoveLabel,
  getCustomGameStatus,
  getCustomPositionKey,
  isInCheck,
  type CustomBoardState,
  type CustomMove,
  type CustomPiece,
  type PieceColor,
  type PieceType,
} from "@/lib/customBoardEngine";
import { playChessSound } from "@/lib/sound";

const PALETTE_PIECES: Array<{ piece: CustomPiece; title: string }> = [
  { piece: { color: "w", type: "k" }, title: "White King" },
  { piece: { color: "w", type: "q" }, title: "White Queen" },
  { piece: { color: "w", type: "r" }, title: "White Rook" },
  { piece: { color: "w", type: "b" }, title: "White Bishop" },
  { piece: { color: "w", type: "n" }, title: "White Knight" },
  { piece: { color: "w", type: "p" }, title: "White Pawn" },
  { piece: { color: "w", type: "a" }, title: "White Amazon (Q+N)" },
  { piece: { color: "w", type: "h" }, title: "White Archbishop (B+N)" },
  { piece: { color: "w", type: "c" }, title: "White Chancellor (R+N)" },
  { piece: { color: "b", type: "k" }, title: "Black King" },
  { piece: { color: "b", type: "q" }, title: "Black Queen" },
  { piece: { color: "b", type: "r" }, title: "Black Rook" },
  { piece: { color: "b", type: "b" }, title: "Black Bishop" },
  { piece: { color: "b", type: "n" }, title: "Black Knight" },
  { piece: { color: "b", type: "p" }, title: "Black Pawn" },
  { piece: { color: "b", type: "a" }, title: "Black Amazon (Q+N)" },
  { piece: { color: "b", type: "h" }, title: "Black Archbishop (B+N)" },
  { piece: { color: "b", type: "c" }, title: "Black Chancellor (R+N)" },
];

function cpToWhitePct(cp: number, mate: number | null): number {
  if (mate !== null) return mate > 0 || cp > 0 ? 97 : 3;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return Math.max(4, Math.min(96, 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1)));
}

interface HistoryEntry {
  state: CustomBoardState;
  lastMove: CustomMove | null;
  evalCpWhite: number;
  evalMate: number | null;
  moveNotation?: string;
}

export default function HypotheticalScenariosPage() {
  const { soundPack } = useChess7Theme();
  const initialPreset = HYPOTHETICAL_PRESETS[0];

  const [history, setHistory] = useState<HistoryEntry[]>(() => {
    const start = initialPreset.build();
    return [{ state: start, lastMove: null, evalCpWhite: 0, evalMate: null }];
  });
  const [historyIdx, setHistoryIdx] = useState(0);

  const [selectedBrush, setSelectedBrush] = useState<CustomPiece | "ERASE" | null>(null);
  const [isPlaying, setIsPlaying] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [moveDelayMs, setMoveDelayMs] = useState(350);
  const [thinkMs, setThinkMs] = useState(350);
  const [activeEngineLabel, setActiveEngineLabel] = useState("Stockfish 19 WASM");

  // Custom Army Generator ("Make Any Scenario") — string state so Backspace works cleanly
  const [customSizeText, setCustomSizeText] = useState("64");
  const [armyWhiteType, setArmyWhiteType] = useState<PieceType>("q");
  const [armyWhiteCountText, setArmyWhiteCountText] = useState("4");
  const [armyBlackType, setArmyBlackType] = useState<PieceType>("p");
  const [armyBlackCountText, setArmyBlackCountText] = useState("256");
  const [armyIncludeKings, setArmyIncludeKings] = useState(true);

  const currentEntry = history[historyIdx] ?? history[0];
  const boardState = currentEntry.state;
  const lastMove = currentEntry.lastMove;
  const evalCpWhite = currentEntry.evalCpWhite;
  const evalMate = currentEntry.evalMate;
  const moveLog = history.slice(1, historyIdx + 1).map((h) => h.moveNotation ?? "");

  const positionCounts: Record<string, number> = {};
  for (let i = 0; i <= historyIdx; i++) {
    const k = getCustomPositionKey(history[i].state);
    positionCounts[k] = (positionCounts[k] ?? 0) + 1;
  }

  // Canvas Video Recording (.webm)
  const boardCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const recordRafRef = useRef<number | null>(null);
  const [isRecording, setIsRecording] = useState(false);
  const [includeEvalInVideo, setIncludeEvalInVideo] = useState(true);
  const evalStateRef = useRef({ whitePct: 50, evalLabel: "+0.0", includeEval: true });

  const runningRef = useRef(false);
  runningRef.current = isPlaying;

  useEffect(() => {
    return () => {
      if (recordRafRef.current) cancelAnimationFrame(recordRafRef.current);
    };
  }, []);

  const resetHistoryWithBoard = (newStart: CustomBoardState) => {
    setIsPlaying(false);
    setSelectedBrush(null);
    setHistory([{ state: cloneCustomBoard(newStart), lastMove: null, evalCpWhite: 0, evalMate: null }]);
    setHistoryIdx(0);
  };

  const toggleRecordCanvas = () => {
    if (isRecording && recorderRef.current) {
      recorderRef.current.stop();
      if (recordRafRef.current) {
        cancelAnimationFrame(recordRafRef.current);
        recordRafRef.current = null;
      }
      setIsRecording(false);
      return;
    }
    const srcCanvas = boardCanvasRef.current;
    if (!srcCanvas || typeof MediaRecorder === "undefined") return;

    const withEval = includeEvalInVideo;
    const barW = withEval ? 56 : 0;
    const outCanvas = document.createElement("canvas");
    outCanvas.width = 1024 + barW;
    outCanvas.height = 1024;
    const outCtx = outCanvas.getContext("2d");

    const drawComposite = () => {
      if (!outCtx || !boardCanvasRef.current) return;
      outCtx.fillStyle = "#0b1120";
      outCtx.fillRect(0, 0, outCanvas.width, outCanvas.height);

      if (withEval) {
        const { whitePct: wp, evalLabel: lbl } = evalStateRef.current;
        const whiteH = (wp / 100) * 1024;
        // Black top half
        outCtx.fillStyle = "#0f172a";
        outCtx.fillRect(0, 0, barW - 8, 1024);
        // White bottom half
        outCtx.fillStyle = "#ffffff";
        outCtx.fillRect(0, 1024 - whiteH, barW - 8, whiteH);
        // Eval label
        outCtx.font = "bold 14px sans-serif";
        outCtx.textAlign = "center";
        outCtx.fillStyle = wp >= 50 ? "#0f172a" : "#ffffff";
        outCtx.fillText(lbl, (barW - 8) / 2, wp >= 50 ? 1008 : 22);
      }

      outCtx.drawImage(boardCanvasRef.current, barW, 0, 1024, 1024);
      recordRafRef.current = requestAnimationFrame(drawComposite);
    };
    drawComposite();

    const stream = outCanvas.captureStream(30);
    const chunks: BlobPart[] = [];
    const rec = new MediaRecorder(stream, { mimeType: "video/webm" });
    rec.ondataavailable = (ev) => {
      if (ev.data.size > 0) chunks.push(ev.data);
    };
    rec.onstop = () => {
      if (recordRafRef.current) {
        cancelAnimationFrame(recordRafRef.current);
        recordRafRef.current = null;
      }
      const blob = new Blob(chunks, { type: "video/webm" });
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `chess7-${boardState.size}x${boardState.size}-${withEval ? "eval" : "clean"}.webm`;
      a.click();
      URL.revokeObjectURL(url);
    };
    recorderRef.current = rec;
    rec.start();
    setIsRecording(true);
  };

  const generateCustomArmy = () => {
    const parsedSize = Math.max(4, Math.min(256, Number(customSizeText) || 8));
    const parsedW = Math.max(1, Math.min(512, Number(armyWhiteCountText) || 1));
    const parsedB = Math.max(1, Math.min(512, Number(armyBlackCountText) || 1));
    setCustomSizeText(String(parsedSize));
    setArmyWhiteCountText(String(parsedW));
    setArmyBlackCountText(String(parsedB));
    const built = buildArmyScenario({
      size: parsedSize,
      whiteType: armyWhiteType,
      whiteCount: parsedW,
      blackType: armyBlackType,
      blackCount: parsedB,
      includeKings: armyIncludeKings,
    });
    resetHistoryWithBoard(built);
  };

  const gameStatus = getCustomGameStatus(boardState, positionCounts);
  const material = computeMaterialScore(boardState);
  const useSf = canUseStockfish8x8(boardState);
  const checkColor: PieceColor | null = isInCheck(boardState, boardState.turn)
    ? boardState.turn
    : null;

  const loadPreset = (presetId: string) => {
    const p = HYPOTHETICAL_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    setCustomSizeText(String(p.size));
    resetHistoryWithBoard(p.build());
  };

  const changeBoardSize = (nextSize: number) => {
    setCustomSizeText(String(nextSize));
    resetHistoryWithBoard(createEmptyCustomBoard(nextSize));
  };

  const handleSquarePaint = (r: number, c: number) => {
    if (isPlaying || selectedBrush === null) return;
    const next = cloneCustomBoard(boardState);
    next.grid[r][c] = selectedBrush === "ERASE" ? null : { ...selectedBrush };
    next.moveCount = 0;
    next.halfmoveClock = 0;
    setHistory([{ state: next, lastMove: null, evalCpWhite: 0, evalMate: null }]);
    setHistoryIdx(0);
  };

  const stepOneEngineMove = async (stateSnapshot: CustomBoardState): Promise<boolean> => {
    if (historyIdx < history.length - 1) {
      setHistoryIdx((idx) => idx + 1);
      return true;
    }

    const st = getCustomGameStatus(stateSnapshot, positionCounts);
    if (st.over) {
      setIsPlaying(false);
      return false;
    }
    setIsThinking(true);
    try {
      const sfEligible = canUseStockfish8x8(stateSnapshot);
      setActiveEngineLabel(
        sfEligible
          ? "Stockfish 19 WASM"
          : stateSnapshot.size > 16
            ? `${stateSnapshot.size}×${stateSnapshot.size} Canvas Tactical`
            : `${stateSnapshot.size}×${stateSnapshot.size} Alpha-Beta`
      );
      const res = sfEligible
        ? await findBestStockfish8x8Move(stateSnapshot, thinkMs)
        : await new Promise<ReturnType<typeof findBestCustomAlphaBetaMove>>((resolve) => {
            setTimeout(() => resolve(findBestCustomAlphaBetaMove(stateSnapshot, thinkMs, positionCounts)), 16);
          });

      if (!res.move) {
        setIsPlaying(false);
        return false;
      }

      const movingPiece = stateSnapshot.grid[res.move.fromR][res.move.fromC];
      const nextState = applyCustomMove(stateSnapshot, res.move);
      const nextKey = getCustomPositionKey(nextState);
      const nextCounts = { ...positionCounts, [nextKey]: (positionCounts[nextKey] ?? 0) + 1 };
      const nextStatus = getCustomGameStatus(nextState, nextCounts);
      const notation = `${Math.floor(stateSnapshot.moveCount / 2) + 1}${stateSnapshot.turn === "w" ? "." : "..."} ${formatCustomMoveLabel(stateSnapshot.size, res.move, movingPiece)}`;

      setHistory((prev) => [
        ...prev.slice(0, historyIdx + 1),
        {
          state: nextState,
          lastMove: res.move,
          evalCpWhite: res.cpWhite,
          evalMate: res.mate,
          moveNotation: notation,
        },
      ]);
      setHistoryIdx((idx) => idx + 1);

      playChessSound(
        nextStatus.over && nextStatus.reason === "Checkmate"
          ? "checkmate"
          : isInCheck(nextState, nextState.turn)
            ? "check"
            : res.move.captured
              ? "capture"
              : "move",
        soundPack
      );
      if (nextStatus.over) {
        setIsPlaying(false);
        return false;
      }
      return true;
    } finally {
      setIsThinking(false);
    }
  };

  useEffect(() => {
    if (!isPlaying || gameStatus.over) return;
    let cancelled = false;
    const timer = setTimeout(async () => {
      if (cancelled || !runningRef.current) return;
      await stepOneEngineMove(boardState);
    }, moveDelayMs);
    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [isPlaying, boardState, moveDelayMs, thinkMs, gameStatus.over]);

  const whitePct = cpToWhitePct(evalCpWhite, evalMate);
  const evalLabel =
    evalMate !== null
      ? evalMate > 0
        ? `M${evalMate}`
        : `-M${Math.abs(evalMate)}`
      : `${evalCpWhite >= 0 ? "+" : ""}${(evalCpWhite / 100).toFixed(1)}`;
  evalStateRef.current = { whitePct, evalLabel, includeEval: includeEvalInVideo };

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-black text-white sm:text-2xl">
            Hypothetical Battle Studio (8×8 – 256×256)
          </h1>
          <p className="text-xs text-slate-400">
            Build any army battle (4 Queens vs 256 Pawns, 64×64, 256×256) and watch White AI vs Black AI play live.
          </p>
        </div>
        <button
          type="button"
          onClick={() => setCinemaMode((c) => !c)}
          className={`inline-flex items-center gap-1.5 rounded-xl px-3.5 py-2 text-xs font-black transition ${
            cinemaMode
              ? "bg-amber-400 text-slate-950"
              : "bg-white/10 text-white hover:bg-white/20"
          }`}
        >
          <Camera className="h-3.5 w-3.5" />
          {cinemaMode ? "Exit Recording Mode" : "Clean Recording Mode"}
        </button>
      </div>

      <div className={`grid gap-6 ${cinemaMode ? "place-items-center" : "lg:grid-cols-12"}`}>
        {/* Board + Eval Bar + Playback Controls */}
        <div className={`flex min-w-0 flex-col items-center gap-3 ${cinemaMode ? "w-full max-w-[600px]" : "lg:col-span-7"}`}>
          {/* Material & Engine Header */}
          <div className="flex w-full max-w-[576px] items-center justify-between gap-2 rounded-2xl bg-slate-900/70 px-3 sm:px-4 py-2 text-xs">
            <span className="whitespace-nowrap font-bold text-white">
              ♔ White: <span className="text-amber-300">{material.white}<span className="hidden sm:inline"> pts</span></span>
            </span>
            <span className="min-w-0 truncate rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-300">
              {useSf ? "Stockfish 19 WASM" : activeEngineLabel}
            </span>
            <span className="whitespace-nowrap font-bold text-white">
              ♚ Black: <span className="text-cyan-300">{material.black}<span className="hidden sm:inline"> pts</span></span>
            </span>
          </div>

          <div className="flex w-full max-w-[576px] items-stretch justify-center gap-2">
            {/* Vertical Eval Bar */}
            <div className="relative flex w-6 shrink-0 flex-col overflow-hidden rounded-lg bg-slate-900 shadow-lg">
              <div className="w-full flex-1 bg-slate-900" />
              <div
                className="w-full bg-white transition-all duration-300"
                style={{ height: `${whitePct}%` }}
              />
              <span
                className={`absolute left-0 right-0 text-center text-[9px] font-black ${
                  whitePct >= 50 ? "bottom-1 text-slate-900" : "top-1 text-white"
                }`}
              >
                {evalLabel}
              </span>
            </div>

            <div className="min-w-0 flex-1">
              <CustomGridBoard
                state={boardState}
                lastMove={lastMove}
                checkColor={checkColor}
                onSquareClick={handleSquarePaint}
                onCanvasReady={(c) => {
                  boardCanvasRef.current = c;
                }}
              />
            </div>
          </div>

          {/* Game Result Banner */}
          {gameStatus.over && (
            <div className="w-full max-w-[576px] rounded-2xl bg-emerald-500/20 px-4 py-2.5 text-center text-xs font-black text-emerald-200">
              {gameStatus.winner === "DRAW"
                ? `Draw — ${gameStatus.reason}`
                : `${gameStatus.winner === "w" ? "White" : "Black"} Wins by ${gameStatus.reason}! (${boardState.moveCount} plies)`}
            </div>
          )}

          {/* Playback Controls */}
          <div className="flex flex-wrap items-center justify-center gap-2">
            <button
              type="button"
              onClick={() => setIsPlaying((p) => !p)}
              disabled={gameStatus.over}
              className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300 disabled:opacity-50"
            >
              {isPlaying ? <Pause className="h-3.5 w-3.5" /> : <Play className="h-3.5 w-3.5" />}
              {isPlaying ? "Pause Battle" : "Start Auto-Battle"}
            </button>
            <button
              type="button"
              disabled={isPlaying || historyIdx <= 0}
              onClick={() => setHistoryIdx((idx) => Math.max(0, idx - 1))}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-40"
            >
              <SkipBack className="h-3.5 w-3.5" /> Prev
            </button>
            <button
              type="button"
              disabled={isPlaying || isThinking || (historyIdx >= history.length - 1 && gameStatus.over)}
              onClick={() => void stepOneEngineMove(boardState)}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-40"
            >
              <SkipForward className="h-3.5 w-3.5" /> Next
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setHistory((prev) => [prev[0]]);
                setHistoryIdx(0);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset Position
            </button>
            {boardState.size > 16 && (
              <div className="flex items-center gap-2">
                <label className="inline-flex cursor-pointer items-center gap-1.5 rounded-xl bg-white/5 px-2.5 py-2 text-[11px] font-bold text-slate-300">
                  <input
                    type="checkbox"
                    disabled={isRecording}
                    checked={includeEvalInVideo}
                    onChange={(e) => setIncludeEvalInVideo(e.target.checked)}
                    className="accent-amber-400"
                  />
                  Eval Bar in Video
                </label>
                <button
                  type="button"
                  onClick={toggleRecordCanvas}
                  className={`inline-flex items-center gap-1 rounded-xl px-3 py-2 text-xs font-black ${
                    isRecording
                      ? "bg-rose-500 text-white"
                      : "bg-white/10 text-rose-300 hover:bg-white/20"
                  }`}
                >
                  <Camera className="h-3.5 w-3.5" />
                  {isRecording ? "Stop & Save .webm" : "Record Video"}
                </button>
              </div>
            )}
          </div>
        </div>

        {/* Setup, Presets, Painter & Move Log (Hidden in Cinema Mode) */}
        {!cinemaMode && (
          <div className="min-w-0 space-y-4 lg:col-span-5">
            {/* Board Size & Speed */}
            <div className="space-y-3 rounded-3xl bg-slate-900/70 p-4 text-xs">
              <div className="space-y-2">
                <div className="flex items-center justify-between">
                  <span className="font-extrabold uppercase text-amber-300">Board Size (4×4 – 256×256)</span>
                  <input
                    type="number"
                    min={4}
                    max={256}
                    value={customSizeText}
                    onChange={(e) => setCustomSizeText(e.target.value)}
                    onBlur={() => {
                      const val = Math.max(4, Math.min(256, Number(customSizeText) || 8));
                      setCustomSizeText(String(val));
                    }}
                    className="w-20 rounded-lg bg-white/10 px-2 py-1 text-right font-mono font-bold text-white outline-none"
                  />
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {[8, 10, 12, 16, 32, 64, 128, 256].map((sz) => (
                    <button
                      key={sz}
                      type="button"
                      onClick={() => {
                        setCustomSizeText(String(sz));
                        changeBoardSize(sz);
                      }}
                      className={`rounded-lg px-2 py-1 font-black ${
                        boardState.size === sz
                          ? "bg-amber-400 text-slate-950"
                          : "bg-white/10 text-slate-300 hover:bg-white/20"
                      }`}
                    >
                      {sz}×{sz}
                    </button>
                  ))}
                </div>
              </div>

              {/* Custom Army Generator */}
              <div className="space-y-2 border-t border-white/10 pt-2.5">
                <div className="font-extrabold uppercase text-cyan-300">
                  Custom Army Generator
                </div>
                <div className="grid gap-2 sm:grid-cols-2">
                  <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1.5">
                    <span className="font-bold text-white">♔</span>
                    <select
                      value={armyWhiteType}
                      onChange={(e) => setArmyWhiteType(e.target.value as PieceType)}
                      className="min-w-0 flex-1 bg-transparent text-xs font-bold text-white outline-none"
                    >
                      <option value="q" className="bg-slate-900">Queens</option>
                      <option value="a" className="bg-slate-900">Amazons (Q+N)</option>
                      <option value="c" className="bg-slate-900">Chancellors (R+N)</option>
                      <option value="h" className="bg-slate-900">Archbishops (B+N)</option>
                      <option value="r" className="bg-slate-900">Rooks</option>
                      <option value="b" className="bg-slate-900">Bishops</option>
                      <option value="n" className="bg-slate-900">Knights</option>
                      <option value="p" className="bg-slate-900">Pawns</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={512}
                      value={armyWhiteCountText}
                      onChange={(e) => setArmyWhiteCountText(e.target.value)}
                      className="w-14 shrink-0 rounded bg-white/10 px-1 py-0.5 text-right font-mono text-white outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1.5">
                    <span className="font-bold text-slate-300">♚</span>
                    <select
                      value={armyBlackType}
                      onChange={(e) => setArmyBlackType(e.target.value as PieceType)}
                      className="min-w-0 flex-1 bg-transparent text-xs font-bold text-white outline-none"
                    >
                      <option value="p" className="bg-slate-900">Pawns</option>
                      <option value="a" className="bg-slate-900">Amazons (Q+N)</option>
                      <option value="c" className="bg-slate-900">Chancellors (R+N)</option>
                      <option value="h" className="bg-slate-900">Archbishops (B+N)</option>
                      <option value="q" className="bg-slate-900">Queens</option>
                      <option value="r" className="bg-slate-900">Rooks</option>
                      <option value="b" className="bg-slate-900">Bishops</option>
                      <option value="n" className="bg-slate-900">Knights</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={512}
                      value={armyBlackCountText}
                      onChange={(e) => setArmyBlackCountText(e.target.value)}
                      className="w-14 shrink-0 rounded bg-white/10 px-1 py-0.5 text-right font-mono text-white outline-none"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-300">
                    <input
                      type="checkbox"
                      checked={armyIncludeKings}
                      onChange={(e) => setArmyIncludeKings(e.target.checked)}
                      className="accent-amber-400"
                    />
                    Include Kings
                  </label>
                  <label className="inline-flex items-center gap-1 text-[11px] font-bold text-slate-300">
                    Promo:
                    <select
                      value={boardState.promotionPiece ?? "q"}
                      onChange={(e) => {
                        const promo = e.target.value as PieceType;
                        setHistory((prev) =>
                          prev.map((entry, idx) =>
                            idx === historyIdx
                              ? { ...entry, state: { ...entry.state, promotionPiece: promo } }
                              : entry
                          )
                        );
                      }}
                      className="rounded-lg bg-white/10 px-2 py-1 text-[11px] font-bold text-white outline-none"
                    >
                      <option value="q" className="bg-slate-900">Queen</option>
                      <option value="a" className="bg-slate-900">Amazon</option>
                      <option value="c" className="bg-slate-900">Chancellor</option>
                      <option value="h" className="bg-slate-900">Archbishop</option>
                    </select>
                  </label>
                  <button
                    type="button"
                    onClick={generateCustomArmy}
                    className="rounded-xl bg-cyan-400 px-3 py-1.5 font-black text-slate-950 hover:bg-cyan-300"
                  >
                    Generate {customSizeText || 8}×{customSizeText || 8} Battle
                  </button>
                </div>
              </div>

              <div className="grid grid-cols-2 gap-3 pt-1">
                <label className="space-y-1">
                  <span className="flex justify-between font-bold text-slate-300">
                    <span>Move Pace</span>
                    <span className="text-amber-300">{moveDelayMs}ms</span>
                  </span>
                  <input
                    type="range"
                    min={150}
                    max={1200}
                    step={50}
                    value={moveDelayMs}
                    onChange={(e) => setMoveDelayMs(Number(e.target.value))}
                    className="w-full accent-amber-400"
                  />
                </label>
                <label className="space-y-1">
                  <span className="flex justify-between font-bold text-slate-300">
                    <span>Engine Think</span>
                    <span className="text-cyan-300">{thinkMs}ms</span>
                  </span>
                  <input
                    type="range"
                    min={150}
                    max={800}
                    step={50}
                    value={thinkMs}
                    onChange={(e) => setThinkMs(Number(e.target.value))}
                    className="w-full accent-cyan-400"
                  />
                </label>
              </div>
            </div>

            {/* Viral Presets */}
            <div className="space-y-2.5 rounded-3xl bg-slate-900/70 p-4 text-xs">
              <div className="flex items-center gap-1.5 font-extrabold uppercase text-amber-300">
                <Sparkles className="h-3.5 w-3.5" /> Viral Match Presets
              </div>
              <div className="grid gap-1.5 sm:grid-cols-2">
                {HYPOTHETICAL_PRESETS.map((p) => (
                  <button
                    key={p.id}
                    type="button"
                    onClick={() => loadPreset(p.id)}
                    className="rounded-xl bg-white/5 p-2.5 text-left transition hover:bg-white/10"
                  >
                    <div className="font-bold text-white">{p.title}</div>
                    <div className="text-[10px] text-slate-400">{p.subtitle}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Piece Painter */}
            <div className="space-y-2.5 rounded-3xl bg-slate-900/70 p-4 text-xs">
              <div className="flex items-center justify-between">
                <span className="font-extrabold uppercase text-amber-300">
                  {selectedBrush ? "Painting Active (Tap again to stop)" : "Paint Pieces (Select to enable)"}
                </span>
                <div className="flex items-center gap-1.5">
                  {selectedBrush && (
                    <button
                      type="button"
                      onClick={() => setSelectedBrush(null)}
                      className="rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-300 hover:bg-white/20"
                    >
                      Done
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => changeBoardSize(boardState.size)}
                    className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/30"
                  >
                    <Trash2 className="h-3 w-3" /> Clear
                  </button>
                </div>
              </div>
              <div className="grid grid-cols-6 gap-1.5 sm:grid-cols-9">
                {PALETTE_PIECES.map((item, i) => {
                  const active =
                    selectedBrush !== null &&
                    selectedBrush !== "ERASE" &&
                    selectedBrush.color === item.piece.color &&
                    selectedBrush.type === item.piece.type;
                  return (
                    <button
                      key={i}
                      type="button"
                      title={item.title}
                      aria-label={item.title}
                      aria-pressed={active}
                      onClick={() => setSelectedBrush(active ? null : item.piece)}
                      className={`flex h-11 items-center justify-center rounded-xl p-1 transition ${
                        active ? "bg-amber-400" : "bg-slate-500/60 hover:bg-slate-400/60"
                      }`}
                    >
                      <CustomPieceImage piece={item.piece} />
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSelectedBrush(selectedBrush === "ERASE" ? null : "ERASE")}
                  title="Erase Piece"
                  aria-label="Erase Piece"
                  className={`flex h-11 items-center justify-center rounded-xl transition ${
                    selectedBrush === "ERASE"
                      ? "bg-rose-500 text-white"
                      : "bg-white/10 text-slate-300 hover:bg-white/20"
                  }`}
                >
                  <Eraser className="h-4 w-4" />
                </button>
              </div>
            </div>

            {/* Live Move Log */}
            <div className="space-y-2 rounded-3xl bg-slate-900/70 p-4 text-xs">
              <div className="font-extrabold uppercase text-slate-400">
                Battle Move Log ({moveLog.length})
              </div>
              <div className="flex max-h-32 flex-wrap gap-1.5 overflow-y-auto">
                {moveLog.length === 0 ? (
                  <span className="text-slate-500">Press Start Auto-Battle to begin...</span>
                ) : (
                  moveLog.map((m, i) => (
                    <span
                      key={i}
                      className="rounded-lg bg-white/10 px-2 py-0.5 font-mono text-[11px] text-slate-200"
                    >
                      {m}
                    </span>
                  ))
                )}
              </div>
            </div>
          </div>
        )}
      </div>
    </div>
  );
}
