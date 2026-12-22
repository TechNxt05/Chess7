"use client";

import React, { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import type { LabModelAnalysisResult, LabModelId } from "@chess7/shared-types";
import { ArrowLeftRight, Copy, Loader2, Pause, Play, Radio, RotateCcw, Swords, Volume2, VolumeX } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";
import {
  detectCriticalBattleEvent,
  speakBroadcastText,
  type BroadcastEventType,
} from "@/lib/battleBroadcast";
import { runBrowserStockfishLab } from "@/lib/labClientAnalysis";

const BATTLE_MODELS: Array<{ id: LabModelId; label: string }> = [
  { id: "stockfish-wasm", label: "Stockfish 19 (WASM)" },
  { id: "laya", label: "Laya (Open-Source)" },
  { id: "jev", label: "Jev (System-1)" },
  { id: "stockfish-native", label: "Stockfish 19 (Worker)" },
  { id: "lc0", label: "Lc0 (Neural Worker)" },
  { id: "maia", label: "Maia (Human NN Worker)" },
  { id: "berserk", label: "Berserk (Worker)" },
];

interface SavedBattle {
  id: string;
  whiteModelId: string;
  blackModelId: string;
  result: string;
  resultReason?: string | null;
  status: string;
  createdAt: string;
}

interface BroadcastEntry {
  id: string;
  ply: number;
  moveSan: string;
  eventType: BroadcastEventType;
  evalLabel: string;
  pvText: string;
  text: string;
  provider: string;
  cached?: boolean;
  fallback?: boolean;
}

export default function ChessLabBattlesPage() {
  const [whiteModel, setWhiteModel] = useState<LabModelId>("stockfish-wasm");
  const [blackModel, setBlackModel] = useState<LabModelId>("laya");
  const [movetimeMs, setMovetimeMs] = useState(400);
  const [fen, setFen] = useState(new Chess().fen());
  const [pgn, setPgn] = useState("");
  const [running, setRunning] = useState(false);
  const [paused, setPaused] = useState(false);
  const [resultText, setResultText] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [recentBattles, setRecentBattles] = useState<SavedBattle[]>([]);
  const [copied, setCopied] = useState(false);
  const [broadcastEnabled, setBroadcastEnabled] = useState(true);
  const [broadcastProvider, setBroadcastProvider] = useState<"groq" | "gemini" | "openrouter">("groq");
  const [speechEnabled, setSpeechEnabled] = useState(false);
  const [commentaryFeed, setCommentaryFeed] = useState<BroadcastEntry[]>([]);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const speechRef = useRef(false);
  speechRef.current = speechEnabled;

  const stopRef = useRef(false);
  const pausedRef = useRef(false);
  pausedRef.current = paused;

  const loadRecent = () => {
    apiFetch<{ battles: SavedBattle[] }>("/api/lab/battles")
      .then((res) => setRecentBattles(res.battles ?? []))
      .catch(() => undefined);
  };

  useEffect(() => {
    loadRecent();
    return () => {
      stopRef.current = true;
    };
  }, []);

  const getMoveForModel = async (
    modelId: LabModelId,
    currentFen: string
  ): Promise<LabModelAnalysisResult> => {
    if (modelId === "stockfish-wasm") {
      return runBrowserStockfishLab({ fen: currentFen, movetimeMs, multiPv: 1 });
    }
    const res = await apiFetch<{ results: LabModelAnalysisResult[] }>("/api/lab/analyze", {
      method: "POST",
      body: JSON.stringify({ fen: currentFen, modelIds: [modelId], movetimeMs, multiPv: 1 }),
    });
    return res.results[0];
  };

  const startBattle = async () => {
    stopRef.current = false;
    setPaused(false);
    setRunning(true);
    setError(null);
    setResultText(null);

    const chess = new Chess();
    setFen(chess.fen());
    setPgn("");
    setCommentaryFeed([]);

    let plies = 0;
    let prevCpWhite = 0;
    let prevMate: number | null = null;
    while (!chess.isGameOver() && plies < 140 && !stopRef.current) {
      while (pausedRef.current && !stopRef.current) {
        await new Promise((r) => setTimeout(r, 200));
      }
      if (stopRef.current) break;

      const turnBefore = chess.turn();
      const fenBefore = chess.fen();
      const modelId = turnBefore === "w" ? whiteModel : blackModel;
      try {
        const res = await getMoveForModel(modelId, fenBefore);
        if (stopRef.current) break;
        if (res.status !== "OK" || !res.selectedMoveUci) {
          setError(`${modelId}: ${res.error || "Model unavailable"}`);
          setRunning(false);
          return;
        }
        const uci = res.selectedMoveUci;
        const m = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!m) {
          setError(`${modelId} produced an invalid move (${uci})`);
          setRunning(false);
          return;
        }
        plies += 1;
        const nextFen = chess.fen();
        setFen(nextFen);
        setPgn(chess.pgn());

        // Convert engine eval to White-perspective cp/mate for swing detection
        const currCpWhite =
          typeof res.cp === "number" ? (turnBefore === "w" ? res.cp : -res.cp) : prevCpWhite;
        const currMate =
          typeof res.mate === "number" ? (turnBefore === "w" ? res.mate : -res.mate) : null;

        if (broadcastEnabled) {
          const crit = detectCriticalBattleEvent({
            ply: plies,
            moveSan: m.san,
            moveUci: uci,
            prevCpWhite,
            currCpWhite,
            prevMate,
            currMate,
            isCheck: m.san.includes("+"),
            isCheckmate: chess.isCheckmate(),
            isCapture: Boolean(m.captured),
            pvSan: res.candidates?.[0]?.pvSan,
          });
          if (crit) {
            const entryId = `bc-${plies}-${Date.now()}`;
            const pvSummary = crit.pvText ? `PV: ${crit.pvText}` : "";
            void apiFetch<{
              ok: boolean;
              commentary: string;
              provider: string;
              cached?: boolean;
              fallback?: boolean;
            }>("/api/lab/broadcast-commentary", {
              method: "POST",
              body: JSON.stringify({
                fen: fenBefore,
                provider: broadcastProvider,
                playedMoveSan: m.san,
                eventType: crit.eventType,
                engineEvalSummary: `Eval: ${crit.evalLabel}${pvSummary ? `, ${pvSummary}` : ""}`,
                fallbackText: crit.fallbackCommentary,
              }),
            })
              .then((cRes) => {
                const text = cRes.commentary || crit.fallbackCommentary;
                setCommentaryFeed((prev) => [
                  {
                    id: entryId,
                    ply: crit.ply,
                    moveSan: crit.moveSan,
                    eventType: crit.eventType,
                    evalLabel: crit.evalLabel,
                    pvText: crit.pvText,
                    text,
                    provider: cRes.provider || "engine",
                    cached: cRes.cached,
                    fallback: cRes.fallback,
                  },
                  ...prev,
                ]);
                speakBroadcastText(text, speechRef.current);
              })
              .catch(() => {
                setCommentaryFeed((prev) => [
                  {
                    id: entryId,
                    ply: crit.ply,
                    moveSan: crit.moveSan,
                    eventType: crit.eventType,
                    evalLabel: crit.evalLabel,
                    pvText: crit.pvText,
                    text: crit.fallbackCommentary,
                    provider: "engine-deterministic",
                    fallback: true,
                  },
                  ...prev,
                ]);
              });
          }
        }
        prevCpWhite = currCpWhite;
        prevMate = currMate;
      } catch (err) {
        setError(err instanceof Error ? err.message : "Battle execution error");
        setRunning(false);
        return;
      }
    }

    setRunning(false);
    if (stopRef.current) return;

    const finalResult = chess.isCheckmate()
      ? chess.turn() === "w"
        ? "0-1"
        : "1-0"
      : "1/2-1/2";
    const reason = chess.isCheckmate()
      ? "Checkmate"
      : chess.isStalemate()
        ? "Stalemate"
        : chess.isDraw()
          ? "Draw"
          : "Move limit";

    setResultText(`${finalResult} (${reason})`);

    await apiFetch("/api/lab/battles", {
      method: "POST",
      body: JSON.stringify({
        whiteModelId: whiteModel,
        blackModelId: blackModel,
        movetimeMs,
        pgn: chess.pgn(),
        result: finalResult,
        resultReason: reason,
        mode: "CLIENT_RECORD",
      }),
    }).catch(() => undefined);
    loadRecent();
  };

  const resetBattle = () => {
    stopRef.current = true;
    setRunning(false);
    setPaused(false);
    setFen(new Chess().fen());
    setPgn("");
    setResultText(null);
    setError(null);
  };

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
            <div className="flex items-center gap-2 text-xs font-black text-white">
              <Swords className="h-4 w-4 text-rose-400" />
              {whiteModel} (W) vs {blackModel} (B)
            </div>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={() => setShowHeatmap((h) => !h)}
                className={`rounded-lg px-2 py-1 text-[10px] font-bold ${
                  showHeatmap ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-cyan-200 hover:bg-white/20"
                }`}
              >
                {showHeatmap ? "Heatmap: ON" : "Heatmap"}
              </button>
              <Link
                href={`/play?mode=bot&fen=${encodeURIComponent(fen)}`}
                className="rounded-lg bg-emerald-400/20 px-2 py-1 text-[10px] font-bold text-emerald-200 hover:bg-emerald-400/30"
              >
                Play vs Bot →
              </Link>
              {resultText && (
                <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 text-[11px] font-black text-amber-300">
                  {resultText}
                </span>
              )}
            </div>
          </div>
          <Chess7Board fen={fen} showHeatmap={showHeatmap} movableColor="none" premovable={false} />
        </div>
      </div>

      <div className="space-y-4 lg:col-span-6">
        <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <h2 className="text-sm font-black text-white">AI-vs-AI Match Setup</h2>

          <div className="grid gap-3 sm:grid-cols-2">
            <div>
              <label className="block text-xs font-bold text-slate-400">White AI</label>
              <select
                value={whiteModel}
                disabled={running}
                onChange={(e) => setWhiteModel(e.target.value as LabModelId)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                {BATTLE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400">Black AI</label>
              <select
                value={blackModel}
                disabled={running}
                onChange={(e) => setBlackModel(e.target.value as LabModelId)}
                className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                {BATTLE_MODELS.map((m) => (
                  <option key={m.id} value={m.id}>
                    {m.label}
                  </option>
                ))}
              </select>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <select
              value={movetimeMs}
              disabled={running}
              onChange={(e) => setMovetimeMs(Number(e.target.value))}
              className="rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              <option value={250}>250 ms / move</option>
              <option value={400}>400 ms / move</option>
              <option value={800}>800 ms / move</option>
              <option value={1500}>1500 ms / move</option>
            </select>

            <button
              type="button"
              disabled={running}
              onClick={() => {
                setWhiteModel(blackModel);
                setBlackModel(whiteModel);
              }}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10 disabled:opacity-50"
            >
              <ArrowLeftRight className="h-3.5 w-3.5" /> Swap Colors
            </button>

            {!running ? (
              <button
                type="button"
                onClick={startBattle}
                className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300"
              >
                <Play className="h-3.5 w-3.5" /> Start Battle
              </button>
            ) : (
              <button
                type="button"
                onClick={() => setPaused((p) => !p)}
                className="inline-flex items-center gap-1.5 rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950"
              >
                {paused ? <Play className="h-3.5 w-3.5" /> : <Pause className="h-3.5 w-3.5" />}
                {paused ? "Resume" : "Pause"}
              </button>
            )}

            <button
              type="button"
              onClick={resetBattle}
              className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
            >
              <RotateCcw className="h-3.5 w-3.5" /> Reset
            </button>
          </div>

          {running && !paused && (
            <div className="flex items-center gap-2 text-xs text-cyan-300">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Match in progress...
            </div>
          )}

          {error && (
            <div className="rounded-xl border border-rose-500/30 bg-rose-500/10 p-3 text-xs text-rose-200">
              {error}
            </div>
          )}

          {/* Broadcast Commentary Controls */}
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/10 pt-3 text-xs">
            <button
              type="button"
              onClick={() => setBroadcastEnabled((v) => !v)}
              className={`inline-flex items-center gap-1.5 rounded-xl px-3 py-1.5 font-black ${
                broadcastEnabled ? "bg-purple-500 text-white" : "bg-white/10 text-slate-400"
              }`}
            >
              <Radio className="h-3.5 w-3.5" />
              Broadcast Mode: {broadcastEnabled ? "ON" : "OFF"}
            </button>
            <div className="flex items-center gap-1.5">
              <select
                value={broadcastProvider}
                onChange={(e) =>
                  setBroadcastProvider(e.target.value as "groq" | "gemini" | "openrouter")
                }
                className="rounded-xl border border-white/15 bg-slate-900 px-2.5 py-1.5 text-xs font-bold text-white"
              >
                <option value="groq">Groq Commentary</option>
                <option value="gemini">Gemini Commentary</option>
                <option value="openrouter">OpenRouter Commentary</option>
              </select>
              <button
                type="button"
                onClick={() => setSpeechEnabled((v) => !v)}
                className={`inline-flex items-center gap-1 rounded-xl px-2.5 py-1.5 font-bold ${
                  speechEnabled
                    ? "bg-emerald-500/20 text-emerald-300"
                    : "bg-white/10 text-slate-400"
                }`}
              >
                {speechEnabled ? <Volume2 className="h-3.5 w-3.5" /> : <VolumeX className="h-3.5 w-3.5" />}
                Voice
              </button>
            </div>
          </div>
        </div>

        {/* Live Broadcast Commentary Feed */}
        <div className="rounded-2xl border border-purple-500/20 bg-slate-950/70 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-purple-300">
              Live Broadcast Commentary (Critical Moments Only)
            </span>
            <span className="text-[10px] text-slate-400">
              Grounded in verified eval &amp; PV
            </span>
          </div>
          {commentaryFeed.length === 0 ? (
            <div className="text-xs text-slate-400">
              Commentary triggers automatically on evaluation swings, sacrifices, engine disagreements, and mate threats.
            </div>
          ) : (
            <div className="max-h-56 space-y-2 overflow-y-auto pr-1">
              {commentaryFeed.map((c) => (
                <div
                  key={c.id}
                  className="rounded-xl border border-white/10 bg-white/5 p-3 text-xs space-y-1"
                >
                  <div className="flex flex-wrap items-center justify-between gap-1">
                    <span className="font-black text-amber-300">
                      Move {Math.ceil(c.ply / 2)}: {c.moveSan} • {c.eventType} ({c.evalLabel})
                    </span>
                    <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] text-slate-300">
                      {c.provider}
                      {c.cached ? " (cached)" : ""}
                    </span>
                  </div>
                  <p className="text-slate-200 leading-relaxed">{c.text}</p>
                </div>
              ))}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="mb-2 flex items-center justify-between">
            <span className="text-xs font-black uppercase tracking-wider text-slate-400">
              Live PGN
            </span>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(pgn || "*");
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1 text-[11px] font-bold text-cyan-300 hover:text-cyan-200"
            >
              <Copy className="h-3 w-3" /> {copied ? "Copied!" : "Copy PGN"}
            </button>
          </div>
          <div className="max-h-40 overflow-y-auto font-mono text-xs text-slate-200">
            {pgn || "Start a battle to record moves."}
          </div>
        </div>

        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
            Recent Recorded Battles
          </div>
          {recentBattles.length === 0 ? (
            <div className="text-xs text-slate-400">No recorded battles yet.</div>
          ) : (
            <div className="space-y-2">
              {recentBattles.slice(0, 6).map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs"
                >
                  <span className="font-bold text-white">
                    {b.whiteModelId} vs {b.blackModelId}
                  </span>
                  <span className="font-mono text-amber-300">{b.result}</span>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
