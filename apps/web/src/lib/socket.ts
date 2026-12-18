"use client";

import { io, type Socket } from "socket.io-client";
import { API_BASE } from "./api";

let socket: Socket | null = null;

export function getChess7Socket(): Socket {
  const token = typeof window !== "undefined" ? localStorage.getItem("chess7_token") : null;
  if (!socket) {
    socket = io(API_BASE, {
      autoConnect: false,
      transports: ["websocket", "polling"],
      auth: token ? { token } : undefined,
    });
  } else {
    socket.auth = token ? { token } : {};
  }
  return socket;
}

export function reconnectChess7SocketWithAuth() {
  const s = getChess7Socket();
  if (s.connected) {
    s.disconnect();
  }
  s.connect();
}
