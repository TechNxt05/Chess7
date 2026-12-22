"use client";

import React, { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { Chess } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import type { LabModelAnalysisResult, LabModelId } from "@chess7/shared-types";
import { Brain, Copy, Flag, Loader2, Mic, RotateCcw, Undo2 } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { apiFetch } from "@/lib/api";
import { runBrowserStockfishLab } from "@/lib/labClientAnalysis";
import { parseSpokenChessMove, startVoiceMoveRecognition } from "@/lib/voiceChess";

const AI_OPPONENTS: Array<{ id: LabModelId; label: string }> = [
  { id: "stockfish-wasm", label: "Stockfish 19 (Browser WASM — Free)" },
  { id: "laya", label: "Laya (Open-Source System-1)" },
  { id: "jev", label: "Jev (System-1 API)" },
  { id: "stockfish-native", label: "Stockfish 19 (Server Worker)" },
  { id: "lc0", label: "Leela Chess Zero (Worker)" },
  { id: "maia", label: "Maia Chess (Human NN Worker)" },
  { id: "berserk", label: "Berserk UCI (Worker)" },
];

export default function ChessLabPlayPage() {
  const [opponent, setOpponent] = useState<LabModelId>("stockfish-wasm");
  const [playerColor, setPlayerColor] = useState<"w" | "b">("w");
  const [skillLevel, setSkillLevel] = useState(10);
  const [movetimeMs, setMovetimeMs] = useState(500);
  const [pgn, setPgn] = useState("");
  const [fen, setFen] = useState(new Chess().fen());
  const [resigned, setResigned] = useState(false);
  const [thinking, setThinking] = useState(false);
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showHeatmap, setShowHeatmap] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  const chess = useMemo(() => {
    const c = new Chess();
    if (pgn) {
      try {
        c.loadPgn(pgn);
      } catch {
        // fallback
      }
    }
    return c;
  }, [pgn]);

  const isGameOver = resigned || chess.isGameOver();
  const isPlayerTurn = !isGameOver && chess.turn() === playerColor;
  const dests = useMemo(
    () => (isPlayerTurn ? getLegalDestsMap("standard", fen) : new Map<string, string[]>()),
    [fen, isPlayerTurn]
  );

  const startNewGame = (nextColor: "w" | "b" = playerColor) => {
    const c = new Chess();
    setPlayerColor(nextColor);
    setPgn("");
    setFen(c.fen());
    setResigned(false);
    setStatusMsg(null);
  };

  useEffect(() => {
    if (isGameOver || chess.turn() === playerColor) return;
    let cancelled = false;

    const makeAiMove = async () => {
      setThinking(true);
      setStatusMsg(null);
      try {
        let res: LabModelAnalysisResult;
        if (opponent === "stockfish-wasm") {
          res = await runBrowserStockfishLab({
            fen: chess.fen(),
            movetimeMs,
            multiPv: 1,
            skillLevel,
          });
        } else {
          const apiRes = await apiFetch<{ results: LabModelAnalysisResult[] }>("/api/lab/analyze", {
            method: "POST",
            body: JSON.stringify({
              fen: chess.fen(),
              modelIds: [opponent],
              movetimeMs,
              multiPv: 1,
            }),
          });
          res = apiRes.results[0];
        }

        if (cancelled) return;
        if (res.status !== "OK" || !res.selectedMoveUci) {
          setStatusMsg(res.error || `${opponent} is unavailable.`);
          return;
        }

        const next = new Chess();
        if (pgn) next.loadPgn(pgn);
        const uci = res.selectedMoveUci;
        const m = next.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (m) {
          setPgn(next.pgn());
          setFen(next.fen());
        }
      } catch (err) {
        if (!cancelled) {
          setStatusMsg(err instanceof Error ? err.message : "AI move failed");
        }
      } finally {
        if (!cancelled) setThinking(false);
      }
    };

    void makeAiMove();
    return () => {
      cancelled = true;
    };
  }, [fen, pgn, opponent, playerColor, isGameOver, movetimeMs, skillLevel, chess]);

  const handlePlayerMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (!isPlayerTurn || thinking) return;
    const next = new Chess();
    if (pgn) next.loadPgn(pgn);
    try {
      const m = next.move({ from, to, promotion: promotion ?? "q" });
      if (!m) return;
      setPgn(next.pgn());
      setFen(next.fen());
    } catch {
      // illegal move
    }
  };

  const handleTakeback = () => {
    if (thinking) return;
    const next = new Chess();
    if (pgn) next.loadPgn(pgn);
    next.undo();
    if (next.turn() !== playerColor) next.undo();
    setPgn(next.pgn());
    setFen(next.fen());
    setResigned(false);
  };

  const resultLabel = useMemo(() => {
    if (resigned) return `Resigned — ${playerColor === "w" ? "0-1" : "1-0"}`;
    if (chess.isCheckmate()) return `Checkmate — ${chess.turn() === "w" ? "0-1" : "1-0"}`;
    if (chess.isDraw()) return "Draw — 1/2-1/2";
    return null;
  }, [chess, resigned, playerColor]);

  return (
    <div className="grid gap-6 lg:grid-cols-12">
      <div className="space-y-4 lg:col-span-6">
        <div className="rounded-2xl border border-white/10 bg-slate-950/70 p-4">
          <div className="mb-3 flex items-center justify-between">
            <span className="text-xs font-black text-white">
              {thinking ? (
                <span className="inline-flex items-center gap-1.5 text-cyan-300">
                  <Loader2 className="h-3.5 w-3.5 animate-spin" /> AI Thinking...
                </span>
              ) : resultLabel ? (
                <span className="text-amber-300">{resultLabel}</span>
              ) : isPlayerTurn ? (
                <span className="text-emerald-300">Your Turn</span>
              ) : (
                "Waiting for AI"
              )}
            </span>
            <div className="flex items-center gap-1.5">
              <button
                type="button"
                onClick={handleTakeback}
                className="inline-flex items-center gap-1 rounded-lg border border-white/15 bg-white/5 px-2.5 py-1 text-[11px] font-bold text-slate-300 hover:bg-white/10"
              >
                <Undo2 className="h-3.5 w-3.5" /> Takeback
              </button>
              <button
                type="button"
                onClick={() => setShowHeatmap((h) => !h)}
                className={`inline-flex items-center gap-1 rounded-lg border px-2.5 py-1 text-[11px] font-bold ${
                  showHeatmap
                    ? "border-cyan-400 bg-cyan-400/20 text-cyan-200"
                    : "border-white/15 bg-white/5 text-slate-200 hover:bg-white/10"
                }`}
              >
                {showHeatmap ? "Heatmap: ON" : "Heatmap"}
              </button>
              <button
                type="button"
                disabled={!isPlayerTurn || thinking}
                onClick={() => {
                  setVoiceStatus("Listening...");
                  startVoiceMoveRecognition(
                    (transcript) => {
                      const mv = parseSpokenChessMove(transcript, fen);
                      if (mv) {
                        setVoiceStatus(`Heard "${transcript}" → ${mv.san}`);
                        handlePlayerMove(mv.from, mv.to, mv.promotion);
                      } else {
                        setVoiceStatus(`Heard "${transcript}" — no legal move matched`);
                      }
                    },
                    (err) => setVoiceStatus(err)
                  );
                }}
                className="inline-flex items-center gap-1 rounded-lg border border-purple-400/35 bg-purple-500/15 px-2.5 py-1 text-[11px] font-bold text-purple-200 hover:bg-purple-500/25 disabled:opacity-50"
              >
                <Mic className="h-3.5 w-3.5" /> Speak Move
              </button>
              <button
                type="button"
                onClick={() => setResigned(true)}
                disabled={isGameOver}
                className="inline-flex items-center gap-1 rounded-lg border border-rose-500/30 bg-rose-500/10 px-2.5 py-1 text-[11px] font-bold text-rose-200 hover:bg-rose-500/20 disabled:opacity-50"
              >
                <Flag className="h-3.5 w-3.5" /> Resign
              </button>
            </div>
          </div>
          {voiceStatus && (
            <div className="mb-2 rounded-lg bg-purple-500/15 px-3 py-1 text-[11px] font-bold text-purple-200">
              {voiceStatus}
            </div>
          )}

          <Chess7Board
            fen={fen}
            orientation={playerColor === "w" ? "white" : "black"}
            turnColor={chess.turn() === "w" ? "white" : "black"}
            movableColor={isPlayerTurn ? (playerColor === "w" ? "white" : "black") : "none"}
            dests={dests}
            showHeatmap={showHeatmap}
            onMove={handlePlayerMove}
            premovable={false}
          />
        </div>
      </div>

      <div className="space-y-4 lg:col-span-6">
        <div className="space-y-3 rounded-2xl border border-white/10 bg-slate-950/70 p-5">
          <h2 className="text-sm font-black text-white">Match Configuration</h2>

          <div>
            <label className="block text-xs font-bold text-slate-400">AI Opponent</label>
            <select
              value={opponent}
              onChange={(e) => {
                setOpponent(e.target.value as LabModelId);
                startNewGame(playerColor);
              }}
              className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
            >
              {AI_OPPONENTS.map((o) => (
                <option key={o.id} value={o.id}>
                  {o.label}
                </option>
              ))}
            </select>
          </div>

          <div className="grid gap-3 sm:grid-cols-3">
            <div>
              <label className="block text-xs font-bold text-slate-400">Play As</label>
              <select
                value={playerColor}
                onChange={(e) => startNewGame(e.target.value as "w" | "b")}
                className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value="w">White</option>
                <option value="b">Black</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400">Think Time</label>
              <select
                value={movetimeMs}
                onChange={(e) => setMovetimeMs(Number(e.target.value))}
                className="mt-1 w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs text-white"
              >
                <option value={250}>250 ms</option>
                <option value={500}>500 ms</option>
                <option value={1000}>1000 ms</option>
                <option value={2000}>2000 ms</option>
              </select>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-400">
                WASM Skill ({skillLevel})
              </label>
              <input
                type="range"
                min={0}
                max={20}
                value={skillLevel}
                onChange={(e) => setSkillLevel(Number(e.target.value))}
                disabled={opponent !== "stockfish-wasm"}
                className="mt-2.5 w-full"
              />
            </div>
          </div>

          <div className="flex flex-wrap gap-2 pt-1">
            <button
              type="button"
              onClick={() => startNewGame(playerColor)}
              className="inline-flex items-center gap-1.5 rounded-xl bg-cyan-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-cyan-300"
            >
              <RotateCcw className="h-3.5 w-3.5" /> New Game
            </button>
            <button
              type="button"
              onClick={() => {
                navigator.clipboard?.writeText(pgn || "*");
                setCopied(true);
                setTimeout(() => setCopied(false), 1500);
              }}
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
            >
              <Copy className="h-3.5 w-3.5" /> {copied ? "Copied PGN!" : "Copy PGN"}
            </button>
            <Link
              href="/analysis"
              className="inline-flex items-center gap-1.5 rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-xs font-bold text-slate-200 hover:bg-white/10"
            >
              <Brain className="h-3.5 w-3.5" /> Analysis Studio
            </Link>
          </div>

          {statusMsg && (
            <div className="rounded-xl border border-amber-500/30 bg-amber-500/10 p-3 text-xs text-amber-200">
              {statusMsg}
            </div>
          )}
        </div>

        <div className="rounded-2xl border border-white/10 bg-white/5 p-4">
          <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
            Move History (PGN)
          </div>
          <div className="max-h-56 overflow-y-auto font-mono text-xs leading-relaxed text-slate-200">
            {pgn || "No moves played yet."}
          </div>
        </div>
      </div>
    </div>
  );
}
