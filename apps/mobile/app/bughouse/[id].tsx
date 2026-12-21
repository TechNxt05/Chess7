import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import AsyncStorage from "@react-native-async-storage/async-storage";
import {
  getBughouseLegalMoves,
  type BughouseBoardId,
  type BughouseBoardState,
  type BughouseDropRole,
  type BughouseSeatKey,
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

interface BughouseRoomState {
  id: string;
  inviteCode: string;
  status: "WAITING" | "LIVE" | "COMPLETED";
  boardA: BughouseBoardState;
  boardB: BughouseBoardState;
  clocks: { aWhiteMs: number; aBlackMs: number; bWhiteMs: number; bBlackMs: number };
  seats: Record<BughouseSeatKey, SeatPlayer | null>;
  winnerTeam: "A" | "B" | "DRAW" | null;
  resultReason: string | null;
}

const POCKETS: Array<{ role: BughouseDropRole; icon: string }> = [
  { role: "pawn", icon: "♙" },
  { role: "knight", icon: "♘" },
  { role: "bishop", icon: "♗" },
  { role: "rook", icon: "♖" },
  { role: "queen", icon: "♕" },
];

function fmtClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  return `${Math.floor(safe / 60)}:${(safe % 60).toString().padStart(2, "0")}`;
}

export default function MobileBughouseRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user, ratings } = useMobileAuth();
  const [room, setRoom] = useState<BughouseRoomState | null>(null);
  const [playerId, setPlayerId] = useState("");
  const [playerName, setPlayerName] = useState("Player 7");
  const [viewPartner, setViewPartner] = useState(false);
  const [dropRole, setDropRole] = useState<BughouseDropRole | null>(null);
  const [teamMsgs, setTeamMsgs] = useState<Array<{ id: string; sender: string; text: string }>>([]);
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
        setPlayerId(gid);
        setPlayerName((await AsyncStorage.getItem("chess7_guest_name")) || "Player 7");
      }
    })();
  }, [user]);

  useEffect(() => {
    if (!id) return;
    let active = true;
    void apiFetch<{ room: BughouseRoomState }>(`/api/bughouse/rooms/${encodeURIComponent(id)}`)
      .then((res) => {
        if (active) setRoom(res.room);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load room");
      });

    void (async () => {
      const sock = await getMobileSocket();
      if (!active) return;
      sock.emit("bh:join_room", { roomId: id, playerId });
      sock.on("bh:state", (next: BughouseRoomState) => {
        if (!active) return;
        setRoom(next);
        setDropRole(null);
        triggerMobileFeedback("move");
      });
      sock.on("bh:team_message", (msg: { id: string; sender: string; text: string }) => {
        if (active) setTeamMsgs((prev) => [...prev.slice(-8), msg]);
      });
      sock.on("bh:error", (p: { error: string }) => {
        if (active) setError(p.error);
      });
    })();

    return () => {
      active = false;
    };
  }, [id, playerId]);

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

  const legal = useMemo(() => {
    if (!activeBoard || !isMyTurn) {
      return { dests: new Map<string, string[]>(), dropDests: { pawn: [], knight: [], bishop: [], rook: [], queen: [] } };
    }
    return getBughouseLegalMoves(activeBoard.fen);
  }, [activeBoard, isMyTurn]);

  const emitSocket = async (event: string, payload: Record<string, unknown>) => {
    const sock = await getMobileSocket();
    sock.emit(event, payload);
  };

  if (!room || !activeBoard) {
    return (
      <View style={styles.center}>
        <Text style={styles.sub}>{error || "Loading Bughouse room..."}</Text>
      </View>
    );
  }

  const myPocket = myColor === "w" ? room[myBoardId === "A" ? "boardA" : "boardB"].pockets.white : room[myBoardId === "A" ? "boardA" : "boardB"].pockets.black;

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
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

      {error && <Text style={styles.err}>{error}</Text>}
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
        <Text style={styles.sub}>Board A: {fmtClock(room.clocks.aWhiteMs)} / {fmtClock(room.clocks.aBlackMs)}</Text>
        <Text style={styles.sub}>Board B: {fmtClock(room.clocks.bWhiteMs)} / {fmtClock(room.clocks.bBlackMs)}</Text>
      </View>

      <MobileBoard
        fen={activeBoard.fen}
        orientation={viewPartner ? (myColor === "w" ? "black" : "white") : myColor === "b" ? "black" : "white"}
        movableColor={isMyTurn ? (myColor === "w" ? "white" : "black") : "none"}
        dests={legal.dests}
        lastMove={activeBoard.lastMove}
        onMove={(from, to, promotion) =>
          void emitSocket("bh:move", {
            roomId: room.id,
            playerId,
            boardId: myBoardId,
            move: { kind: "normal", from, to, promotion },
          })
        }
      />

      {!viewPartner && (
        <View style={styles.pocketCard}>
          <Text style={styles.section}>YOUR RESERVE POCKET (TAP PIECE THEN TARGET SQUARE)</Text>
          <View style={styles.pocketRow}>
            {POCKETS.map((p) => {
              const cnt = myPocket[p.role];
              const active = dropRole === p.role;
              return (
                <TouchableOpacity
                  key={p.role}
                  disabled={!isMyTurn || cnt <= 0}
                  onPress={() => setDropRole((prev) => (prev === p.role ? null : p.role))}
                  style={[styles.pocketBtn, active && styles.pocketActive, (!isMyTurn || cnt <= 0) && { opacity: 0.4 }]}
                >
                  <Text style={styles.pocketText}>
                    {p.icon} ×{cnt}
                  </Text>
                </TouchableOpacity>
              );
            })}
          </View>
          {dropRole && (
            <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
              {(legal.dropDests[dropRole] ?? []).slice(0, 24).map((sq) => (
                <TouchableOpacity
                  key={sq}
                  style={styles.dropSqBtn}
                  onPress={() => {
                    void emitSocket("bh:move", {
                      roomId: room.id,
                      playerId,
                      boardId: myBoardId,
                      move: { kind: "drop", role: dropRole, to: sq },
                    });
                    setDropRole(null);
                  }}
                >
                  <Text style={styles.dropSqText}>@{sq}</Text>
                </TouchableOpacity>
              ))}
            </ScrollView>
          )}
        </View>
      )}

      {mySeat && (
        <View style={styles.pocketCard}>
          <Text style={styles.section}>TEAM {myTeam} CALLOUTS</Text>
          <View style={styles.pocketRow}>
            {["Need ♘!", "Need ♙!", "Need ♖!", "Hold On!"].map((c) => (
              <TouchableOpacity
                key={c}
                style={styles.calloutBtn}
                onPress={() =>
                  void emitSocket("bh:team_chat", {
                    roomId: room.id,
                    team: myTeam,
                    sender: playerName,
                    text: c,
                  })
                }
              >
                <Text style={styles.calloutText}>{c}</Text>
              </TouchableOpacity>
            ))}
          </View>
          {teamMsgs.map((m) => (
            <Text key={m.id} style={styles.teamMsg}>
              {m.sender}: {m.text}
            </Text>
          ))}
        </View>
      )}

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
                      void emitSocket("bh:claim_seat", {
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
              onPress={() => void emitSocket("bh:fill_bots", { roomId: room.id })}
            >
              <Text style={styles.btnSecText}>Fill Bots</Text>
            </TouchableOpacity>
            <TouchableOpacity
              style={[styles.btnPrim, { flex: 1 }]}
              onPress={() => void emitSocket("bh:start", { roomId: room.id })}
            >
              <Text style={styles.btnPrimText}>Start Match</Text>
            </TouchableOpacity>
          </View>
        )}

        {room.status === "COMPLETED" && (
          <TouchableOpacity
            style={styles.btnPrim}
            onPress={() => void emitSocket("bh:rematch", { roomId: room.id })}
          >
            <Text style={styles.btnPrimText}>
              {room.resultReason || "Match Over"} • Tap for Rematch
            </Text>
          </TouchableOpacity>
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
