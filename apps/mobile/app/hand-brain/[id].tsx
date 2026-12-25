import React, { useMemo, useState } from "react";
import { Image, ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  canSetRoleSwitch,
  getFilteredLegalDestsForPieceType,
  HAND_BRAIN_PIECE_LABELS,
  movesUntilRoleSwitch,
  type HandBrainPieceType,
  type HandBrainRoleSwitch,
  type HandBrainSeatKey,
} from "@chess7/chess-engine";
import { MobileBoard } from "../../src/components/MobileBoard";
import { MoveCountInput } from "../../src/components/MoveCountInput";
import { MobileFormatRulesAndGuide } from "../../src/components/MobileFormatRulesAndGuide";
import { WEB_BASE } from "../../src/lib/api";
import { triggerMobileFeedback } from "../../src/lib/mobileSound";
import { Countdown } from "../../src/components/Countdown";
import { useKeepAwake } from "expo-keep-awake";
import { useMobileAuth } from "../../src/context/AuthContext";
import { getPieceImages } from "../../src/lib/pieceAssets";
import { useTeamRoom } from "../../src/lib/useTeamPlay";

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
  roleSwitch?: HandBrainRoleSwitch | null;
  whiteTimeMs: number;
  blackTimeMs: number;
  seats: Record<HandBrainSeatKey, SeatPlayer | null>;
  moves: Array<{ ply: number; color: "w" | "b"; brainPiece: string; san: string; from: string; to: string; switchedRoles?: boolean }>;
  result: string;
  resultReason: string | null;
}

const PIECE_BTNS: Array<{ type: HandBrainPieceType; label: string }> = [
  { type: "p", label: "Pawn" },
  { type: "n", label: "Knight" },
  { type: "b", label: "Bishop" },
  { type: "r", label: "Rook" },
  { type: "q", label: "Queen" },
  { type: "k", label: "King" },
];

export default function MobileHandBrainRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  useKeepAwake();
  const images = getPieceImages(useMobileAuth().preferredPieceSet);
  const [confirmResign, setConfirmResign] = useState(false);
  const { room, notFound, online, error, playerId, emit } = useTeamRoom<HandBrainRoomState>(
    "hb",
    id,
    (prev, next) => {
      if (next.moves.length > prev.moves.length) triggerMobileFeedback("move");
    }
  );
  const live = room?.status === "LIVE" && online;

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

  if (!room) {
    return (
      <View style={styles.center}>
        <Text style={styles.sub}>{notFound ? "This room has closed, or the link is wrong." : "Loading Hand & Brain room..."}</Text>
      </View>
    );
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

  const teamBar = (color: "w" | "b") => (
    <View style={styles.clockBar}>
      <View style={{ flex: 1 }}>
        <Text style={styles.sub}>
          {color === "w" ? "White" : "Black"}: {room.seats[`${color}Brain`]?.name ?? "Open"} &amp;{" "}
          {room.seats[`${color}Hand`]?.name ?? "Open"}
        </Text>
        {switchNote(color) && <Text style={styles.switchNote}>{switchNote(color)}</Text>}
      </View>
      <Countdown
        sync={room}
        ms={color === "w" ? room.whiteTimeMs : room.blackTimeMs}
        running={live && room.turn === color}
        style={styles.clock}
      />
    </View>
  );

  const seats = (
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
                    emit("claim_seat", { seat: s.key })
                  }
                >
                  <Text style={styles.claimText}>Claim</Text>
                </TouchableOpacity>
              )}
            </View>
          );
        })}
      </View>

      {roleSwitch && room.status !== "LIVE" && (
        <View style={styles.switchBox}>
          <Text style={styles.switchNote}>Brain and Hand trade places every so many moves of their own team</Text>
          {(roleSwitch.mode === "same" ? (["w"] as const) : (["w", "b"] as const)).map((color) => {
            const team = roleSwitch.mode === "same" ? "Both teams" : color === "w" ? "White" : "Black";
            return (
              <View key={color} style={styles.switchRow}>
                <Text style={styles.seatName}>{team} (moves)</Text>
                {canSetRoleSwitch(roleSwitch, room.seats, mySeat, color) ? (
                  <MoveCountInput
                    label={`${team}: moves before roles switch`}
                    value={roleSwitch[color]}
                    onChange={(every) => emit("set_role_switch", { team: color, every })}
                  />
                ) : (
                  <Text style={styles.clock}>{roleSwitch[color]}</Text>
                )}
              </View>
            );
          })}
        </View>
      )}

      {room.status === "WAITING" && (
        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.btnSec, { flex: 1 }]}
            onPress={() => emit("fill_bots")}
          >
            <Text style={styles.btnSecText}>Fill Bots</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btnPrim, { flex: 1 }]}
            onPress={() => emit("start")}
          >
            <Text style={styles.btnPrimText}>Start Match</Text>
          </TouchableOpacity>
        </View>
      )}

      {room.status === "LIVE" && mySeat && (
        <TouchableOpacity
          style={styles.btnSec}
          onPress={() => {
            if (confirmResign) emit("resign");
            setConfirmResign(!confirmResign);
          }}
        >
          <Text style={styles.btnSecText}>{confirmResign ? "Tap again to resign for your team" : "Resign"}</Text>
        </TouchableOpacity>
      )}

      {room.status === "COMPLETED" && (
        <View style={styles.row}>
          <TouchableOpacity
            style={[styles.btnPrim, { flex: 1 }]}
            onPress={() => emit("rematch", { swapRoles: false })}
          >
            <Text style={styles.btnPrimText}>Rematch ({room.result})</Text>
          </TouchableOpacity>
          <TouchableOpacity
            style={[styles.btnSec, { flex: 1 }]}
            onPress={() => emit("rematch", { swapRoles: true })}
          >
            <Text style={styles.btnSecText}>Swap Roles</Text>
          </TouchableOpacity>
        </View>
      )}
    </View>
  );

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.topBar}>
        <View>
          <Text style={styles.title}>Hand &amp; Brain • Code {room.inviteCode}</Text>
          <Text style={styles.sub}>
            {mySeat ? `Seat: ${mySeat}` : "Spectating — claim a seat"}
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

      {!online && <Text style={styles.err}>Connection lost. Reconnecting...</Text>}
      {error && <Text style={styles.err}>{error}</Text>}
      {justSwitched && <Text style={styles.switched}>Roles switched! You are now the {myRole}.</Text>}
      {/* Before and after a match the next step is here, so it must not hide below the board. */}
      {room.status !== "LIVE" && seats}
      {teamBar(myColor === "w" ? "b" : "w")}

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
          emit("hand_move", { from, to, promotion })
        }
      />

      {teamBar(myColor)}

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
                    emit("brain_select", { pieceType: b.type })
                  }
                  style={[
                    styles.pieceBtn,
                    selected && styles.pieceBtnSelected,
                    !enabled && !selected && { opacity: 0.4 },
                  ]}
                >
                  <Image source={images[`${myColor}${b.type}`]} style={{ width: 34, height: 34 }} />
                  <Text style={[styles.pieceLabel, selected && { color: "#090d16" }]}>{b.label}</Text>
                </TouchableOpacity>
              );
            })}
          </View>
        </View>
      )}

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

      {room.status === "LIVE" && seats}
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
  switchBox: { borderRadius: 10, borderWidth: 1, borderColor: "rgba(56, 189, 248, 0.3)", padding: 10, gap: 8 },
  switchRow: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  switchNote: { color: "#7dd3fc", fontSize: 11, fontWeight: "700" },
  switched: {
    backgroundColor: "rgba(56, 189, 248, 0.2)",
    borderRadius: 8,
    padding: 10,
    color: "#e0f2fe",
    fontSize: 13,
    fontWeight: "800",
  },
  btnPrim: { backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnPrimText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
  btnSec: { backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnSecText: { color: "#f8fafc", fontSize: 12, fontWeight: "800" },
});
