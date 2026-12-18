import React, { useEffect, useMemo, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams } from "expo-router";
import { getLegalDestsMap, type Chess7GameState } from "@chess7/chess-engine";
import { MobileBoard } from "../../src/components/MobileBoard";
import { useMobileAuth } from "../../src/context/AuthContext";
import { apiFetch, buildGameInviteUrl } from "../../src/lib/api";
import { getMobileSocket } from "../../src/lib/socket";

function formatClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function MobileGameRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const { user } = useMobileAuth();
  const [state, setState] = useState<Chess7GameState | null>(null);
  const [role, setRole] = useState<"w" | "b" | "spectator">("spectator");
  const [whiteMs, setWhiteMs] = useState(300000);
  const [blackMs, setBlackMs] = useState(300000);
  const [drawOfferedBy, setDrawOfferedBy] = useState<"w" | "b" | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!id) return;
    let active = true;

    apiFetch<{ game: { stateJson?: Chess7GameState } & Chess7GameState }>(`/api/games/${encodeURIComponent(id)}`)
      .then((res) => {
        if (!active) return;
        const g = (res.game.stateJson ?? res.game) as Chess7GameState;
        setState(g);
        setWhiteMs(g.whiteTimeMs ?? 300000);
        setBlackMs(g.blackTimeMs ?? 300000);
      })
      .catch((err) => {
        if (active) setError(err instanceof Error ? err.message : "Could not load game");
      });

    void (async () => {
      const sock = await getMobileSocket();
      if (!active) return;

      const onRole = (payload: { role: "w" | "b" | "spectator" }) => {
        if (active) setRole(payload.role);
      };
      const onState = (payload: { state: Chess7GameState }) => {
        if (!active) return;
        setState(payload.state);
        setWhiteMs(payload.state.whiteTimeMs);
        setBlackMs(payload.state.blackTimeMs);
        setDrawOfferedBy(null);
      };
      const onDrawOffer = (payload: { from: "w" | "b" }) => {
        if (active) setDrawOfferedBy(payload.from);
      };

      sock.on("game:role", onRole);
      sock.on("game:state", onState);
      sock.on("game:draw_offer", onDrawOffer);

      sock.emit("game:join", {
        gameId: id,
        playerName: user?.username || "MobilePlayer",
        userId: user?.id,
      });

      return () => {
        sock.off("game:role", onRole);
        sock.off("game:state", onState);
        sock.off("game:draw_offer", onDrawOffer);
      };
    })();

    return () => {
      active = false;
    };
  }, [id, user?.id, user?.username]);

  // Live local clock countdown synced with server moves
  useEffect(() => {
    if (!state || state.status !== "LIVE" || state.moves.length === 0) return;
    const timer = setInterval(() => {
      if (state.turn === "w") {
        setWhiteMs((ms) => Math.max(0, ms - 200));
      } else {
        setBlackMs((ms) => Math.max(0, ms - 200));
      }
    }, 200);
    return () => clearInterval(timer);
  }, [state]);

  const dests = useMemo(() => {
    if (!state || state.status !== "LIVE") return new Map<string, string[]>();
    return getLegalDestsMap(state.variant, state.fen);
  }, [state]);

  const handleMove = async (from: string, to: string, promotion?: "q" | "r" | "b" | "n") => {
    if (!id || !state || state.status !== "LIVE") return;
    if (role !== "spectator" && role !== state.turn) return;
    const sock = await getMobileSocket();
    sock.emit("game:move", { gameId: id, from, to, promotion });
  };

  const handleResign = async () => {
    if (!id || role === "spectator") return;
    const sock = await getMobileSocket();
    sock.emit("game:resign", { gameId: id, color: role });
  };

  const handleDraw = async () => {
    if (!id || role === "spectator") return;
    const sock = await getMobileSocket();
    if (drawOfferedBy && drawOfferedBy !== role) {
      sock.emit("game:draw_accept", { gameId: id });
    } else {
      sock.emit("game:draw_offer", { gameId: id, color: role });
    }
  };

  if (error) {
    return (
      <View style={styles.center}>
        <Text style={styles.error}>{error}</Text>
      </View>
    );
  }

  if (!state) {
    return (
      <View style={styles.center}>
        <Text style={styles.sub}>Connecting to game #{id}...</Text>
      </View>
    );
  }

  const orientation = role === "b" ? "black" : "white";
  const topIsWhite = orientation === "black";
  const topName = topIsWhite ? state.whiteName : state.blackName;
  const bottomName = topIsWhite ? state.blackName : state.whiteName;
  const topClock = formatClock(topIsWhite ? whiteMs : blackMs);
  const bottomClock = formatClock(topIsWhite ? blackMs : whiteMs);
  const lastRec = state.moves[state.moves.length - 1];
  const lastMove: [string, string] | null = lastRec ? [lastRec.from, lastRec.to] : null;
  const movableColor =
    state.status === "LIVE" && role !== "spectator" && role === state.turn
      ? role === "w"
        ? "white"
        : "black"
      : "none";

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <View style={styles.playerBar}>
        <Text style={styles.playerName}>{topName}</Text>
        <Text style={styles.clock}>{topClock}</Text>
      </View>

      <MobileBoard
        fen={state.fen}
        orientation={orientation}
        movableColor={movableColor}
        dests={dests}
        lastMove={lastMove}
        onMove={handleMove}
      />

      <View style={styles.playerBar}>
        <Text style={styles.playerName}>{bottomName}</Text>
        <Text style={styles.clock}>{bottomClock}</Text>
      </View>

      <View style={styles.statusCard}>
        <Text style={styles.statusText}>
          {state.status === "COMPLETED"
            ? `Game Over: ${state.result} (${state.resultReason ?? "Finished"})`
            : state.status === "WAITING"
              ? "Waiting for opponent to join..."
              : `${state.turn === "w" ? "White" : "Black"} to move • ${state.variant}`}
        </Text>
      </View>

      <View style={styles.actionsRow}>
        {state.status === "WAITING" && (
          <TouchableOpacity
            style={styles.shareBtn}
            onPress={() =>
              Share.share({
                message: `Join my Chess7 game! ${buildGameInviteUrl(state.id)}`,
              })
            }
          >
            <Text style={styles.shareText}>Share Invite Link</Text>
          </TouchableOpacity>
        )}
        {state.status === "LIVE" && role !== "spectator" && (
          <>
            <TouchableOpacity style={styles.actionBtn} onPress={handleDraw}>
              <Text style={styles.actionText}>
                {drawOfferedBy && drawOfferedBy !== role ? "Accept Draw" : "Offer Draw"}
              </Text>
            </TouchableOpacity>
            <TouchableOpacity style={styles.resignBtn} onPress={handleResign}>
              <Text style={styles.actionText}>Resign</Text>
            </TouchableOpacity>
          </>
        )}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 10 },
  center: { flex: 1, backgroundColor: "#090d16", justifyContent: "center", alignItems: "center", padding: 20 },
  sub: { color: "#94a3b8", fontSize: 13 },
  error: { color: "#fda4af", fontSize: 13 },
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
  playerName: { color: "#f8fafc", fontSize: 14, fontWeight: "700" },
  clock: { color: "#fbbf24", fontSize: 16, fontWeight: "800", fontVariant: ["tabular-nums"] },
  statusCard: {
    backgroundColor: "#111722",
    borderRadius: 10,
    padding: 12,
    alignItems: "center",
  },
  statusText: { color: "#cbd5e1", fontSize: 12, fontWeight: "600" },
  actionsRow: { flexDirection: "row", gap: 10 },
  shareBtn: { flex: 1, backgroundColor: "#fbbf24", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  shareText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
  actionBtn: { flex: 1, backgroundColor: "#1e293b", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  resignBtn: { flex: 1, backgroundColor: "#9f1239", borderRadius: 10, paddingVertical: 12, alignItems: "center" },
  actionText: { color: "#f8fafc", fontWeight: "700", fontSize: 13 },
});
