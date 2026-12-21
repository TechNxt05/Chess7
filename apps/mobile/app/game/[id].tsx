import React, { useEffect, useMemo, useRef, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { getLegalDestsMap, getVariantLiveCoachTip, type Chess7GameState } from "@chess7/chess-engine";
import { MobileBoard, type MobilePremove } from "../../src/components/MobileBoard";
import { MobileShareModal } from "../../src/components/MobileShareModal";
import { MobileFormatRulesAndGuide } from "../../src/components/MobileFormatRulesAndGuide";
import { useMobileAuth } from "../../src/context/AuthContext";
import { apiFetch, buildGameInviteUrl } from "../../src/lib/api";
import { triggerMobileFeedback } from "../../src/lib/mobileSound";
import { getMobileSocket } from "../../src/lib/socket";

function formatClock(ms: number): string {
  const safe = Math.max(0, Math.floor(ms / 1000));
  const m = Math.floor(safe / 60);
  const s = safe % 60;
  return `${m}:${s.toString().padStart(2, "0")}`;
}

export default function MobileGameRoomScreen() {
  const { id } = useLocalSearchParams<{ id: string }>();
  const router = useRouter();
  const { user } = useMobileAuth();
  const [state, setState] = useState<Chess7GameState | null>(null);
  const [role, setRole] = useState<"w" | "b" | "spectator">("spectator");
  const [whiteMs, setWhiteMs] = useState(300000);
  const [blackMs, setBlackMs] = useState(300000);
  const [drawOfferedBy, setDrawOfferedBy] = useState<"w" | "b" | null>(null);
  const [premove, setPremove] = useState<MobilePremove | null>(null);
  const premoveRef = useRef<MobilePremove | null>(null);
  const roleRef = useRef<"w" | "b" | "spectator">("spectator");
  roleRef.current = role;
  const [error, setError] = useState<string | null>(null);
  const [showShareModal, setShowShareModal] = useState(false);

  const updatePremove = (next: MobilePremove | null) => {
    premoveRef.current = next;
    setPremove(next);
  };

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
        if (active) {
          roleRef.current = payload.role;
          setRole(payload.role);
        }
      };
      const onState = (payload: { state: Chess7GameState }) => {
        if (!active) return;
        const next = payload.state;
        setState(next);
        setWhiteMs(next.whiteTimeMs);
        setBlackMs(next.blackTimeMs);
        setDrawOfferedBy(null);

        const lastMv = next.moves[next.moves.length - 1];
        if (next.status === "COMPLETED") {
          triggerMobileFeedback("gameOver");
          updatePremove(null);
        } else if (lastMv?.isCheck) {
          triggerMobileFeedback("check");
        } else if (lastMv) {
          triggerMobileFeedback("move");
        }

        // Execute queued premove only if it is legal against the actual synchronized board state
        const queued = premoveRef.current;
        const myRole = roleRef.current;
        if (queued && next.status === "LIVE" && myRole !== "spectator" && next.turn === myRole) {
          updatePremove(null);
          const legalMap = getLegalDestsMap(next.variant, next.fen);
          const targets = legalMap.get(queued.from) ?? [];
          if (targets.includes(queued.to)) {
            sock.emit("game:move", {
              gameId: id,
              from: queued.from,
              to: queued.to,
              promotion: queued.promotion,
            });
          } else {
            triggerMobileFeedback("wrong");
          }
        }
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

  // Live local clock countdown synced with server moves; stops automatically when COMPLETED
  useEffect(() => {
    if (!state || state.status !== "LIVE" || state.moves.length === 0) return;
    const turnStartedAt = Date.now();
    const baseWhite = state.whiteTimeMs;
    const baseBlack = state.blackTimeMs;
    let flagged = false;

    const timer = setInterval(() => {
      const elapsed = Date.now() - turnStartedAt;
      if (state.turn === "w") {
        const rem = Math.max(0, baseWhite - elapsed);
        setWhiteMs(rem);
        if (rem <= 0 && !flagged) {
          flagged = true;
          void getMobileSocket().then((sock) =>
            sock.emit("game:flag", { gameId: id, loserColor: "w" })
          );
        }
      } else {
        const rem = Math.max(0, baseBlack - elapsed);
        setBlackMs(rem);
        if (rem <= 0 && !flagged) {
          flagged = true;
          void getMobileSocket().then((sock) =>
            sock.emit("game:flag", { gameId: id, loserColor: "b" })
          );
        }
      }
    }, 250);
    return () => clearInterval(timer);
  }, [state, id]);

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
    state.status === "LIVE" && role !== "spectator"
      ? role === "w"
        ? "white"
        : "black"
      : "none";

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <MobileFormatRulesAndGuide
        formatId={state.variant}
        triggerEvent={
          state.inCheck
            ? "check"
            : state.moves.length > 0
              ? "move_played"
              : "turn_start"
        }
        liveCoachTip={getVariantLiveCoachTip({
          formatId: state.variant,
          moveCount: state.moves.length,
          lastSan: state.moves[state.moves.length - 1]?.san,
          inCheck: state.inCheck,
        })}
      />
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
        allowPremove={state.status === "LIVE" && role !== "spectator"}
        premove={premove}
        onPremove={updatePremove}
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
        <TouchableOpacity
          style={styles.actionBtn}
          onPress={() => setShowShareModal(true)}
        >
          <Text style={styles.actionText}>Share</Text>
        </TouchableOpacity>
        <TouchableOpacity
          style={styles.actionBtn}
          onPress={() =>
            router.push({ pathname: "/import", params: { pgn: state.pgn } })
          }
        >
          <Text style={styles.actionText}>Analyze</Text>
        </TouchableOpacity>
      </View>
      {premove && (
        <TouchableOpacity style={styles.premoveBanner} onPress={() => updatePremove(null)}>
          <Text style={styles.premoveText}>
            Premove queued: {premove.from} → {premove.to} (tap to cancel)
          </Text>
        </TouchableOpacity>
      )}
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
