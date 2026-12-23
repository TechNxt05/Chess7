import { createApp } from "./app.js";
import { closeDb } from "./db/index.js";
import { runMigrations } from "./db/migrate.js";

// Before anything is served: if this fails the new version does not start, and the host keeps the old one.
await runMigrations();

const { app, io, service, bootstrap } = await createApp();

// A bug in one game must not end everyone else's: log it and keep serving.
process.on("unhandledRejection", (err) => app.log.error({ err }, "unhandled rejection"));

const port = Number(process.env.PORT || 4001);
await app.listen({ port, host: "0.0.0.0" });
bootstrap().catch((err) => app.log.error({ err }, "startup work failed"));

let stopping = false;
async function shutdown(signal: string) {
  if (stopping) return;
  stopping = true;
  app.log.info(`${signal} received: saving games in progress`);
  // Hosts usually allow about 30 seconds before killing the process.
  setTimeout(() => process.exit(1), 20_000).unref();
  await service.flushAll().catch((err) => app.log.error({ err }, "final save failed"));
  io.disconnectSockets(true);
  await app.close().catch(() => undefined);
  await closeDb().catch(() => undefined);
  process.exit(0);
}
process.on("SIGTERM", () => void shutdown("SIGTERM"));
process.on("SIGINT", () => void shutdown("SIGINT"));
