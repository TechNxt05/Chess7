import React from "react";
import { StyleSheet, Text, TouchableOpacity, View } from "react-native";
import type { Chess7DropRole } from "@chess7/chess-engine";

const PIECES: Array<{ role: Chess7DropRole; icon: string; label: string }> = [
  { role: "pawn", icon: "♙", label: "Pawn" },
  { role: "knight", icon: "♘", label: "Knight" },
  { role: "bishop", icon: "♗", label: "Bishop" },
  { role: "rook", icon: "♖", label: "Rook" },
  { role: "queen", icon: "♕", label: "Queen" },
];

/** Captured pieces waiting to be dropped (Crazyhouse and Bughouse). Tap a piece, then a square. */
export function MobilePocket({
  counts,
  selected,
  onSelect,
}: {
  counts: Record<Chess7DropRole, number>;
  selected: Chess7DropRole | null;
  /** Leave out when this pocket cannot be used right now. */
  onSelect?: (role: Chess7DropRole | null) => void;
}) {
  return (
    <View style={styles.row}>
      {PIECES.map(({ role, icon, label }) => {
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
            <Text style={styles.text}>
              {icon} ×{count}
            </Text>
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
    paddingVertical: 7,
    alignItems: "center",
  },
  active: { backgroundColor: "#059669", borderColor: "#34d399" },
  text: { color: "#f8fafc", fontSize: 13, fontWeight: "800" },
});
