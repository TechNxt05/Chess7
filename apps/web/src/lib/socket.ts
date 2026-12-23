"use client";

import { io, type Socket } from "socket.io-client";
import { API_BASE } from "./api";

let socket: Socket | null = null;

/** The shared connection. It connects on first use and reconnects by itself. */
export function getChess7Socket(): Socket {
  if (!socket) {
    socket = io(API_BASE, {
      autoConnect: false,
      transports: ["websocket", "polling"],
      reconnectionDelay: 500,
      reconnectionDelayMax: 4000,
      // Read at every (re)connect, so a login or logout is always picked up.
      auth: (cb) => {
        let token: string | null = null;
        try {
          token = localStorage.getItem("chess7_token");
        } catch {
          // storage blocked: connect as a guest
        }
        cb(token ? { token } : {});
      },
    });
  }
  if (typeof window !== "undefined" && !socket.active) socket.connect();
  return socket;
}

/** Resolves once connected, or rejects after a few seconds (the free server may be waking up). */
export function waitForSocket(timeoutMs = 15_000): Promise<Socket> {
  const s = getChess7Socket();
  if (s.connected) return Promise.resolve(s);
  return new Promise((resolve, reject) => {
    const done = () => {
      clearTimeout(timer);
      resolve(s);
    };
    const timer = setTimeout(() => {
      s.off("connect", done);
      reject(new Error("Could not reach the game server. Please check your connection and try again."));
    }, timeoutMs);
    s.once("connect", done);
  });
}

export function reconnectChess7SocketWithAuth() {
  const s = getChess7Socket();
  s.disconnect();
  s.connect();
}
