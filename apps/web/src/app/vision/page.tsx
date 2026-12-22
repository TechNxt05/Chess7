"use client";

import React, { useEffect, useMemo, useState } from "react";
import { Chess, type Square } from "chess.js";
import { getLegalDestsMap } from "@chess7/chess-engine";
import {
  Award,
  Brain,
  CloudFog,
  Eye,
  EyeOff,
  Mic,
  MicOff,
  RotateCcw,
  Sparkles,
  Volume2,
  VolumeX,
} from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { CHESS7_BOTS, type Chess7Bot } from "@/lib/bots";
import { getPersonalityBotMove } from "@/lib/chessAnalysis";
import { parseSpokenChessMove } from "@/lib/voiceChess";
import {
  computeFogVisibility,
  DEFAULT_VISION_STATS,
  isLightSquare,
  minKnightMoves,
  randomSquare,
  speakChessMove,
  type BlindfoldDifficulty,
  type VisionTrainingStats,
} from "@/lib/visionModes";

type ArenaTab = "BLINDFOLD" | "FOG_OF_WAR" | "DRILLS";
const STATS_KEY = "chess7_vision_stats_v1";

export default function VisionTrainingPage() {
  const [tab, setTab] = useState<ArenaTab>("BLINDFOLD");
  const [stats, setStats] = useState<VisionTrainingStats>(DEFAULT_VISION_STATS);

  // Game state (shared for Blindfold and Fog-of-War)
  const [fen, setFen] = useState(new Chess().fen());
  const [historySan, setHistorySan] = useState<string[]>([]);
  const [historyUci, setHistoryUci] = useState<string[]>([]);
  const [lastMove, setLastMove] = useState<[string, string] | null>(null);
  const [humanColor, setHumanColor] = useState<"w" | "b">("w");
  const [bot, setBot] = useState<Chess7Bot>(
    CHESS7_BOTS.find((b) => b.elo >= 800 && b.elo <= 1250) ?? CHESS7_BOTS[0]!
  );
  const [botThinking, setBotThinking] = useState(false);
  const [voiceListening, setVoiceListening] = useState(false);
  const [voiceStatus, setVoiceStatus] = useState<string | null>(null);

  // Blindfold options
  const [difficulty, setDifficulty] = useState<BlindfoldDifficulty>("FULL_WITH_COORDS");
  const [speechEnabled, setSpeechEnabled] = useState(true);
  const [peeking, setPeeking] = useState(false);
  const [sanInput, setSanInput] = useState("");
  const [sanError, setSanError] = useState<string | null>(null);

  // Visualization Drills
  const [drillType, setDrillType] = useState<"COLOR" | "KNIGHT">("COLOR");
  const [drillSq1, setDrillSq1] = useState<Square>("e4");
  const [drillSq2, setDrillSq2] = useState<Square>("f6");
  const [drillStreak, setDrillStreak] = useState(0);
  const [drillFeedback, setDrillFeedback] = useState<string | null>(null);

  useEffect(() => {
    try {
      const raw = localStorage.getItem(STATS_KEY);
      if (raw) setStats(JSON.parse(raw) as VisionTrainingStats);
    } catch {
      // ignore
    }
    setDrillSq1(randomSquare());
    setDrillSq2(randomSquare());
  }, []);

  const saveStats = (updater: (prev: VisionTrainingStats) => VisionTrainingStats) => {
    setStats((prev) => {
      const next = updater(prev);
      try {
        localStorage.setItem(STATS_KEY, JSON.stringify(next));
      } catch {
        // ignore
      }
      return next;
    });
  };

  const chess = useMemo(() => new Chess(fen), [fen]);
  const isGameOver = chess.isGameOver();
  const isHumanTurn = !isGameOver && chess.turn() === humanColor;

  const fogInfo = useMemo(() => {
    if (tab !== "FOG_OF_WAR") return null;
    return computeFogVisibility(fen, humanColor);
  }, [fen, humanColor, tab]);

  const dests = useMemo(() => {
    if (isGameOver || !isHumanTurn) return new Map<string, string[]>();
    return getLegalDestsMap("standard", fen);
  }, [fen, isGameOver, isHumanTurn]);

  const startNewGame = (nextColor = humanColor) => {
    setHumanColor(nextColor);
    setFen(new Chess().fen());
    setHistorySan([]);
    setHistoryUci([]);
    setLastMove(null);
    setSanError(null);
    setBotThinking(false);
  };

  // Bot turn execution
  useEffect(() => {
    if (tab === "DRILLS" || isGameOver || chess.turn() === humanColor) return;
    let cancelled = false;
    setBotThinking(true);

    const timer = setTimeout(async () => {
      try {
        const res = await getPersonalityBotMove(fen, bot, historyUci, []);
        if (cancelled || !res?.from || !res?.to) return;
        const next = new Chess(fen);
        const applied = next.move({
          from: res.from,
          to: res.to,
          promotion: res.promotion,
        });
        if (!applied) return;

        setFen(next.fen());
        setHistorySan((h) => [...h, applied.san]);
        setHistoryUci((h) => [...h, `${applied.from}${applied.to}${applied.promotion ?? ""}`]);
        setLastMove([applied.from, applied.to]);

        if (tab === "BLINDFOLD") {
          speakChessMove(applied.san, applied.color, speechEnabled);
        }

        if (next.isGameOver()) {
          const won =
            next.isCheckmate() && next.turn() !== humanColor;
          saveStats((s) => ({
            ...s,
            blindfoldGames: tab === "BLINDFOLD" ? s.blindfoldGames + 1 : s.blindfoldGames,
            blindfoldWins: tab === "BLINDFOLD" && won ? s.blindfoldWins + 1 : s.blindfoldWins,
            fogGames: tab === "FOG_OF_WAR" ? s.fogGames + 1 : s.fogGames,
            fogWins: tab === "FOG_OF_WAR" && won ? s.fogWins + 1 : s.fogWins,
          }));
        }
      } finally {
        if (!cancelled) setBotThinking(false);
      }
    }, 350);

    return () => {
      cancelled = true;
      clearTimeout(timer);
    };
  }, [bot, chess, fen, historyUci, humanColor, isGameOver, speechEnabled, tab]);

  const commitHumanMove = (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (isGameOver || !isHumanTurn || botThinking) return;
    const next = new Chess(fen);
    try {
      const m = next.move({ from, to, promotion });
      if (!m) return;
      setFen(next.fen());
      setHistorySan((h) => [...h, m.san]);
      setHistoryUci((h) => [...h, `${m.from}${m.to}${m.promotion ?? ""}`]);
      setLastMove([m.from, m.to]);
      setSanError(null);

      if (tab === "BLINDFOLD") {
        speakChessMove(m.san, m.color, speechEnabled);
      }

      if (next.isGameOver()) {
        const won = next.isCheckmate() && next.turn() !== humanColor;
        saveStats((s) => ({
          ...s,
          blindfoldGames: tab === "BLINDFOLD" ? s.blindfoldGames + 1 : s.blindfoldGames,
          blindfoldWins: tab === "BLINDFOLD" && won ? s.blindfoldWins + 1 : s.blindfoldWins,
          fogGames: tab === "FOG_OF_WAR" ? s.fogGames + 1 : s.fogGames,
          fogWins: tab === "FOG_OF_WAR" && won ? s.fogWins + 1 : s.fogWins,
        }));
      }
    } catch {
      // illegal move
    }
  };

  const handleSanSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (!sanInput.trim() || !isHumanTurn) return;
    const next = new Chess(fen);
    try {
      const m = next.move(sanInput.trim());
      if (!m) {
        setSanError(`Illegal move: ${sanInput.trim()}`);
        return;
      }
      setSanInput("");
      commitHumanMove(m.from, m.to, m.promotion as "q" | "r" | "b" | "n" | undefined);
    } catch {
      setSanError(`Invalid SAN: ${sanInput.trim()}`);
    }
  };

  const handleDrillAnswer = (correct: boolean, detail: string) => {
    const nextStreak = correct ? drillStreak + 1 : 0;
    setDrillStreak(nextStreak);
    setDrillFeedback(correct ? `✓ Correct! ${detail}` : `× ${detail}`);
    saveStats((s) => ({
      ...s,
      drillsAttempted: s.drillsAttempted + 1,
      drillsCorrect: s.drillsCorrect + (correct ? 1 : 0),
      bestDrillStreak: Math.max(s.bestDrillStreak, nextStreak),
    }));
    setTimeout(() => {
      setDrillSq1(randomSquare());
      setDrillSq2(randomSquare());
    }, 650);
  };

  // Security: in Fog-of-War, never pass hidden opponent pieces or hidden lastMove squares to Chess7Board
  const displayFen = tab === "FOG_OF_WAR" && fogInfo ? fogInfo.maskedFen : fen;
  const displayLastMove =
    tab === "BLINDFOLD" && !peeking
      ? null
      : tab === "FOG_OF_WAR" && fogInfo && lastMove
        ? fogInfo.visibleSquares.has(lastMove[1])
          ? lastMove
          : null
        : lastMove;

  const blindfoldBoardProp: "OFF" | "FULL" | "OPPONENT_ONLY" =
    tab !== "BLINDFOLD" || peeking
      ? "OFF"
      : difficulty === "PEEK_OWN"
        ? "OPPONENT_ONLY"
        : "FULL";

  const showCoordinates =
    tab !== "BLINDFOLD" || difficulty !== "FULL_NO_COORDS" || peeking;

  return (
    <div className="mx-auto max-w-6xl space-y-6 px-4 py-6 sm:px-6">
      {/* Header & Stats */}
      <div className="flex flex-col justify-between gap-4 rounded-3xl border border-white/10 bg-slate-900/70 p-6 sm:flex-row sm:items-center">
        <div>
          <div className="inline-flex items-center gap-2 rounded-full bg-purple-500/15 px-3 py-1 text-xs font-bold text-purple-300">
            <Brain className="h-3.5 w-3.5" />
            Visualization &amp; Memory Training
          </div>
          <h1 className="mt-2 text-2xl font-black text-white">
            Blindfold Chess &amp; Fog-of-War
          </h1>
          <p className="mt-1 text-xs text-slate-400">
            Train board visualization, calculation from memory, and imperfect-information play against Stockfish bots.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 text-xs font-bold">
          <button
            type="button"
            onClick={() => {
              const win = window as unknown as {
                SpeechRecognition?: new () => {
                  lang: string;
                  interimResults: boolean;
                  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
                  onerror: () => void;
                  onend: () => void;
                  start: () => void;
                };
                webkitSpeechRecognition?: new () => {
                  lang: string;
                  interimResults: boolean;
                  onresult: (e: { results: ArrayLike<ArrayLike<{ transcript: string }>> }) => void;
                  onerror: () => void;
                  onend: () => void;
                  start: () => void;
                };
              };
              const SR = typeof window !== "undefined" ? win.SpeechRecognition || win.webkitSpeechRecognition : undefined;
              if (!SR) {
                setVoiceStatus("SpeechRecognition not supported in this browser.");
                return;
              }
              const rec = new SR();
              rec.lang = "en-US";
              rec.interimResults = false;
              setVoiceListening(true);
              setVoiceStatus("Listening for move (e.g. 'Knight f3')...");
              rec.onresult = (e) => {
                const text = e.results[0]?.[0]?.transcript ?? "";
                const mv = parseSpokenChessMove(text, fen);
                if (mv) {
                  setVoiceStatus(`Heard "${text}" → ${mv.san}`);
                  try {
                    const next = new Chess(fen);
                    const applied = next.move({ from: mv.from, to: mv.to, promotion: mv.promotion });
                    setFen(next.fen());
                    setHistorySan((h) => [...h, applied.san]);
                    setHistoryUci((h) => [...h, `${applied.from}${applied.to}${applied.promotion ?? ""}`]);
                    setLastMove([applied.from, applied.to]);
                  } catch {
                    setVoiceStatus(`Illegal move for "${text}"`);
                  }
                } else {
                  setVoiceStatus(`Could not match "${text}" to a legal move.`);
                }
              };
              rec.onerror = () => {
                setVoiceListening(false);
                setVoiceStatus("Voice recognition error.");
              };
              rec.onend = () => setVoiceListening(false);
              rec.start();
            }}
            className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 ${
              voiceListening ? "bg-rose-500 text-white" : "bg-cyan-400/20 text-cyan-200"
            }`}
          >
            {voiceListening ? <MicOff className="h-3.5 w-3.5" /> : <Mic className="h-3.5 w-3.5" />}
            {voiceListening ? "Listening..." : "Speak Move"}
          </button>
          <span className="rounded-xl bg-white/10 px-3 py-1.5 text-slate-200">
            Blindfold: {stats.blindfoldWins}/{stats.blindfoldGames} W
          </span>
          <span className="rounded-xl bg-white/10 px-3 py-1.5 text-slate-200">
            Fog-of-War: {stats.fogWins}/{stats.fogGames} W
          </span>
          <span className="inline-flex items-center gap-1 rounded-xl bg-amber-400/15 px-3 py-1.5 text-amber-300">
            <Award className="h-3.5 w-3.5" /> Drill Best: {stats.bestDrillStreak}
          </span>
        </div>
      </div>

      {/* Mode Switcher */}
      {voiceStatus && (
        <div className="rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-4 py-2 text-xs font-bold text-cyan-200">
          🎙️ {voiceStatus}
        </div>
      )}
      <div className="flex flex-wrap gap-2">
        <button
          type="button"
          onClick={() => setTab("BLINDFOLD")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
            tab === "BLINDFOLD" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <EyeOff className="h-4 w-4" /> Blindfold Chess
        </button>
        <button
          type="button"
          onClick={() => setTab("FOG_OF_WAR")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
            tab === "FOG_OF_WAR" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <CloudFog className="h-4 w-4" /> Fog of War
        </button>
        <button
          type="button"
          onClick={() => setTab("DRILLS")}
          className={`inline-flex items-center gap-2 rounded-xl px-4 py-2 text-xs font-black transition ${
            tab === "DRILLS" ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-200 hover:bg-white/20"
          }`}
        >
          <Sparkles className="h-4 w-4" /> Visualization Drills
        </button>
      </div>

      {tab === "DRILLS" ? (
        <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-6 space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => {
                  setDrillType("COLOR");
                  setDrillFeedback(null);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-black ${
                  drillType === "COLOR" ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-slate-300"
                }`}
              >
                Square Color Drill
              </button>
              <button
                type="button"
                onClick={() => {
                  setDrillType("KNIGHT");
                  setDrillFeedback(null);
                }}
                className={`rounded-xl px-3.5 py-2 text-xs font-black ${
                  drillType === "KNIGHT" ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-slate-300"
                }`}
              >
                Knight Path Drill
              </button>
            </div>
            <div className="text-xs font-bold text-slate-300">
              Streak: <b className="text-amber-300">{drillStreak}</b> · Accuracy:{" "}
              {stats.drillsAttempted > 0
                ? `${Math.round((stats.drillsCorrect / stats.drillsAttempted) * 100)}%`
                : "—"}
            </div>
          </div>

          {drillType === "COLOR" ? (
            <div className="space-y-4 text-center py-6">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                What color is square
              </div>
              <div className="font-mono text-5xl font-black text-white uppercase">{drillSq1}</div>
              <div className="flex justify-center gap-3">
                <button
                  type="button"
                  onClick={() =>
                    handleDrillAnswer(
                      isLightSquare(drillSq1),
                      `${drillSq1} is ${isLightSquare(drillSq1) ? "Light" : "Dark"}`
                    )
                  }
                  className="rounded-2xl bg-amber-100 px-8 py-3 text-sm font-black text-slate-950 hover:bg-white"
                >
                  Light Square
                </button>
                <button
                  type="button"
                  onClick={() =>
                    handleDrillAnswer(
                      !isLightSquare(drillSq1),
                      `${drillSq1} is ${isLightSquare(drillSq1) ? "Light" : "Dark"}`
                    )
                  }
                  className="rounded-2xl bg-slate-800 px-8 py-3 text-sm font-black text-white border border-white/15 hover:bg-slate-700"
                >
                  Dark Square
                </button>
              </div>
            </div>
          ) : (
            <div className="space-y-4 text-center py-6">
              <div className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Minimum Knight Moves From
              </div>
              <div className="font-mono text-4xl font-black text-white uppercase">
                {drillSq1} → {drillSq2}
              </div>
              <div className="flex flex-wrap justify-center gap-2">
                {[0, 1, 2, 3, 4, 5, 6].map((n) => (
                  <button
                    key={n}
                    type="button"
                    onClick={() => {
                      const actual = minKnightMoves(drillSq1, drillSq2);
                      handleDrillAnswer(actual === n, `Shortest path ${drillSq1}→${drillSq2} is ${actual} moves`);
                    }}
                    className="h-12 w-12 rounded-2xl bg-white/10 font-mono text-base font-black text-white hover:bg-amber-400 hover:text-slate-950"
                  >
                    {n}
                  </button>
                ))}
              </div>
            </div>
          )}

          {drillFeedback && (
            <div className="rounded-2xl bg-slate-950/70 p-3 text-center text-xs font-bold text-cyan-300">
              {drillFeedback}
            </div>
          )}
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          {/* Board */}
          <div className="lg:col-span-6 space-y-3">
            <Chess7Board
              fen={displayFen}
              orientation={humanColor === "w" ? "white" : "black"}
              turnColor={chess.turn() === "w" ? "white" : "black"}
              movableColor={isHumanTurn ? (humanColor === "w" ? "white" : "black") : "none"}
              dests={dests}
              lastMove={displayLastMove}
              checkColor={tab === "BLINDFOLD" && !peeking ? false : chess.inCheck() ? (chess.turn() === "w" ? "white" : "black") : false}
              showCoordinates={showCoordinates}
              blindfoldMode={blindfoldBoardProp}
              fogVisibleSquares={fogInfo?.visibleSquares ?? null}
              premovable={false}
              onMove={commitHumanMove}
            />

            {tab === "BLINDFOLD" && (
              <form onSubmit={handleSanSubmit} className="flex gap-2">
                <input
                  value={sanInput}
                  onChange={(e) => setSanInput(e.target.value)}
                  placeholder="Type SAN move (e.g. e4, Nf3, O-O)..."
                  className="flex-1 rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2 text-xs font-mono font-bold text-white focus:border-amber-400 focus:outline-none"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
                >
                  Play Move
                </button>
              </form>
            )}
            {sanError && <p className="text-xs font-bold text-rose-400">{sanError}</p>}
          </div>

          {/* Controls & Move Log */}
          <div className="lg:col-span-6 space-y-4">
            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5 space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-sm font-black text-white">
                  {isGameOver
                    ? chess.isCheckmate()
                      ? `Checkmate — ${chess.turn() === "w" ? "Black" : "White"} wins!`
                      : "Game Drawn"
                    : botThinking
                      ? `${bot.name} is thinking...`
                      : isHumanTurn
                        ? "Your turn"
                        : "Waiting for bot..."}
                </span>
                <div className="flex gap-2">
                  {tab === "BLINDFOLD" && (
                    <button
                      type="button"
                      onClick={() => {
                        setPeeking(true);
                        setTimeout(() => setPeeking(false), 1500);
                      }}
                      className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-slate-200 hover:bg-white/20"
                    >
                      <Eye className="h-3.5 w-3.5" /> Peek (1.5s)
                    </button>
                  )}
                  <button
                    type="button"
                    onClick={() => startNewGame()}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-amber-300"
                  >
                    <RotateCcw className="h-3.5 w-3.5" /> New Game
                  </button>
                </div>
              </div>

              {tab === "BLINDFOLD" && (
                <div className="space-y-2">
                  <div className="text-[11px] font-bold uppercase text-slate-400">
                    Blindfold Difficulty
                  </div>
                  <div className="flex flex-wrap gap-1.5 text-xs">
                    {(
                      [
                        { id: "PEEK_OWN", label: "Peek Own Pieces" },
                        { id: "FULL_WITH_COORDS", label: "Full + Coords" },
                        { id: "FULL_NO_COORDS", label: "Master (No Coords)" },
                      ] as const
                    ).map((d) => (
                      <button
                        key={d.id}
                        type="button"
                        onClick={() => setDifficulty(d.id)}
                        className={`rounded-xl px-3 py-1.5 font-bold ${
                          difficulty === d.id
                            ? "bg-purple-500 text-white"
                            : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {d.label}
                      </button>
                    ))}
                    <button
                      type="button"
                      onClick={() => setSpeechEnabled((v) => !v)}
                      className={`inline-flex items-center gap-1 rounded-xl px-3 py-1.5 font-bold ${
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
              )}

              <div className="grid gap-2 sm:grid-cols-2 text-xs">
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
                    Opponent Bot
                  </label>
                  <select
                    value={bot.id}
                    onChange={(e) => {
                      const found = CHESS7_BOTS.find((b) => b.id === e.target.value);
                      if (found) setBot(found);
                    }}
                    className="w-full rounded-xl border border-white/15 bg-slate-950 px-3 py-2 font-bold text-white"
                  >
                    {CHESS7_BOTS.slice(0, 12).map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.avatar} {b.name} ({b.elo})
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className="mb-1 block text-[11px] font-bold uppercase text-slate-400">
                    Play As
                  </label>
                  <div className="grid grid-cols-2 gap-1.5">
                    {(["w", "b"] as const).map((c) => (
                      <button
                        key={c}
                        type="button"
                        onClick={() => startNewGame(c)}
                        className={`rounded-xl py-2 font-black ${
                          humanColor === c ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                        }`}
                      >
                        {c === "w" ? "♔ White" : "♚ Black"}
                      </button>
                    ))}
                  </div>
                </div>
              </div>
            </div>

            <div className="rounded-3xl border border-white/10 bg-slate-900/70 p-5">
              <div className="mb-2 text-xs font-black uppercase tracking-wider text-slate-400">
                Move Transcript ({historySan.length} plies)
              </div>
              {historySan.length === 0 ? (
                <p className="text-xs text-slate-500">No moves played yet.</p>
              ) : (
                <div className="flex flex-wrap gap-1.5 text-xs font-mono">
                  {historySan.map((san, idx) => (
                    <span key={idx} className="rounded bg-white/10 px-2 py-0.5 text-slate-200">
                      {idx % 2 === 0 ? `${Math.floor(idx / 2) + 1}. ` : ""}
                      {tab === "FOG_OF_WAR" && idx % 2 !== (humanColor === "w" ? 0 : 1)
                        ? "???"
                        : san}
                    </span>
                  ))}
                </div>
              )}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
