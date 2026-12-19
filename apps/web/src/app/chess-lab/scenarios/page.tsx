"use client";

import React, { useEffect, useRef, useState } from "react";
import {
  Camera,
  Eraser,
  Pause,
  Play,
  RotateCcw,
  SkipForward,
  Sparkles,
  Trash2,
} from "lucide-react";
import { CustomGridBoard } from "@/components/CustomGridBoard";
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
  isInCheck,
  type CustomBoardState,
  type CustomMove,
  type CustomPiece,
  type PieceColor,
  type PieceType,
} from "@/lib/customBoardEngine";
import { playChessSound } from "@/lib/sound";

const PALETTE_PIECES: Array<{ label: string; piece: CustomPiece }> = [
  { label: "♔", piece: { color: "w", type: "k" } },
  { label: "♕", piece: { color: "w", type: "q" } },
  { label: "♖", piece: { color: "w", type: "r" } },
  { label: "♗", piece: { color: "w", type: "b" } },
  { label: "♘", piece: { color: "w", type: "n" } },
  { label: "♙", piece: { color: "w", type: "p" } },
  { label: "♚", piece: { color: "b", type: "k" } },
  { label: "♛", piece: { color: "b", type: "q" } },
  { label: "♜", piece: { color: "b", type: "r" } },
  { label: "♝", piece: { color: "b", type: "b" } },
  { label: "♞", piece: { color: "b", type: "n" } },
  { label: "♟", piece: { color: "b", type: "p" } },
];

function cpToWhitePct(cp: number, mate: number | null): number {
  if (mate !== null) return mate > 0 || cp > 0 ? 97 : 3;
  const clamped = Math.max(-1500, Math.min(1500, cp));
  return Math.max(4, Math.min(96, 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * clamped)) - 1)));
}

export default function HypotheticalScenariosPage() {
  const { soundPack } = useChess7Theme();
  const initialPreset = HYPOTHETICAL_PRESETS[0];

  const [initialState, setInitialState] = useState<CustomBoardState>(() => initialPreset.build());
  const [boardState, setBoardState] = useState<CustomBoardState>(() => initialPreset.build());
  const [selectedBrush, setSelectedBrush] = useState<CustomPiece | "ERASE" | null>({
    color: "w",
    type: "q",
  });
  const [isPlaying, setIsPlaying] = useState(false);
  const [isThinking, setIsThinking] = useState(false);
  const [cinemaMode, setCinemaMode] = useState(false);
  const [moveDelayMs, setMoveDelayMs] = useState(350);
  const [thinkMs, setThinkMs] = useState(350);
  const [lastMove, setLastMove] = useState<CustomMove | null>(null);
  const [evalCpWhite, setEvalCpWhite] = useState(0);
  const [evalMate, setEvalMate] = useState<number | null>(null);
  const [moveLog, setMoveLog] = useState<string[]>([]);
  const [activeEngineLabel, setActiveEngineLabel] = useState("Stockfish 19 WASM");

  // Custom Army Generator ("Make Any Scenario")
  const [customSizeInput, setCustomSizeInput] = useState(64);
  const [armyWhiteType, setArmyWhiteType] = useState<PieceType>("q");
  const [armyWhiteCount, setArmyWhiteCount] = useState(4);
  const [armyBlackType, setArmyBlackType] = useState<PieceType>("p");
  const [armyBlackCount, setArmyBlackCount] = useState(256);
  const [armyIncludeKings, setArmyIncludeKings] = useState(true);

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
    const built = buildArmyScenario({
      size: customSizeInput,
      whiteType: armyWhiteType,
      whiteCount: armyWhiteCount,
      blackType: armyBlackType,
      blackCount: armyBlackCount,
      includeKings: armyIncludeKings,
    });
    setIsPlaying(false);
    setInitialState(cloneCustomBoard(built));
    setBoardState(built);
    setLastMove(null);
    setMoveLog([]);
    setEvalCpWhite(0);
    setEvalMate(null);
  };

  const gameStatus = getCustomGameStatus(boardState);
  const material = computeMaterialScore(boardState);
  const useSf = canUseStockfish8x8(boardState);
  const checkColor: PieceColor | null = isInCheck(boardState, boardState.turn)
    ? boardState.turn
    : null;

  const loadPreset = (presetId: string) => {
    const p = HYPOTHETICAL_PRESETS.find((x) => x.id === presetId);
    if (!p) return;
    const built = p.build();
    setIsPlaying(false);
    setInitialState(cloneCustomBoard(built));
    setBoardState(built);
    setLastMove(null);
    setMoveLog([]);
    setEvalCpWhite(0);
    setEvalMate(null);
  };

  const changeBoardSize = (nextSize: number) => {
    const empty = createEmptyCustomBoard(nextSize);
    setIsPlaying(false);
    setInitialState(cloneCustomBoard(empty));
    setBoardState(empty);
    setLastMove(null);
    setMoveLog([]);
    setEvalCpWhite(0);
    setEvalMate(null);
  };

  const handleSquarePaint = (r: number, c: number) => {
    if (isPlaying || selectedBrush === null) return;
    setBoardState((prev) => {
      const next = cloneCustomBoard(prev);
      next.grid[r][c] = selectedBrush === "ERASE" ? null : { ...selectedBrush };
      next.moveCount = 0;
      next.halfmoveClock = 0;
      setInitialState(cloneCustomBoard(next));
      return next;
    });
    setLastMove(null);
    setMoveLog([]);
  };

  const stepOneEngineMove = async (stateSnapshot: CustomBoardState): Promise<boolean> => {
    const st = getCustomGameStatus(stateSnapshot);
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
            setTimeout(() => resolve(findBestCustomAlphaBetaMove(stateSnapshot, thinkMs)), 16);
          });

      setEvalCpWhite(res.cpWhite);
      setEvalMate(res.mate);
      if (!res.move) {
        setIsPlaying(false);
        return false;
      }

      const movingPiece = stateSnapshot.grid[res.move.fromR][res.move.fromC];
      const nextState = applyCustomMove(stateSnapshot, res.move);
      const nextStatus = getCustomGameStatus(nextState);

      setBoardState(nextState);
      setLastMove(res.move);
      setMoveLog((prev) => [
        ...prev,
        `${Math.floor(stateSnapshot.moveCount / 2) + 1}${stateSnapshot.turn === "w" ? "." : "..."} ${formatCustomMoveLabel(stateSnapshot.size, res.move!, movingPiece)}`,
      ]);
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
          <div className="flex w-full max-w-[576px] items-center justify-between rounded-2xl bg-slate-900/70 px-4 py-2 text-xs">
            <span className="font-bold text-white">
              ♔ White: <span className="text-amber-300">{material.white} pts</span>
            </span>
            <span className="rounded-full bg-cyan-500/15 px-2.5 py-0.5 text-[10px] font-extrabold text-cyan-300">
              {useSf ? "Stockfish 19 WASM" : activeEngineLabel}
            </span>
            <span className="font-bold text-white">
              ♚ Black: <span className="text-cyan-300">{material.black} pts</span>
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
              disabled={isPlaying || isThinking || gameStatus.over}
              onClick={() => void stepOneEngineMove(boardState)}
              className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 text-xs font-bold text-white hover:bg-white/20 disabled:opacity-40"
            >
              <SkipForward className="h-3.5 w-3.5" /> Step
            </button>
            <button
              type="button"
              onClick={() => {
                setIsPlaying(false);
                setBoardState(cloneCustomBoard(initialState));
                setLastMove(null);
                setMoveLog([]);
                setEvalCpWhite(0);
                setEvalMate(null);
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
                    value={customSizeInput}
                    onChange={(e) => {
                      const val = Math.max(4, Math.min(256, Number(e.target.value) || 8));
                      setCustomSizeInput(val);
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
                        setCustomSizeInput(sz);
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
                <div className="grid grid-cols-2 gap-2">
                  <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1.5">
                    <span className="font-bold text-white">♔</span>
                    <select
                      value={armyWhiteType}
                      onChange={(e) => setArmyWhiteType(e.target.value as PieceType)}
                      className="flex-1 bg-transparent text-xs font-bold text-white outline-none"
                    >
                      <option value="q" className="bg-slate-900">Queens</option>
                      <option value="r" className="bg-slate-900">Rooks</option>
                      <option value="b" className="bg-slate-900">Bishops</option>
                      <option value="n" className="bg-slate-900">Knights</option>
                      <option value="p" className="bg-slate-900">Pawns</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={512}
                      value={armyWhiteCount}
                      onChange={(e) => setArmyWhiteCount(Math.max(1, Math.min(512, Number(e.target.value) || 1)))}
                      className="w-12 rounded bg-white/10 px-1 py-0.5 text-right font-mono text-white outline-none"
                    />
                  </div>
                  <div className="flex items-center gap-1 rounded-xl bg-white/5 p-1.5">
                    <span className="font-bold text-slate-300">♚</span>
                    <select
                      value={armyBlackType}
                      onChange={(e) => setArmyBlackType(e.target.value as PieceType)}
                      className="flex-1 bg-transparent text-xs font-bold text-white outline-none"
                    >
                      <option value="p" className="bg-slate-900">Pawns</option>
                      <option value="q" className="bg-slate-900">Queens</option>
                      <option value="r" className="bg-slate-900">Rooks</option>
                      <option value="b" className="bg-slate-900">Bishops</option>
                      <option value="n" className="bg-slate-900">Knights</option>
                    </select>
                    <input
                      type="number"
                      min={1}
                      max={512}
                      value={armyBlackCount}
                      onChange={(e) => setArmyBlackCount(Math.max(1, Math.min(512, Number(e.target.value) || 1)))}
                      className="w-12 rounded bg-white/10 px-1 py-0.5 text-right font-mono text-white outline-none"
                    />
                  </div>
                </div>
                <div className="flex items-center justify-between gap-2">
                  <label className="inline-flex cursor-pointer items-center gap-1.5 text-[11px] font-bold text-slate-300">
                    <input
                      type="checkbox"
                      checked={armyIncludeKings}
                      onChange={(e) => setArmyIncludeKings(e.target.checked)}
                      className="accent-amber-400"
                    />
                    Include Kings
                  </label>
                  <button
                    type="button"
                    onClick={generateCustomArmy}
                    className="rounded-xl bg-cyan-400 px-3 py-1.5 font-black text-slate-950 hover:bg-cyan-300"
                  >
                    Generate {customSizeInput}×{customSizeInput} Battle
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
                  Paint Pieces (Click Squares)
                </span>
                <button
                  type="button"
                  onClick={() => changeBoardSize(boardState.size)}
                  className="inline-flex items-center gap-1 rounded-lg bg-rose-500/20 px-2 py-1 text-[10px] font-bold text-rose-300 hover:bg-rose-500/30"
                >
                  <Trash2 className="h-3 w-3" /> Clear
                </button>
              </div>
              <div className="grid grid-cols-7 gap-1.5">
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
                      onClick={() => setSelectedBrush(item.piece)}
                      className={`flex h-9 items-center justify-center rounded-xl text-xl transition ${
                        active
                          ? "bg-amber-400 text-slate-950"
                          : "bg-white/10 text-white hover:bg-white/20"
                      }`}
                    >
                      {item.label}
                    </button>
                  );
                })}
                <button
                  type="button"
                  onClick={() => setSelectedBrush("ERASE")}
                  title="Erase Piece"
                  className={`flex h-9 items-center justify-center rounded-xl transition ${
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
