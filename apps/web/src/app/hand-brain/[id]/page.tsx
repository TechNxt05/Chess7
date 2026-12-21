"use client";

import React, { use, useEffect, useMemo, useState } from "react";
import {
  getFilteredLegalDestsForPieceType,
  HAND_BRAIN_PIECE_LABELS,
  type HandBrainPieceType,
  type HandBrainSeatKey,
} from "@chess7/chess-engine";
import { QRCodeSVG } from "qrcode.react";
import { Bot, Brain, Copy, Flag, Hand, Play, QrCode, RefreshCw, Send, Shuffle, X } from "lucide-react";
import { useAuth } from "@/components/AuthContext";
import { Chess7Board } from "@/components/Chess7Board";
import { FormatRulesAndGuide } from "@/components/FormatRulesAndGuide";
import { useChess7Theme } from "@/components/ThemeContext";
import { apiFetch } from "@/lib/api";
import { getChess7Socket } from "@/lib/socket";
import { playChessSound } from "@/lib/sound";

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

function fmtClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function HandBrainRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, ratings } = useAuth();
  const { soundPack } = useChess7Theme();

  const [room, setRoom] = useState<HandBrainRoomState | null>(null);
  const [playerId, setPlayerId] = useState<string>("");
  const [playerName, setPlayerName] = useState<string>("Player 7");
  const [showGuestPrompt, setShowGuestPrompt] = useState(false);
  const [guestInput, setGuestInput] = useState("");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [chatInput, setChatInput] = useState("");

  const playerRating =
    ratings.find((r) => r.category === "BLITZ")?.rating ?? ratings[0]?.rating ?? 1200;

  useEffect(() => {
    if (user) {
      setPlayerId(user.id);
      setPlayerName(user.username);
      setShowGuestPrompt(false);
      return;
    }
    try {
      let gid = localStorage.getItem("chess7_guest_id");
      if (!gid) {
        gid = `guest_${Math.random().toString(36).slice(2, 10)}`;
        localStorage.setItem("chess7_guest_id", gid);
      }
      setPlayerId(gid);
      const savedName = localStorage.getItem("chess7_guest_name");
      if (savedName) {
        setPlayerName(savedName);
      } else {
        setShowGuestPrompt(true);
      }
    } catch {
      setPlayerId(`guest_${Math.random().toString(36).slice(2, 10)}`);
    }
  }, [user]);

  useEffect(() => {
    void apiFetch<{ room: HandBrainRoomState }>(`/api/hand-brain/rooms/${id}`)
      .then((res) => setRoom(res.room))
      .catch(() => {});

    const socket = getChess7Socket();
    socket.emit("hb:join_room", { roomId: id });

    const onState = (next: HandBrainRoomState) => {
      setRoom((prev) => {
        if (prev && next.moves.length > prev.moves.length) {
          const last = next.moves[next.moves.length - 1];
          playChessSound(last?.san.includes("#") ? "checkmate" : last?.san.includes("+") ? "check" : "move", soundPack);
        }
        return next;
      });
    };
    const onError = (payload: { error: string }) => {
      setErrorMsg(payload.error);
      setTimeout(() => setErrorMsg(null), 3000);
    };
    const onChat = (msg: { id: string; sender: string; text: string }) => {
      setRoom((prev) => (prev ? { ...prev, chat: [...prev.chat, msg] } : prev));
    };

    socket.on("hb:state", onState);
    socket.on("hb:error", onError);
    socket.on("hb:chat_message", onChat);
    return () => {
      socket.off("hb:state", onState);
      socket.off("hb:error", onError);
      socket.off("hb:chat_message", onChat);
    };
  }, [id, soundPack]);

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

  const socket = getChess7Socket();

  if (!room) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading Hand &amp; Brain room...</div>;
  }

  return (
    <div className="mx-auto max-w-6xl space-y-5 px-4 py-5">
      {showGuestPrompt && (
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
                const name = guestInput.trim() || "Player 7";
                setPlayerName(name);
                try {
                  localStorage.setItem("chess7_guest_name", name);
                } catch {
                  // ignore
                }
                setShowGuestPrompt(false);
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
          </div>
          <div className="text-[11px] text-slate-400">
            {mySeat
              ? `Your Seat: ${mySeat.replace("w", "White ").replace("b", "Black ")}`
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

      {errorMsg && (
        <div className="rounded-xl bg-rose-500/20 px-4 py-2 text-xs font-bold text-rose-200">
          {errorMsg}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-12">
        {/* Board + Brain Piece Picker */}
        <div className="space-y-3 lg:col-span-7">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
            <span className="font-bold text-slate-300">
              Black: {room.seats.bBrain?.name ?? "Open Brain"} &amp; {room.seats.bHand?.name ?? "Open Hand"}
            </span>
            <span className="font-mono text-base font-black text-amber-300">
              {fmtClock(room.blackTimeMs)}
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
            onMove={(from, to) => {
              socket.emit("hb:hand_move", { roomId: room.id, playerId, from, to });
            }}
          />

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
            <span className="font-bold text-slate-300">
              White: {room.seats.wBrain?.name ?? "Open Brain"} &amp; {room.seats.wHand?.name ?? "Open Hand"}
            </span>
            <span className="font-mono text-base font-black text-amber-300">
              {fmtClock(room.whiteTimeMs)}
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
                        socket.emit("hb:brain_select", {
                          roomId: room.id,
                          playerId,
                          pieceType: btn.type,
                        })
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
        </div>

        {/* Right Panel: 4-Seat Lobby + Moves + Chat */}
        <div className="space-y-4 lg:col-span-5">
          {/* 4-Seat Table */}
          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <h2 className="text-xs font-extrabold uppercase tracking-wider text-amber-300">
                4-Player Team Seats
              </h2>
              {room.status === "WAITING" && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => socket.emit("hb:fill_bots", { roomId: room.id })}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-200 hover:bg-white/20"
                  >
                    <Bot className="h-3 w-3" /> Fill Bots
                  </button>
                  <button
                    type="button"
                    onClick={() => socket.emit("hb:start", { roomId: room.id })}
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
                          socket.emit("hb:claim_seat", {
                            roomId: room.id,
                            seat: s.key,
                            playerId,
                            name: playerName,
                            rating: playerRating,
                          })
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

            {room.status === "WAITING" && (
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => socket.emit("hb:swap_roles", { roomId: room.id, team: "w" })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-lg bg-white/5 py-1.5 text-[10px] font-bold text-slate-300 hover:bg-white/10"
                >
                  <Shuffle className="h-3 w-3" /> Swap White
                </button>
                <button
                  type="button"
                  onClick={() => socket.emit("hb:swap_roles", { roomId: room.id, team: "b" })}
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
              onClick={() => socket.emit("hb:resign", { roomId: room.id, playerId })}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 py-2 text-xs font-bold text-rose-200"
            >
              <Flag className="h-3.5 w-3.5" /> Resign Match
            </button>
          )}

          {room.status === "COMPLETED" && (
            <div className="space-y-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-4 text-center">
              <div className="text-2xl font-black text-amber-300">{room.result}</div>
              <div className="text-xs font-bold text-emerald-200">{room.resultReason}</div>
              <div className="flex gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => socket.emit("hb:rematch", { roomId: room.id, swapRoles: false })}
                  className="inline-flex flex-1 items-center justify-center gap-1 rounded-xl bg-amber-400 py-2 text-xs font-black text-slate-950"
                >
                  <RefreshCw className="h-3.5 w-3.5" /> Rematch
                </button>
                <button
                  type="button"
                  onClick={() => socket.emit("hb:rematch", { roomId: room.id, swapRoles: true })}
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
                socket.emit("hb:chat", { roomId: room.id, sender: playerName, text: chatInput });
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
