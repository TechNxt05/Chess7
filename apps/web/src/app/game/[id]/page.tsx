"use client";

import React, { use, useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import {
  applyVariantMove,
  buildGamePgn,
  detectChessOpening,
  getDropDests,
  getLegalDestsMap,
  getPockets,
  getVariantLiveCoachTip,
  type Chess7DropRole,
  type Chess7GameState,
} from "@chess7/chess-engine";
import { QRCodeSVG } from "qrcode.react";
import { Copy, Eye, Flag, FlipVertical2, Handshake, QrCode, RefreshCw, Send, Share2, Undo2, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Chess7Board } from "@/components/Chess7Board";
import { ChessComMoveTable } from "@/components/ChessComMoveTable";
import { PocketBar } from "@/components/PocketBar";
import { SignalBars } from "@/components/SignalBars";
import { AdvantageBar, LiveAnalysisPanel } from "@/components/LiveAnalysisPanel";
import { CoachSlot, FormatRulesAndGuide } from "@/components/FormatRulesAndGuide";
import { ShareMatchModal } from "@/components/ShareMatchModal";
import { useChess7Theme } from "@/components/ThemeContext";
import { ApiError, apiFetch } from "@/lib/api";
import { canAnalyzeVariant, useChessAnalysis, type AnalysisEngineMode } from "@/lib/chessAnalysis";
import { getGuestId, getGuestName, setGuestName as rememberGuestName } from "@/lib/guest";
import { getChess7Socket } from "@/lib/socket";
import { playChessSound } from "@/lib/sound";
import { formatClock, useCountdown } from "@/lib/useClock";

type Color = "w" | "b";
interface PlayerNetwork {
  connected: boolean;
  latencyMs: number;
  disconnectedAt: number | null;
  graceMsLeft?: number | null;
}
interface RatingChange {
  w: { before: number; after: number };
  b: { before: number; after: number };
}
interface MoveInput {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n";
  drop?: Chess7DropRole;
}
/** Everything the server sends with each position. A new object arrives on every update. */
interface ServerSync {
  state: Chess7GameState;
  firstMoveMsLeft?: number | null;
  paused?: boolean;
  isRated?: boolean;
  tournamentId?: string | null;
}

export default function LiveGamePage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const search = useSearchParams();
  const colorParam = search.get("color");
  const spectateParam = search.get("spectate") === "1";
  const { user, loading: authLoading } = useAuth();
  const { soundPack } = useChess7Theme();
  const router = useRouter();

  const [role, setRole] = useState<"w" | "b" | "spectator">(
    spectateParam ? "spectator" : colorParam === "b" ? "b" : "w"
  );
  const [guestName, setGuestName] = useState<string | null>(null);
  const [guestNameInput, setGuestNameInput] = useState("");
  const [showGuestPrompt, setShowGuestPrompt] = useState(false);
  const [flipped, setFlipped] = useState(false);
  const [sync, setSync] = useState<ServerSync | null>(null);
  const game = sync?.state ?? null;
  /** False until the server has confirmed which seat is ours. */
  const [seated, setSeated] = useState(false);
  const [notFound, setNotFound] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [resetKey, setResetKey] = useState(0);
  const [dropRole, setDropRole] = useState<Chess7DropRole | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [rematchFrom, setRematchFrom] = useState<Color | null>(null);
  const [ratingChange, setRatingChange] = useState<RatingChange | null>(null);
  const soundRef = useRef(soundPack);
  soundRef.current = soundPack;
  /** Moves already shown (and heard), so refreshes and reconnects stay silent. */
  const shownPlyRef = useRef<number | null>(null);
  /** Our last move until the server confirms it; sent again if the connection dropped meanwhile. */
  const pendingRef = useRef<{ ply: number; move: MoveInput } | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [spectatorCount, setSpectatorCount] = useState(0);
  const [chat, setChat] = useState<Array<{ id: string; sender: string; text: string }>>([]);
  const [chatInput, setChatInput] = useState("");
  const [drawOfferedBy, setDrawOfferedBy] = useState<"w" | "b" | null>(null);
  const [takebackRequestedBy, setTakebackRequestedBy] = useState<"w" | "b" | null>(null);
  const [copiedInvite, setCopiedInvite] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [viewPly, setViewPly] = useState<number | null>(null);
  const [panelTab, setPanelTab] = useState<"MOVES" | "CHAT" | "INFO">("MOVES");
  const [selfOnline, setSelfOnline] = useState(true);
  const [network, setNetwork] = useState<{
    w: PlayerNetwork;
    b: PlayerNetwork;
  }>({
    w: { connected: true, latencyMs: 60, disconnectedAt: null },
    b: { connected: true, latencyMs: 60, disconnectedAt: null },
  });

  // Live Analysis state
  const [engineMode, setEngineMode] = useState<AnalysisEngineMode>("STOCKFISH");
  const [showBestArrow, setShowBestArrow] = useState(true);
  const [savedAnalysis, setSavedAnalysis] = useState(false);

  const accept = useCallback((next: ServerSync) => {
    const { state } = next;
    const ply = state.moves.length;
    if (shownPlyRef.current !== null && ply > shownPlyRef.current) {
      const san = state.moves[ply - 1]?.san ?? "";
      playChessSound(
        state.isCheckmate
          ? "checkmate"
          : state.inCheck
            ? "check"
            : san.startsWith("O-O")
              ? "castle"
              : san.includes("x")
                ? "capture"
                : "move",
        soundRef.current
      );
    }
    shownPlyRef.current = ply;
    setDropRole(null);
    setSync(next);
  }, []);

  useEffect(() => {
    void apiFetch<{
      state: Chess7GameState;
      ratingChange?: RatingChange | null;
      chat?: Array<{ id: string; sender: string; text: string }>;
      inviteCode?: string | null;
      spectatorCount?: number;
    }>(`/api/games/${id}`)
      .then((res) => {
        // The live connection may have answered first; its state is newer.
        setSync((prev) => prev ?? { state: res.state });
        shownPlyRef.current ??= res.state.moves.length;
        setRatingChange(res.ratingChange ?? null);
        setChat(res.chat ?? []);
        setInviteCode(res.inviteCode ?? null);
        setSpectatorCount(res.spectatorCount ?? 0);
      })
      .catch((err) => {
        if (err instanceof ApiError && err.status === 404) setNotFound(true);
      });
  }, [id]);

  useEffect(() => {
    if (authLoading) return;
    if (user || spectateParam) {
      setShowGuestPrompt(false);
      return;
    }
    const stored = getGuestName();
    if (stored) {
      setGuestName(stored);
      setShowGuestPrompt(false);
    } else if (!guestName) {
      setShowGuestPrompt(true);
    }
  }, [authLoading, user, spectateParam, guestName]);

  useEffect(() => {
    if (authLoading) return;
    if (!user && !spectateParam && !guestName) return;

    const socket = getChess7Socket();
    const guestId = user ? undefined : getGuestId();
    const playerName = user?.username || guestName || "Player";
    const emitJoin = () => {
      socket.emit("game:join", {
        gameId: id,
        playerName,
        guestId,
        spectate: spectateParam,
      });
    };
    let rejoining = true;
    if (socket.connected) emitJoin();

    const onRole = ({ role: r }: { role: "w" | "b" | "spectator" }) => {
      setRole(r);
      setSeated(r !== "spectator");
    };
    const onSpectators = ({ count }: { count: number }) => {
      setSpectatorCount(count);
    };
    const onState = (
      p: ServerSync & {
        drawOfferFrom?: Color | null;
        takebackFrom?: Color | null;
        rematchFrom?: Color | null;
        ratingChange?: RatingChange | null;
      }
    ) => {
      if (p.state.id !== id) return;
      setNotFound(false);
      setDrawOfferedBy(p.drawOfferFrom ?? null);
      setTakebackRequestedBy(p.takebackFrom ?? null);
      setRematchFrom(p.rematchFrom ?? null);
      if (p.ratingChange) setRatingChange(p.ratingChange);
      const pending = pendingRef.current;
      if (pending && p.state.status === "LIVE" && p.state.moves.length === pending.ply) {
        // Our move is still on its way: keep it on the board. After a reconnect, send it again.
        if (rejoining) socket.emit("game:move", { gameId: id, ply: pending.ply, ...pending.move });
        rejoining = false;
        const replay = applyVariantMove(p.state, pending.move);
        if (replay) {
          accept({ ...p, state: replay });
          return;
        }
      }
      rejoining = false;
      pendingRef.current = null;
      accept(p);
    };
    const onRejected = (p: { gameId?: string; error: string }) => {
      if (p.gameId !== id) return;
      pendingRef.current = null;
      setNotice(p.error);
      setResetKey((k) => k + 1);
    };
    const onGameError = (p: { gameId?: string }) => {
      if (p.gameId === id) setNotFound(true);
    };
    const onRatings = (change: RatingChange) => setRatingChange(change);
    const onDrawDeclined = ({ by }: { by: Color }) => {
      setDrawOfferedBy(null);
      setNotice(`${by === "w" ? "White" : "Black"} declined the draw offer`);
    };
    const onRematchOffer = ({ from }: { from: Color }) => setRematchFrom(from);
    const onRematchReady = (p: { gameId: string }) => router.push(`/game/${p.gameId}`);
    const onChat = (msg: { id: string; sender: string; text: string }) => {
      setChat((prev) => [...prev, msg]);
    };
    const onDrawOffer = ({ from }: { from: "w" | "b" }) => setDrawOfferedBy(from);
    const onTakebackReq = ({ from }: { from: "w" | "b" }) => setTakebackRequestedBy(from);
    const onTakebackRes = () => setTakebackRequestedBy(null);
    const onNetwork = (snap: { w: PlayerNetwork; b: PlayerNetwork }) => {
      setNetwork(snap);
    };
    let lastRttMs = 60;
    const onPong = ({ clientTs }: { clientTs: number }) => {
      lastRttMs = Math.max(1, Date.now() - clientTs);
    };
    const onSocketDisconnect = () => setSelfOnline(false);
    const onSocketConnect = () => {
      rejoining = true;
      setSelfOnline(true);
      emitJoin();
    };
    const onBrowserOffline = () => setSelfOnline(false);
    const onBrowserOnline = () => {
      if (socket.connected) {
        setSelfOnline(true);
        emitJoin();
      }
    };

    socket.on("game:role", onRole);
    socket.on("game:spectator_count", onSpectators);
    socket.on("game:state", onState);
    socket.on("game:rejected", onRejected);
    socket.on("game:error", onGameError);
    socket.on("game:ratings", onRatings);
    socket.on("game:draw_declined", onDrawDeclined);
    socket.on("game:rematch_offered", onRematchOffer);
    socket.on("game:rematch_ready", onRematchReady);
    socket.on("game:chat_message", onChat);
    socket.on("game:draw_offered", onDrawOffer);
    socket.on("game:takeback_requested", onTakebackReq);
    socket.on("game:takeback_resolved", onTakebackRes);
    socket.on("game:network", onNetwork);
    socket.on("game:pong", onPong);
    socket.on("disconnect", onSocketDisconnect);
    socket.on("connect", onSocketConnect);
    if (typeof window !== "undefined") {
      window.addEventListener("offline", onBrowserOffline);
      window.addEventListener("online", onBrowserOnline);
    }

    const pingTimer = setInterval(() => {
      if (socket.connected) {
        socket.emit("game:ping", { gameId: id, clientTs: Date.now(), latencyMs: lastRttMs });
      }
    }, 3000);

    return () => {
      clearInterval(pingTimer);
      // Tell the opponent we left this page (coming back within the grace period is fine).
      socket.emit("game:leave", { gameId: id });
      socket.off("game:rejected", onRejected);
      socket.off("game:error", onGameError);
      socket.off("game:ratings", onRatings);
      socket.off("game:draw_declined", onDrawDeclined);
      socket.off("game:rematch_offered", onRematchOffer);
      socket.off("game:rematch_ready", onRematchReady);
      socket.off("game:role", onRole);
      socket.off("game:spectator_count", onSpectators);
      socket.off("game:state", onState);
      socket.off("game:chat_message", onChat);
      socket.off("game:draw_offered", onDrawOffer);
      socket.off("game:takeback_requested", onTakebackReq);
      socket.off("game:takeback_resolved", onTakebackRes);
      socket.off("game:network", onNetwork);
      socket.off("game:pong", onPong);
      socket.off("disconnect", onSocketDisconnect);
      socket.off("connect", onSocketConnect);
      if (typeof window !== "undefined") {
        window.removeEventListener("offline", onBrowserOffline);
        window.removeEventListener("online", onBrowserOnline);
      }
    };
  }, [id, authLoading, guestName, spectateParam, user?.id, user?.username, accept, router]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);

  // The first move is free and the clocks stop while the game waits for a player after a restart.
  const clockRuns = Boolean(
    game && game.status === "LIVE" && game.moves.length > 0 && !sync?.paused && selfOnline
  );
  const whiteMs = useCountdown(sync, game?.whiteTimeMs ?? 0, clockRuns && game?.turn === "w");
  const blackMs = useCountdown(sync, game?.blackTimeMs ?? 0, clockRuns && game?.turn === "b");
  const oppNetwork = role === "b" ? network.w : network.b;
  const oppAway = Boolean(game?.status === "LIVE" && role !== "spectator" && !oppNetwork.connected && oppNetwork.disconnectedAt);
  const graceMs = useCountdown(oppNetwork, oppNetwork.graceMsLeft ?? 60_000, oppAway);
  const firstMoveMs = useCountdown(
    sync,
    sync?.firstMoveMsLeft ?? 0,
    Boolean(sync?.firstMoveMsLeft && game?.status === "LIVE")
  );

  /** Shows the move at once and lets the server confirm it, so play never waits on the network. */
  const sendMove = (move: MoveInput) => {
    if (!sync || !game || !seated || role === "spectator" || game.turn !== role || pendingRef.current) return;
    setViewPly(null);
    setDropRole(null);
    const base = { ...game, whiteTimeMs: whiteMs, blackTimeMs: blackMs, incrementSeconds: 0 };
    const optimistic = applyVariantMove(base, move);
    if (!optimistic) {
      setResetKey((k) => k + 1);
      return;
    }
    pendingRef.current = { ply: game.moves.length, move };
    // Never declare the result locally: only the server decides when a game has ended.
    accept({
      ...sync,
      firstMoveMsLeft: null,
      state: { ...optimistic, status: "LIVE", incrementSeconds: game.incrementSeconds },
    });
    const live = getChess7Socket();
    if (live.connected) live.emit("game:move", { gameId: id, ply: game.moves.length, ...move });
  };

  const analysisUnlocked = Boolean(
    game && canAnalyzeVariant(game.variant) && (game.liveAnalysisEnabled || game.status === "COMPLETED")
  );
  const analysis = useChessAnalysis(
    game?.moves ?? [],
    11,
    engineMode,
    analysisUnlocked,
    { initialFen: game?.initialFen }
  );

  const curPly = game?.moves.length ?? 0;
  const curEval = analysis.evalsByPly[curPly] ?? analysis.evalsByPly[0];

  useEffect(() => {
    if (
      savedAnalysis ||
      !user ||
      !seated ||
      !game ||
      game.status !== "COMPLETED" ||
      game.moves.length === 0 ||
      analysis.progress < 100 ||
      analysis.isAnalyzing
    ) {
      return;
    }
    setSavedAnalysis(true);
    void apiFetch(`/api/games/${id}/analysis`, {
      method: "POST",
      body: JSON.stringify({
        whiteAccuracy: analysis.whiteAccuracy,
        blackAccuracy: analysis.blackAccuracy,
        whiteCounts: analysis.countsWhite,
        blackCounts: analysis.countsBlack,
      }),
    }).catch(() => {});
  }, [savedAnalysis, user, seated, game, id, analysis.progress, analysis.isAnalyzing, analysis.whiteAccuracy, analysis.blackAccuracy, analysis.countsWhite, analysis.countsBlack]);

  const bestArrows = useMemo(() => {
    if (!analysisUnlocked || !showBestArrow || !curEval?.bestMoveUci) return [];
    const uci = curEval.bestMoveUci;
    if (uci.length < 4) return [];
    return [{ orig: uci.slice(0, 2), dest: uci.slice(2, 4), brush: "green" }];
  }, [analysisUnlocked, showBestArrow, curEval?.bestMoveUci]);

  const variant = game?.variant ?? "standard";
  const liveFen = game?.fen ?? "";
  const legalDests = useMemo(
    () => (liveFen ? getLegalDestsMap(variant, liveFen) : new Map<string, string[]>()),
    [variant, liveFen]
  );
  const pockets = useMemo(() => getPockets(variant, liveFen), [variant, liveFen]);
  const dropSquares = useMemo(
    () => (dropRole ? getDropDests(variant, liveFen, dropRole) : null),
    [variant, liveFen, dropRole]
  );

  if (notFound && !game) {
    return (
      <div className="mx-auto flex min-h-[60vh] max-w-sm flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-black text-white">Game not found</h1>
        <p className="text-sm text-slate-400">This link may be wrong, or the game has been removed.</p>
        <Link href="/play" className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950">
          Start a new game
        </Link>
      </div>
    );
  }

  if (!game) {
    return (
      <div className="flex min-h-[60vh] items-center justify-center text-sm text-slate-400">
        Connecting to Chess7 Game Room...
      </div>
    );
  }

  const baseOrientation: "white" | "black" = role === "b" ? "black" : "white";
  const orientation: "white" | "black" = flipped
    ? baseOrientation === "white"
      ? "black"
      : "white"
    : baseOrientation;

  const isSpectator = role === "spectator";
  const totalPlies = game.moves.length;
  const activePly = viewPly !== null ? Math.min(viewPly, totalPlies) : totalPlies;
  const isViewingHistory = activePly < totalPlies;
  const displayFen =
    activePly === 0
      ? game.initialFen
      : (game.moves[activePly - 1]?.fenAfter ?? game.fen);
  const displayLastMove: [string, string] | null =
    activePly > 0 && game.moves[activePly - 1]
      ? [game.moves[activePly - 1]!.from, game.moves[activePly - 1]!.to]
      : null;
  const liveOpening = detectChessOpening(game.moves);
  const canMove = seated && !isSpectator && !isViewingHistory && game.status === "LIVE";
  const topColor: Color = orientation === "white" ? "b" : "w";
  const pocketFor = (c: Color) =>
    pockets && (
      <PocketBar
        color={c}
        counts={c === "w" ? pockets.white : pockets.black}
        selected={c === role ? dropRole : null}
        onSelect={canMove && c === role && game.turn === role ? setDropRole : undefined}
      />
    );
  const isOver = game.status === "COMPLETED" || game.status === "ABORTED";
  const canAbort = !sync?.tournamentId && game.status === "LIVE" && game.moves.length < 2;
  const socket = getChess7Socket();
  const oppInviteUrl =
    typeof window !== "undefined"
      ? inviteCode
        ? `${window.location.origin}/play?room=${inviteCode}`
        : `${window.location.origin}/game/${id}`
      : "";

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-6 sm:px-6">
      {showGuestPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <form
            onSubmit={(e) => {
              e.preventDefault();
              const chosen = guestNameInput.trim() || "Player 7";
              rememberGuestName(chosen);
              setGuestName(chosen);
              setShowGuestPrompt(false);
            }}
            className="w-full max-w-sm space-y-4 rounded-3xl border border-white/15 bg-slate-900 p-6 shadow-2xl"
          >
            <div>
              <h3 className="text-lg font-black text-white">Join Chess7 Match</h3>
              <p className="mt-1 text-xs text-slate-400">
                Enter a display name to join as a guest, or{" "}
                <Link href="/login" className="font-bold text-amber-300 underline">
                  sign in
                </Link>{" "}
                to play with your account.
              </p>
            </div>
            <input
              autoFocus
              value={guestNameInput}
              onChange={(e) => setGuestNameInput(e.target.value)}
              placeholder="Your name (e.g. Player 2)"
              className="w-full rounded-xl border border-white/15 bg-slate-950 px-3.5 py-2.5 text-sm font-bold text-white outline-none focus:border-amber-400"
            />
            <button
              type="submit"
              className="w-full rounded-xl bg-amber-400 py-2.5 text-sm font-black text-slate-950 hover:bg-amber-300"
            >
              Join Match →
            </button>
          </form>
        </div>
      )}
      {game.status === "WAITING" && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-amber-400/40 bg-amber-400/10 px-4 py-3 text-xs">
          <div className="space-y-0.5">
            <span className="font-bold text-amber-200">
              Waiting for opponent to join...
              {inviteCode && (
                <span className="ml-2 rounded-lg bg-amber-400 px-2 py-0.5 font-mono font-black text-slate-950">
                  Room: {inviteCode}
                </span>
              )}
            </span>
            <p className="text-[11px] text-amber-100/80">
              Live Analysis: {game.liveAnalysisEnabled ? "ON (Shown to both players)" : "OFF (Fair Play)"}
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => {
                void navigator.clipboard.writeText(oppInviteUrl);
                setCopiedInvite(true);
                setTimeout(() => setCopiedInvite(false), 2000);
              }}
              className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 font-black text-slate-950"
            >
              <Copy className="h-3.5 w-3.5" /> {copiedInvite ? "Link Copied!" : "Copy Invite Link"}
            </button>
            <button
              type="button"
              onClick={() => setShowQr(true)}
              className="inline-flex items-center gap-1 rounded-xl border border-amber-300/40 bg-slate-950/60 px-3 py-1.5 font-bold text-amber-200"
            >
              <QrCode className="h-3.5 w-3.5" /> QR
            </button>
            {seated && (
              <button
                type="button"
                onClick={() => socket.emit("game:abort", { gameId: id })}
                className="rounded-xl border border-white/15 px-3 py-1.5 font-bold text-slate-200 hover:bg-white/10"
              >
                Cancel
              </button>
            )}
          </div>
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-7">
          <div className="mx-auto flex max-w-[520px] items-center justify-between rounded-xl bg-white/5 px-4 py-2 text-sm font-bold">
            <div className="flex items-center gap-2">
              <span>{orientation === "white" ? game.blackName : game.whiteName}</span>
              <SignalBars
                connected={orientation === "white" ? network.b.connected : network.w.connected}
                latencyMs={orientation === "white" ? network.b.latencyMs : network.w.latencyMs}
              />
            </div>
            <span className="font-mono text-lg text-amber-300">
              {formatClock(orientation === "white" ? blackMs : whiteMs)}
            </span>
          </div>

          {pocketFor(topColor)}
          <div className="mx-auto flex max-w-[520px] items-stretch justify-center gap-2">
            {analysisUnlocked && <AdvantageBar evalPos={curEval} orientation={orientation} />}
            <div className="flex-1">
              <Chess7Board
                fen={displayFen}
                orientation={orientation}
                turnColor={game.turn === "w" ? "white" : "black"}
                movableColor={
                  !canMove
                    ? "none"
                    : role === "w"
                      ? "white"
                      : "black"
                }
                premovable={canMove}
                dests={legalDests}
                resetKey={resetKey}
                dropSquares={canMove ? dropSquares : null}
                onDropSquare={(to) => dropRole && sendMove({ from: "", to, drop: dropRole })}
                arrows={bestArrows}
                lastMove={displayLastMove}
                checkColor={!isViewingHistory && game.inCheck ? (game.turn === "w" ? "white" : "black") : false}
                onMove={(from, to, promotion) => sendMove({ from, to, promotion })}
              />
            </div>
          </div>
          {pocketFor(topColor === "w" ? "b" : "w")}

          <div className="mx-auto flex max-w-[520px] items-center justify-between rounded-xl bg-white/5 px-4 py-2 text-sm font-bold">
            <div className="flex items-center gap-2">
              <span>{orientation === "white" ? game.whiteName : game.blackName}</span>
              <SignalBars
                connected={
                  selfOnline &&
                  (orientation === "white" ? network.w.connected : network.b.connected)
                }
                latencyMs={orientation === "white" ? network.w.latencyMs : network.b.latencyMs}
              />
            </div>
            <span className="font-mono text-lg text-amber-300">
              {formatClock(orientation === "white" ? whiteMs : blackMs)}
            </span>
          </div>

          {/* Notices go below the board, so it never moves under the player's finger. */}
          {!selfOnline && (
            <div className="mx-auto max-w-[520px] rounded-xl border border-rose-500/40 bg-rose-500/15 px-3 py-2 text-center text-xs font-bold text-rose-200">
              ⚠️ Connection lost — reconnecting. Your clock on screen updates as soon as you are back.
            </div>
          )}
          {selfOnline && oppAway && !sync?.paused && (
            <div className="mx-auto max-w-[520px] rounded-xl border border-amber-400/40 bg-amber-400/15 px-3 py-2 text-center text-xs font-bold text-amber-200">
              ⚠️ Opponent ({role === "b" ? game.whiteName : game.blackName}) disconnected — waiting to reconnect ({Math.ceil(graceMs / 1000)}s left)
            </div>
          )}
          {sync?.paused && (
            <div className="mx-auto max-w-[520px] rounded-xl border border-blue-400/40 bg-blue-500/15 px-3 py-2 text-center text-xs font-bold text-blue-200">
              The server restarted. Clocks are paused until a player returns.
            </div>
          )}
          {game.status === "LIVE" && game.moves.length === 0 && Boolean(sync?.firstMoveMsLeft) && (
            <div className="mx-auto max-w-[520px] rounded-xl border border-white/15 bg-white/5 px-3 py-2 text-center text-xs font-bold text-slate-200">
              {role === game.turn ? "Your move" : `Waiting for ${game.turn === "w" ? game.whiteName : game.blackName}`}{" "}
              — {Math.ceil(firstMoveMs / 1000)}s to play the first move
            </div>
          )}
          {notice && (
            <div role="status" className="mx-auto max-w-[520px] rounded-xl bg-rose-500/20 px-3 py-2 text-center text-xs font-bold text-rose-200">
              {notice}
            </div>
          )}
          <CoachSlot />
        </div>

        <div className="space-y-4 rounded-3xl border border-white/10 bg-white/[0.03] p-5 lg:col-span-5">
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs font-extrabold uppercase text-amber-300">
              {game.variant} • {Math.floor(game.baseSeconds / 60)}+{game.incrementSeconds}
            </span>
            <div className="flex items-center gap-2">
              {isSpectator && (
                <span className="inline-flex items-center gap-1 rounded-full bg-purple-500/20 px-2.5 py-0.5 text-[10px] font-black text-purple-200">
                  <Eye className="h-3 w-3" /> Spectating
                </span>
              )}
              {spectatorCount > 0 && (
                <span className="inline-flex items-center gap-1 rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-300">
                  <Eye className="h-3 w-3" /> {spectatorCount}
                </span>
              )}
              <button
                type="button"
                onClick={() => setFlipped((f) => !f)}
                title="Flip board"
                className="rounded-lg border border-white/10 bg-white/5 p-1.5 text-slate-300 hover:text-white"
              >
                <FlipVertical2 className="h-3.5 w-3.5" />
              </button>
              <button
                type="button"
                onClick={() => setShowShareModal(true)}
                title="Share match (Link, PGN, Image, Replay, Embed)"
                className="inline-flex items-center gap-1 rounded-lg border border-amber-400/30 bg-amber-400/10 px-2 py-1 text-[11px] font-bold text-amber-200 hover:bg-amber-400/20"
              >
                <Share2 className="h-3.5 w-3.5" />
                <span className="hidden sm:inline">Share</span>
              </button>
              <FormatRulesAndGuide
                formatId={game.variant}
                triggerEvent={
                  game.inCheck
                    ? "check"
                    : game.moves.length > 0
                      ? "move_played"
                      : "turn_start"
                }
                liveCoachTip={getVariantLiveCoachTip({
                  formatId: game.variant,
                  moveCount: game.moves.length,
                  lastSan: game.moves[game.moves.length - 1]?.san,
                  inCheck: game.inCheck,
                })}
                compact
              />
              <span className="rounded-full bg-white/10 px-2.5 py-0.5 text-[10px] font-bold">
                {game.status}
              </span>
            </div>
          </div>

          {/* Live Analysis (Unlocked for BOTH players if liveAnalysisEnabled, or after game ends) */}
          <LiveAnalysisPanel
            analysis={analysis}
            currentPly={curPly}
            locked={!analysisUnlocked}
            unavailable={!canAnalyzeVariant(game.variant)}
            engineMode={engineMode}
            onEngineModeChange={setEngineMode}
            showBestArrow={showBestArrow}
            onToggleBestArrow={() => setShowBestArrow((s) => !s)}
          />

          {game.openingName && (
            <div className="rounded-xl bg-blue-500/15 px-3 py-1.5 text-xs font-bold text-blue-200">
              📖 {game.openingEco}: {game.openingName}
            </div>
          )}

          {isOver && (
            <div data-testid="game-result" className="rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-3 text-center">
              <div className="text-2xl font-black text-amber-300">{game.status === "ABORTED" ? "Aborted" : game.result}</div>
              <div className="text-xs font-bold text-emerald-200">{game.resultReason}</div>
              {ratingChange && (
                <div className="mt-1 text-xs font-bold text-slate-200">
                  {(["w", "b"] as const).map((c) => {
                    const { before, after } = ratingChange[c];
                    return (
                      <span key={c} className="mx-1.5 inline-block">
                        {c === "w" ? game.whiteName : game.blackName} {after} ({after >= before ? "+" : ""}
                        {after - before})
                      </span>
                    );
                  })}
                </div>
              )}
              {seated && !sync?.tournamentId && !/Challenge cancelled/.test(game.resultReason ?? "") && (
                <div className="mt-2 flex flex-wrap justify-center gap-2">
                  <button
                    type="button"
                    disabled={rematchFrom === role}
                    onClick={() => {
                      setRematchFrom((cur) => cur ?? (role as Color));
                      socket.emit("game:rematch", { gameId: id });
                    }}
                    className="inline-flex items-center gap-1 rounded-xl bg-emerald-400 px-4 py-1.5 text-xs font-black text-slate-950 disabled:opacity-60"
                  >
                    <RefreshCw className="h-3.5 w-3.5" />
                    {rematchFrom === role
                      ? "Rematch offered..."
                      : rematchFrom
                        ? "Accept Rematch"
                        : "Rematch"}
                  </button>
                  <Link
                    href="/play"
                    className="inline-flex items-center rounded-xl border border-white/15 bg-white/10 px-4 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                  >
                    New Game
                  </Link>
                </div>
              )}
              {sync?.tournamentId && (
                <Link href="/tournaments" className="mt-2 inline-block text-xs font-bold text-amber-300 underline">
                  Back to tournament standings
                </Link>
              )}
              <div className="mt-2 flex flex-wrap items-center justify-center gap-2">
                {canAnalyzeVariant(game.variant) && game.moves.length > 0 && (
                  <Link
                    href={`/analysis?pgn=${encodeURIComponent(buildGamePgn(game))}`}
                    className="inline-block rounded-xl bg-amber-400 px-4 py-1.5 text-xs font-black text-slate-950"
                  >
                    Full Stockfish Analysis →
                  </Link>
                )}
                <button
                  type="button"
                  onClick={() => setShowShareModal(true)}
                  className="inline-flex items-center gap-1 rounded-xl border border-white/15 bg-white/10 px-3 py-1.5 text-xs font-bold text-white hover:bg-white/20"
                >
                  <Share2 className="h-3.5 w-3.5" /> Share Match
                </button>
              </div>
            </div>
          )}

          {!isSpectator && drawOfferedBy && drawOfferedBy !== role && game.status === "LIVE" && (
            <div className="flex items-center justify-between rounded-xl bg-blue-500/20 px-3 py-2 text-xs">
              <span className="font-bold text-blue-200">Opponent offered a draw</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => socket.emit("game:draw_accept", { gameId: id })}
                  className="rounded-lg bg-emerald-500 px-3 py-1 font-black text-slate-950"
                >
                  Accept ½-½
                </button>
                <button
                  type="button"
                  onClick={() => socket.emit("game:draw_decline", { gameId: id })}
                  className="rounded-lg bg-white/10 px-2.5 py-1 font-bold text-slate-200"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {!isSpectator && takebackRequestedBy && takebackRequestedBy !== role && game.status === "LIVE" && (
            <div className="flex items-center justify-between gap-2 rounded-xl border border-cyan-400/30 bg-cyan-500/15 px-3 py-2 text-xs">
              <span className="font-bold text-cyan-200">Opponent requested Undo / Takeback</span>
              <div className="flex gap-1.5">
                <button
                  type="button"
                  onClick={() => socket.emit("game:takeback_accept", { gameId: id })}
                  className="rounded-lg bg-emerald-500 px-3 py-1 font-black text-slate-950"
                >
                  Allow
                </button>
                <button
                  type="button"
                  onClick={() => socket.emit("game:takeback_decline", { gameId: id })}
                  className="rounded-lg bg-white/10 px-2.5 py-1 font-bold text-slate-200"
                >
                  Decline
                </button>
              </div>
            </div>
          )}

          {seated && game.status === "LIVE" && (
            <div className="flex flex-wrap gap-2">
              {game.allowTakeback && game.moves.length > 0 && (
                <button
                  type="button"
                  disabled={takebackRequestedBy === role}
                  onClick={() => socket.emit("game:takeback_request", { gameId: id })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl border border-cyan-400/30 bg-cyan-500/15 py-2 text-xs font-bold text-cyan-200 hover:bg-cyan-500/25"
                >
                  <Undo2 className="h-3.5 w-3.5" /> {takebackRequestedBy === role ? "Takeback Requested" : "Takeback"}
                </button>
              )}
              <button
                type="button"
                disabled={drawOfferedBy === role}
                onClick={() => socket.emit("game:draw_offer", { gameId: id })}
                className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-white/10 py-2 text-xs font-bold hover:bg-white/20 disabled:opacity-60"
              >
                <Handshake className="h-3.5 w-3.5" /> {drawOfferedBy === role ? "Draw Offered" : "Offer Draw"}
              </button>
              {canAbort ? (
                <button
                  type="button"
                  onClick={() => socket.emit("game:abort", { gameId: id })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-red-500/20 py-2 text-xs font-bold text-red-300 hover:bg-red-500/30"
                >
                  <X className="h-3.5 w-3.5" /> Abort
                </button>
              ) : (
                <button
                  type="button"
                  onClick={() => {
                    if (confirmResign) socket.emit("game:resign", { gameId: id });
                    setConfirmResign(!confirmResign);
                  }}
                  onBlur={() => setConfirmResign(false)}
                  className={`inline-flex flex-1 items-center justify-center gap-1 rounded-xl py-2 text-xs font-bold ${
                    confirmResign ? "bg-red-500 text-white" : "bg-red-500/20 text-red-300 hover:bg-red-500/30"
                  }`}
                >
                  <Flag className="h-3.5 w-3.5" /> {confirmResign ? "Tap again to resign" : "Resign"}
                </button>
              )}
            </div>
          )}

          {/* Chess.com-style Moves / Chat / Info Tabbed Panel */}
          <div className="grid grid-cols-3 rounded-xl border border-white/10 bg-slate-950/70 p-1 text-xs font-extrabold">
            {(
              [
                { id: "MOVES", label: `Moves (${game.moves.length})` },
                { id: "CHAT", label: `Chat (${chat.length})` },
                { id: "INFO", label: "Info" },
              ] as const
            ).map((t) => (
              <button
                key={t.id}
                type="button"
                onClick={() => setPanelTab(t.id)}
                className={`rounded-lg py-1.5 transition ${
                  panelTab === t.id
                    ? "bg-white/15 text-white"
                    : "text-slate-400 hover:text-slate-200"
                }`}
              >
                {t.label}
              </button>
            ))}
          </div>

          {panelTab === "MOVES" && (
            <ChessComMoveTable
              moves={game.moves}
              activePly={activePly}
              onSelectPly={(p) => setViewPly(p >= game.moves.length ? null : p)}
              openingName={liveOpening?.name ?? null}
              isLiveGame={game.status === "LIVE"}
            />
          )}

          {panelTab === "CHAT" && (
            <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/60 p-3">
              <div className="max-h-44 space-y-1.5 overflow-y-auto text-xs">
                {chat.length === 0 ? (
                  <p className="py-4 text-center text-slate-500">No messages yet.</p>
                ) : (
                  chat.map((c) => (
                    <div key={c.id}>
                      <span className="font-bold text-amber-300">{c.sender}: </span>
                      <span className="text-slate-200">{c.text}</span>
                    </div>
                  ))
                )}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!chatInput.trim()) return;
                  socket.emit("game:chat", {
                    gameId: id,
                    sender:
                      user?.username ||
                      (isSpectator ? "Spectator" : role === "w" ? game.whiteName : game.blackName),
                    text: chatInput,
                  });
                  setChatInput("");
                }}
                className="flex gap-2"
              >
                <input
                  value={chatInput}
                  onChange={(e) => setChatInput(e.target.value)}
                  placeholder={isSpectator ? "Spectator chat..." : "Chat with opponent..."}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white outline-none"
                />
                <button type="submit" className="rounded-xl bg-amber-400 px-3 py-1.5 text-slate-950">
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {panelTab === "INFO" && (
            <div className="space-y-2 rounded-2xl border border-white/10 bg-slate-950/60 p-3 text-xs text-slate-300">
              <div className="flex justify-between">
                <span className="text-slate-400">Variant</span>
                <span className="font-bold uppercase text-white">{game.variant}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Time Control</span>
                <span className="font-bold text-white">
                  {Math.floor(game.baseSeconds / 60)}+{game.incrementSeconds}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Opening</span>
                <span className="font-bold text-amber-300">{liveOpening?.name ?? "Standard"}</span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Live Analysis</span>
                <span className="font-bold text-white">
                  {game.liveAnalysisEnabled ? "Enabled" : "Fair Play (OFF)"}
                </span>
              </div>
              <div className="flex justify-between">
                <span className="text-slate-400">Takebacks</span>
                <span className="font-bold text-white">
                  {game.allowTakeback ? "Allowed" : "Disabled"}
                </span>
              </div>
            </div>
          )}
        </div>
      </div>

      {/* Match QR Modal */}
      {showQr && oppInviteUrl && (
        <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/70 p-4 backdrop-blur-sm sm:items-center">
          <div className="w-full max-w-sm rounded-3xl border border-white/15 bg-slate-950 p-6 text-center shadow-2xl">
            <div className="mb-3 flex items-center justify-between">
              <h3 className="text-sm font-black text-white">Scan to Join Match</h3>
              <button onClick={() => setShowQr(false)} className="text-slate-400 hover:text-white">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto inline-block rounded-2xl bg-white p-4">
              <QRCodeSVG value={oppInviteUrl} size={200} />
            </div>
            {inviteCode && (
              <p className="mt-3 font-mono text-sm font-black text-amber-300">
                Room Code: {inviteCode}
              </p>
            )}
          </div>
        </div>
      )}

      <ShareMatchModal
        open={showShareModal}
        onClose={() => setShowShareModal(false)}
        shareUrl={
          typeof window !== "undefined" ? `${window.location.origin}/game/${id}` : `/game/${id}`
        }
        fen={game.fen}
        initialFen={game.initialFen}
        whiteName={game.whiteName}
        blackName={game.blackName}
        result={game.result}
        timeControl={`${game.baseSeconds}+${game.incrementSeconds}`}
        termination={game.resultReason}
        variant={game.variant}
        moves={game.moves}
        currentPly={curPly}
        defaultOrientation={orientation}
      />
    </div>
  );
}
