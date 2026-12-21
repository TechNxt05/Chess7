"use client";

import React, { use, useEffect, useMemo, useState } from "react";
import {
  getBughouseLegalMoves,
  type BughouseBoardId,
  type BughouseBoardState,
  type BughouseDropRole,
  type BughouseSeatKey,
} from "@chess7/chess-engine";
import { QRCodeSVG } from "qrcode.react";
import { Bot, Copy, Flag, MessageSquare, Play, QrCode, RefreshCw, Send, X } from "lucide-react";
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

interface BughouseRoomState {
  id: string;
  inviteCode: string;
  status: "WAITING" | "LIVE" | "COMPLETED";
  baseSeconds: number;
  incrementSeconds: number;
  boardA: BughouseBoardState;
  boardB: BughouseBoardState;
  clocks: {
    aWhiteMs: number;
    aBlackMs: number;
    bWhiteMs: number;
    bBlackMs: number;
  };
  seats: Record<BughouseSeatKey, SeatPlayer | null>;
  movesA: Array<{ ply: number; color: "w" | "b"; san: string }>;
  movesB: Array<{ ply: number; color: "w" | "b"; san: string }>;
  winnerTeam: "A" | "B" | "DRAW" | null;
  decidedOnBoard: BughouseBoardId | null;
  resultReason: string | null;
  publicChat: Array<{ id: string; sender: string; text: string }>;
}

const POCKET_ITEMS: Array<{ role: BughouseDropRole; whiteIcon: string; blackIcon: string; label: string }> = [
  { role: "pawn", whiteIcon: "♙", blackIcon: "♟", label: "Pawn" },
  { role: "knight", whiteIcon: "♘", blackIcon: "♞", label: "Knight" },
  { role: "bishop", whiteIcon: "♗", blackIcon: "♝", label: "Bishop" },
  { role: "rook", whiteIcon: "♖", blackIcon: "♜", label: "Rook" },
  { role: "queen", whiteIcon: "♕", blackIcon: "♛", label: "Queen" },
];

const FILES = ["a", "b", "c", "d", "e", "f", "g", "h"];
const RANKS = ["8", "7", "6", "5", "4", "3", "2", "1"];

function fmtClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(safe / 60)}:${(safe % 60).toString().padStart(2, "0")}`;
}

export default function BughouseRoomPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = use(params);
  const { user, ratings } = useAuth();
  const { soundPack } = useChess7Theme();

  const [room, setRoom] = useState<BughouseRoomState | null>(null);
  const [playerId, setPlayerId] = useState("");
  const [playerName, setPlayerName] = useState("Player 7");
  const [showGuestPrompt, setShowGuestPrompt] = useState(false);
  const [guestInput, setGuestInput] = useState("");
  const [selectedDropRole, setSelectedDropRole] = useState<BughouseDropRole | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [copied, setCopied] = useState(false);
  const [showQr, setShowQr] = useState(false);
  const [teamChat, setTeamChat] = useState<Array<{ id: string; sender: string; text: string }>>([]);
  const [teamInput, setTeamInput] = useState("");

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
      const saved = localStorage.getItem("chess7_guest_name");
      if (saved) setPlayerName(saved);
      else setShowGuestPrompt(true);
    } catch {
      setPlayerId(`guest_${Math.random().toString(36).slice(2, 10)}`);
    }
  }, [user]);

  useEffect(() => {
    void apiFetch<{ room: BughouseRoomState }>(`/api/bughouse/rooms/${id}`)
      .then((res) => setRoom(res.room))
      .catch(() => {});

    const socket = getChess7Socket();
    socket.emit("bh:join_room", { roomId: id, playerId });

    const onState = (next: BughouseRoomState) => {
      setRoom((prev) => {
        if (prev && (next.movesA.length > prev.movesA.length || next.movesB.length > prev.movesB.length)) {
          playChessSound("move", soundPack);
        }
        return next;
      });
      setSelectedDropRole(null);
    };
    const onTeamMsg = (msg: { id: string; sender: string; text: string }) => {
      setTeamChat((prev) => [...prev, msg]);
    };
    const onErr = (p: { error: string }) => {
      setErrorMsg(p.error);
      setTimeout(() => setErrorMsg(null), 2500);
    };

    socket.on("bh:state", onState);
    socket.on("bh:team_message", onTeamMsg);
    socket.on("bh:error", onErr);
    return () => {
      socket.off("bh:state", onState);
      socket.off("bh:team_message", onTeamMsg);
      socket.off("bh:error", onErr);
    };
  }, [id, playerId, soundPack]);

  const mySeat = useMemo<BughouseSeatKey | null>(() => {
    if (!room || !playerId) return null;
    const keys: BughouseSeatKey[] = ["aWhite", "aBlack", "bBlack", "bWhite"];
    return keys.find((k) => room.seats[k]?.playerId === playerId) ?? null;
  }, [room, playerId]);

  const myBoardId: BughouseBoardId = mySeat === "bBlack" || mySeat === "bWhite" ? "B" : "A";
  const myColor: "w" | "b" = mySeat === "aBlack" || mySeat === "bBlack" ? "b" : "w";
  const myTeam: "A" | "B" = mySeat === "aWhite" || mySeat === "bBlack" ? "A" : "B";

  const primaryBoard = room ? (myBoardId === "A" ? room.boardA : room.boardB) : null;
  const partnerBoard = room ? (myBoardId === "A" ? room.boardB : room.boardA) : null;
  const partnerBoardId: BughouseBoardId = myBoardId === "A" ? "B" : "A";

  const isMyTurn = Boolean(room && room.status === "LIVE" && mySeat && primaryBoard?.turn === myColor);

  const primaryLegal = useMemo(() => {
    if (!primaryBoard || !isMyTurn) {
      return { dests: new Map<string, string[]>(), dropDests: { pawn: [], knight: [], bishop: [], rook: [], queen: [] } };
    }
    return getBughouseLegalMoves(primaryBoard.fen);
  }, [primaryBoard, isMyTurn]);

  const socket = getChess7Socket();
  const inviteUrl =
    typeof window !== "undefined" ? `${window.location.origin}/bughouse/${id}` : `/bughouse/${id}`;

  if (!room || !primaryBoard || !partnerBoard) {
    return <div className="p-8 text-center text-sm text-slate-400">Loading Bughouse room...</div>;
  }

  const myPocket = myColor === "w" ? primaryBoard.pockets.white : primaryBoard.pockets.black;
  const oppPocket = myColor === "w" ? primaryBoard.pockets.black : primaryBoard.pockets.white;
  const dropSquaresSet = new Set(
    selectedDropRole ? primaryLegal.dropDests[selectedDropRole] ?? [] : []
  );

  const displayRanks = myColor === "b" ? [...RANKS].reverse() : RANKS;
  const displayFiles = myColor === "b" ? [...FILES].reverse() : FILES;

  return (
    <div className="mx-auto max-w-7xl space-y-5 px-4 py-5">
      {showGuestPrompt && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-sm space-y-3 rounded-3xl border border-white/15 bg-slate-950 p-5">
            <h2 className="text-base font-black text-white">Join Friendly Bughouse Room</h2>
            <input
              value={guestInput}
              onChange={(e) => setGuestInput(e.target.value)}
              placeholder="Your display name..."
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
            <span className="text-sm font-black text-white">Bughouse 2v2</span>
            <span className="rounded-full bg-amber-400/20 px-2.5 py-0.5 font-mono text-xs font-black text-amber-300">
              Code: {room.inviteCode}
            </span>
            <span className="rounded-full bg-white/10 px-2 py-0.5 text-[10px] font-bold text-slate-300">
              {Math.round(room.baseSeconds / 60)}+{room.incrementSeconds}
            </span>
          </div>
          <div className="text-[11px] text-slate-400">
            {mySeat
              ? `Team ${myTeam} • Board ${myBoardId} (${myColor === "w" ? "White" : "Black"})`
              : "Spectating — claim a seat below"}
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
            formatId="bughouse"
            triggerEvent={
              room.movesA.length + room.movesB.length > 0
                ? "move_played"
                : Object.values(myPocket).some((c) => c > 0)
                  ? "capture"
                  : null
            }
            liveCoachTip={
              room.status === "LIVE"
                ? Object.values(myPocket).some((c) => c > 0)
                  ? `You have pieces in your Reserve Pocket (from your teammate's captures on Board ${partnerBoardId})! Tap one, then tap any empty square to drop it.`
                  : "Bughouse live! Any capture you make will transfer to your teammate's Reserve Pocket on the other board."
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
        {/* Primary Board + Reserve Pocket */}
        <div className="space-y-2.5 lg:col-span-6">
          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
            <span className="font-bold text-slate-300">
              Board {myBoardId} Opponent (
              {myBoardId === "A"
                ? myColor === "w"
                  ? room.seats.aBlack?.name ?? "Open"
                  : room.seats.aWhite?.name ?? "Open"
                : myColor === "w"
                  ? room.seats.bBlack?.name ?? "Open"
                  : room.seats.bWhite?.name ?? "Open"}
              )
            </span>
            <span className="font-mono text-base font-black text-amber-300">
              {fmtClock(
                myBoardId === "A"
                  ? myColor === "w"
                    ? room.clocks.aBlackMs
                    : room.clocks.aWhiteMs
                  : myColor === "w"
                    ? room.clocks.bBlackMs
                    : room.clocks.bWhiteMs
              )}
            </span>
          </div>

          {/* Opponent Pocket */}
          <div className="flex items-center gap-2 rounded-xl bg-slate-950/60 px-3 py-1.5 text-xs">
            <span className="text-[10px] font-bold uppercase text-slate-400">Opp Reserve:</span>
            {POCKET_ITEMS.map((p) => (
              <span key={p.role} className="rounded bg-white/5 px-2 py-0.5 text-slate-300">
                {myColor === "w" ? p.blackIcon : p.whiteIcon} ×{oppPocket[p.role]}
              </span>
            ))}
          </div>

          {/* Board + Tap-to-Drop Overlay */}
          <div className="relative">
            <Chess7Board
              fen={primaryBoard.fen}
              orientation={myColor === "b" ? "black" : "white"}
              turnColor={primaryBoard.turn === "w" ? "white" : "black"}
              movableColor={isMyTurn ? (myColor === "w" ? "white" : "black") : "none"}
              dests={primaryLegal.dests}
              lastMove={primaryBoard.lastMove}
              onMove={(from, to, promotion) =>
                socket.emit("bh:move", {
                  roomId: room.id,
                  playerId,
                  boardId: myBoardId,
                  move: { kind: "normal", from, to, promotion },
                })
              }
            />

            {selectedDropRole && isMyTurn && (
              <div className="absolute inset-0 z-20 grid grid-cols-8 grid-rows-8">
                {displayRanks.map((r) =>
                  displayFiles.map((f) => {
                    const sq = `${f}${r}`;
                    const canDrop = dropSquaresSet.has(sq);
                    return (
                      <button
                        key={sq}
                        type="button"
                        disabled={!canDrop}
                        onClick={() => {
                          socket.emit("bh:move", {
                            roomId: room.id,
                            playerId,
                            boardId: myBoardId,
                            move: { kind: "drop", role: selectedDropRole, to: sq },
                          });
                          setSelectedDropRole(null);
                        }}
                        className="flex items-center justify-center"
                      >
                        {canDrop && (
                          <span className="h-5 w-5 rounded-full border-2 border-emerald-200 bg-emerald-400/80 shadow" />
                        )}
                      </button>
                    );
                  })
                )}
              </div>
            )}
          </div>

          {/* My Interactive Pocket */}
          <div className="space-y-1.5 rounded-2xl border border-amber-400/30 bg-amber-400/10 p-2.5">
            <div className="flex items-center justify-between text-[11px] font-bold">
              <span className="text-amber-200">
                Your Reserve Pocket (tap piece, then tap empty square to drop)
              </span>
              {selectedDropRole && (
                <button
                  type="button"
                  onClick={() => setSelectedDropRole(null)}
                  className="rounded bg-rose-500/30 px-2 py-0.5 text-[10px] text-rose-200"
                >
                  Cancel Drop
                </button>
              )}
            </div>
            <div className="grid grid-cols-5 gap-1.5">
              {POCKET_ITEMS.map((p) => {
                const count = myPocket[p.role];
                const canUse = isMyTurn && count > 0;
                const active = selectedDropRole === p.role;
                return (
                  <button
                    key={p.role}
                    type="button"
                    disabled={!canUse}
                    onClick={() => setSelectedDropRole((prev) => (prev === p.role ? null : p.role))}
                    className={`flex items-center justify-center gap-1 rounded-xl border py-2 text-sm font-black transition ${
                      active
                        ? "border-emerald-400 bg-emerald-400 text-slate-950"
                        : canUse
                          ? "border-amber-400/50 bg-slate-900 text-white hover:bg-amber-400/20"
                          : "border-white/10 bg-slate-900/40 text-slate-500 opacity-50"
                    }`}
                  >
                    <span>{myColor === "w" ? p.whiteIcon : p.blackIcon}</span>
                    <span className="text-xs">×{count}</span>
                  </button>
                );
              })}
            </div>
          </div>

          <div className="flex items-center justify-between rounded-xl border border-white/10 bg-slate-900/70 px-3 py-2 text-xs">
            <span className="font-bold text-white">
              You ({playerName}) — Board {myBoardId}
            </span>
            <span className="font-mono text-base font-black text-amber-300">
              {fmtClock(
                myBoardId === "A"
                  ? myColor === "w"
                    ? room.clocks.aWhiteMs
                    : room.clocks.aBlackMs
                  : myColor === "w"
                    ? room.clocks.bWhiteMs
                    : room.clocks.bBlackMs
              )}
            </span>
          </div>
        </div>

        {/* Right Side: Partner's Live Board + Team Callouts + Seats */}
        <div className="space-y-4 lg:col-span-6">
          <div className="rounded-2xl border border-cyan-400/25 bg-white/[0.03] p-3">
            <div className="mb-2 flex items-center justify-between text-xs font-bold">
              <span className="text-cyan-300">
                Partner&apos;s Board (Board {partnerBoardId})
              </span>
              <span className="font-mono text-slate-300">
                W {fmtClock(partnerBoardId === "A" ? room.clocks.aWhiteMs : room.clocks.bWhiteMs)} •
                B {fmtClock(partnerBoardId === "A" ? room.clocks.aBlackMs : room.clocks.bBlackMs)}
              </span>
            </div>
            <div className="mx-auto max-w-[290px]">
              <Chess7Board
                fen={partnerBoard.fen}
                orientation={myColor === "w" ? "black" : "white"}
                movableColor="none"
                lastMove={partnerBoard.lastMove}
              />
            </div>
          </div>

          {/* 1-Tap Partner Callouts + Private Team Chat */}
          {mySeat && (
            <div className="space-y-2 rounded-2xl border border-white/10 bg-white/[0.03] p-3">
              <div className="flex items-center gap-1.5 text-[11px] font-extrabold uppercase text-cyan-300">
                <MessageSquare className="h-3.5 w-3.5" /> Team {myTeam} Private Callouts
              </div>
              <div className="flex flex-wrap gap-1.5">
                {["Need Pawn!", "Need Knight!", "Need Bishop!", "Need Rook!", "Need Queen!", "Hold On!"].map(
                  (msg) => (
                    <button
                      key={msg}
                      type="button"
                      onClick={() =>
                        socket.emit("bh:team_chat", {
                          roomId: room.id,
                          team: myTeam,
                          sender: playerName,
                          text: msg,
                        })
                      }
                      className="rounded-lg bg-cyan-500/15 px-2.5 py-1 text-[10px] font-bold text-cyan-200 hover:bg-cyan-500/25"
                    >
                      {msg}
                    </button>
                  )
                )}
              </div>
              <div className="max-h-20 space-y-1 overflow-y-auto text-xs">
                {teamChat.map((c) => (
                  <div key={c.id} className="text-cyan-100">
                    <strong className="text-cyan-300">{c.sender}:</strong> {c.text}
                  </div>
                ))}
              </div>
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  if (!teamInput.trim()) return;
                  socket.emit("bh:team_chat", {
                    roomId: room.id,
                    team: myTeam,
                    sender: playerName,
                    text: teamInput,
                  });
                  setTeamInput("");
                }}
                className="flex gap-2"
              >
                <input
                  value={teamInput}
                  onChange={(e) => setTeamInput(e.target.value)}
                  placeholder={`Private message Team ${myTeam}...`}
                  className="flex-1 rounded-xl border border-white/15 bg-slate-900 px-3 py-1.5 text-xs text-white outline-none"
                />
                <button type="submit" className="rounded-xl bg-cyan-400 px-3 py-1.5 text-slate-950">
                  <Send className="h-3.5 w-3.5" />
                </button>
              </form>
            </div>
          )}

          {/* 4-Seat Table */}
          <div className="space-y-2.5 rounded-2xl border border-white/10 bg-white/[0.03] p-4">
            <div className="flex items-center justify-between">
              <span className="text-xs font-extrabold uppercase text-amber-300">
                4-Player Bughouse Seats
              </span>
              {room.status === "WAITING" && (
                <div className="flex gap-1.5">
                  <button
                    type="button"
                    onClick={() => socket.emit("bh:fill_bots", { roomId: room.id })}
                    className="inline-flex items-center gap-1 rounded-lg bg-white/10 px-2 py-1 text-[10px] font-bold text-slate-200"
                  >
                    <Bot className="h-3 w-3" /> Fill Bots
                  </button>
                  <button
                    type="button"
                    onClick={() => socket.emit("bh:start", { roomId: room.id })}
                    className="inline-flex items-center gap-1 rounded-lg bg-emerald-400 px-3 py-1 text-[10px] font-black text-slate-950"
                  >
                    <Play className="h-3 w-3" /> Start
                  </button>
                </div>
              )}
            </div>
            <div className="grid grid-cols-2 gap-2 text-xs">
              {(
                [
                  { key: "aWhite", label: "Team A • Board A White" },
                  { key: "bBlack", label: "Team A • Board B Black" },
                  { key: "aBlack", label: "Team B • Board A Black" },
                  { key: "bWhite", label: "Team B • Board B White" },
                ] as const
              ).map((s) => {
                const occ = room.seats[s.key];
                const isMine = occ?.playerId === playerId;
                return (
                  <div
                    key={s.key}
                    className={`rounded-xl border p-2 ${
                      isMine ? "border-amber-400/60 bg-amber-400/10" : "border-white/10 bg-slate-900/60"
                    }`}
                  >
                    <div className="text-[10px] font-bold text-slate-400">{s.label}</div>
                    <div className="truncate font-bold text-white">
                      {occ ? `${occ.name} (${occ.rating})` : "Open Seat"}
                    </div>
                    {room.status === "WAITING" && !isMine && (!occ || occ.isBot) && (
                      <button
                        type="button"
                        onClick={() =>
                          socket.emit("bh:claim_seat", {
                            roomId: room.id,
                            seat: s.key,
                            playerId,
                            name: playerName,
                            rating: playerRating,
                          })
                        }
                        className="mt-1 rounded bg-cyan-400/20 px-2 py-0.5 text-[10px] font-bold text-cyan-200"
                      >
                        Claim Seat
                      </button>
                    )}
                  </div>
                );
              })}
            </div>
          </div>

          {room.status === "LIVE" && mySeat && (
            <button
              type="button"
              onClick={() => socket.emit("bh:resign", { roomId: room.id, playerId })}
              className="inline-flex w-full items-center justify-center gap-1.5 rounded-xl border border-rose-400/30 bg-rose-500/15 py-2 text-xs font-bold text-rose-200"
            >
              <Flag className="h-3.5 w-3.5" /> Resign Bughouse Match
            </button>
          )}

          {room.status === "COMPLETED" && (
            <div className="space-y-2 rounded-2xl border border-emerald-400/40 bg-emerald-500/15 p-4 text-center">
              <div className="text-xl font-black text-amber-300">
                {room.winnerTeam === "DRAW" ? "Draw" : `Team ${room.winnerTeam} Wins!`}
              </div>
              <div className="text-xs font-bold text-emerald-200">{room.resultReason}</div>
              <button
                type="button"
                onClick={() => socket.emit("bh:rematch", { roomId: room.id })}
                className="inline-flex items-center gap-1 rounded-xl bg-amber-400 px-5 py-2 text-xs font-black text-slate-950"
              >
                <RefreshCw className="h-3.5 w-3.5" /> Rematch
              </button>
            </div>
          )}
        </div>
      </div>

      {showQr && (
        <div className="fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm">
          <div className="w-full max-w-xs rounded-3xl border border-white/15 bg-slate-950 p-5 text-center">
            <div className="mb-3 flex items-center justify-between">
              <span className="text-sm font-black text-white">Scan to Join Bughouse</span>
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
