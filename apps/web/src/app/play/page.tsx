"use client";

import React, { Suspense, useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  applyVariantMove,
  createInitialGameState,
  getLegalDestsMap,
  getVariantLiveCoachTip,
  TIME_CONTROL_PRESETS,
  undoLastMove,
  VARIANT_META,
  type Chess7GameState,
  type ChessVariant,
} from "@chess7/chess-engine";
import { QRCodeSVG } from "qrcode.react";
import {
  Bot,
  Brain,
  Check,
  Copy,
  Crown,
  Globe,
  Grid3X3,
  Hash,
  Lightbulb,
  Link2,
  QrCode,
  RotateCcw,
  Share2,
  Sliders,
  Sparkles,
  Swords,
  Undo2,
  Users,
  WifiOff,
  X,
} from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Chess7Board } from "@/components/Chess7Board";
import { ChessComMoveTable } from "@/components/ChessComMoveTable";
import { CustomBoardEditor } from "@/components/CustomBoardEditor";
import { AdvantageBar, LiveAnalysisPanel } from "@/components/LiveAnalysisPanel";
import { FormatRulesAndGuide } from "@/components/FormatRulesAndGuide";
import { usePresence } from "@/components/PresenceAndInvitesProvider";
import { ShareMatchModal } from "@/components/ShareMatchModal";
import { useChess7Theme } from "@/components/ThemeContext";
import { apiFetch } from "@/lib/api";
import { customBotToChess7Bot, type CustomBotRecord } from "@/lib/chessDna";
import { BOT_TIER_META, CHESS7_BOTS, type BotTier, type Chess7Bot } from "@/lib/bots";
import {
  getPersonalityBotMove,
  getSinglePositionAssist,
  useChessAnalysis,
  type AnalysisEngineMode,
  type PositionEval,
} from "@/lib/chessAnalysis";
import {
  PRACTICE_OPENINGS,
  PRACTICE_SCENARIOS,
  type PracticeOpening,
  type PracticeScenario,
} from "@/lib/practiceLibrary";
import { getChess7Socket } from "@/lib/socket";
import { playChessSound } from "@/lib/sound";

function PlayPageContent() {
  const router = useRouter();
  const search = useSearchParams();
  const roomQuery = search.get("room");
  const { user } = useAuth();
  const { friends, sendMatchInvite } = usePresence();
  const { soundPack } = useChess7Theme();

  const [mode, setMode] = useState<"ONLINE" | "BOT" | "PASS_PLAY" | "BOARD_EDITOR">("ONLINE");
  const [variant, setVariant] = useState<ChessVariant>("standard");
  const [tcId, setTcId] = useState("5+0");
  const [useCustomTime, setUseCustomTime] = useState(false);
  const [customMinutes, setCustomMinutes] = useState(7);
  const [customIncrement, setCustomIncrement] = useState(3);
  const [playerName, setPlayerName] = useState("Player 7");
  const [liveAnalysisEnabled, setLiveAnalysisEnabled] = useState(false);
  const [allowTakeback, setAllowTakeback] = useState(true);
  const [customInitialFen, setCustomInitialFen] = useState<string | undefined>(undefined);

  const [searching, setSearching] = useState(false);
  const [createdRoom, setCreatedRoom] = useState<{
    gameId: string;
    roomCode: string;
    creatorColor: "w" | "b";
    url: string;
  } | null>(null);
  const [showQrModal, setShowQrModal] = useState(false);
  const [copiedKey, setCopiedKey] = useState<string | null>(null);
  const [joinCodeInput, setJoinCodeInput] = useState("");
  const [joinError, setJoinError] = useState<string | null>(null);

  // Offline / Bot game state
  const [botTier, setBotTier] = useState<BotTier>("ADVANCED");
  const [selectedBot, setSelectedBot] = useState<Chess7Bot>(
    CHESS7_BOTS.find((b) => b.id === "captain-cool") ?? CHESS7_BOTS[0]
  );
  const [defeatedBots, setDefeatedBots] = useState<string[]>([]);
  const [botQuote, setBotQuote] = useState<string>(
    "Stay calm. Take it deep into the endgame."
  );
  const [humanColor, setHumanColor] = useState<"w" | "b">("w");
  const [practiceType, setPracticeType] = useState<"NONE" | "OPENING" | "MIDDLEGAME" | "ENDGAME">("NONE");
  const [selectedOpening, setSelectedOpening] = useState<PracticeOpening>(PRACTICE_OPENINGS[0]);
  const [openingDirection, setOpeningDirection] = useState<"LEARN" | "AGAINST">("LEARN");
  const [selectedScenario, setSelectedScenario] = useState<PracticeScenario>(PRACTICE_SCENARIOS[0]);

  const [assistEval, setAssistEval] = useState<PositionEval | null>(null);
  const [assistLoading, setAssistLoading] = useState(false);
  const [assistsUsed, setAssistsUsed] = useState(0);

  const [localGame, setLocalGame] = useState<Chess7GameState>(() =>
    createInitialGameState({
      id: "local-1",
      variant: "standard",
      whiteName: "You",
      blackName: "Captain Cool #7",
      liveAnalysisEnabled: false,
    })
  );
  const [botThinking, setBotThinking] = useState(false);
  const [engineMode, setEngineMode] = useState<AnalysisEngineMode>("STOCKFISH");
  const [showBestArrow, setShowBestArrow] = useState(true);
  const [showBotSetupModal, setShowBotSetupModal] = useState(false);
  const [showGameOverModal, setShowGameOverModal] = useState(false);
  const [showLocalShareModal, setShowLocalShareModal] = useState(false);
  const [customBots, setCustomBots] = useState<Chess7Bot[]>([]);
  const [showCloneTab, setShowCloneTab] = useState(false);

  const default1500Bot =
    CHESS7_BOTS.find((b) => b.id === "captain-cool") ?? CHESS7_BOTS[0];

  useEffect(() => {
    try {
      const raw = localStorage.getItem("chess7_defeated_bots");
      if (raw) setDefeatedBots(JSON.parse(raw) as string[]);
    } catch {
      // ignore
    }
  }, []);

  const [localViewPly, setLocalViewPly] = useState<number | null>(null);
  const [lastLocalMoveTs, setLastLocalMoveTs] = useState<number>(() => Date.now());

  useEffect(() => {
    const customBotId = search.get("customBotId");
    void apiFetch<{ bots: CustomBotRecord[] }>("/api/bots/custom")
      .then((res) => {
        const mapped = (res.bots ?? []).map(customBotToChess7Bot);
        setCustomBots(mapped);
        if (customBotId) {
          const found = mapped.find((b) => b.id === `custom-${customBotId}`);
          if (found) {
            setSelectedBot(found);
            setShowCloneTab(true);
            setShowBotSetupModal(false);
            setMode("BOT");
            startLocalGame("BOT", "standard", liveAnalysisEnabled, undefined, found, humanColor);
          }
        }
      })
      .catch(() => {
        // ignore offline
      });
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    const m = search.get("mode");
    const customBotId = search.get("customBotId");
    const fenParam = search.get("fen");
    if (fenParam) {
      setMode("BOT");
      setShowBotSetupModal(false);
      setLocalGame(
        createInitialGameState({
          id: `local-${Date.now()}`,
          variant: "standard",
          whiteName: humanColor === "w" ? playerName : selectedBot.name,
          blackName: humanColor === "b" ? playerName : selectedBot.name,
          baseSeconds: 600,
          incrementSeconds: 5,
          liveAnalysisEnabled: true,
          initialFen: fenParam,
        })
      );
    } else if (m === "bot") {
      setMode("BOT");
      if (!customBotId) {
        setShowBotSetupModal(true);
      }
    } else if (m === "pass") {
      setMode("PASS_PLAY");
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [search]);

  useEffect(() => {
    if ((mode === "BOT" || mode === "PASS_PLAY") && localGame.status === "COMPLETED") {
      setShowGameOverModal(true);
    } else {
      setShowGameOverModal(false);
    }
  }, [mode, localGame.status, localGame.id]);

  const presetTc = TIME_CONTROL_PRESETS.find((t) => t.id === tcId) ?? TIME_CONTROL_PRESETS[5];
  const tc = useCustomTime
    ? {
        id: `custom-${customMinutes}+${customIncrement}`,
        label: `${customMinutes}+${customIncrement} Custom`,
        baseSeconds: Math.max(30, Math.round(customMinutes * 60)),
        incrementSeconds: Math.max(0, Math.round(customIncrement)),
        isArmageddon: false,
      }
    : presetTc;

  useEffect(() => {
    if (user?.username) {
      setPlayerName(user.username);
    }
  }, [user?.username]);

  // Auto-join if ?room=XXXXXX is in URL
  useEffect(() => {
    if (!roomQuery) return;
    void apiFetch<{ gameId: string }>("/api/games/join-code", {
      method: "POST",
      body: JSON.stringify({ roomCode: roomQuery }),
    })
      .then((res) => router.replace(`/game/${res.gameId}`))
      .catch((err) => setJoinError(err instanceof Error ? err.message : "Room not found"));
  }, [roomQuery, router]);

  useEffect(() => {
    const socket = getChess7Socket();
    const onFound = ({ gameId, color }: { gameId: string; color: "w" | "b" }) => {
      setSearching(false);
      router.push(`/game/${gameId}?color=${color}`);
    };
    socket.on("match:found", onFound);
    return () => {
      socket.off("match:found", onFound);
    };
  }, [router]);

  const startLocalGame = (
    nextMode: "BOT" | "PASS_PLAY",
    v: ChessVariant = variant,
    analysisOn: boolean = liveAnalysisEnabled,
    initialFen?: string,
    overrideBot: Chess7Bot = selectedBot,
    overrideHumanColor: "w" | "b" = humanColor
  ) => {
    setAssistEval(null);
    setAssistsUsed(0);
    setBotQuote(overrideBot.quotes.start);
    const g = createInitialGameState({
      id: `local-${Date.now()}`,
      variant: v,
      whiteName:
        nextMode === "BOT" ? (overrideHumanColor === "w" ? playerName : overrideBot.name) : "White",
      blackName:
        nextMode === "BOT" ? (overrideHumanColor === "b" ? playerName : overrideBot.name) : "Black",
      baseSeconds: tc.baseSeconds,
      incrementSeconds: tc.incrementSeconds,
      isArmageddon: tc.isArmageddon,
      liveAnalysisEnabled: analysisOn,
      allowTakeback,
      initialFen,
    });
    setLocalGame(g);
  };

  const startPracticeSession = (
    type: "NONE" | "OPENING" | "MIDDLEGAME" | "ENDGAME",
    botOverride: Chess7Bot = selectedBot,
    op: PracticeOpening = selectedOpening,
    dir: "LEARN" | "AGAINST" = openingDirection,
    scen: PracticeScenario = selectedScenario
  ) => {
    setPracticeType(type);
    if (type === "NONE") {
      startLocalGame("BOT", "standard", liveAnalysisEnabled, undefined, botOverride, humanColor);
      return;
    }
    if (type === "OPENING") {
      const nextHumanColor: "w" | "b" =
        dir === "LEARN" ? op.recommendedFor : op.recommendedFor === "w" ? "b" : "w";
      setHumanColor(nextHumanColor);
      startLocalGame("BOT", "standard", true, undefined, botOverride, nextHumanColor);
      return;
    }
    // MIDDLEGAME or ENDGAME
    setHumanColor(scen.playerColor);
    startLocalGame("BOT", "standard", true, scen.fen, botOverride, scen.playerColor);
  };

  // Trigger Personality Bot move when it's Bot's turn
  useEffect(() => {
    if (mode !== "BOT" || localGame.status !== "LIVE") return;
    if (localGame.turn === humanColor) return;
    if (localGame.variant !== "standard" && localGame.variant !== "chess960") return;

    let cancelled = false;
    setBotThinking(true);
    const forcedMoves =
      practiceType === "OPENING" ? selectedOpening.steps.map((s) => s.uci) : undefined;
    const historyUci = localGame.moves.map((m) => m.uci);

    void getPersonalityBotMove(localGame.fen, selectedBot, historyUci, forcedMoves).then((mv) => {
      if (cancelled) return;
      setBotThinking(false);
      if (!mv) return;
      setLocalGame((prev) => {
        const next = applyVariantMove(prev, {
          from: mv.from,
          to: mv.to,
          promotion: mv.promotion,
          elapsedMs: selectedBot.thinkMs,
        });
        if (next) {
          playChessSound(
            next.isCheckmate ? "checkmate" : next.inCheck ? "check" : "move",
            soundPack
          );
          const lastMove = next.moves[next.moves.length - 1];
          if (next.status === "COMPLETED") {
            const botWon =
              (humanColor === "w" && next.result === "0-1") ||
              (humanColor === "b" && next.result === "1-0");
            const humanWon =
              (humanColor === "w" && next.result === "1-0") ||
              (humanColor === "b" && next.result === "0-1");
            if (botWon) setBotQuote(selectedBot.quotes.win);
            else if (humanWon) {
              setBotQuote(selectedBot.quotes.lose);
              setDefeatedBots((d) => {
                if (d.includes(selectedBot.id)) return d;
                const updated = [...d, selectedBot.id];
                try {
                  localStorage.setItem("chess7_defeated_bots", JSON.stringify(updated));
                } catch {
                  // ignore
                }
                return updated;
              });
            }
          } else if (next.inCheck) {
            setBotQuote(selectedBot.quotes.check);
          } else if (lastMove?.san.includes("x")) {
            setBotQuote(selectedBot.quotes.capture);
          }
        }
        return next ?? prev;
      });
    });
    return () => {
      cancelled = true;
    };
  }, [
    mode,
    localGame.fen,
    localGame.turn,
    localGame.status,
    localGame.variant,
    localGame.moves,
    humanColor,
    selectedBot,
    practiceType,
    selectedOpening,
    soundPack,
  ]);

  const localAnalysisUnlocked = Boolean(
    localGame.liveAnalysisEnabled ||
      localGame.status === "COMPLETED" ||
      practiceType !== "NONE" ||
      assistEval !== null
  );
  const localAnalysis = useChessAnalysis(
    localGame.moves,
    11,
    engineMode,
    mode !== "ONLINE" &&
      Boolean(localGame.liveAnalysisEnabled || localGame.status === "COMPLETED" || practiceType !== "NONE")
  );
  const localCurPly = localGame.moves.length;
  const localCurEval = assistEval ?? localAnalysis.evalsByPly[localCurPly] ?? localAnalysis.evalsByPly[0];

  const openingGuideStep = useMemo(() => {
    if (practiceType !== "OPENING" || openingDirection !== "LEARN") return null;
    if (localGame.turn !== humanColor) return null;
    const ply = localGame.moves.length;
    if (ply >= selectedOpening.steps.length) return null;
    const inBook = selectedOpening.steps
      .slice(0, ply)
      .every((s, idx) => localGame.moves[idx]?.uci === s.uci);
    return inBook ? selectedOpening.steps[ply] : null;
  }, [practiceType, openingDirection, localGame.turn, localGame.moves, humanColor, selectedOpening]);

  const localBestArrows = useMemo(() => {
    if (assistEval?.bestMoveUci && assistEval.bestMoveUci.length >= 4) {
      return [
        {
          orig: assistEval.bestMoveUci.slice(0, 2),
          dest: assistEval.bestMoveUci.slice(2, 4),
          brush: "green",
        },
      ];
    }
    if (openingGuideStep && openingGuideStep.uci.length >= 4) {
      return [
        {
          orig: openingGuideStep.uci.slice(0, 2),
          dest: openingGuideStep.uci.slice(2, 4),
          brush: "blue",
        },
      ];
    }
    if (!localAnalysisUnlocked || !showBestArrow || !localCurEval?.bestMoveUci) return [];
    const uci = localCurEval.bestMoveUci;
    if (uci.length < 4) return [];
    return [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush: "green" }];
  }, [assistEval, openingGuideStep, localAnalysisUnlocked, showBestArrow, localCurEval?.bestMoveUci]);

  const handleRequestAssist = async () => {
    if (assistLoading || localGame.status !== "LIVE") return;
    setAssistLoading(true);
    const ev = await getSinglePositionAssist(localGame.fen, 13);
    setAssistLoading(false);
    if (ev) {
      setAssistEval(ev);
      setAssistsUsed((c) => c + 1);
    }
  };

  const copyText = (key: string, val: string) => {
    void navigator.clipboard.writeText(val);
    setCopiedKey(key);
    setTimeout(() => setCopiedKey(null), 1800);
  };

  const getOrCreateGuestId = () => {
    if (typeof window === "undefined") return undefined;
    let gid = localStorage.getItem("chess7_guest_id");
    if (!gid) {
      gid = `g-${Math.random().toString(36).slice(2, 10)}-${Date.now().toString(36)}`;
      localStorage.setItem("chess7_guest_id", gid);
    }
    return gid;
  };

  const handleFindMatch = () => {
    const chosenName = user?.username || playerName.trim() || "Player 7";
    if (!user && typeof window !== "undefined") {
      sessionStorage.setItem("chess7_guest_name", chosenName);
    }
    const socket = getChess7Socket();
    if (!socket.connected) socket.connect();
    setSearching(true);
    socket.emit("queue:join", {
      playerName: chosenName,
      userId: user?.id,
      rating: 1200,
      variant,
      baseSeconds: tc.baseSeconds,
      incrementSeconds: tc.incrementSeconds,
      isArmageddon: tc.isArmageddon,
    });
  };

  const handleCreateChallenge = async (overrideFen?: string) => {
    try {
      const chosenName = user?.username || playerName.trim() || "Player 7";
      const guestId = user ? undefined : getOrCreateGuestId();
      if (!user && typeof window !== "undefined") {
        sessionStorage.setItem("chess7_guest_name", chosenName);
      }
      const res = await apiFetch<{
        gameId: string;
        roomCode: string;
        creatorColor: "w" | "b";
      }>("/api/games/challenge", {
        method: "POST",
        body: JSON.stringify({
          variant,
          baseSeconds: tc.baseSeconds,
          incrementSeconds: tc.incrementSeconds,
          isArmageddon: tc.isArmageddon,
          liveAnalysisEnabled,
          allowTakeback,
          initialFen: overrideFen ?? customInitialFen,
          playerName: chosenName,
          guestId,
        }),
      });
      const url = `${window.location.origin}/play?room=${res.roomCode}`;
      setCreatedRoom({
        gameId: res.gameId,
        roomCode: res.roomCode,
        creatorColor: res.creatorColor,
        url,
      });
      router.push(`/game/${res.gameId}?color=${res.creatorColor}`);
    } catch {
      // ignore
    }
  };

  const handleJoinByCode = async (e: React.FormEvent) => {
    e.preventDefault();
    setJoinError(null);
    try {
      const res = await apiFetch<{ gameId: string }>("/api/games/join-code", {
        method: "POST",
        body: JSON.stringify({ roomCode: joinCodeInput }),
      });
      router.push(`/game/${res.gameId}`);
    } catch (err) {
      setJoinError(err instanceof Error ? err.message : "Room not found");
    }
  };

  const dests = getLegalDestsMap(localGame.variant, localGame.fen);
  const onlineFriends = friends.filter((f) => f.status !== "OFFLINE");

  return (
    <div className="mx-auto max-w-7xl space-y-6 px-4 py-6 sm:px-6 sm:py-8">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-black text-white sm:text-3xl">Play Chess7</h1>
          <p className="text-xs text-slate-400">
            Online Multiplayer, Friend Invites (Link / QR / Room Code), Offline Bots &amp; All 9 Variants
          </p>
        </div>

        <div className="flex w-full rounded-2xl border border-white/10 bg-white/5 p-1 text-xs font-bold sm:w-auto">
          <button
            type="button"
            onClick={() => setMode("ONLINE")}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 sm:flex-initial sm:px-4 ${
              mode === "ONLINE" ? "bg-amber-400 text-slate-950" : "text-slate-300"
            }`}
          >
            <Globe className="h-3.5 w-3.5" /> Online
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("BOT");
              setShowBotSetupModal(true);
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 sm:flex-initial sm:px-4 ${
              mode === "BOT" ? "bg-amber-400 text-slate-950" : "text-slate-300"
            }`}
          >
            <Bot className="h-3.5 w-3.5" /> Vs Bots
          </button>
          <button
            type="button"
            onClick={() => {
              setMode("PASS_PLAY");
              startLocalGame("PASS_PLAY", variant, liveAnalysisEnabled);
            }}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 sm:flex-initial sm:px-4 ${
              mode === "PASS_PLAY" ? "bg-amber-400 text-slate-950" : "text-slate-300"
            }`}
          >
            <WifiOff className="h-3.5 w-3.5" /> Pass &amp; Play
          </button>
          <button
            type="button"
            onClick={() => setMode("BOARD_EDITOR")}
            className={`inline-flex flex-1 items-center justify-center gap-1.5 rounded-xl px-3 py-2 sm:flex-initial sm:px-4 ${
              mode === "BOARD_EDITOR" ? "bg-amber-400 text-slate-950" : "text-slate-300"
            }`}
          >
            <Grid3X3 className="h-3.5 w-3.5" /> Board Editor
          </button>
        </div>
      </div>

      {mode === "BOARD_EDITOR" ? (
        <CustomBoardEditor
          onChallengeWithFen={(fen) => {
            setCustomInitialFen(fen);
            void handleCreateChallenge(fen);
          }}
          onPlayBotWithFen={(fen) => {
            setCustomInitialFen(fen);
            setMode("BOT");
            startLocalGame("BOT", "standard", liveAnalysisEnabled, fen);
          }}
        />
      ) : mode === "ONLINE" ? (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="space-y-5 rounded-3xl border border-white/10 bg-white/[0.03] p-5 sm:p-6 lg:col-span-7">
            <div>
              <label className="text-xs font-bold uppercase tracking-wider text-slate-400">
                Your Display Name
              </label>
              <input
                value={playerName}
                onChange={(e) => setPlayerName(e.target.value)}
                className="mt-1.5 w-full rounded-xl border border-white/15 bg-slate-900 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-amber-400"
              />
            </div>

            <div>
              <div className="mb-2 flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-400">
                  Time Control
                </span>
                <button
                  type="button"
                  onClick={() => setUseCustomTime((u) => !u)}
                  className={`inline-flex items-center gap-1 rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                    useCustomTime
                      ? "bg-amber-400 text-slate-950"
                      : "border border-white/15 bg-white/5 text-slate-300"
                  }`}
                >
                  <Sliders className="h-3 w-3" /> {useCustomTime ? "Custom Active" : "Custom Time"}
                </button>
              </div>
              {useCustomTime ? (
                <div className="grid grid-cols-2 gap-3 rounded-2xl border border-amber-400/30 bg-amber-400/5 p-3">
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-300">
                      Base Minutes
                    </label>
                    <input
                      type="number"
                      min={0.5}
                      max={180}
                      step={0.5}
                      value={customMinutes}
                      onChange={(e) => setCustomMinutes(Math.max(0.5, Number(e.target.value) || 1))}
                      className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm font-bold text-white outline-none focus:border-amber-400"
                    />
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  <div>
                    <label className="mb-1 block text-[11px] font-bold text-slate-300">
                      Increment (sec)
                    </label>
                    <input
                      type="number"
                      min={0}
                      max={60}
                      value={customIncrement}
                      onChange={(e) => setCustomIncrement(Math.max(0, Number(e.target.value) || 0))}
                      className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm font-bold text-white outline-none focus:border-amber-400"
                    />
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              ) : (
                <div className="grid grid-cols-3 gap-2 sm:grid-cols-4">
                  {TIME_CONTROL_PRESETS.map((p) => (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => setTcId(p.id)}
                      className={`rounded-xl border px-2.5 py-2 text-xs font-bold transition ${
                        tcId === p.id
                          ? "border-amber-400 bg-amber-400/20 text-amber-300"
                          : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      {p.label}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              )}
            </div>

            <div>
              <div className="mb-2 text-xs font-bold uppercase tracking-wider text-slate-400">
                Chess Variant (All 9 Supported)
              </div>
              <div className="grid grid-cols-2 gap-2 sm:grid-cols-3">
                {(Object.keys(VARIANT_META) as ChessVariant[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => setVariant(v)}
                    className={`rounded-xl border px-3 py-2 text-left text-xs transition ${
                      variant === v
                        ? "border-cyan-400 bg-cyan-400/15 text-cyan-200"
                        : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                    }`}
                  >
                    <div className="font-extrabold">{VARIANT_META[v].label}</div>
                    <div className="truncate text-[10px] opacity-75">{VARIANT_META[v].description}</div>
                  </button>
                ))}
              </div>
            </div>

            {/* Game Format Rules: Live Analysis + Takeback (Undo) + Custom Board */}
            <div className="grid gap-2.5 sm:grid-cols-2">
              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-emerald-400/25 bg-emerald-500/5 p-3">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-black text-white">
                    <Brain className="h-4 w-4 text-emerald-400" />
                    Live Analysis (Both)
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Eval bar, best move &amp; accuracy live.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                <input
                  type="checkbox"
                  checked={liveAnalysisEnabled}
                  onChange={(e) => setLiveAnalysisEnabled(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-amber-400"
                />
              </label>

              <label className="flex cursor-pointer items-center justify-between gap-3 rounded-2xl border border-cyan-400/25 bg-cyan-500/5 p-3">
                <div>
                  <p className="flex items-center gap-1.5 text-xs font-black text-white">
                    <Undo2 className="h-4 w-4 text-cyan-400" />
                    Allow Undo / Takeback
                  </p>
                  <p className="text-[10px] text-slate-400">
                    Let opponent undo the last move.
                  </p>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                <input
                  type="checkbox"
                  checked={allowTakeback}
                  onChange={(e) => setAllowTakeback(e.target.checked)}
                  className="h-5 w-5 shrink-0 accent-amber-400"
                />
              </label>
            </div>

            {customInitialFen && (
              <div className="flex items-center justify-between gap-2 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-2 text-[11px]">
                <span className="truncate font-bold text-amber-200">
                  Custom Board Active: {customInitialFen}
                </span>
                <button
                  type="button"
                  onClick={() => setCustomInitialFen(undefined)}
                  className="shrink-0 rounded-lg bg-white/10 px-2 py-1 font-bold text-white"
                >
                  Clear
                </button>
              </div>
            )}

            <div className="flex flex-wrap gap-3 pt-1">
              <button
                type="button"
                onClick={handleFindMatch}
                disabled={searching}
                className="flex-1 rounded-2xl bg-amber-400 px-5 py-3 text-sm font-black text-slate-950 hover:bg-amber-300 disabled:opacity-60"
              >
                {searching ? "Searching for Opponent..." : "Find Online Match"}
              </button>
              <button
                type="button"
                onClick={() => handleCreateChallenge()}
                className="inline-flex items-center gap-2 rounded-2xl border border-white/20 bg-white/10 px-5 py-3 text-sm font-bold text-white hover:bg-white/20"
              >
                <Link2 className="h-4 w-4" /> Create Friend Room
              </button>
            </div>

            {/* Created Friend Room Card (Room Code + Link + QR + Enter) */}
            {createdRoom && (
              <div className="space-y-3 rounded-2xl border border-emerald-400/40 bg-emerald-500/10 p-4 text-xs">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <span className="text-[11px] font-bold uppercase text-emerald-300">
                      Room Created! Share with your friend:
                    </span>
                    <div className="mt-1 flex items-center gap-2">
                      <span className="rounded-lg bg-slate-950 px-3 py-1 font-mono text-base font-black tracking-widest text-amber-300">
                        {createdRoom.roomCode}
                      </span>
                      <button
                        type="button"
                        onClick={() => copyText("room", createdRoom.roomCode)}
                        className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2.5 py-1.5 font-bold text-white"
                      >
                        {copiedKey === "room" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                        Code
                      </button>
                      <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>

                  <button
                    type="button"
                    onClick={() =>
                      router.push(`/game/${createdRoom.gameId}?color=${createdRoom.creatorColor}`)
                    }
                    className="rounded-xl bg-amber-400 px-4 py-2 font-black text-slate-950 hover:bg-amber-300"
                  >
                    Enter Game Room →
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <input
                    readOnly
                    value={createdRoom.url}
                    className="min-w-0 flex-1 rounded-xl border border-white/10 bg-slate-950/70 px-3 py-2 text-xs text-slate-200"
                  />
                  <button
                    type="button"
                    onClick={() => copyText("url", createdRoom.url)}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 font-bold text-white"
                  >
                    {copiedKey === "url" ? <Check className="h-3.5 w-3.5" /> : <Copy className="h-3.5 w-3.5" />}
                    Link
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      if (navigator.share) {
                        void navigator.share({
                          title: "Play Chess7 with me",
                          text: `Join my Chess7 room (${createdRoom.roomCode})!`,
                          url: createdRoom.url,
                        });
                      } else {
                        copyText("url", createdRoom.url);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-2 font-bold text-white"
                  >
                    <Share2 className="h-3.5 w-3.5" /> Share
                  </button>
                  <button
                    type="button"
                    onClick={() => setShowQrModal(true)}
                    className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-2 font-black text-slate-950"
                  >
                    <QrCode className="h-3.5 w-3.5" /> QR
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Right Column: Join by Room Code & Online Friends */}
          <div className="space-y-5 lg:col-span-5">
            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
              <h2 className="mb-2 flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-amber-300">
                <Hash className="h-4 w-4" /> Join by Room Code
              </h2>
              <p className="mb-3 text-xs text-slate-400">
                Enter your friend&apos;s 6-character room code to jump straight into their game.
              </p>
              <form onSubmit={handleJoinByCode} className="flex gap-2">
                <input
                  value={joinCodeInput}
                  onChange={(e) => setJoinCodeInput(e.target.value.toUpperCase())}
                  placeholder="e.g. A7F92C"
                  className="min-w-0 flex-1 rounded-xl border border-white/15 bg-slate-950/70 px-3.5 py-2.5 font-mono text-sm font-bold uppercase tracking-widest text-white outline-none focus:border-amber-400"
                />
                <button
                  type="submit"
                  className="rounded-xl bg-amber-400 px-4 py-2.5 text-xs font-black text-slate-950 hover:bg-amber-300"
                >
                  Join
                </button>
              </form>
              {joinError && <p className="mt-2 text-xs font-bold text-rose-300">{joinError}</p>}
            </div>

            <div className="rounded-3xl border border-white/10 bg-white/[0.03] p-5 sm:p-6">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="flex items-center gap-2 text-sm font-extrabold uppercase tracking-wider text-amber-300">
                  <Users className="h-4 w-4" /> Online Friends ({onlineFriends.length})
                </h2>
                <Link href="/friends" className="text-xs font-bold text-amber-300 hover:underline">
                  Manage Friends →
                </Link>
              </div>

              {!user ? (
                <p className="text-xs text-slate-400">
                  <Link href="/login?next=/play" className="font-bold text-amber-300 hover:underline">
                    Login
                  </Link>{" "}
                  to see online friends and send instant in-app match challenges.
                </p>
              ) : onlineFriends.length === 0 ? (
                <p className="text-xs text-slate-400">
                  No friends online right now. Share a Room Code or Friend Link!
                </p>
              ) : (
                <div className="space-y-2">
                  {onlineFriends.map((f) => (
                    <div
                      key={f.id}
                      className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-950/60 px-3 py-2"
                    >
                      <div className="flex items-center gap-2">
                        <span
                          className={`h-2 w-2 rounded-full ${
                            f.status === "ONLINE" ? "bg-emerald-400" : "bg-amber-400"
                          }`}
                        />
                        <span className="text-xs font-bold text-white">{f.username}</span>
                        <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                      <button
                        type="button"
                        onClick={() =>
                          sendMatchInvite({
                            toUserId: f.id,
                            variant,
                            baseSeconds: tc.baseSeconds,
                            incrementSeconds: tc.incrementSeconds,
                            liveAnalysisEnabled,
                            allowTakeback,
                            initialFen: customInitialFen,
                          })
                        }
                        className="inline-flex items-center gap-1 rounded-lg bg-amber-400 px-2.5 py-1 text-[11px] font-black text-slate-950"
                      >
                        <Swords className="h-3 w-3" /> Invite
                      </button>
                      <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              )}
            </div>
          </div>
        </div>
      ) : (
        <div className="grid gap-6 lg:grid-cols-12">
          <div className="flex min-w-0 items-stretch justify-center gap-2 lg:col-span-7">
            {localAnalysisUnlocked && (
              <AdvantageBar
                evalPos={localCurEval}
                orientation={mode === "BOT" && humanColor === "b" ? "black" : "white"}
              />
            )}
            <div className="min-w-0 flex-1">
              {(() => {
                const totalPlies = localGame.moves.length;
                const activePly = localViewPly !== null ? Math.min(localViewPly, totalPlies) : totalPlies;
                const viewingHistory = activePly < totalPlies;
                const shownFen =
                  activePly === 0
                    ? localGame.initialFen
                    : (localGame.moves[activePly - 1]?.fenAfter ?? localGame.fen);
                const shownLastMove: [string, string] | null =
                  activePly > 0 && localGame.moves[activePly - 1]
                    ? [localGame.moves[activePly - 1]!.from, localGame.moves[activePly - 1]!.to]
                    : null;
                return (
                  <Chess7Board
                    fen={shownFen}
                    orientation={mode === "BOT" && humanColor === "b" ? "black" : "white"}
                    turnColor={localGame.turn === "w" ? "white" : "black"}
                    movableColor={
                      viewingHistory || localGame.status !== "LIVE"
                        ? "none"
                        : mode === "BOT"
                          ? humanColor === "w"
                            ? "white"
                            : "black"
                          : localGame.turn === "w"
                            ? "white"
                            : "black"
                    }
                    dests={viewingHistory ? new Map() : dests}
                    arrows={localBestArrows}
                    lastMove={shownLastMove}
                    checkColor={
                      !viewingHistory && localGame.inCheck
                        ? localGame.turn === "w"
                          ? "white"
                          : "black"
                        : false
                    }
                    onMove={(from, to, promotion) => {
                      if (viewingHistory) return;
                      const nowTs = Date.now();
                      const elapsedMs = Math.max(200, nowTs - lastLocalMoveTs);
                      setLastLocalMoveTs(nowTs);
                      setLocalViewPly(null);
                      setAssistEval(null);
                      setLocalGame((prev) => {
                        const next = applyVariantMove(prev, { from, to, promotion, elapsedMs });
                        if (next) {
                          playChessSound(
                            next.isCheckmate ? "checkmate" : next.inCheck ? "check" : "move",
                            soundPack
                          );
                        }
                        return next ?? prev;
                      });
                    }}
                  />
                );
              })()}
            </div>
          </div>

          <div className="min-w-0 space-y-4 rounded-3xl border border-white/10 bg-white/[0.03] p-4 sm:p-5 lg:col-span-5">
            <div className="flex items-center justify-between">
              <div>
                <div className="text-xs font-bold uppercase text-amber-300">
                  {mode === "BOT"
                    ? "Offline Stockfish 19 Bot"
                    : `Pass & Play (${VARIANT_META[localGame.variant].label})`}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                <div className="text-lg font-black text-white">
                  {localGame.whiteName} vs {localGame.blackName}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              </div>
              <div className="flex items-center gap-2">
                {allowTakeback && localGame.moves.length > 0 && (
                  <button
                    type="button"
                    onClick={() => {
                      if (mode === "BOT") {
                        // If it's human's turn, undo both the bot's reply and human's last move
                        // so the bot doesn't immediately play again.
                        if (localGame.turn === humanColor) {
                          if (localGame.moves.length >= 2) {
                            const u1 = undoLastMove(localGame);
                            const u2 = u1 ? undoLastMove(u1) : null;
                            if (u2) setLocalGame(u2);
                          }
                        } else {
                          const u = undoLastMove(localGame);
                          if (u) setLocalGame(u);
                        }
                      } else {
                        const u = undoLastMove(localGame);
                        if (u) setLocalGame(u);
                      }
                    }}
                    className="inline-flex items-center gap-1 rounded-xl border border-cyan-400/30 bg-cyan-500/10 px-3 py-1.5 text-xs font-bold text-cyan-200 hover:bg-cyan-500/20"
                  >
                    <Undo2 className="h-3.5 w-3.5" /> Undo
                  </button>
                )}
                <button
                  type="button"
                  onClick={() => setShowLocalShareModal(true)}
                  title="Share match (Link, PGN, Image, Replay, Embed)"
                  className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-400/10 px-3 py-1.5 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share
                </button>
                <FormatRulesAndGuide
                  formatId={localGame.variant}
                  triggerEvent={
                    localGame.inCheck
                      ? "check"
                      : localGame.moves.length > 0
                        ? "move_played"
                        : "turn_start"
                  }
                  liveCoachTip={getVariantLiveCoachTip({
                    formatId: localGame.variant,
                    moveCount: localGame.moves.length,
                    lastSan: localGame.moves[localGame.moves.length - 1]?.san,
                    inCheck: localGame.inCheck,
                  })}
                />
                <button
                  type="button"
                  onClick={() => {
                    if (mode === "BOT") {
                      setShowBotSetupModal(true);
                    } else {
                      startLocalGame("PASS_PLAY", variant, liveAnalysisEnabled);
                    }
                  }}
                  className="inline-flex items-center gap-1 rounded-xl bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                >
                  <RotateCcw className="h-3.5 w-3.5" /> New Game
                </button>
              </div>
            </div>

            {mode === "BOT" && (
              <div className="flex items-start justify-between gap-3 rounded-2xl border border-amber-400/25 bg-amber-400/10 p-3 text-xs">
                <div className="flex items-center gap-2.5">
                  <span className="text-2xl">{selectedBot.avatar}</span>
                  <div>
                    <div className="flex items-center gap-1.5">
                      <span className="font-black text-white">{selectedBot.name}</span>
                      <span className="rounded bg-slate-950/60 px-1.5 py-0.5 text-[10px] font-bold text-amber-300">
                        {selectedBot.elo}
                      </span>
                      <span className="rounded bg-white/10 px-1.5 py-0.5 text-[10px] font-bold text-slate-200">
                        {selectedBot.style}
                      </span>
                      <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                    <p className="mt-0.5 italic text-amber-100/90">&ldquo;{botQuote}&rdquo;</p>
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>

                <button
                  type="button"
                  disabled={assistLoading || localGame.status !== "LIVE"}
                  onClick={handleRequestAssist}
                  className="inline-flex shrink-0 items-center gap-1 rounded-xl bg-emerald-400 px-3 py-1.5 text-xs font-black text-slate-950 hover:bg-emerald-300 disabled:opacity-50"
                >
                  <Lightbulb className="h-3.5 w-3.5" />
                  {assistLoading ? "..." : "Assist"}
                </button>
              </div>
            )}

            {assistEval && (
              <div className="flex items-center justify-between rounded-xl border border-emerald-400/40 bg-emerald-500/15 px-3 py-2 text-xs">
                <span className="inline-flex items-center gap-1.5 font-bold text-emerald-200">
                  <Sparkles className="h-3.5 w-3.5 text-emerald-300" />
                  Assist Best Move: <strong className="text-white">{assistEval.bestMoveSan ?? "—"}</strong>
                </span>
                <span className="text-[11px] font-bold text-slate-300">
                  Assists used: {assistsUsed} (hides after move)
                </span>
              </div>
            )}

            {openingGuideStep && (
              <div className="rounded-xl border border-blue-400/40 bg-blue-500/15 px-3 py-2 text-xs">
                <div className="font-black text-blue-200">
                  📖 Opening Coach: Play <span className="text-amber-300">{openingGuideStep.san}</span>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                <div className="text-[11px] text-blue-100/80">{openingGuideStep.tip}</div>
              </div>
            )}

            {(practiceType === "MIDDLEGAME" || practiceType === "ENDGAME") && (
              <div className="rounded-xl border border-purple-400/40 bg-purple-500/15 px-3 py-2 text-xs">
                <div className="font-black text-purple-200">
                  🎯 {selectedScenario.title}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                <div className="text-[11px] text-purple-100/80">{selectedScenario.goal}</div>
              </div>
            )}

            <label className="flex cursor-pointer items-center justify-between rounded-xl border border-white/10 bg-white/5 px-3 py-2 text-xs">
              <span className="flex items-center gap-1.5 font-bold text-white">
                <Brain className="h-3.5 w-3.5 text-emerald-400" /> Live In-Game Analysis
              </span>
              <input
                type="checkbox"
                checked={liveAnalysisEnabled}
                onChange={(e) => {
                  const val = e.target.checked;
                  setLiveAnalysisEnabled(val);
                  setLocalGame((prev) => ({ ...prev, liveAnalysisEnabled: val }));
                }}
                className="h-4 w-4 accent-amber-400"
              />
            </label>

            <LiveAnalysisPanel
              analysis={localAnalysis}
              currentPly={localCurPly}
              locked={!localAnalysisUnlocked}
              engineMode={engineMode}
              onEngineModeChange={setEngineMode}
              showBestArrow={showBestArrow}
              onToggleBestArrow={() => setShowBestArrow((s) => !s)}
            />

            {localGame.openingName && (
              <div className="rounded-xl bg-blue-500/15 px-3 py-1.5 text-xs font-bold text-blue-200">
                📖 {localGame.openingEco}: {localGame.openingName}
              </div>
            )}
            {localGame.endgameName && (
              <div className="rounded-xl bg-purple-500/15 px-3 py-1.5 text-xs font-bold text-purple-200">
                ♟️ {localGame.endgameName}
              </div>
            )}
            {localGame.status === "COMPLETED" && (
              <div className="rounded-xl border border-emerald-400/40 bg-emerald-500/15 p-3 text-center">
                <div className="text-xl font-black text-amber-300">{localGame.result}</div>
                <div className="text-xs font-bold text-emerald-200">{localGame.resultReason}</div>
              </div>
            )}
            {botThinking && (
              <div className="text-xs font-bold text-cyan-300">🤖 {selectedBot.name} is thinking...</div>
            )}

            {mode === "BOT" && (
              <div className="space-y-4">
                {/* Practice Mode Selector (Normal / Opening / Middlegame / Endgame) */}
                <div className="space-y-2.5 rounded-2xl border border-white/10 bg-slate-950/50 p-3">
                  <div className="text-[11px] font-extrabold uppercase tracking-wider text-amber-300">
                    Match / Practice Mode
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  <div className="grid grid-cols-4 gap-1 text-[11px] font-bold">
                    {(
                      [
                        { id: "NONE", label: "Normal" },
                        { id: "OPENING", label: "Opening" },
                        { id: "MIDDLEGAME", label: "Middlegame" },
                        { id: "ENDGAME", label: "Endgame" },
                      ] as const
                    ).map((pt) => (
                      <button
                        key={pt.id}
                        type="button"
                        onClick={() => startPracticeSession(pt.id)}
                        className={`rounded-lg py-1.5 ${
                          practiceType === pt.id
                            ? "bg-amber-400 text-slate-950"
                            : "bg-white/5 text-slate-300 hover:bg-white/10"
                        }`}
                      >
                        {pt.label}
                      </button>
                    ))}
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>

                  {practiceType === "OPENING" && (
                    <div className="space-y-2 pt-1 text-xs">
                      <select
                        value={selectedOpening.id}
                        onChange={(e) => {
                          const op =
                            PRACTICE_OPENINGS.find((o) => o.id === e.target.value) ??
                            PRACTICE_OPENINGS[0];
                          setSelectedOpening(op);
                          startPracticeSession("OPENING", selectedBot, op, openingDirection);
                        }}
                        className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                      >
                        {PRACTICE_OPENINGS.map((o) => (
                          <option key={o.id} value={o.id}>
                            {o.eco}: {o.name}
                          </option>
                        ))}
                      </select>
                      <div className="grid grid-cols-2 gap-1.5 text-[11px] font-bold">
                        <button
                          type="button"
                          onClick={() => {
                            setOpeningDirection("LEARN");
                            startPracticeSession("OPENING", selectedBot, selectedOpening, "LEARN");
                          }}
                          className={`rounded-lg py-1.5 ${
                            openingDirection === "LEARN"
                              ? "bg-emerald-400 text-slate-950"
                              : "bg-white/5 text-slate-300"
                          }`}
                        >
                          Learn &amp; Play This Opening
                        </button>
                        <button
                          type="button"
                          onClick={() => {
                            setOpeningDirection("AGAINST");
                            startPracticeSession("OPENING", selectedBot, selectedOpening, "AGAINST");
                          }}
                          className={`rounded-lg py-1.5 ${
                            openingDirection === "AGAINST"
                              ? "bg-cyan-400 text-slate-950"
                              : "bg-white/5 text-slate-300"
                          }`}
                        >
                          Practice Against It
                        </button>
                        <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                      <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  )}

                  {(practiceType === "MIDDLEGAME" || practiceType === "ENDGAME") && (
                    <select
                      value={selectedScenario.id}
                      onChange={(e) => {
                        const sc =
                          PRACTICE_SCENARIOS.find((s) => s.id === e.target.value) ??
                          PRACTICE_SCENARIOS[0];
                        setSelectedScenario(sc);
                        startPracticeSession(
                          sc.category,
                          selectedBot,
                          selectedOpening,
                          openingDirection,
                          sc
                        );
                      }}
                      className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-xs font-bold text-white"
                    >
                      {PRACTICE_SCENARIOS.filter((s) => s.category === practiceType).map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.title} ({s.themeTag})
                        </option>
                      ))}
                    </select>
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>

                {/* 5-Tier Bot Ladder */}
                <div className="space-y-2">
                  <div className="flex items-center justify-between text-xs font-bold text-slate-400">
                    <span>
                      Bots ({defeatedBots.length}/{CHESS7_BOTS.length} Defeated)
                    </span>
                    <button
                      type="button"
                      onClick={() => {
                        const nextCol = humanColor === "w" ? "b" : "w";
                        setHumanColor(nextCol);
                        startLocalGame("BOT", "standard", liveAnalysisEnabled, undefined, selectedBot, nextCol);
                      }}
                      className="text-amber-300 hover:underline"
                    >
                      Play as {humanColor === "w" ? "Black" : "White"} ⇄
                    </button>
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>

                  <div className="flex flex-wrap gap-1">
                    {(Object.keys(BOT_TIER_META) as BotTier[]).map((t) => (
                      <button
                        key={t}
                        type="button"
                        onClick={() => setBotTier(t)}
                        className={`rounded-lg px-2 py-1 text-[10px] font-black ${
                          botTier === t
                            ? "bg-amber-400 text-slate-950"
                            : "bg-white/5 text-slate-400 hover:text-white"
                        }`}
                      >
                        {t}
                      </button>
                    ))}
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>

                  <div className="grid grid-cols-2 gap-2">
                    {CHESS7_BOTS.filter((b) => b.tier === botTier).map((b) => {
                      const beaten = defeatedBots.includes(b.id);
                      return (
                        <button
                          key={b.id}
                          type="button"
                          onClick={() => {
                            setSelectedBot(b);
                            startPracticeSession(practiceType, b);
                          }}
                          className={`rounded-xl border p-2.5 text-left text-xs transition ${
                            selectedBot.id === b.id
                              ? "border-amber-400 bg-amber-400/15 text-white"
                              : "border-white/10 bg-white/5 text-slate-300 hover:bg-white/10"
                          }`}
                        >
                          <div className="flex items-center justify-between">
                            <span className="font-extrabold">
                              {b.avatar} {b.name}
                            </span>
                            {beaten && <Crown className="h-3.5 w-3.5 text-amber-400" />}
                            <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                          <div className="mt-0.5 flex items-center gap-1.5 text-[10px]">
                            <span className="font-black text-amber-300">{b.elo} Elo</span>
                            <span className="text-slate-400">• {b.style}</span>
                            <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                        </button>
                      );
                    })}
                    <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              </div>
            )}

            {mode === "PASS_PLAY" && (
              <div className="flex flex-wrap gap-1.5">
                {(Object.keys(VARIANT_META) as ChessVariant[]).map((v) => (
                  <button
                    key={v}
                    type="button"
                    onClick={() => {
                      setVariant(v);
                      startLocalGame("PASS_PLAY", v, liveAnalysisEnabled);
                    }}
                    className={`rounded-lg px-2.5 py-1 text-[11px] font-bold ${
                      localGame.variant === v
                        ? "bg-amber-400 text-slate-950"
                        : "bg-white/10 text-slate-300"
                    }`}
                  >
                    {VARIANT_META[v].label}
                  </button>
                ))}
              </div>
            )}

            <ChessComMoveTable
              moves={localGame.moves}
              activePly={localViewPly !== null ? Math.min(localViewPly, localGame.moves.length) : localGame.moves.length}
              onSelectPly={(p) => setLocalViewPly(p >= localGame.moves.length ? null : p)}
              openingName={
                localGame.openingName
                  ? `${localGame.openingEco ? `${localGame.openingEco}: ` : ""}${localGame.openingName}`
                  : null
              }
              analyzedMoves={localAnalysisUnlocked ? localAnalysis.analyzedMoves : undefined}
              isLiveGame={localGame.status === "LIVE"}
            />
          </div>
        </div>
      )}

      {/* Room QR Code Modal */}
      {showQrModal && createdRoom && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-slate-950 p-6 text-center shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Scan to Join Match</h3>
              <button onClick={() => setShowQrModal(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto inline-block rounded-2xl bg-white p-4">
              <QRCodeSVG value={createdRoom.url} size={200} />
            </div>
            <p className="mt-3 font-mono text-sm font-black text-amber-300">
              Room Code: {createdRoom.roomCode}
            </p>
          </div>
        </div>
      )}

      {/* Bot Setup Modal */}
      {showBotSetupModal && mode === "BOT" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-md rounded-3xl bg-slate-900 p-6 shadow-2xl">
            <button
              type="button"
              aria-label="Close bot setup and play default 1500 Elo"
              onClick={() => {
                setBotTier(default1500Bot.tier);
                setSelectedBot(default1500Bot);
                setHumanColor("w");
                setShowBotSetupModal(false);
                startLocalGame("BOT", "standard", liveAnalysisEnabled, undefined, default1500Bot, "w");
              }}
              className="absolute right-4 top-4 rounded-xl bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mb-4 flex items-center gap-2">
              <Bot className="h-5 w-5 text-amber-400" />
              <h3 className="text-lg font-black text-white">Setup Bot Match</h3>
            </div>
            <div className="space-y-4 text-xs">
              <div>
                <div className="mb-1.5 font-bold uppercase text-slate-400">Bot Tier</div>
                <div className="flex flex-wrap gap-1.5">
                  {(Object.keys(BOT_TIER_META) as BotTier[]).map((t) => (
                    <button
                      key={t}
                      type="button"
                      onClick={() => {
                        setShowCloneTab(false);
                        setBotTier(t);
                        const first = CHESS7_BOTS.find((b) => b.tier === t);
                        if (first) setSelectedBot(first);
                      }}
                      className={`rounded-lg px-2.5 py-1.5 font-bold ${
                        !showCloneTab && botTier === t ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {t}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setShowCloneTab(true);
                      if (customBots[0]) setSelectedBot(customBots[0]);
                    }}
                    className={`rounded-lg px-2.5 py-1.5 font-bold ${
                      showCloneTab ? "bg-cyan-400 text-slate-950" : "bg-white/10 text-cyan-300"
                    }`}
                  >
                    🧬 CLONES ({customBots.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-bold uppercase text-slate-400">Select Opponent</div>
                <div className="grid max-h-44 gap-1.5 overflow-y-auto pr-1">
                  {showCloneTab && customBots.length === 0 ? (
                    <div className="rounded-xl bg-white/5 p-3 text-center text-slate-400">
                      No Clone Bots yet.{" "}
                      <Link href="/dna" className="font-bold text-cyan-300 underline">
                        Build your Clone Bot in Chess DNA
                      </Link>
                      <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
                  ) : (
                    (showCloneTab ? customBots : CHESS7_BOTS.filter((b) => b.tier === botTier)).map((b) => (
                    <button
                      key={b.id}
                      type="button"
                      onClick={() => setSelectedBot(b)}
                      className={`flex items-center justify-between rounded-xl px-3 py-2 text-left transition ${
                        selectedBot.id === b.id
                          ? "bg-amber-400/20 text-white ring-2 ring-amber-400/60"
                          : "bg-white/5 text-slate-300 hover:bg-white/10"
                      }`}
                    >
                      <span className="flex items-center gap-2 font-bold">
                        <span>{b.avatar}</span>
                        <span>{b.name}</span>
                      </span>
                      <span className="rounded bg-white/10 px-2 py-0.5 font-mono text-[11px] font-black text-amber-300">
                        {b.elo} Elo
                      </span>
                    </button>
                    ))
                  )}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              </div>

              <div>
                <div className="mb-1.5 font-bold uppercase text-slate-400">Play As</div>
                <div className="grid grid-cols-2 gap-2">
                  {(["w", "b"] as const).map((c) => (
                    <button
                      key={c}
                      type="button"
                      onClick={() => setHumanColor(c)}
                      className={`rounded-xl py-2 font-black ${
                        humanColor === c ? "bg-amber-400 text-slate-950" : "bg-white/10 text-slate-300"
                      }`}
                    >
                      {c === "w" ? "♔ White" : "♚ Black"}
                    </button>
                  ))}
                  <button
                    type="button"
                    onClick={() => {
                      setLocalGame(
                        createInitialGameState({
                          id: `swindle-${Date.now()}`,
                          variant: "standard",
                          whiteName: playerName,
                          blackName: `${selectedBot.name} (Swindle)`,
                          baseSeconds: 300,
                          incrementSeconds: 3,
                          liveAnalysisEnabled: true,
                          // Down a full Rook for Swindle / Blunder-Recovery sparring
                          initialFen: "rnbqkbnr/pppppppp/8/8/8/8/PPPPPPPP/1NBQKBNR w Kkq - 0 1",
                        })
                      );
                    }}
                    className="rounded-xl border border-rose-400/30 bg-rose-500/10 px-2.5 py-1 text-[10px] font-bold text-rose-200 hover:bg-rose-500/20"
                  >
                    Swindle (-Rook)
                  </button>
                </div>
              </div>

              <button
                type="button"
                onClick={() => {
                  setShowBotSetupModal(false);
                  startLocalGame("BOT", "standard", liveAnalysisEnabled, undefined, selectedBot, humanColor);
                }}
                className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-300"
              >
                Start Match vs {selectedBot.name} ({selectedBot.elo})
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Checkmate / Game Over Popup Modal */}
      {showGameOverModal && localGame.status === "COMPLETED" && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-xs">
          <div className="relative w-full max-w-sm rounded-3xl bg-slate-900 p-6 text-center shadow-2xl">
            <button
              type="button"
              aria-label="Close game result"
              onClick={() => setShowGameOverModal(false)}
              className="absolute right-4 top-4 rounded-xl bg-white/10 p-1.5 text-slate-300 hover:bg-white/20 hover:text-white"
            >
              <X className="h-4 w-4" />
            </button>
            <div className="mx-auto mb-3 flex h-12 w-12 items-center justify-center rounded-2xl bg-amber-400/20 text-amber-300">
              <Crown className="h-7 w-7" />
            </div>
            <h3 className="text-xl font-black text-white">
              {localGame.result === "1/2-1/2"
                ? "Game Drawn"
                : mode === "BOT"
                  ? (humanColor === "w" && localGame.result === "1-0") ||
                    (humanColor === "b" && localGame.result === "0-1")
                    ? "You Won!"
                    : `${selectedBot.name} Won`
                  : localGame.result === "1-0"
                    ? "White Won!"
                    : "Black Won!"}
            </h3>
            <p className="mt-1 text-xs text-slate-300">
              {localGame.isCheckmate ? "Checkmate" : localGame.resultReason ?? "Game Over"} •{" "}
              <span className="font-mono font-bold text-amber-300">{localGame.result}</span>
            </p>
            <div className="mt-5 flex flex-wrap justify-center gap-2">
              <button
                type="button"
                onClick={() => {
                  setShowGameOverModal(false);
                  if (mode === "BOT") {
                    setShowBotSetupModal(true);
                  } else {
                    startLocalGame("PASS_PLAY", variant, liveAnalysisEnabled);
                  }
                }}
                className="rounded-xl bg-amber-400 px-4 py-2 text-xs font-black text-slate-950 hover:bg-amber-300"
              >
                New Game
              </button>
              <Link
                href={`/analysis?pgn=${encodeURIComponent(localGame.pgn)}`}
                className="rounded-xl bg-white/10 px-4 py-2 text-xs font-bold text-white hover:bg-white/20"
              >
                Analyze Game
              </Link>
              <button
                type="button"
                onClick={() => {
                  setShowGameOverModal(false);
                  setShowLocalShareModal(true);
                }}
                className="inline-flex items-center gap-1 rounded-xl border border-amber-400/30 bg-amber-400/10 px-4 py-2 text-xs font-bold text-amber-200 hover:bg-amber-400/20"
              >
                <Share2 className="h-3.5 w-3.5" /> Share
              </button>
            </div>
          </div>
        </div>
      )}

      <ShareMatchModal
        open={showLocalShareModal}
        onClose={() => setShowLocalShareModal(false)}
        shareUrl={
          typeof window !== "undefined"
            ? `${window.location.origin}/analysis?pgn=${encodeURIComponent(localGame.pgn)}`
            : "/analysis"
        }
        fen={localGame.fen}
        initialFen={localGame.initialFen}
        whiteName={localGame.whiteName}
        blackName={localGame.blackName}
        result={localGame.result}
        timeControl={`${localGame.baseSeconds}+${localGame.incrementSeconds}`}
        termination={localGame.resultReason}
        variant={localGame.variant}
        moves={localGame.moves}
        currentPly={localGame.moves.length}
        defaultOrientation={mode === "BOT" && humanColor === "b" ? "black" : "white"}
      />
    </div>
  );
}

export default function PlayPage() {
  return (
    <Suspense fallback={<div className="p-8 text-center text-sm text-slate-400">Loading Play Hub...</div>}>
      <PlayPageContent />
    </Suspense>
  );
}
