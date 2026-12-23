import React, { useEffect, useState } from "react";
import { AppState, StyleSheet, Text, View } from "react-native";
import { API_BASE } from "../lib/api";
import { getMobileSocket } from "../lib/socket";

/** The game server sleeps when nobody plays and needs up to a minute to start. Say so instead of looking broken. */
export function ServerStatus() {
  const [slow, setSlow] = useState(false);

  useEffect(() => {
    const socket = getMobileSocket();
    let timer: ReturnType<typeof setTimeout> | undefined;
    const watch = () => {
      clearTimeout(timer);
      if (socket.connected) return setSlow(false);
      // Any request wakes the server.
      void fetch(`${API_BASE}/api/health`).catch(() => undefined);
      timer = setTimeout(() => setSlow(!socket.connected), 4000);
    };
    watch();
    socket.on("connect", watch);
    socket.on("disconnect", watch);
    const app = AppState.addEventListener("change", (state) => state === "active" && watch());
    return () => {
      clearTimeout(timer);
      socket.off("connect", watch);
      socket.off("disconnect", watch);
      app.remove();
    };
  }, []);

  if (!slow) return null;
  return (
    <View style={styles.bar}>
      <Text style={styles.text}>
        Connecting to the game server. It can take up to a minute to wake up. Offline play works now.
      </Text>
    </View>
  );
}

const styles = StyleSheet.create({
  bar: { backgroundColor: "rgba(251,191,36,0.15)", borderRadius: 10, padding: 12 },
  text: { color: "#fde68a", fontSize: 12, fontWeight: "600" },
});
