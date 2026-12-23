import React from "react";
import { Text, TouchableOpacity, View } from "react-native";
import { Stack, type ErrorBoundaryProps } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { LiveNotices } from "../src/components/LiveNotices";
import { AuthProvider } from "../src/context/AuthContext";
import { EngineHost } from "../src/lib/engine";

/** Shown instead of a white screen when a screen crashes. */
export function ErrorBoundary({ error, retry }: ErrorBoundaryProps) {
  return (
    <View style={{ flex: 1, justifyContent: "center", padding: 24, gap: 14, backgroundColor: "#090d16" }}>
      <Text style={{ color: "#f8fafc", fontSize: 20, fontWeight: "800" }}>This screen ran into a problem</Text>
      <Text style={{ color: "#94a3b8", fontSize: 13 }}>Live games are safe on the server. ({error.message})</Text>
      <TouchableOpacity
        onPress={() => void retry()}
        style={{ backgroundColor: "#fbbf24", borderRadius: 10, padding: 14, alignItems: "center" }}
      >
        <Text style={{ color: "#090d16", fontWeight: "800" }}>Try again</Text>
      </TouchableOpacity>
    </View>
  );
}

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
      <LiveNotices />
      <EngineHost />
      <Stack
        screenOptions={{
          headerStyle: { backgroundColor: "#090d16" },
          headerTintColor: "#f8fafc",
          contentStyle: { backgroundColor: "#090d16" },
        }}
      >
        <Stack.Screen name="(tabs)" options={{ headerShown: false }} />
        <Stack.Screen name="friend/add" options={{ title: "Friend Invite" }} />
        <Stack.Screen name="game/[id]" options={{ title: "Live Game" }} />
        <Stack.Screen name="import" options={{ title: "Analyze Match" }} />
        <Stack.Screen name="repertoires" options={{ title: "Opening Repertoires" }} />
        <Stack.Screen name="endgames" options={{ title: "Endgame University" }} />
        <Stack.Screen name="vision" options={{ title: "Vision Training" }} />
        <Stack.Screen name="tournaments" options={{ title: "Tournaments" }} />
        <Stack.Screen name="dna" options={{ title: "Chess DNA & Clone Bots" }} />
        <Stack.Screen name="themes" options={{ title: "Themes & 3D Pieces" }} />
        <Stack.Screen name="hand-brain" options={{ title: "Hand & Brain (2v2)" }} />
        <Stack.Screen name="hand-brain/[id]" options={{ title: "Hand & Brain Room" }} />
        <Stack.Screen name="bughouse" options={{ title: "Bughouse (2v2)" }} />
        <Stack.Screen name="bughouse/[id]" options={{ title: "Bughouse Room" }} />
        <Stack.Screen name="offline" options={{ title: "Offline Play" }} />
      </Stack>
    </AuthProvider>
  );
}
