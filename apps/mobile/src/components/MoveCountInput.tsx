import React, { useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { ROLE_SWITCH_MAX, ROLE_SWITCH_MIN } from "@chess7/chess-engine";

const valid = (n: number) => Number.isInteger(n) && n >= ROLE_SWITCH_MIN && n <= ROLE_SWITCH_MAX;

/** How many moves a team makes before its Brain and Hand trade places. */
export function MoveCountInput({
  label,
  value,
  onChange,
}: {
  label: string;
  value: number;
  onChange: (value: number) => void;
}) {
  // What is being typed, which may be empty or out of range for a moment.
  const [draft, setDraft] = useState<string | null>(null);
  const stepper = (by: number) => (
    <TouchableOpacity
      style={[styles.step, !valid(value + by) && { opacity: 0.4 }]}
      disabled={!valid(value + by)}
      accessibilityLabel={`${by < 0 ? "Fewer" : "More"} moves: ${label}`}
      onPress={() => {
        setDraft(null);
        onChange(value + by);
      }}
    >
      <Text style={styles.stepText}>{by < 0 ? "−" : "+"}</Text>
    </TouchableOpacity>
  );
  return (
    <View style={styles.row}>
      {stepper(-1)}
      <TextInput
        value={draft ?? String(value)}
        accessibilityLabel={label}
        keyboardType="number-pad"
        maxLength={2}
        selectTextOnFocus
        onChangeText={(t) => {
          const text = t.replace(/\D/g, "");
          setDraft(text);
          if (valid(Number(text))) onChange(Number(text));
        }}
        onBlur={() => setDraft(null)}
        style={styles.input}
      />
      {stepper(1)}
    </View>
  );
}

const styles = StyleSheet.create({
  row: { flexDirection: "row", alignItems: "center", gap: 6 },
  step: {
    width: 40,
    height: 40,
    borderRadius: 8,
    backgroundColor: "rgba(255,255,255,0.1)",
    alignItems: "center",
    justifyContent: "center",
  },
  stepText: { color: "#f8fafc", fontSize: 18, fontWeight: "900" },
  input: {
    width: 48,
    height: 40,
    borderRadius: 8,
    borderWidth: 1,
    borderColor: "rgba(255,255,255,0.15)",
    backgroundColor: "#090d16",
    color: "#f8fafc",
    fontSize: 15,
    fontWeight: "900",
    textAlign: "center",
    paddingVertical: 0,
  },
});
