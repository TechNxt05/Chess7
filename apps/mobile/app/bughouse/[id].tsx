import React, { useMemo, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import {
  getBughouseLegalMoves,
  type BughouseBoardId,
  type BughouseBoardState,
  type BughouseDropRole,
  type BughouseSeatKey,
} from "@chess7/chess-engine";
import { MobileBoard } from "../../src/components/MobileBoard";
import { MobilePocket } from "../../src/components/MobilePocket";
import { MobileFormatRulesAndGuide } from "../../src/components/MobileFormatRulesAndGuide";
import { WEB_BASE } from "../../src/lib/api";
import { triggerMobileFeedback } from "../../src/lib/mobileSound";
import { Countdown } from "../../src/components/Countdown";
import { useKeepAwake } from "expo-keep-awake";
import { useTeamRoom } from "../../src/lib/useTeamPlay";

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
  boardA: BughouseBoardState;
  boardB: BughouseBoardState;
  clocks: { aWhiteMs: number; aBlackMs: number; bWhiteMs: number; bBlackMs: number };
  seats: Record<BughouseSeatKey, SeatPlayer | null>;
  movesA: unknown[];
  movesB: unknown[];
  winnerTeam: "A" | "B" | "DRAW" | null;
  resultReason: string | null;
}

export default function MobileBughouseRoomScreen() {
  useKeepAwake();
  const { id } = useLocalSearchParams<{ id: string }>();
  const [viewPartner, setViewPartner] = useState(false);
  const [dropRole, setDropRole] = useState<BughouseDropRole | null>(null);
  const [confirmResign, setConfirmResign] = useState(false);
  const { room, notFound, online, error, playerId, teamChat, emit } = useTeamRoom<BughouseRoomState>(
    "bh",
    id,
    (prev, next) => {
      if (next.movesA.length > prev.movesA.length || next.movesB.length > prev.movesB.length) {
        triggerMobileFeedback("move");
      }
    }
  );
  const live = room?.status === "LIVE" && online;
  // Both boards are played at once, so up to two clocks run together.

  const mySeat = useMemo<BughouseSeatKey | null>(() => {
    if (!room || !playerId) return null;
    const keys: BughouseSeatKey[] = ["aWhite", "aBlack", "bBlack", "bWhite"];
    return keys.find((k) => room.seats[k]?.playerId === playerId) ?? null;
  }, [room, playerId]);

  const myBoardId: BughouseBoardId = mySeat === "bBlack" || mySeat === "bWhite" ? "B" : "A";
  const myColor: "w" | "b" = mySeat === "aBlack" || mySeat === "bBlack" ? "b" : "w";
  const myTeam: "A" | "B" = mySeat === "aWhite" || mySeat === "bBlack" ? "A" : "B";

  const activeBoard = room
    ? viewPartner
      ? myBoardId === "A"
        ? room.boardB
        : room.boardA
      : myBoardId === "A"
        ? room.boardA
        : room.boardB
    : null;

  const isMyTurn = Boolean(
    room && !viewPartner && room.status === "LIVE" && mySeat && activeBoard?.turn === myColor
  );

  const activeFen = activeBoard?.fen;
  const legal = useMemo(
    () => (activeFen && isMyTurn ? getBughouseLegalMoves(activeFen) : null),
    [activeFen, isMyTurn]
  );
  const dests = useMemo(() => legal?.dests ?? new Map<string, string[]>(), [legal]);

  if (!room || !activeBoard) {
    return (
      <View style={styles.center}>
        <Text style={styles.sub}>{notFound ? "This room has closed, or the link is wrong." : "Loading Bughouse room..."}</Text>
      </View>
    );
  }

  const myPocket = myColor === "w" ? room[myBoardId === "A" ? "boardA" : "boardB"].pockets.white : room[myBoardId === "A" ? "boardA" : "boardB"].pockets.black;

  const seats = (
    <View style={styles.seatsBox}>
      <Text style={styles.section}>4-PLAYER SEATS</Text>
      <View style={styles.seatsGrid}>
        {(
          [
            { key: "aWhite", label: "Team A • Bd A (W)" },
            { key: "bBlack", label: "Team A • Bd B (B)" },
            { key: "aBlack", label: "Team B • Bd A (B)" },
            { key: "bWhite", label: "Team B • Bd B (W)" },
          ] as const
        ).map((s) => {
          const occ = room.seats[s.key];
          const isMine = occ?.playerId === playerId;
          return (
            <View key={s.key} style={[styles.seatCard, isMine && { borderColor: "#fbbf24" }]}>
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
        <TouchableOpacity
          style={styles.btnPrim}
          onPress={() => emit("rematch")}
        >
          <Text style={styles.btnPrimText}>
            {room.winnerTeam === "DRAW" ? "Draw" : `Team ${room.winnerTeam} wins`} • {room.resultReason || "Match over"} • Tap for Rematch
          </Text>
        </TouchableOpacity>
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
          <Text style={styles.title}>Bughouse • Code {room.inviteCode}</Text>
          <Text style={styles.sub}>
            {mySeat ? `Team ${myTeam} • Board ${myBoardId}` : "Spectating"}
          </Text>
        </View>
        <TouchableOpacity
          style={styles.shareBtn}
          onPress={() =>
            void Share.share({
              message: `Join my 2v2 Bughouse match! Code: ${room.inviteCode} — ${WEB_BASE}/bughouse/${room.id}`,
            })
          }
        >
          <Text style={styles.shareText}>Invite</Text>
        </TouchableOpacity>
      </View>

      {!online && <Text style={styles.err}>Connection lost. Reconnecting...</Text>}
      {error && <Text style={styles.err}>{error}</Text>}
      {/* Before and after a match the next step is here, so it must not hide below the board. */}
      {room.status !== "LIVE" && seats}

      <View style={styles.row}>
        <TouchableOpacity
          style={[styles.tabBtn, !viewPartner && styles.tabActive]}
          onPress={() => setViewPartner(false)}
        >
          <Text style={[styles.tabText, !viewPartner && styles.tabTextActive]}>
            My Board ({myBoardId})
          </Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={[styles.tabBtn, viewPartner && styles.tabActive]}
          onPress={() => setViewPartner(true)}
        >
          <Text style={[styles.tabText, viewPartner && styles.tabTextActive]}>
            Partner Board ({myBoardId === "A" ? "B" : "A"})
          </Text>
        </TouchableOpacity>
      </View>

      <View style={styles.clockBar}>
        {(["A", "B"] as const).map((b) => {
          const turn = b === "A" ? room.boardA.turn : room.boardB.turn;
          const [white, black] =
            b === "A" ? [room.clocks.aWhiteMs, room.clocks.aBlackMs] : [room.clocks.bWhiteMs, room.clocks.bBlackMs];
          return (
            <Text key={b} style={styles.sub}>
              Board {b}: <Countdown sync={room} ms={white} running={live && turn === "w"} /> /{" "}
              <Countdown sync={room} ms={black} running={live && turn === "b"} />
            </Text>
          );
        })}
      </View>

      <MobileBoard
        fen={activeBoard.fen}
        orientation={viewPartner ? (myColor === "w" ? "black" : "white") : myColor === "b" ? "black" : "white"}
        movableColor={isMyTurn ? (myColor === "w" ? "white" : "black") : "none"}
        dests={dests}
        dropSquares={isMyTurn && dropRole ? (legal?.dropDests[dropRole] ?? null) : null}
        onDropSquare={(to) => {
          emit("move", { move: { kind: "drop", role: dropRole, to } });
          setDropRole(null);
        }}
        lastMove={activeBoard.lastMove}
        onMove={(from, to, promotion) => {
          setDropRole(null);
          emit("move", { move: { kind: "normal", from, to, promotion } });
        }}
      />

      {!viewPartner && (
        <View style={styles.pocketCard}>
          <Text style={styles.section}>YOUR RESERVE (TAP A PIECE, THEN A SQUARE)</Text>
          <MobilePocket
            color={myColor}
            counts={myPocket}
            selected={isMyTurn ? dropRole : null}
            onSelect={isMyTurn ? setDropRole : undefined}
          />
        </View>
      )}

      {mySeat && (
        <View style={styles.pocketCard}>
          <Text style={styles.section}>TEAM {myTeam} CALLOUTS</Text>
          <View style={styles.pocketRow}>
            {["Need a knight!", "Need a pawn!", "Need a rook!", "Hold on!"].map((c) => (
              <TouchableOpacity
                key={c}
                style={styles.calloutBtn}
                onPress={() =>
                  emit("team_chat", { text: c })
                }
              >
                <Text style={styles.calloutText}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {teamChat.slice(-8).map((m) => (
            <Text key={m.id} style={styles.teamMsg}>
              {m.sender}: {m.text}
            </Text>
          ))}
        </View>
      )}

      {room.status === "LIVE" && seats}
      <MobileFormatRulesAndGuide
        formatId="bughouse"
        triggerEvent={
          Object.values(myPocket).some((c) => c > 0)
            ? "capture"
            : room.status === "LIVE"
              ? "turn_start"
              : null
        }
        liveCoachTip={
          room.status === "LIVE"
            ? Object.values(myPocket).some((c) => c > 0)
              ? "You received pieces in your Reserve Pocket from your teammate's captures! Tap one, then pick an empty square to drop it."
              : "Bughouse live! Any capture you make transfers directly to your teammate's Reserve Pocket on the other board."
            : null
        }
      />
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 10, paddingBottom: 32 },
  center: { flex: 1, backgroundColor: "#090d16", justifyContent: "center", alignItems: "center" },
  topBar: { flexDirection: "row", justifyContent: "space-between", alignItems: "center" },
  title: { color: "#f8fafc", fontSize: 15, fontWeight: "900" },
  sub: { color: "#94a3b8", fontSize: 11 },
  err: { color: "#fda4af", fontSize: 12, fontWeight: "700" },
  shareBtn: { backgroundColor: "#fbbf24", borderRadius: 8, paddingHorizontal: 12, paddingVertical: 7 },
  shareText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
  row: { flexDirection: "row", gap: 8 },
  tabBtn: { flex: 1, backgroundColor: "#111722", borderRadius: 8, paddingVertical: 8, alignItems: "center" },
  tabActive: { backgroundColor: "#fbbf24" },
  tabText: { color: "#cbd5e1", fontSize: 12, fontWeight: "800" },
  tabTextActive: { color: "#090d16" },
  clockBar: {
    flexDirection: "row",
    justifyContent: "space-between",
    backgroundColor: "#111722",
    borderRadius: 10,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  pocketCard: {
    backgroundColor: "#111722",
    borderRadius: 12,
    padding: 10,
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
  section: { color: "#fbbf24", fontSize: 10, fontWeight: "800" },
  pocketRow: { flexDirection: "row", gap: 6, flexWrap: "wrap" },
  pocketBtn: {
    flex: 1,
    backgroundColor: "#090d16",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingVertical: 8,
    alignItems: "center",
  },
  pocketActive: { backgroundColor: "#34d399", borderColor: "#34d399" },
  pocketText: { color: "#f8fafc", fontSize: 12, fontWeight: "800" },
  dropSqBtn: { backgroundColor: "#34d399", borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 },
  dropSqText: { color: "#090d16", fontSize: 11, fontWeight: "900" },
  calloutBtn: { backgroundColor: "rgba(56, 189, 248, 0.16)", borderRadius: 8, paddingHorizontal: 10, paddingVertical: 6 },
  calloutText: { color: "#7dd3fc", fontSize: 11, fontWeight: "800" },
  teamMsg: { color: "#bae6fd", fontSize: 11, fontWeight: "700" },
  seatsBox: {
    backgroundColor: "#111722",
    borderRadius: 12,
    padding: 12,
    gap: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.1)",
  },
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
  seatRole: { color: "#94a3b8", fontSize: 10, fontWeight: "800" },
  seatName: { color: "#f8fafc", fontSize: 12, fontWeight: "700" },
  claimBtn: { backgroundColor: "rgba(56, 189, 248, 0.2)", borderRadius: 6, paddingVertical: 4, alignItems: "center" },
  claimText: { color: "#7dd3fc", fontSize: 10, fontWeight: "800" },
  btnPrim: { backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnPrimText: { color: "#090d16", fontSize: 12, fontWeight: "900" },
  btnSec: { backgroundColor: "rgba(255,255,255,0.1)", borderRadius: 10, paddingVertical: 10, alignItems: "center" },
  btnSecText: { color: "#f8fafc", fontSize: 12, fontWeight: "800" },
});
