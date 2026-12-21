import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getFilteredLegalDestsForPieceType,
  HAND_BRAIN_PIECE_LABELS,
  type HandBrainPieceType,
  type HandBrainSeatKey,
} from "@chess7/chess-engine";
import { MobileBoard } from "../../src/components/MobileBoard";
import { MobileFormatRulesAndGuide } from "../../src/components/MobileFormatRulesAndGuide";
import { useMobileAuth } from "../../src/context/AuthContext";
import { apiFetch, WEB_BASE } from "../../src/lib/api";
import { triggerMobileFeedback } from "../../src/lib/mobileSound";
import { getMobileSocket } from "../../src/lib/socket";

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
  turn: "w" | "b";
  phase: "BRAIN" | "HAND";
  selectedPieceType: HandBrainPieceType | null;
  availablePieceTypes: HandBrainPieceType[];
  whiteTimeMs: number;
  blackTimeMs: number;
  seats: Record<HandBrainSeatKey, SeatPlayer | null>;
  moves: Array<{ ply: number; color: "w" | "b"; brainPiece: string; san: string; from: string; to: string }>;
  result: string;
  resultReason: string | null;
}

const PIECE_BTNS: Array<{ type: HandBrainPieceType; icon: string; label: string }> = [
  { type: "p", icon: "♙", label: "Pawn" },
  { type: "n", icon: "♘", label: "Knight" },
  { type: "b", icon: "♗", label: "Bishop" },
  { type: "r", icon: "♖", label: "Rook" },
  { type: "q", icon: "♕", label: "Queen" },
  { type: "k", icon: "♔", label: "King" },
];

function fmtClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(safe / 60)}:${(safe % 60).toString().padStart(2, "0")}`;
}

export default function MobileHandBrainRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, ratings } = useMobileAuth();
  const [room, setRoom] = useState<HandBrainRoomState | null>(null);
  const [playerId, setPlayerId] = useState("");
  const [playerName, setPlayerName] = useState("Player 7");
  const [error, setError] = useState<string | null>(null);

  const playerRating = ratings.find((r) => r.category === "BLITZ")?.rating ?? ratings[0]?.rating ?? 1200;

  useEffect(() => {
    void (async () => {
      if (user) {
        setPlayerId(user.id);
        setPlayerName(user.username);
      } else {
        let gid = await AsyncStorage.getItem("chess7_guest_id");
        if (!gid) {
          gid = `guest_${Math.random().toString(36).slice(2, 10)}`;
          await AsyncStorage.setItem("chess7_guest_id", gid);
        }
        const gname = (await AsyncStorage.getItem("chess7_guest_name")) || "Player 7";
        setPlayerId(gid);
        setPlayerName(gname);
      }
    })();
  }, [user]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    void apiFetch<{ room: HandBrainRoomState }>(`/api/hand-brain/rooms/${encodeURIComponent(id)}`)
      .then((res) => {
        if (active) setRoom(res.room);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load room");
      });

    void (async () => {
      const sock = await getMobileSocket();
      if (!active) return;
      sock.emit("hb:join_room", { roomId: id });
      const onState = (next: HandBrainRoomState) => {
        if (!active) return;
        setRoom((prev) => {
          if (prev && next.moves.length > prev.moves.length) triggerMobileFeedback("move");
          return next;
        });
      };
      const onErr = (p: { error: string }) => {
        if (active) setError(p.error);
      };
      sock.on("hb:state", onState);
      sock.on("hb:error", onErr);
    })();

    return () => {
      active = false;
    };
  }, [id]);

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

  const dests = useMemo(() => {
    if (!room || !isMyHandTurn) return new Map<string, string[]>();
    if (room.selectedPieceType) {
      return getFilteredLegalDestsForPieceType(room.fen, room.selectedPieceType);
    }
    const combined = new Map<string, string[]>();
    for (const pt of room.availablePieceTypes) {
      const m = getFilteredLegalDestsForPieceType(room.fen, pt);
      for (const [k, v] of m.entries()) combined.set(k, v);
    }
    return combined;
  }, [room, isMyHandTurn]);

  const emitSocket = async (event: string, payload: Record<string, unknown>) => {
    const sock = await getMobileSocket();
    sock.emit(event, payload);
  };

  if (!room) {
    return (
      <View style={styles.center}>
        <Text style={styles.sub}>{error || "Loading Hand & Brain room..."}</Text>
      </View>
    );
  }

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.topBar}>
        <View>
          <Text style={styles.title}>Hand &amp; Brain • Code {room.inviteCode}</Text>
          <Text style={styles.sub}>
            {mySeat ? `Seat: ${mySeat}` : "Spectating — claim a seat below"}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.shareBtn}
          onPress={() =>
            void Share.share({
              message: `Join my 2v2 Hand & Brain match! Code: ${room.inviteCode} — ${WEB_BASE}/hand-brain/${room.id}`,
            })
          }
        >
          <Text style={styles.shareText}>Invite</Text>
        </TouchableOpacity>
      </View>

      {error && <Text style={styles.err}>{error}</Text>}
      <MobileFormatRulesAndGuide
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
                  ? `Your Brain called ${HAND_BRAIN_PIECE_LABELS[room.selectedPieceType]}! Only your ${HAND_BRAIN_PIECE_LABELS[room.selectedPieceType]}s can move.`
                  : room.phase === "HAND" && room.turn === myColor
                    ? "Now it's your Hand teammate's turn to play the move you called!"
                    : null
            : null
        }
      />

      <View style={styles.clockBar}>
        <Text style={styles.sub}>
          Black: {room.seats.bBrain?.name ?? "Open"} &amp; {room.seats.bHand?.name ?? "Open"}
        </Text>
        <Text style={styles.clock}>{fmtClock(room.blackTimeMs)}</Text>
      </View>

      <MobileBoard
        fen={room.fen}
        orientation={myColor === "b" ? "black" : "white"}
        movableColor={isMyHandTurn ? (room.turn === "w" ? "white" : "black") : "none"}
        dests={dests}
        lastMove={
          room.moves.length > 0
            ? [room.moves[room.moves.length - 1].from, room.moves[room.moves.length - 1].to]
            : null
        }
        onMove={(from, to, promotion) =>
          void emitSocket("hb:hand_move", { roomId: room.id, playerId, from, to, promotion })
        }
      />

      <View style={styles.clockBar}>
        <Text style={styles.sub}>
          White: {room.seats.wBrain?.name ?? "Open"} &amp; {room.seats.wHand?.name ?? "Open"}
        </Text>
        <Text style={styles.clock}>{fmtClock(room.whiteTimeMs)}</Text>
      </View>

      {room.status === "LIVE" && (
        <View style={styles.brainCard}>
          <Text style={styles.brainPrompt}>
            {room.phase === "BRAIN"
              ? isMyBrainTurn
                ? "YOUR TURN (BRAIN): Pick a piece type!"
                : `${room.turn === "w" ? "White" : "Black"} Brain is picking...`
              : isMyHandTurn
                ? `YOUR MOVE (HAND): Move ${room.selectedPieceType ? HAND_BRAIN_PIECE_LABELS[room.selectedPieceType] : "Any"}`
                : `Waiting for ${room.turn === "w" ? "White" : "Black"} Hand...`}
          </Text>
          <View style={styles.pieceGrid}>
            {PIECE_BTNS.map((b) => {
              const available = room.availablePieceTypes.includes(b.type);
              const selected = room.selectedPieceType === b.type;
              const enabled = isMyBrainTurn && available;
              return (
                <TouchableOpacity
                  key={b.type}
                  disabled={!enabled}
                  onPress={() =>
                    void emitSocket("hb:brain_select", {
                      roomId: room.id,
                      playerId,
                      pieceType: b.type,
                    })
                  }
                  style={[
                    styles.pieceBtn,
                    selected && styles.pieceBtnSelected,
                    !enabled && !selected && { opacity: 0.4 },
                  ]}
                >
                  <Text style={styles.pieceIcon}>{b.icon}</Text>
                  <Text style={[styles.pieceLabel, selected && { color: "#090d16" }]}>{b.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

      {/* 4-Seat Lobby Controls */}
      <View style={styles.seatsBox}>
        <Text style={styles.section}>4-PLAYER SEATS</Text>
        <View style={styles.seatsGrid}>
          {(
            [
              { key: "wBrain", label: "W Brain" },
              { key: "wHand", label: "W Hand" },
              { key: "bBrain", label: "B Brain" },
              { key: "bHand", label: "B Hand" },
            ] as const
          ).map((s) => {
            const occ = room.seats[s.key];
            const isMine = occ?.playerId === playerId;
            return (
              <View key={s.key} style={[styles.seatCard, isMine && styles.seatMine]}>
                <Text style={styles.seatRole}>{s.label}</Text>
                <Text style={styles.seatName} numberOfLines={1}>
                  {occ ? occ.name : "Open"}
                </Text>
                {room.status === "WAITING" && !isMine && (!occ || occ.isBot) && (
                  <TouchableOpacity
                    style={styles.claimBtn}
                    onPress={() =>
                      void emitSocket("hb:claim_seat", {
                        roomId: room.id,
                        seat: s.key,
                        playerId,
                        name: playerName,
                        rating: playerRating,
                      })
                    }
                  >
                    <Text style={styles.claimText}>Claim</Text>
                  </TouchableOpacity>
                )}
              </View>
            );
          })}
        </View>

        {room.status === "WAITING" && (
          <View style={styles.row}>
            <TouchableOpacity
              style={[styles.btnSec, { flex: 1 }]}
              onPress={() => void emitSocket("hb:fill_bots", { roomId: room.id })}
            >
              <Text style={styles.btnSecText}>Fill Bots</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnPrim, { flex: 1 }]}
              onPress={() => void emitSocket("hb:start", { roomId: room.id })}
            >
              <Text style={styles.btnPrimText}>Start Match</Text>
            </TouchableOpacity>
          </View>
        )}

        {room.status === "COMPLETED" && (
          <View style={styles.row}>
            <TouchableOpacity
              style={[styles.btnPrim, { flex: 1 }]}
              onPress={() => void emitSocket("hb:rematch", { roomId: room.id, swapRoles: false })}
            >
              <Text style={styles.btnPrimText}>Rematch ({room.result})</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnSec, { flex: 1 }]}
              onPress={() => void emitSocket("hb:rematch", { roomId: room.id, swapRoles: true })}
            >
              <Text style={styles.btnSecText}>Swap Roles</Text>
            </TouchableOpacity>
          </View>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  center: { flex: 1, backgroundColor: "#090d16", justifyContent: "center", alignItems: "center" },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: "#f8fafc", fontSize: 15, fontWeight: "900" },
  sub: { color: "#94a3b8", fontSize: 12 },
  err: { color: "#fda4af", fontSize: 12, fontWeight: "700" },
  shareBtn: { backgroundColor: "#fbbf24", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  shareText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
  clockBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#111722",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  clock: { color: "#fbbf24", fontSize: 15, fontWeight: "900" },
  brainCard: {
    backgroundColor: "rgba(250, 204, 21, 0.08)",
    borderRadius: 12,
    borderWidth: 1,
    borderColor: "rgba(250, 204, 21, 0.3)",
    padding: 10,
    gap: 8,
  },
  brainPrompt: { color: "#fde047", fontSize: 12, fontWeight: "800", textAlign: "center" },
  pieceGrid: { flexDirection: "row", flexWrap: "wrap", gap: 6, justifyContent: "space-between" },
  pieceBtn: {
    width: "31%",
    backgroundColor: "#111722",
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingVertical: 8,
    alignItems: "center",
  },
  pieceBtnSelected: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  pieceIcon: { fontSize: 22, color: "#f8fafc" },
  pieceLabel: { fontSize: 11, color: "#cbd5e1", fontWeight: "800" },
  seatsBox: {
    backgroundColor: "#111722",
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  section: { color: "#fbbf24", fontSize: 10, fontWeight: "800" },
  seatsGrid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  seatCard: {
    width: "48%",
    backgroundColor: "#090d16",
    borderRadius: 10,
    padding: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
    gap: 4,
  },
  seatMine: { borderColor: "#fbbf24" },
  seatRole: { color: "#94a3b8", fontSize: 10, fontWeight: "800" },
  seatName: { color: "#f8fafc", fontSize: 12, fontWeight: "700" },
  claimBtn: { backgroundColor: "rgba(56, 189, 248, 0.2)", borderRadius: 6, paddingVertical: 4, alignItems: "center" },
  claimText: { color: "#7dd3fc", fontSize: 10, fontWeight: "800" },
  row: { flexDirection: "row", gap: 8 },
  btnPrim: { backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnPrimText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
  btnSec: { backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnSecText: { color: "#f8fafc", fontSize: 12, fontWeight: "800" },
});
