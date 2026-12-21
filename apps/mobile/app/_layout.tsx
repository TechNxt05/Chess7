import React from "react";
import { Stack } from "expo-router";
import { StatusBar } from "expo-status-bar";
import { AuthProvider } from "../src/context/AuthContext";

export default function RootLayout() {
  return (
    <AuthProvider>
      <StatusBar style="light" />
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
        <Stack.Screen name="offline" options={{ title: "Offline Play" }} />
      </Stack>
    </AuthProvider>
  );
}
