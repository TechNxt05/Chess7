import { useEffect } from "react";
import { Alert } from "react-native";
import { useRouter } from "expo-router";
import { VARIANT_META, type ChessVariant } from "@chess7/chess-engine";
import { useMobileAuth } from "../context/AuthContext";
import { getMobileSocket } from "../lib/socket";

interface MatchInvite {
  gameId: string;
  fromUserId: string;
  fromUsername: string;
  variant: ChessVariant;
  baseSeconds: number;
  incrementSeconds: number;
}

/** Match invites and tournament pairings can arrive on any screen, so they are handled once here. */
export function LiveNotices() {
  const router = useRouter();
  const { user } = useMobileAuth();
  const userId = user?.id;

  useEffect(() => {
    if (!userId) return;
    const socket = getMobileSocket();
    const open = (gameId: string) => router.push({ pathname: "/game/[id]", params: { id: gameId } });

    const onInvite = (invite: MatchInvite) => {
      const respond = (accepted: boolean) => {
        socket.emit("match:invite_respond", { gameId: invite.gameId, accepted });
        if (accepted) open(invite.gameId);
      };
      Alert.alert(
        `${invite.fromUsername} wants to play`,
        `${VARIANT_META[invite.variant]?.label ?? invite.variant} • ${Math.round(invite.baseSeconds / 60)}+${invite.incrementSeconds}`,
        [
          { text: "Decline", style: "cancel", onPress: () => respond(false) },
          { text: "Accept", onPress: () => respond(true) },
        ],
        { cancelable: false }
      );
    };
    const onCreated = (p: { gameId: string }) => open(p.gameId);
    const onDeclined = (p: { byUsername?: string }) =>
      Alert.alert("Invite declined", `${p.byUsername ?? "Your friend"} can't play right now.`);
    const onError = (p: { error: string }) => Alert.alert("Could not send the invite", p.error);
    const onPairing = (p: { gameId: string }) => open(p.gameId);

    socket.on("match:invite_received", onInvite);
    socket.on("match:invite_created", onCreated);
    socket.on("match:invite_declined", onDeclined);
    socket.on("match:invite_error", onError);
    socket.on("tournament:pairing", onPairing);
    return () => {
      socket.off("match:invite_received", onInvite);
      socket.off("match:invite_created", onCreated);
      socket.off("match:invite_declined", onDeclined);
      socket.off("match:invite_error", onError);
      socket.off("tournament:pairing", onPairing);
    };
  }, [userId, router]);

  return null;
}
