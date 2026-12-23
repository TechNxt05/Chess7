import type { Server, Socket } from "socket.io";

/**
 * Registers a socket handler that can never take the process down: a missing or non-object payload
 * becomes `{}`, and sync/async errors are logged instead of being thrown out of the listener.
 */
export function safeOn<T extends object>(
  socket: Socket,
  event: string,
  handler: (payload: Partial<T>) => void | Promise<void>
): void {
  const report = (err: unknown) =>
    console.error(`[socket] ${event} failed:`, err instanceof Error ? err.stack ?? err.message : err);
  socket.on(event, (raw: unknown) => {
    const payload = (raw && typeof raw === "object" ? raw : {}) as Partial<T>;
    try {
      const res = handler(payload);
      if (res instanceof Promise) res.catch(report);
    } catch (err) {
      report(err);
    }
  });
}

/** Drops events from a socket that floods the server (normal play is a few events per second). */
export function installFloodGuard(io: Server, maxEvents = 150, windowMs = 5000): void {
  io.on("connection", (socket) => {
    let count = 0;
    let resetAt = 0;
    socket.use((_packet, next) => {
      const now = Date.now();
      if (now > resetAt) {
        count = 0;
        resetAt = now + windowMs;
      }
      count += 1;
      if (count <= maxEvents) next();
    });
  });
}
