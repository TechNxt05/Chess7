import React, { useCallback, useEffect, useState } from "react";
import { ScrollView, Share, StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { apiFetch, buildFriendInviteUrl } from "../../src/lib/api";
import { getMobileSocket } from "../../src/lib/socket";
import { useMobileAuth } from "../../src/context/AuthContext";

interface FriendItem {
  friendshipId: string;
  id: string;
  username: string;
  friendCode: string;
  status?: "ONLINE" | "IN_GAME" | "OFFLINE";
}

export default function FriendsTab() {
  const { user } = useMobileAuth();
  const [friends, setFriends] = useState<FriendItem[]>([]);
  const [incoming, setIncoming] = useState<FriendItem[]>([]);
  const [target, setTarget] = useState("");
  const [msg, setMsg] = useState<string | null>(null);

  const loadFriends = useCallback(async () => {
    if (!user) return;
    try {
      const res = await apiFetch<{ friends: FriendItem[]; incoming: FriendItem[] }>("/api/friends");
      setFriends(res.friends ?? []);
      setIncoming(res.incoming ?? []);
    } catch {
      // ignore
    }
  }, [user]);

  useEffect(() => {
    void loadFriends();
    const socket = getMobileSocket();
    const reload = () => void loadFriends();
    const events = ["connect", "presence:update", "friend:request_received", "friend:accepted", "friend:removed"];
    for (const e of events) socket.on(e, reload);
    return () => {
      for (const e of events) socket.off(e, reload);
    };
  }, [loadFriends]);

  const challenge = (friend: FriendItem) => {
    getMobileSocket().emit("match:invite", {
      toUserId: friend.id,
      variant: "standard",
      baseSeconds: 300,
      incrementSeconds: 0,
      colorPref: "random",
      allowTakeback: true,
    });
    setMsg(`Challenging ${friend.username} to a 5+0 game...`);
  };

  const shareInviteLink = async () => {
    try {
      const res = await apiFetch<{ code: string }>("/api/friends/link", { method: "POST" });
      await Share.share({
        message: `Add me on Chess7! ${buildFriendInviteUrl(res.code)}`,
      });
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Could not create invite link");
    }
  };

  const sendRequest = async () => {
    if (!target.trim()) return;
    try {
      await apiFetch("/api/friends/request", {
        method: "POST",
        body: JSON.stringify({ target: target.trim() }),
      });
      setTarget("");
      setMsg("Friend request sent!");
      await loadFriends();
    } catch (err) {
      setMsg(err instanceof Error ? err.message : "Request failed");
    }
  };

  const respond = async (id: string, action: "ACCEPT" | "DECLINE") => {
    await apiFetch(`/api/friends/${id}/respond`, {
      method: "POST",
      body: JSON.stringify({ action }),
    }).catch((err) => setMsg(err instanceof Error ? err.message : "Could not answer the request"));
    await loadFriends();
  };

  if (!user) {
    return (
      <View style={[styles.container, styles.center]}>
        <Text style={styles.sub}>Sign in on the Profile tab to sync your Chess7 friends.</Text>
      </View>
    );
  }

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.card}>
        <Text style={styles.title}>Your Friend Code: {user.friendCode}</Text>
        <TouchableOpacity style={styles.primaryBtn} onPress={shareInviteLink}>
          <Text style={styles.primaryText}>Share Universal Friend Link (App / Web)</Text>
        </TouchableOpacity>
      </View>

      <View style={styles.card}>
        <Text style={styles.title}>Add Friend by Username or Code</Text>
        <View style={styles.row}>
          <TextInput
            value={target}
            onChangeText={setTarget}
            placeholder="Username or friend code"
            placeholderTextColor="#64748b"
            style={styles.input}
          />
          <TouchableOpacity style={styles.secondaryBtn} onPress={sendRequest}>
            <Text style={styles.secondaryText}>Add</Text>
          </TouchableOpacity>
        </View>
        {msg && <Text style={styles.sub}>{msg}</Text>}
      </View>

      {incoming.length > 0 && (
        <View style={styles.card}>
          <Text style={styles.title}>Incoming Requests</Text>
          {incoming.map((req) => (
            <View key={req.friendshipId} style={styles.friendRow}>
              <Text style={styles.friendName}>{req.username}</Text>
              <View style={styles.row}>
                <TouchableOpacity
                  style={styles.acceptBtn}
                  onPress={() => respond(req.friendshipId, "ACCEPT")}
                >
                  <Text style={styles.secondaryText}>Accept</Text>
                </TouchableOpacity>
                <TouchableOpacity
                  style={styles.declineBtn}
                  onPress={() => respond(req.friendshipId, "DECLINE")}
                >
                  <Text style={styles.declineText}>Decline</Text>
                </TouchableOpacity>
              </View>
            </View>
          ))}
        </View>
      )}

      <View style={styles.card}>
        <Text style={styles.title}>Friends ({friends.length})</Text>
        {friends.map((f) => (
          <View key={f.friendshipId} style={styles.friendRow}>
            <Text style={styles.friendName}>{f.username}</Text>
            <View style={styles.row}>
              <Text style={styles.sub}>
                {f.status === "IN_GAME" ? "Playing" : f.status === "ONLINE" ? "Online" : "Offline"}
              </Text>
              {f.status === "ONLINE" && (
                <TouchableOpacity style={styles.acceptBtn} onPress={() => challenge(f)}>
                  <Text style={styles.secondaryText}>Play</Text>
                </TouchableOpacity>
              )}
            </View>
          </View>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  center: { justifyContent: "center", alignItems: "center", padding: 24 },
  content: { padding: 16, gap: 14 },
  card: {
    backgroundColor: "#111722",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
    gap: 10,
  },
  title: { color: "#f8fafc", fontSize: 15, fontWeight: "700" },
  sub: { color: "#94a3b8", fontSize: 12 },
  row: { flexDirection: "row", gap: 8 },
  input: {
    flex: 1,
    backgroundColor: "#090d16",
    borderColor: "rgba(255,255,255,0.15)",
    borderWidth: 1,
    borderRadius: 8,
    color: "#ffffff",
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 13,
  },
  primaryBtn: { backgroundColor: "#fbbf24", borderRadius: 8, paddingVertical: 11, alignItems: "center" },
  primaryText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
  secondaryBtn: { backgroundColor: "#22d3ee", borderRadius: 8, paddingHorizontal: 16, justifyContent: "center" },
  secondaryText: { color: "#090d16", fontWeight: "800", fontSize: 12 },
  acceptBtn: { backgroundColor: "#34d399", borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 },
  declineBtn: { backgroundColor: "#334155", borderRadius: 6, paddingHorizontal: 10, paddingVertical: 6 },
  declineText: { color: "#f8fafc", fontWeight: "700", fontSize: 12 },
  friendRow: {
    flexDirection: "row",
    justifyContent: "space-between",
    alignItems: "center",
    paddingVertical: 6,
    borderBottomColor: "rgba(255,255,255,0.06)",
    borderBottomWidth: 1,
  },
  friendName: { color: "#f8fafc", fontSize: 13, fontWeight: "600" },
});
