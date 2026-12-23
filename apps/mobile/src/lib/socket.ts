import { io, type Socket } from "socket.io-client";
import { API_BASE, getStoredToken } from "./api";

let socketInstance: Socket | null = null;

/** The app's one live connection. It reconnects by itself and signs in with the current token. */
export function getMobileSocket(): Socket {
  socketInstance ??= io(API_BASE, {
    transports: ["websocket"],
    // Read on every (re)connect, so signing in or out never leaves an old identity behind.
    auth: (cb) => void getStoredToken().then((token) => cb(token ? { token } : {})),
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
  });
  return socketInstance;
}

/** Reconnects as the current account. Screens keep their listeners. */
export function reconnectMobileSocketWithAuth(): void {
  getMobileSocket().disconnect().connect();
}

/** Resolves once connected, for requests that must name a live socket. */
export function waitForMobileSocket(timeoutMs = 60_000): Promise<Socket> {
  const socket = getMobileSocket();
  if (socket.connected) return Promise.resolve(socket);
  return new Promise((resolve, reject) => {
    const onConnect = () => {
      clearTimeout(timer);
      resolve(socket);
    };
    const timer = setTimeout(() => {
      socket.off("connect", onConnect);
      reject(new Error("Could not reach the game server. Check your connection and try again."));
    }, timeoutMs);
    socket.once("connect", onConnect);
  });
}
