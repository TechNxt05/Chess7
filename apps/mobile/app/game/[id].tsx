import React, { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { useKeepAwake } from "expo-keep-awake";
import {
  applyVariantMove,
  getDropDests,
  getLegalDestsMap,
  getPockets,
  getVariantLiveCoachTip,
  VARIANT_META,
  type Chess7DropRole,
  type Chess7GameState,
} from "@chess7/chess-engine";
import { MobileBoard, type MobilePremove } from "../../src/components/MobileBoard";
import { GameChat, type ChatMessage } from "../../src/components/GameChat";
import { MobilePocket } from "../../src/components/MobilePocket";
import { MobileShareModal } from "../../src/components/MobileShareModal";
import { MobileFormatRulesAndGuide } from "../../src/components/MobileFormatRulesAndGuide";
import { ApiError, apiFetch, buildGameInviteUrl } from "../../src/lib/api";
import { useMobileIdentity } from "../../src/lib/guest";
import { triggerMobileFeedback } from "../../src/lib/mobileSound";
import { getMobileSocket } from "../../src/lib/socket";
import { Countdown } from "../../src/components/Countdown";

type Color = "w" | "b";
interface MoveInput {
  from: string;
  to: string;
  promotion?: "q" | "r" | "b" | "n";
  drop?: Chess7DropRole;
}
interface PlayerNetwork {
  connected: boolean;
  disconnectedAt: number | null;
  graceMsLeft?: number | null;
}
interface RatingChange {
  w: { before: number; after: number };
  b: { before: number; after: number };
}
/** Everything the server sends with each position. A new object arrives on every update. */
interface ServerSync {
  state: Chess7GameState;
  firstMoveMsLeft?: number | null;
  paused?: boolean;
  tournamentId?: string | null;
  drawOfferFrom?: Color | null;
  takebackFrom?: Color | null;
  rematchFrom?: Color | null;
  ratingChange?: RatingChange | null;
}

const CONNECTED: PlayerNetwork = { connected: true, disconnectedAt: null };

/** A rematch opens a new game on this same screen: the key starts it from a clean slate. */
export default function MobileGameRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  return <GameRoom key={id} id={id} />;
}

const graceText = (ms: number) => `${Math.ceil(ms / 1000)}s left to come back`;
const firstMoveText = (ms: number) => `${Math.ceil(ms / 1000)}s to play the first move`;

function GameRoom({ id }: { id: string }) {
  useKeepAwake();
  const [chat, setChat] = useState<ChatMessage[]>([]);
  const router = useRouter();
  const me = useMobileIdentity();
  const [sync, setSync] = useState<ServerSync | null>(null);
  const state = sync?.state ?? null;
  const [role, setRole] = useState<Color | "spectator">("spectator");
  const [network, setNetwork] = useState<{ w: PlayerNetwork; b: PlayerNetwork }>({ w: CONNECTED, b: CONNECTED });
  const [online, setOnline] = useState(true);
  const [notFound, setNotFound] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const [drawFrom, setDrawFrom] = useState<Color | null>(null);
  const [takebackFrom, setTakebackFrom] = useState<Color | null>(null);
  const [rematchFrom, setRematchFrom] = useState<Color | null>(null);
  const [ratingChange, setRatingChange] = useState<RatingChange | null>(null);
  const [inviteCode, setInviteCode] = useState<string | null>(null);
  const [dropRole, setDropRole] = useState<Chess7DropRole | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const [showShareModal, setShowShareModal] = useState(false);
  const [premove, setPremove] = useState<MobilePremove | null>(null);
  const premoveRef = useRef<MobilePremove | null>(null);
  const roleRef = useRef<Color | "spectator">("spectator");
  /** Moves already shown, so refreshes and reconnects stay silent. */
  const shownPlyRef = useRef<number | null>(null);
  /** Our last move until the server confirms it; sent again if the connection dropped meanwhile. */
  const pendingRef = useRef<{ ply: number; move: MoveInput } | null>(null);

  const updatePremove = useCallback((next: MobilePremove | null) => {
    premoveRef.current = next;
    setPremove(next);
  }, []);

  const accept = useCallback((next: ServerSync) => {
    const ply = next.state.moves.length;
    if (shownPlyRef.current !== null && ply > shownPlyRef.current) {
      const last = next.state.moves[ply - 1];
      triggerMobileFeedback(
        next.state.status === "COMPLETED"
          ? "gameOver"
          : last?.isCheck
            ? "check"
            : last?.san.includes("x")
              ? "capture"
              : "move"
      );
    }
    shownPlyRef.current = ply;
    setDropRole(null);
    setSync(next);
  }, []);

  /** Shows the move at once and lets the server confirm it, so play never waits on the network. */
  const play = useCallback(
    (base: ServerSync, move: MoveInput): boolean => {
      const next = applyVariantMove({ ...base.state, incrementSeconds: 0 }, move);
      if (!next) return false;
      const ply = base.state.moves.length;
      pendingRef.current = { ply, move };
      // Never declare the result locally: only the server decides when a game has ended.
      accept({
        ...base,
        firstMoveMsLeft: null,
        state: { ...next, status: "LIVE", incrementSeconds: base.state.incrementSeconds },
      });
      const socket = getMobileSocket();
      if (socket.connected) socket.emit("game:move", { gameId: id, ply, ...move });
      return true;
    },
    [accept, id]
  );

  useEffect(() => {
    if (!id) return;
    let active = true;
    apiFetch<{ state: Chess7GameState; chat?: ChatMessage[]; inviteCode?: string | null; ratingChange?: RatingChange | null }>(
      `/api/games/${encodeURIComponent(id)}`
    )
      .then((res) => {
        if (!active) return;
        // The live connection may have answered first; its state is newer.
        setSync((prev) => prev ?? { state: res.state });
        shownPlyRef.current ??= res.state.moves.length;
        setChat(res.chat ?? []);
        setInviteCode(res.inviteCode ?? null);
        setRatingChange((prev) => prev ?? res.ratingChange ?? null);
      })
      .catch((err) => {
        if (active && err instanceof ApiError && err.status === 404) setNotFound(true);
      });
    return () => {
      active = false;
    };
  }, [id]);

  const { ready, playerName, guestId } = me;
  useEffect(() => {
    if (!id || !ready) return;
    const socket = getMobileSocket();
    let rejoining = true;

    const join = () => {
      rejoining = true;
      setOnline(true);
      socket.emit("game:join", { gameId: id, playerName, guestId });
    };
    const onDisconnect = () => setOnline(false);
    const onRole = (p: { role: Color | "spectator" }) => {
      roleRef.current = p.role;
      setRole(p.role);
    };
    const onState = (p: ServerSync) => {
      if (p.state.id !== id) return;
      setNotFound(false);
      setDrawFrom(p.drawOfferFrom ?? null);
      setTakebackFrom(p.takebackFrom ?? null);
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

      const queued = premoveRef.current;
      if (!queued) return;
      if (p.state.status !== "LIVE") {
        updatePremove(null);
      } else if (p.state.turn === roleRef.current) {
        updatePremove(null);
        const legal = getLegalDestsMap(p.state.variant, p.state.fen).get(queued.from) ?? [];
        if (!legal.includes(queued.to) || !play(p, queued)) triggerMobileFeedback("wrong");
      }
    };
    const onRejected = (p: { gameId?: string; error: string }) => {
      if (p.gameId !== id) return;
      pendingRef.current = null;
      setNotice(p.error);
    };
    const onError = (p: { gameId?: string }) => {
      if (p.gameId === id) setNotFound(true);
    };
    const onNetwork = (snap: { w: PlayerNetwork; b: PlayerNetwork }) => setNetwork(snap);
    const onDrawOffered = (p: { from: Color }) => setDrawFrom(p.from);
    const onDrawDeclined = (p: { by: Color }) => {
      setDrawFrom(null);
      setNotice(`${p.by === "w" ? "White" : "Black"} declined the draw offer`);
    };
    const onTakebackRequested = (p: { from: Color }) => setTakebackFrom(p.from);
    const onTakebackResolved = () => setTakebackFrom(null);
    const onRematchOffered = (p: { from: Color }) => setRematchFrom(p.from);
    const onRematchReady = (p: { gameId: string }) =>
      router.replace({ pathname: "/game/[id]", params: { id: p.gameId } });
    const onRatings = (change: RatingChange) => setRatingChange(change);
    let latencyMs = 60;
    const onPong = (p: { clientTs: number }) => {
      latencyMs = Math.max(1, Date.now() - p.clientTs);
    };

    // eslint-disable-next-line @typescript-eslint/no-explicit-any
    const handlers: Array<[string, (payload: any) => void]> = [
      ["connect", join],
      ["disconnect", onDisconnect],
      ["game:role", onRole],
      ["game:state", onState],
      ["game:rejected", onRejected],
      ["game:error", onError],
      ["game:network", onNetwork],
      ["game:draw_offered", onDrawOffered],
      ["game:draw_declined", onDrawDeclined],
      ["game:takeback_requested", onTakebackRequested],
      ["game:takeback_resolved", onTakebackResolved],
      ["game:rematch_offered", onRematchOffered],
      ["game:rematch_ready", onRematchReady],
      ["game:ratings", onRatings],
      ["game:pong", onPong],
    ];
    for (const [event, handler] of handlers) socket.on(event, handler);
    if (socket.connected) join();
    const pingTimer = setInterval(() => {
      if (socket.connected) socket.emit("game:ping", { gameId: id, clientTs: Date.now(), latencyMs });
    }, 3000);

    return () => {
      clearInterval(pingTimer);
      // Coming back within the grace period keeps the seat.
      socket.emit("game:leave", { gameId: id });
      for (const [event, handler] of handlers) socket.off(event, handler);
    };
  }, [id, ready, playerName, guestId, accept, play, router, updatePremove]);

  useEffect(() => {
    if (!notice) return;
    const t = setTimeout(() => setNotice(null), 3500);
    return () => clearTimeout(t);
  }, [notice]);
  useEffect(() => {
    if (!confirmResign) return;
    const t = setTimeout(() => setConfirmResign(false), 4000);
    return () => clearTimeout(t);
  }, [confirmResign]);

  // The first move is free, and clocks stop while a restarted server waits for the players.
  const clockRuns = Boolean(state?.status === "LIVE" && state.moves.length > 0 && !sync?.paused && online);
  const clockSide = clockRuns ? state?.turn : null;
  /** When the clocks shown now were received; a move sent later must account for the time since. */
  const syncedAtRef = useRef(0);
  useEffect(() => {
    syncedAtRef.current = performance.now();
  }, [sync]);
  const opponent = role === "b" ? network.w : network.b;
  const opponentAway = Boolean(
    state?.status === "LIVE" && role !== "spectator" && !opponent.connected && opponent.disconnectedAt
  );

  const variant = state?.variant ?? "standard";
  const fen = state?.fen ?? "";
  const live = state?.status === "LIVE";
  const dests = useMemo(
    () => (live ? getLegalDestsMap(variant, fen) : new Map<string, string[]>()),
    [live, variant, fen]
  );
  const pockets = useMemo(() => getPockets(variant, fen), [variant, fen]);
  const dropSquares = useMemo(
    () => (dropRole ? getDropDests(variant, fen, dropRole) : null),
    [variant, fen, dropRole]
  );

  if (notFound && !state) {
    return (
      <View style={styles.center}>
        <Text style={styles.playerName}>Game not found</Text>
        <Text style={styles.sub}>This link may be wrong, or the game has been removed.</Text>
      </View>
    );
  }
  if (!sync || !state) {
    return (
      <View style={styles.center}>
        <Text style={styles.sub}>Connecting to the game...</Text>
      </View>
    );
  }

  const seated = role !== "spectator";
  const myTurn = live && role === state.turn;
  const isOver = state.status === "COMPLETED" || state.status === "ABORTED";
  const bottom: Color = role === "b" ? "b" : "w";
  const top: Color = bottom === "w" ? "b" : "w";
  const lastRec = state.moves[state.moves.length - 1];
  const theirDraw = seated && drawFrom !== null && drawFrom !== role;
  const theirTakeback = seated && takebackFrom !== null && takebackFrom !== role;
  const theirRematch = seated && rematchFrom !== null && rematchFrom !== role;
  const canAbort = !sync.tournamentId && state.moves.length < 2;
  const emit = (event: string) => getMobileSocket().emit(event, { gameId: id });

  const sendMove = (move: MoveInput) => {
    if (!myTurn || pendingRef.current) return;
    const spent = clockRuns ? performance.now() - syncedAtRef.current : 0;
    const now = {
      ...state,
      whiteTimeMs: Math.max(0, state.whiteTimeMs - (role === "w" ? spent : 0)),
      blackTimeMs: Math.max(0, state.blackTimeMs - (role === "b" ? spent : 0)),
    };
    if (!play({ ...sync, state: now }, move)) {
      triggerMobileFeedback("wrong");
    }
  };

  const playerBar = (c: Color) => (
    <View style={styles.playerBar}>
      <Text style={styles.playerName} numberOfLines={1}>
        {(c === "w" ? state.whiteName : state.blackName) || "Waiting..."}
        {ratingChange && isOver
          ? `  ${ratingChange[c].after} (${ratingChange[c].after >= ratingChange[c].before ? "+" : ""}${Math.round(ratingChange[c].after - ratingChange[c].before)})`
          : ""}
      </Text>
      <Countdown
        sync={sync}
        ms={c === "w" ? state.whiteTimeMs : state.blackTimeMs}
        running={clockSide === c}
        style={styles.clock}
      />
    </View>
  );
  const pocket = (c: Color) =>
    pockets && (
      <MobilePocket
        color={c}
        counts={c === "w" ? pockets.white : pockets.black}
        selected={c === role ? dropRole : null}
        onSelect={c === role && myTurn ? setDropRole : undefined}
      />
    );

  const status = !online
    ? "Connection lost. Reconnecting..."
    : notice
      ? notice
      : sync.paused
        ? "The server restarted. Clocks are paused until a player returns."
        : state.status === "ABORTED"
          ? "Game cancelled"
          : state.status === "COMPLETED"
            ? `${state.result} • ${state.resultReason ?? "Game over"}`
            : state.status === "WAITING"
              ? `Waiting for an opponent${inviteCode ? ` • Code ${inviteCode}` : ""}`
              : opponentAway
                ? "Opponent disconnected."
                : sync.firstMoveMsLeft && state.moves.length === 0
                  ? myTurn
                    ? "Your move"
                    : "Waiting for White"
                  : `${myTurn ? "Your move" : `${state.turn === "w" ? "White" : "Black"} to move`} • ${VARIANT_META[state.variant].label}`;

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      {playerBar(top)}
      {pocket(top)}
      <MobileBoard
        fen={state.fen}
        orientation={bottom === "b" ? "black" : "white"}
        movableColor={live && seated ? (role === "w" ? "white" : "black") : "none"}
        dests={dests}
        lastMove={lastRec ? [lastRec.from, lastRec.to] : null}
        allowPremove={live && seated}
        premove={premove}
        onPremove={updatePremove}
        dropSquares={dropSquares}
        onDropSquare={(to) => dropRole && sendMove({ from: "", to, drop: dropRole })}
        onMove={(from, to, promotion) => sendMove({ from, to, promotion })}
      />
      {pocket(bottom)}
      {playerBar(bottom)}

      {state.moves.length > 0 && (
        <ScrollView horizontal showsHorizontalScrollIndicator={false}>
          <Text style={styles.moveList}>
            {state.moves
              .slice(-24)
              .map((m) => `${m.color === "w" ? `${m.moveNumber}. ` : ""}${m.san}`)
              .join("  ")}
          </Text>
        </ScrollView>
      )}

      <View style={styles.statusCard}>
        <Text style={styles.statusText}>{status}</Text>
        {online && !notice && opponentAway ? (
          <Countdown sync={opponent} ms={opponent.graceMsLeft ?? 60_000} running format={graceText} style={styles.statusText} />
        ) : online && !notice && live && sync.firstMoveMsLeft && state.moves.length === 0 ? (
          <Countdown sync={sync} ms={sync.firstMoveMsLeft} running format={firstMoveText} style={styles.statusText} />
        ) : null}
      </View>

      {premove && (
        <TouchableOpacity style={styles.premoveBanner} onPress={() => updatePremove(null)}>
          <Text style={styles.premoveText}>
            Premove queued: {premove.from} → {premove.to} (tap to cancel)
          </Text>
        </TouchableOpacity>
      )}

      {live && theirDraw && (
        <View style={styles.actionsRow}>
          <ActionButton label="Accept Draw" onPress={() => emit("game:draw_accept")} highlight />
          <ActionButton label="Decline" onPress={() => emit("game:draw_decline")} />
        </View>
      )}
      {live && theirTakeback && (
        <View style={styles.actionsRow}>
          <ActionButton label="Allow Takeback" onPress={() => emit("game:takeback_accept")} highlight />
          <ActionButton label="Decline" onPress={() => emit("game:takeback_decline")} />
        </View>
      )}

      {live && seated && (
        <View style={styles.actionsRow}>
          {canAbort ? (
            <ActionButton label="Abort" onPress={() => emit("game:abort")} />
          ) : (
            <>
              {!theirDraw && (
                <ActionButton
                  label={drawFrom === role ? "Draw Offered" : "Offer Draw"}
                  onPress={() => emit("game:draw_offer")}
                  disabled={drawFrom === role}
                />
              )}
              {state.allowTakeback && !theirTakeback && (
                <ActionButton
                  label={takebackFrom === role ? "Requested" : "Takeback"}
                  onPress={() => emit("game:takeback_request")}
                  disabled={takebackFrom === role}
                />
              )}
              <TouchableOpacity
                style={styles.resignBtn}
                onPress={() => {
                  if (confirmResign) emit("game:resign");
                  setConfirmResign(!confirmResign);
                }}
              >
                <Text style={styles.actionText}>{confirmResign ? "Tap again" : "Resign"}</Text>
              </TouchableOpacity>
            </>
          )}
        </View>
      )}

      {state.status === "WAITING" && (
        <View style={styles.actionsRow}>
          <ActionButton
            label="Share Invite Link"
            highlight
            onPress={() =>
              void Share.share({ message: `Join my Chess7 game! ${buildGameInviteUrl(state.id)}` }).catch(() => undefined)
            }
          />
          {seated && <ActionButton label="Cancel" onPress={() => emit("game:abort")} />}
        </View>
      )}

      {state.status === "COMPLETED" && seated && !sync.tournamentId && (
        <View style={styles.actionsRow}>
          <ActionButton
            label={theirRematch ? "Accept Rematch" : rematchFrom === role ? "Rematch Offered" : "Rematch"}
            onPress={() => emit("game:rematch")}
            disabled={rematchFrom === role}
            highlight
          />
        </View>
      )}

      <View style={styles.actionsRow}>
        <ActionButton label="Share" onPress={() => setShowShareModal(true)} />
        {isOver && state.variant === "standard" && (
          <ActionButton
            label="Analyze"
            onPress={() => router.push({ pathname: "/import", params: { pgn: state.pgn } })}
          />
        )}
      </View>

      {state.status !== "WAITING" && (
        <GameChat gameId={state.id} sender={me.playerName} initial={chat} />
      )}

      <MobileFormatRulesAndGuide
        formatId={state.variant}
        triggerEvent={state.inCheck ? "check" : state.moves.length > 0 ? "move_played" : "turn_start"}
        liveCoachTip={getVariantLiveCoachTip({
          formatId: state.variant,
          moveCount: state.moves.length,
          lastSan: lastRec?.san,
          inCheck: state.inCheck,
        })}
      />

      <MobileShareModal
        visible={showShareModal}
        onClose={() => setShowShareModal(false)}
        shareUrl={buildGameInviteUrl(state.id)}
        fen={state.fen}
        whiteName={state.whiteName}
        blackName={state.blackName}
        result={state.result}
        variant={state.variant}
        moves={state.moves}
        currentPly={state.moves.length}
      />
    </ScrollView>
  );
}

function ActionButton({
  label,
  onPress,
  disabled = false,
  highlight = false,
}: {
  label: string;
  onPress: () => void;
  disabled?: boolean;
  highlight?: boolean;
}) {
  return (
    <TouchableOpacity
      style={[styles.actionBtn, highlight && styles.highlightBtn, disabled && { opacity: 0.5 }]}
      onPress={onPress}
      disabled={disabled}
    >
      <Text style={[styles.actionText, highlight && styles.highlightText]}>{label}</Text>
    </TouchableOpacity>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 10 },
  center: { flex: 1, backgroundColor: "#090d16", justifyContent: "center", alignItems: "center", padding: 20 },
  sub: { color: "#94a3b8", fontSize: 13 },
  playerBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    backgroundColor: "#111722",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 10,
    paddingHorizontal: 14,
    paddingVertical: 10,
  },
  playerName: { flexShrink: 1, color: "#f8fafc", fontSize: 14, fontWeight: "700" },
  clock: { color: "#fbbf24", fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"] },
  statusCard: {
    backgroundColor: "#111722",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  statusText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
  moveList: { color: "#cbd5e1", fontSize: 13, paddingVertical: 2 },
  actionsRow: { flexDirection: "row", gap: 10 },
  highlightBtn: { backgroundColor: "#fbbf24" },
  highlightText: { color: "#090d16", fontWeight: "800" },
  actionBtn: { flex: 1, backgroundColor: "#1e293b", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  resignBtn: { flex: 1, backgroundColor: "#9f1239", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  actionText: { color: "#f8fafc", fontWeight: "700", fontSize: 13 },
  premoveBanner: {
    backgroundColor: "rgba(99, 102, 241, 0.2)",
    borderColor: "rgba(129, 140, 248, 0.45)",
    borderWidth: 1,
    borderRadius: 10,
    padding: 10,
    alignItems: "center",
  },
  premoveText: { color: "#c7d2fe", fontSize: 12, fontWeight: "700" },
});
