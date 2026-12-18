import { io, type Socket } from "socket.io-client";
import { API_BASE, getStoredToken } from "./api";

let socketInstance: Socket | null = null;

export async function getMobileSocket(): Promise<Socket> {
  if (socketInstance) return socketInstance;
  const token = await getStoredToken();
  socketInstance = io(API_BASE, {
    transports: ["websocket"],
    auth: token ? { token } : undefined,
    reconnection: true,
    reconnectionAttempts: Infinity,
    reconnectionDelay: 1500,
  });
  return socketInstance;
}

export async function reconnectMobileSocketWithAuth(): Promise<Socket> {
  if (socketInstance) {
    socketInstance.disconnect();
    socketInstance = null;
  }
  return getMobileSocket();
}
