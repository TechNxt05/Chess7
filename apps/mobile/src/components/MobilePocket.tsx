import React from "react";
import { Image, StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { Chess7DropRole } from "@chess7/chess-engine";
import { useMobileAuth } from "../context/AuthContext";
import { getPieceImages } from "../lib/pieceAssets";

const PIECES: Array<{ role: Chess7DropRole; type: string; label: string }> = [
  { role: "pawn", type: "p", label: "Pawn" },
  { role: "knight", type: "n", label: "Knight" },
  { role: "bishop", type: "b", label: "Bishop" },
  { role: "rook", type: "r", label: "Rook" },
  { role: "queen", type: "q", label: "Queen" },
];

/** Captured pieces waiting to be dropped (Crazyhouse and Bughouse). Tap a piece, then a square. */
export function MobilePocket({
  color,
  counts,
  selected,
  onSelect,
}: {
  color: "w" | "b";
  counts: Record<Chess7DropRole, number>;
  selected: Chess7DropRole | null;
  /** Leave out when this pocket cannot be used right now. */
  onSelect?: (role: Chess7DropRole | null) => void;
}) {
  const images = getPieceImages(useMobileAuth().preferredPieceSet);
  return (
    <View style={styles.row}>
      {PIECES.map(({ role, type, label }) => {
        const count = counts[role];
        const usable = Boolean(onSelect) && count > 0;
        const active = selected === role;
        return (
          <TouchableOpacity
            key={role}
            disabled={!usable}
            accessibilityLabel={`${label}, ${count} in reserve`}
            onPress={() => onSelect?.(active ? null : role)}
            style={[styles.btn, active && styles.active, !usable && { opacity: 0.45 }]}
          >
            <Image source={images[`${color}${type}`]} style={styles.icon} />
            <Text style={styles.text}>×{count}</Text>
          </TouchableOpacity>
        );
      })}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", gap: 6 },
  btn: {
    flex: 1,
    backgroundColor: "#111722",
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    paddingVertical: 5,
    flexDirection: "row",
    justifyContent: "center",
    alignItems: "center",
  },
  active: { backgroundColor: "#059669", borderColor: "#34d399" },
  icon: { width: 24, height: 24 },
  text: { color: "#f8fafc", fontSize: 13, fontWeight: "800" },
});
