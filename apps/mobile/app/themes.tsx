import React from "react";
import { ScrollView, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import { Chess } from "chess.js";
import { MobileBoard } from "../src/components/MobileBoard";
import { useMobileAuth } from "../src/context/AuthContext";
import { MOBILE_BOARD_THEMES } from "../src/lib/mobileThemes";

const PIECE_SETS = [
  { id: "cburnett", label: "Classic Staunton" },
  { id: "real_chaturanga", label: "Real 3D Characters (Elephant, Camel, Horse)" },
  { id: "royal_3d", label: "Royal 3D" },
];

const SOUND_PACKS = [
  { id: "classic", label: "Classic Wood" },
  { id: "cricket", label: "Cricket Bat" },
  { id: "space", label: "Space Synth" },
  { id: "silent", label: "Silent" },
];

export default function MobileThemesScreen() {
  const { preferredTheme, preferredPieceSet, preferredSound, updatePreferences } = useMobileAuth();

  return (
    <ScrollView style={styles.container} contentContainerStyle={styles.content}>
      <Text style={styles.title}>Themes, 3D Pieces &amp; Sounds</Text>
      <Text style={styles.sub}>Synced automatically with your Chess7 web account</Text>

      <MobileBoard fen={new Chess().fen()} movableColor="none" />

      <Text style={styles.section}>Board Themes ({MOBILE_BOARD_THEMES.length})</Text>
      <View style={styles.grid}>
        {MOBILE_BOARD_THEMES.map((t) => (
          <TouchableOpacity
            key={t.id}
            style={[styles.chip, preferredTheme === t.id && styles.chipActive]}
            onPress={() => void updatePreferences({ preferredTheme: t.id })}
          >
            <View style={styles.swatchRow}>
              <View style={[styles.swatch, { backgroundColor: t.lightSq }]} />
              <View style={[styles.swatch, { backgroundColor: t.darkSq }]} />
            </View>
            <Text style={[styles.chipText, preferredTheme === t.id && styles.chipTextActive]}>
              {t.name}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.section}>Piece Sets</Text>
      <View style={styles.col}>
        {PIECE_SETS.map((p) => (
          <TouchableOpacity
            key={p.id}
            style={[styles.rowCard, preferredPieceSet === p.id && styles.rowCardActive]}
            onPress={() => void updatePreferences({ preferredPieceSet: p.id })}
          >
            <Text style={[styles.rowText, preferredPieceSet === p.id && styles.rowTextActive]}>
              {p.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>

      <Text style={styles.section}>Sound Packs</Text>
      <View style={styles.grid}>
        {SOUND_PACKS.map((s) => (
          <TouchableOpacity
            key={s.id}
            style={[styles.chip, preferredSound === s.id && styles.chipActive]}
            onPress={() => void updatePreferences({ preferredSound: s.id })}
          >
            <Text style={[styles.chipText, preferredSound === s.id && styles.chipTextActive]}>
              {s.label}
            </Text>
          </TouchableOpacity>
        ))}
      </View>
    </ScrollView>
  );
}

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: "#090d16" },
  content: { padding: 16, gap: 12, paddingBottom: 32 },
  title: { color: "#f8fafc", fontSize: 18, fontWeight: "900" },
  sub: { color: "#94a3b8", fontSize: 12 },
  section: { color: "#fbbf24", fontSize: 13, fontWeight: "800", marginTop: 4 },
  grid: { flexDirection: "row", flexWrap: "wrap", gap: 8 },
  chip: {
    flexDirection: "row",
    alignItems: "center",
    gap: 6,
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    backgroundColor: "#111722",
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  chipActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  swatchRow: { flexDirection: "row", borderRadius: 4, overflow: "hidden" },
  swatch: { width: 12, height: 12 },
  chipText: { color: "#e2e8f0", fontSize: 12, fontWeight: "700" },
  chipTextActive: { color: "#090d16", fontWeight: "900" },
  col: { gap: 8 },
  rowCard: {
    borderRadius: 10,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    backgroundColor: "#111722",
    paddingHorizontal: 12,
    paddingVertical: 11,
  },
  rowCardActive: { backgroundColor: "#fbbf24", borderColor: "#fbbf24" },
  rowText: { color: "#e2e8f0", fontSize: 12, fontWeight: "700" },
  rowTextActive: { color: "#090d16", fontWeight: "900" },
});
