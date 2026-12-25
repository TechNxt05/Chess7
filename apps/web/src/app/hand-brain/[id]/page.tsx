"use client";

import React, { use, useMemo, useState } from "react";
import Link from "next/link";
import {
  canSetRoleSwitch,
  getFilteredLegalDestsForPieceType,
  HAND_BRAIN_PIECE_LABELS,
  movesUntilRoleSwitch,
  type HandBrainPieceType,
  type HandBrainRoleSwitch,
  type HandBrainSeatKey,
} from "@chess7/chess-engine";
import { QRCodeSVG } from "qrcode.react";
import { Bot, Brain, Copy, Flag, Hand, Play, QrCode, RefreshCw, Send, Shuffle, X } from "lucide-react";
import { Chess7Board } from "@/components/Chess7Board";
import { CoachSlot, FormatRulesAndGuide } from "@/components/FormatRulesAndGuide";
import { MoveCountInput } from "@/components/MoveCountInput";
import { useChess7Theme } from "@/components/ThemeContext";
import { playChessSound } from "@/lib/sound";
import { formatClock, useCountdown } from "@/lib/useClock";
import { useTeamRoom } from "@/lib/useTeamPlay";

interface SeatPlayer {
  playerId: string;
  name: string;
  rating: number;
  isBot: boolean;
}

interface HandBrainRoomState {
  id: string;
  inviteCode: string;
  status: "WAITING" | "LIVE" | "COMPLETED";
  fen: string;
  pgn: string;
  turn: "w" | "b";
  phase: "BRAIN" | "HAND";
  selectedPieceType: HandBrainPieceType | null;
  availablePieceTypes: HandBrainPieceType[];
  highlightedSquares: string[];
  baseSeconds: number;
  incrementSeconds: number;
  lowTimeAutoHand: boolean;
  roleSwitch?: HandBrainRoleSwitch | null;
  whiteTimeMs: number;
  blackTimeMs: number;
  seats: Record<HandBrainSeatKey, SeatPlayer | null>;
  moves: Array<{
    ply: number;
    color: "w" | "b";
    brainPiece: HandBrainPieceType | "auto";
    san: string;
    from: string;
    to: string;
    switchedRoles?: boolean;
  }>;
  result: "1-0" | "0-1" | "1/2-1/2" | "*";
  resultReason: string | null;
  chat: Array<{ id: string; sender: string; text: string }>;
}

const PIECE_BUTTONS: Array<{ type: HandBrainPieceType; icon: string; label: string }> = [
  { type: "p", icon: "♙", label: "Pawn" },
  { type: "n", icon: "♘", label: "Knight" },
  { type: "b", icon: "♗", label: "Bishop" },
  { type: "r", icon: "♖", label: "Rook" },
  { type: "q", icon: "♕", label: "Queen" },
  { type: "k", icon: "♔", label: "King" },
];

export default function HandBrainRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { soundPack } = useChess7Theme();
  const [guestInput, setGuestInput] = useState("");
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [chatInput, setChatInput] = useState("");
  const [confirmResign, setConfirmResign] = useState(false);

  const {
    room,
    notFound,
    online,
    error: errorMsg,
    resetKey,
    playerId,
    needsName,
    saveName,
    emit,
  } = useTeamRoom<HandBrainRoomState>("hb", id, (prev, next) => {
    if (next.moves.length <= prev.moves.length) return;
    const san = next.moves[next.moves.length - 1]?.san ?? "";
    playChessSound(
      san.includes("#") ? "checkmate" : san.includes("+") ? "check" : san.includes("x") ? "capture" : "move",
      soundPack
    );
  });
  const live = room?.status === "LIVE" && online;
  const whiteMs = useCountdown(room, room?.whiteTimeMs ?? 0, live && room?.turn === "w");
  const blackMs = useCountdown(room, room?.blackTimeMs ?? 0, live && room?.turn === "b");

  const mySeat = useMemo<HandBrainSeatKey | null>(() => {
    if (!room || !playerId) return null;
    const keys: HandBrainSeatKey[] = ["wBrain", "wHand", "bBrain", "bHand"];
    return keys.find((k) => room.seats[k]?.playerId === playerId) ?? null;
  }, [room, playerId]);

  const myColor: "w" | "b" = mySeat === "bBrain" || mySeat === "bHand" ? "b" : "w";
  const isMyBrainTurn =
    room?.status === "LIVE" &&
    room.phase === "BRAIN" &&
    ((room.turn === "w" && mySeat === "wBrain") || (room.turn === "b" && mySeat === "bBrain"));

  const isMyHandTurn =
    room?.status === "LIVE" &&
    room.phase === "HAND" &&
    ((room.turn === "w" && mySeat === "wHand") || (room.turn === "b" && mySeat === "bHand"));

  const filteredDests = useMemo(() => {
    if (!room || !isMyHandTurn) return new Map<string, string[]>();
    if (room.selectedPieceType) {
      return getFilteredLegalDestsForPieceType(room.fen, room.selectedPieceType);
    }
    // Under-10s Auto-Hand mode: combine all available piece types
    const combined = new Map<string, string[]>();
    for (const pt of room.availablePieceTypes) {
      const m = getFilteredLegalDestsForPieceType(room.fen, pt);
      for (const [k, v] of m.entries()) combined.set(k, v);
    }
    return combined;
  }, [room, isMyHandTurn]);

  const pieceHighlightArrows = useMemo(() => {
    if (!room || room.phase !== "HAND" || !room.selectedPieceType) return [];
    return room.highlightedSquares.map((sq) => ({
      orig: sq,
      dest: sq,
      brush: "yellow",
    }));
  }, [room]);

  const inviteUrl =
    typeof window !== "undefined" ? `${window.location.origin}/hand-brain/${id}` : `/hand-brain/${id}`;

  if (notFound) {
    return (
      <div className="mx-auto flex min-h-[50vh] max-w-sm flex-col items-center justify-center gap-4 px-4 text-center">
        <h1 className="text-xl font-black text-white">Room not found</h1>
        <p className="text-sm text-slate-400">This room has closed, or the link is wrong.</p>
        <Link href="/hand-brain" className="rounded-xl bg-amber-400 px-5 py-2.5 text-sm font-black text-slate-950">
          Back to the lobby
        </Link>
      </div>
    );
  }

  if (!room) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading Hand &amp; Brain room...</div>;
  }

  const roleSwitch = room.roleSwitch ?? null;
  const switchNote = (color: "w" | "b") => {
    const left = movesUntilRoleSwitch(roleSwitch, color, room.moves);
    if (left === null || room.status !== "LIVE") return null;
    return left === 1 ? "Roles switch after the next move" : `Roles switch in ${left} moves`;
  };
  // Shown from the switch until this team has moved again.
  const justSwitched =
    room.status === "LIVE" && mySeat && room.moves.filter((m) => m.color === myColor).at(-1)?.switchedRoles;
  const myRole = mySeat?.endsWith("Brain") ? "Brain" : "Hand";

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5">
      {needsName && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-3 rounded-3xl border border-white/15 bg-slate-950 p-5">
            <h2 className="text-base font-black text-white">Join Friendly Hand &amp; Brain Room</h2>
            <p className="text-xs text-slate-400">Enter a display name for your teammates:</p>
            <input
              value={guestInput}
              onChange={(e) => setGuestInput(e.target.value)}
              placeholder="Your name..."
              className="w-full rounded-xl border border-white/15 bg-slate-900 px-3 py-2 text-sm text-white outline-none"
            />
            <button
              type="button"
              onClick={() => {
                saveName(guestInput);
              }}
              className="w-full rounded-xl bg-amber-400 py-2.5 text-xs font-black text-slate-950"
            >
              Continue as Guest
            </button>
          </div>
        </div>
      )}

      {/* Header */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3">
        <div>
          <div className="flex items-center gap-2">
            <span className="text-sm font-black text-white">Hand &amp; Brain 2v2</span>
            <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 font-mono text-xs font-black text-amber-300">
              Code: {room.inviteCode}
            </span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-300">
              {Math.round(room.baseSeconds / 60)}+{room.incrementSeconds}
            </span>
            {roleSwitch && (
              <span className="rounded-full bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200">
                Role Switch
              </span>
            )}
          </div>
          <div className="text-[11px] text-slate-400">
            {mySeat
              ? `Your Seat: ${mySeat.replace(/^w/, "White ").replace(/^b/, "Black ")}`
              : "Spectating — claim an open seat below"}
          </div>
        </div>

        <div className="flex items-center gap-2">
          <button
            type="button"
            onClick={() => {
              void navigator.clipboard.writeText(inviteUrl);
              setCopied(true);
              setTimeout(() => setCopied(false), 1800);
            }}
            className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-3 py-1.5 text-xs font-black text-slate-950"
          >
            <Copy className="h-3.5 w-3.5" /> {copied ? "Copied!" : "Invite Friends"}
          </button>
          <button
            type="button"
            onClick={() => setShowQr(true)}
            className="rounded-xl border border-white/15 bg-white/5 p-2 text-slate-200"
          >
            <QrCode className="h-4 w-4" />
          </button>
          <FormatRulesAndGuide
            formatId="handbrain"
            triggerEvent={
              room.moves.length > 0
                ? "move_played"
                : room.phase === "HAND"
                  ? "brain_picked"
                  : room.status === "LIVE"
                    ? "turn_start"
                    : null
            }
            liveCoachTip={
              room.status === "LIVE"
                ? isMyBrainTurn
                  ? "Your turn as Brain! Pick which piece type your Hand teammate must move."
                  : room.phase === "BRAIN" && room.turn === myColor
                    ? "Now your Brain teammate is choosing which piece type you must move..."
                    : isMyHandTurn && room.selectedPieceType
                      ? `Your Brain called ${HAND_BRAIN_PIECE_LABELS[room.selectedPieceType]}! Only your ${HAND_BRAIN_PIECE_LABELS[room.selectedPieceType]}s are highlighted — choose your move.`
                      : room.phase === "HAND" && room.turn === myColor
                        ? "Now it's your Hand teammate's turn to play the move you called!"
                        : null
                : null
            }
          />
        </div>
      </div>

      {!online && (
        <div className="rounded-xl bg-amber-500/20 px-4 py-2 text-xs font-bold text-amber-200">
          Connection lost. Reconnecting... your seat is kept.
        </div>
      )}
      {errorMsg && (
        <div className="rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200">
          {errorMsg}
        </div>
      )}

      {justSwitched && (
        <div role="status" className="rounded-xl bg-cyan-500/20 px-4 py-2 text-xs font-bold text-cyan-100">
          Roles switched! You are now the {myRole}.
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Board + Brain Piece Picker */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
            <span className="font-bold text-slate-300">
              Black: {room.seats.bBrain?.name ?? "Open Brain"} &amp; {room.seats.bHand?.name ?? "Open Hand"}
              {switchNote("b") && (
                <span className="block text-[11px] font-medium text-cyan-300">{switchNote("b")}</span>
              )}
            </span>
            <span className="font-mono text-base font-black text-amber-300">
              {formatClock(blackMs)}
            </span>
          </div>

          <Chess7Board
            fen={room.fen}
            orientation={myColor === "b" ? "black" : "white"}
            turnColor={room.turn === "w" ? "white" : "black"}
            movableColor={isMyHandTurn ? (room.turn === "w" ? "white" : "black") : "none"}
            dests={filteredDests}
            arrows={pieceHighlightArrows}
            lastMove={
              room.moves.length > 0
                ? [room.moves[room.moves.length - 1].from, room.moves[room.moves.length - 1].to]
                : undefined
            }
            resetKey={resetKey}
              awaitsConfirmation
            onMove={(from, to, promotion) => emit("hand_move", { from, to, promotion })}
          />

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
            <span className="font-bold text-slate-300">
              White: {room.seats.wBrain?.name ?? "Open Brain"} &amp; {room.seats.wHand?.name ?? "Open Hand"}
              {switchNote("w") && (
                <span className="block text-[11px] font-medium text-cyan-300">{switchNote("w")}</span>
              )}
            </span>
            <span className="font-mono text-base font-black text-amber-300">
              {formatClock(whiteMs)}
            </span>
          </div>

          {/* Brain Piece Picker / Status */}
          {room.status === "LIVE" && (
            <div className="rounded-2xl border border-amber-400/30 bg-amber-400/10 p-3">
              <div className="mb-2 flex items-center justify-between text-xs font-bold">
                <span className="text-amber-200">
                  {room.phase === "BRAIN"
                    ? `${room.turn === "w" ? "White" : "Black"} Brain is picking a piece...`
                    : `${room.turn === "w" ? "White" : "Black"} Hand must move: ${
                        room.selectedPieceType
                          ? HAND_BRAIN_PIECE_LABELS[room.selectedPieceType]
                          : "Any (Under 10s!)"
                      }`}
                </span>
                {isMyBrainTurn && <span className="text-emerald-300">YOUR PICK!</span>}
                {isMyHandTurn && <span className="text-cyan-300">YOUR MOVE!</span>}
              </div>

              <div className="grid grid-cols-3 gap-2 sm:grid-cols-6">
                {PIECE_BUTTONS.map((btn) => {
                  const available = room.availablePieceTypes.includes(btn.type);
                  const selected = room.selectedPieceType === btn.type;
                  const canClick = isMyBrainTurn && available;
                  return (
                    <button
                      key={btn.type}
                      type="button"
                      disabled={!canClick}
                      onClick={() =>
                        emit("brain_select", { pieceType: btn.type })
                      }
                      className={`flex flex-col items-center rounded-xl border py-2 text-xs font-bold transition ${
                        selected
                          ? "border-amber-400 bg-amber-400 text-slate-950"
                          : canClick
                            ? "border-emerald-400/50 bg-slate-900 text-white hover:bg-emerald-500/20"
                            : "border-white/10 bg-slate-900/40 text-slate-500 opacity-50"
                      }`}
                    >
                      <span className="text-xl leading-none">{btn.icon}</span>
                      <span className="mt-1 text-[10px]">{btn.label}</span>
                    </button>
                  );
                })}
              </div>
            </div>
          )}
          <CoachSlot />
        </div>

        {/* Right Panel: 4-Seat Lobby + Moves + Chat */}
        <div className="space-y-4 lg:col-span-5">
          {/* 4-Seat Table */}
          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                4-Player Team Seats
              </h2>
              {room.status === "WAITING" && mySeat && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => emit("fill_bots")}
                    className="whitespace-nowrap inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/20"
                  >
                    <Bot className="h-3 w-3" /> Fill Bots
                  </button>
                  <button
                    type="button"
                    onClick={() => emit("start")}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-3 py-1 text-[10px] font-black text-slate-950 hover:bg-emerald-300"
                  >
                    <Play className="h-3 w-3" /> Start
                  </button>
                </div>
              )}
            </div>

            <div className="grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  { key: "wBrain", label: "White Brain", icon: Brain },
                  { key: "wHand", label: "White Hand", icon: Hand },
                  { key: "bBrain", label: "Black Brain", icon: Brain },
                  { key: "bHand", label: "Black Hand", icon: Hand },
                ] as const
              ).map((s) => {
                const occupant = room.seats[s.key];
                const isMine = occupant?.playerId === playerId;
                const Icon = s.icon;
                return (
                  <div
                    key={s.key}
                    className={`rounded-xl border p-2.5 ${
                      isMine
                        ? "border-amber-400/60 bg-amber-400/10"
                        : "border-white/10 bg-slate-900/60"
                    }`}
                  >
                    <div className="flex items-center gap-1 text-[10px] font-bold text-slate-400">
                      <Icon className="h-3 w-3" /> {s.label}
                    </div>
                    <div className="mt-1 truncate font-bold text-white">
                      {occupant ? `${occupant.name} (${occupant.rating})` : "Open Seat"}
                    </div>
                    {room.status === "WAITING" && !isMine && (!occupant || occupant.isBot) && (
                      <button
                        type="button"
                        onClick={() =>
                          emit("claim_seat", { seat: s.key })
                        }
                        className="mt-1.5 rounded bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200 hover:bg-cyan-400/30"
                      >
                        Claim Seat
                      </button>
                    )}
                  </div>
                );
              })}
            </div>

            {roleSwitch && room.status !== "LIVE" && (
              <div className="space-y-2 rounded-xl border border-cyan-400/25 bg-cyan-400/5 p-3 text-xs text-slate-300">
                <div className="font-bold text-cyan-200">
                  Brain and Hand trade places every so many moves of their own team
                </div>
                {(roleSwitch.mode === "same" ? (["w"] as const) : (["w", "b"] as const)).map((color) => {
                  const team = roleSwitch.mode === "same" ? "Both teams" : color === "w" ? "White" : "Black";
                  return (
                    <div key={color} className="flex items-center justify-between gap-2">
                      <span className="font-bold">{team}</span>
                      <span className="flex items-center gap-2">
                        {canSetRoleSwitch(roleSwitch, room.seats, mySeat, color) ? (
                          <MoveCountInput
                            label={`${team}: moves before roles switch`}
                            value={roleSwitch[color]}
                            onChange={(every) => emit("set_role_switch", { team: color, every })}
                          />
                        ) : (
                          <strong className="text-white">{roleSwitch[color]}</strong>
                        )}{" "}
                        {roleSwitch[color] === 1 ? "move" : "moves"}
                      </span>
                    </div>
                  );
                })}
              </div>
            )}

            {room.status === "WAITING" && mySeat && (
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => emit("swap_roles", { team: "w" })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/5 py-1.5 text-[10px] font-bold text-slate-300 hover:bg-white/10"
                >
                  <Shuffle className="h-3 w-3" /> Swap White
                </button>
                <button
                  type="button"
                  onClick={() => emit("swap_roles", { team: "b" })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/5 py-1.5 text-[10px] font-bold text-slate-300 hover:bg-white/10"
                >
                  <Shuffle className="h-3 w-3" /> Swap Black
                </button>
              </div>
            )}
          </div>

          {room.status === "LIVE" && mySeat && (
            <button
              type="button"
              onClick={() => {
                if (confirmResign) emit("resign");
                setConfirmResign(!confirmResign);
              }}
              onBlur={() => setConfirmResign(false)}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 py-2 text-xs font-bold text-rose-200"
            >
              <Flag className="h-3.5 w-3.5" /> {confirmResign ? "Tap again to resign for your team" : "Resign Match"}
            </button>
          )}

          {room.status === "COMPLETED" && (
            <div className="space-y-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-4 text-center">
              <div className="text-2xl font-black text-amber-300">{room.result}</div>
              <div className="text-xs font-bold text-emerald-200">{room.resultReason}</div>
              <div className={mySeat ? "flex gap-2 pt-1" : "hidden"}>
                <button
                  type="button"
                  onClick={() => emit("rematch", { swapRoles: false })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-400 py-2 text-xs font-black text-slate-950"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Rematch
                </button>
                <button
                  type="button"
                  onClick={() => emit("rematch", { swapRoles: true })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-cyan-400 py-2 text-xs font-black text-slate-950"
                >
                  <Shuffle className="h-3.5 w-3.5" /> Swap Roles
                </button>
              </div>
            </div>
          )}

          {/* Move List */}
          <div className="rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <div className="mb-2 text-[11px] font-extrabold uppercase text-slate-400">
              Moves ({room.moves.length})
            </div>
            <div className="flex max-h-36 flex-wrap gap-1.5 overflow-y-auto text-xs">
              {room.moves.map((m) => (
                <span
                  key={m.ply}
                  className="rounded-lg bg-white/5 px-2 py-1 font-mono text-[11px] text-slate-200"
                >
                  {m.color === "w" ? `${Math.ceil(m.ply / 2)}. ` : ""}
                  <span className="text-amber-300">[{m.brainPiece.toUpperCase()}]</span> {m.san}
                  {m.switchedRoles && (
                    <span className="text-cyan-300" title="Roles switched after this move">
                      {" "}
                      ⇄
                    </span>
                  )}
                </span>
              ))}
            </div>
          </div>

          {/* Room Chat */}
          <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
            <div className="max-h-28 space-y-1 overflow-y-auto text-xs">
              {room.chat.map((c) => (
                <div key={c.id} className="text-slate-300">
                  <strong className="text-amber-300">{c.sender}:</strong> {c.text}
                </div>
              ))}
            </div>
            <form
              onSubmit={(e) => {
                e.preventDefault();
                if (!chatInput.trim()) return;
                emit("chat", { text: chatInput });
                setChatInput("");
              }}
              className="flex gap-2"
            >
              <input
                value={chatInput}
                onChange={(e) => setChatInput(e.target.value)}
                placeholder="Team / room chat..."
                className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white outline-none"
              />
              <button type="submit" className="rounded-xl bg-amber-400 px-3 py-1.5 text-slate-950">
                <Send className="h-3.5 w-3.5" />
              </button>
            </form>
          </div>
        </div>
      </div>

      {showQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-3xl border border-white/15 bg-slate-950 p-5 text-center">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-black text-white">Scan to Join 2v2 Room</span>
              <button onClick={() => setShowQr(false)} className="text-slate-400">
                <X className="h-4 w-4" />
              </button>
            </div>
            <div className="mx-auto inline-block rounded-2xl bg-white p-3">
              <QRCodeSVG value={inviteUrl} size={180} />
            </div>
            <div className="mt-2 font-mono text-sm font-black text-amber-300">
              Code: {room.inviteCode}
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
