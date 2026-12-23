import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useLocalSearchParams, useRouter } from "expo-router";
import { apiFetch } from "../../src/lib/api";
import { useMobileAuth } from "../../src/context/AuthContext";

export default function FriendAddScreen() {
  const { code } = useLocalSearchParams<{ code?: string }>();
  const router = useRouter();
  const { user } = useMobileAuth();
  const [creatorName, setCreatorName] = useState<string | null>(null);
  const [status, setStatus] = useState<string>("Loading invite...");

  useEffect(() => {
    if (!code) {
      setStatus("Missing friend invite code.");
      return;
    }
    apiFetch<{ creator: { username: string } }>(`/api/friends/link/${encodeURIComponent(code)}`)
      .then((res) => {
        setCreatorName(res.creator.username);
        setStatus(`Friend invite from ${res.creator.username}`);
      })
      .catch((err) => {
        setStatus(err instanceof Error ? err.message : "Invalid or expired friend link");
      });
  }, [code]);

  const acceptInvite = async () => {
    if (!code) return;
    if (!user) {
      router.push("/(tabs)/profile");
      return;
    }
    try {
      await apiFetch(`/api/friends/link/${encodeURIComponent(code)}/accept`, { method: "POST" });
      setStatus(`You are now friends with ${creatorName ?? "player"}!`);
      setTimeout(() => router.replace("/(tabs)/profile"), 900);
    } catch (err) {
      setStatus(err instanceof Error ? err.message : "Could not accept invite");
    }
  };

  return (
    <View style={styles.container}>
      <View style={styles.card}>
        <Text style={styles.title}>Chess7 Friend Invite</Text>
        <Text style={styles.sub}>{status}</Text>
        {creatorName && (
          <TouchableOpacity style={styles.btn} onPress={acceptInvite}>
            <Text style={styles.btnText}>
              {user ? `Accept ${creatorName}'s Invite` : "Sign In to Accept Invite"}
            </Text>
          </TouchableOpacity>
        )}
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16", justifyContent: "center", padding: 20 },
  card: {
    backgroundColor: "#111722",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 18,
    gap: 12,
  },
  title: { color: "#f8fafc", fontSize: 18, fontWeight: "800" },
  sub: { color: "#cbd5e1", fontSize: 13 },
  btn: { backgroundColor: "#fbbf24", borderRadius: 8, paddingVertical: 12, alignItems: "center" },
  btnText: { color: "#090d16", fontWeight: "800", fontSize: 13 },
});
