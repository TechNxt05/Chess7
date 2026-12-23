import type { AddressInfo } from "node:net";
import { io as connect, type Socket } from "socket.io-client";
import { createApp } from "../src/app.js";

export async function startServer() {
  const server = await createApp({ logger: false });
  await server.app.listen({ port: 0, host: "127.0.0.1" });
  const url = `http://127.0.0.1:${(server.app.server.address() as AddressInfo).port}`;
  const sockets: Socket[] = [];

  async function client(token?: string) {
    const socket = connect(url, { transports: ["websocket"], forceNew: true, auth: token ? { token } : {} });
    sockets.push(socket);
    await new Promise<void>((r) => socket.once("connect", () => r()));
    return socket;
  }

  async function api<T = any>(path: string, opts: { method?: string; body?: unknown; token?: string; json?: boolean } = {}) {
    const res = await fetch(url + path, {
      method: opts.method ?? (opts.body ? "POST" : "GET"),
      headers: {
        ...(opts.body || opts.json ? { "Content-Type": "application/json" } : {}),
        ...(opts.token ? { Authorization: `Bearer ${opts.token}` } : {}),
      },
      body: opts.body ? JSON.stringify(opts.body) : undefined,
    });
    return { status: res.status, body: (await res.json()) as T };
  }

  return {
    ...server,
    url,
    client,
    api,
    async stop() {
      for (const s of sockets) s.disconnect();
      await server.service.flushAll();
      server.io.disconnectSockets(true);
      await server.app.close();
    },
  };
}

/** Resolves with the next payload of `event` that passes `ok`. */
export function next<T = any>(socket: Socket, event: string, ok: (p: T) => boolean = () => true, ms = 4000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => {
      socket.off(event, on);
      reject(new Error(`no matching "${event}" within ${ms}ms`));
    }, ms);
    const on = (p: T) => {
      if (!ok(p)) return;
      clearTimeout(timer);
      socket.off(event, on);
      resolve(p);
    };
    socket.on(event, on);
  });
}

export const sleep = (ms: number) => new Promise((r) => setTimeout(r, ms));
