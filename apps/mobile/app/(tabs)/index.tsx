import React, { useCallback, useRef, useState } from "react";
import { Image, ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { useFocusEffect, useRouter } from "expo-router";
import { ServerStatus } from "../../src/components/ServerStatus";
import { useMobileAuth } from "../../src/context/AuthContext";
import { apiFetch } from "../../src/lib/api";
import { useMobileIdentity } from "../../src/lib/guest";

const QUICK_CONTROLS = [
  { tc: "1+0", label: "Bullet" },
  { tc: "2+1", label: "Bullet" },
  { tc: "3+0", label: "Blitz" },
  { tc: "3+2", label: "Blitz" },
  { tc: "5+0", label: "Blitz" },
  { tc: "10+0", label: "Rapid" },
  { tc: "15+10", label: "Rapid" },
  { tc: "30+0", label: "Classical" },
  { tc: "9 Variants", label: "Custom" },
];

export default function HomeTab() {
  const router = useRouter();
  const { user } = useMobileAuth();
  const { ready, guestId } = useMobileIdentity();
  const [activeGame, setActiveGame] = useState<{
    id: string;
    whiteName: string;
    blackName: string;
    variant: string;
  } | null>(null);
  const autoOpenedGameRef = useRef<string | null>(null);

  // Checked each time the tab opens, so a finished game does not stay listed as live.
  useFocusEffect(useCallback(() => {
    if (!ready) return;
    let cancelled = false;
    void apiFetch<{
      activeGame: {
        id: string;
        whiteName: string;
        blackName: string;
        variant: string;
      } | null;
    }>(`/api/games/active${guestId ? `?guestId=${encodeURIComponent(guestId)}` : ""}`)
      .then((res) => {
        if (cancelled) return;
        setActiveGame(res.activeGame);
        if (res.activeGame && autoOpenedGameRef.current !== res.activeGame.id) {
          autoOpenedGameRef.current = res.activeGame.id;
          router.push(`/game/${res.activeGame.id}` as never);
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
    // user?.id: signing in or out changes whose game this is.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [ready, guestId, user?.id, router]));

  return (
    <ScrollView
      style={styles.container}
      contentContainerStyle={styles.content}
      keyboardShouldPersistTaps="handled"
    >
      <View style={styles.brandRow}>
        <Image
          source={require("../../assets/chess7-logo.jpg")}
          style={styles.logo}
        />
        <View>
          <Text style={styles.title}>Chess7</Text>
          <Text style={styles.subtitle}>
            {user ? `Signed in as ${user.username}` : "Synced with chess7-one.vercel.app"}
          </Text>
        </View>
      </View>

      <ServerStatus />

      {activeGame && (
        <TouchableOpacity
          style={[styles.actionRow, { borderColor: "rgba(52,211,153,0.5)", backgroundColor: "rgba(16,185,129,0.12)" }]}
          onPress={() => router.push(`/game/${activeGame.id}` as never)}
        >
          <Text style={[styles.actionTitle, { color: "#6ee7b7" }]}>
            ● Live Match in Progress — Resume →
          </Text>
          <Text style={styles.actionSub}>
            {activeGame.whiteName} vs {activeGame.blackName} ({activeGame.variant})
          </Text>
        </TouchableOpacity>
      )}

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Quick Pairing</Text>
        <View style={styles.grid}>
          {QUICK_CONTROLS.map((item) => (
            <TouchableOpacity
              key={item.tc}
              style={styles.tile}
              onPress={() => router.push({ pathname: "/play", params: item.tc.includes("+") ? { tc: item.tc } : {} })}
            >
              <Text style={styles.tileTc}>{item.tc}</Text>
              <Text style={styles.tileLabel}>{item.label}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <TouchableOpacity style={styles.actionRow} onPress={() => router.push("/import")}>
        <Text style={styles.actionTitle}>Analyze Chess.com / Lichess / PGN</Text>
        <Text style={styles.actionSub}>Paste any match link, PGN, FEN or share directly to Chess7</Text>
      </TouchableOpacity>

      <View style={styles.card}>
        <Text style={styles.sectionTitle}>Training, Arena &amp; Customization</Text>
        <View style={styles.grid}>
          {[
            { route: "/hand-brain", title: "Hand & Brain", sub: "2v2 Team Mode" },
            { route: "/bughouse", title: "Bughouse", sub: "2v2 Dual-Board" },
            { route: "/repertoires", title: "Repertoires", sub: "Opening Drills" },
            { route: "/endgames", title: "Endgames", sub: "Syzygy Drills" },
            { route: "/vision", title: "Vision", sub: "Blind & Fog" },
            { route: "/tournaments", title: "Tournaments", sub: "Arena / Swiss" },
            { route: "/dna", title: "Chess DNA", sub: "Clone Bots" },
            { route: "/themes", title: "Themes", sub: "3D & Sounds" },
          ].map((item) => (
            <TouchableOpacity
              key={item.route}
              style={styles.tile}
              onPress={() => router.push(item.route as never)}
            >
              <Text style={styles.tileTc}>{item.title}</Text>
              <Text style={styles.tileLabel}>{item.sub}</Text>
            </TouchableOpacity>
          ))}
        </View>
      </View>

      <TouchableOpacity style={styles.actionRow} onPress={() => router.push("/friends")}>
        <Text style={styles.actionTitle}>Friends &amp; Universal Invite Links</Text>
        <Text style={styles.actionSub}>Share links that open in App or Web seamlessly</Text>
      </TouchableOpacity>

      <TouchableOpacity style={styles.actionRow} onPress={() => router.push("/lab")}>
        <Text style={styles.actionTitle}>Chess Lab AI Studio</Text>
        <Text style={styles.actionSub}>Model health, Lichess Cloud &amp; Grounded AI Coach</Text>
      </TouchableOpacity>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 14 },
  brandRow: { flexDirection: "row", alignItems: "center", gap: 12, marginBottom: 4 },
  logo: { width: 44, height: 44, borderRadius: 10 },
  title: { color: "#f8fafc", fontSize: 22, fontWeight: "800" },
  subtitle: { color: "#94a3b8", fontSize: 12 },
  card: {
    backgroundColor: "#111722",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  sectionTitle: { color: "#f8fafc", fontSize: 15, fontWeight: "700", marginBottom: 10 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  tile: {
    width: "31%",
    backgroundColor: "#182030",
    borderColor: "rgba(255,255,255,0.08)",
    borderWidth: 1,
    borderRadius: 8,
    paddingVertical: 14,
    alignItems: "center",
  },
  tileTc: { color: "#ffffff", fontSize: 15, fontWeight: "700" },
  tileLabel: { color: "#94a3b8", fontSize: 11, marginTop: 2 },
  actionRow: {
    backgroundColor: "#111722",
    borderColor: "rgba(255,255,255,0.1)",
    borderWidth: 1,
    borderRadius: 12,
    padding: 14,
  },
  actionTitle: { color: "#f8fafc", fontSize: 14, fontWeight: "700" },
  actionSub: { color: "#94a3b8", fontSize: 12, marginTop: 2 },
});
