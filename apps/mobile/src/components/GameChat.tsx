import React, { useEffect, useState } from "react";
import { StyleSheet, Text, TextInput, TouchableOpacity, View } from "react-native";
import { getMobileSocket } from "../lib/socket";

export interface ChatMessage {
  id: string;
  sender: string;
  text: string;
}

export function GameChat({ gameId, sender, initial }: { gameId: string; sender: string; initial: ChatMessage[] }) {
  const [live, setLive] = useState<ChatMessage[]>([]);
  const [text, setText] = useState("");

  useEffect(() => {
    const socket = getMobileSocket();
    const onChat = (msg: ChatMessage) => setLive((prev) => [...prev, msg]);
    socket.on("game:chat_message", onChat);
    return () => void socket.off("game:chat_message", onChat);
  }, []);

  const known = new Set(initial.map((m) => m.id));
  const messages = [...initial, ...live.filter((m) => !known.has(m.id))].slice(-20);
  const submit = () => {
    if (!text.trim()) return;
    getMobileSocket().emit("game:chat", { gameId, sender, text: text.trim() });
    setText("");
  };

  return (
    <View style={styles.card}>
      <Text style={styles.title}>Chat</Text>
      {messages.map((m) => (
        <Text key={m.id} style={styles.message}>
          <Text style={styles.sender}>{m.sender}: </Text>
          {m.text}
        </Text>
      ))}
      <View style={styles.row}>
        <TextInput
          value={text}
          onChangeText={setText}
          onSubmitEditing={submit}
          placeholder="Say something..."
          placeholderTextColor="#64748b"
          maxLength={240}
          returnKeyType="send"
          style={styles.input}
        />
        <TouchableOpacity style={styles.btn} onPress={submit}>
          <Text style={styles.btnText}>Send</Text>
        </TouchableOpacity>
      </View>
    </View>
  );
}

const styles = StyleSheet.create({
  card: { backgroundColor: "#111722", borderRadius: 10, padding: 12, gap: 6 },
  title: { color: "#f8fafc", fontSize: 13, fontWeight: "700" },
  message: { color: "#cbd5e1", fontSize: 13 },
  sender: { color: "#fbbf24", fontWeight: "700" },
  row: { flexDirection: "row", gap: 8 },
  input: { flex: 1, backgroundColor: "#182030", borderRadius: 8, paddingHorizontal: 12, minHeight: 44, color: "#f8fafc" },
  btn: { backgroundColor: "#1e293b", borderRadius: 8, paddingHorizontal: 16, justifyContent: "center" },
  btnText: { color: "#f8fafc", fontWeight: "700", fontSize: 13 },
});
