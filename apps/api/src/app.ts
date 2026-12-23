import Fastify from "fastify";
import cors from "@fastify/cors";
import { Server } from "socket.io";
import { registerAccountRoutes } from "./account/routes.js";
import { registerBughouseRoutes } from "./bughouse/routes.js";
import { registerDnaAndCustomBotRoutes } from "./dna/routes.js";
import { registerGameRoutes } from "./game/routes.js";
import { createGameService } from "./game/service.js";
import { registerHandBrainRoutes } from "./handBrain/routes.js";
import { registerLabRoutes } from "./lab/routes.js";
import { verifyToken } from "./lib/auth.js";
import { clientIp, createRateLimiter, installHttpDefaults } from "./lib/http.js";
import { installFloodGuard } from "./lib/socketSafe.js";
import { registerMasterGamesRoutes } from "./masterGames/routes.js";
import { createPresence } from "./presence.js";
import { ensurePuzzlesSeeded } from "./puzzles/importLichessCsv.js";
import { registerPersonalPuzzleRoutes } from "./puzzles/personalRoutes.js";
import { registerPuzzleRoutes } from "./puzzles/routes.js";
import { registerRepertoireRoutes } from "./repertoires/routes.js";
import { registerTournamentRoutes } from "./tournaments/routes.js";

function allowedOrigins(): true | string[] {
  const configured = (process.env.CORS_ORIGIN || "*").trim();
  if (configured === "*") return true;
  return Array.from(
    new Set([
      ...configured.split(",").map((o) => o.trim().replace(/\/+$/, "")).filter(Boolean),
      "https://chess7-one.vercel.app",
      "http://localhost:3000",
    ])
  );
}

export async function createApp(opts: { logger?: boolean } = {}) {
  const app = Fastify({ logger: opts.logger ?? true });
  const origin = allowedOrigins();
  installHttpDefaults(app);
  await app.register(cors, {
    origin,
    methods: ["GET", "POST", "PUT", "PATCH", "DELETE", "OPTIONS"],
    credentials: true,
  });

  const io = new Server(app.server, {
    cors: { origin, credentials: true },
    // Notice a dead phone connection in about 20 seconds instead of 45.
    pingInterval: 10_000,
    pingTimeout: 10_000,
    maxHttpBufferSize: 100_000,
  });
  io.use((socket, next) => {
    socket.data.user = verifyToken((socket.handshake.auth as { token?: unknown } | undefined)?.token);
    next();
  });
  installFloodGuard(io);

  const presence = createPresence(io);
  const service = createGameService(io, presence);

  app.get("/api/health", async () => ({ ok: true, service: "chess7-api" }));
  // Crashes seen by visitors, written to the server log so they can be found and fixed.
  const errorLimit = createRateLimiter(10, 60_000);
  app.post("/api/client-errors", { bodyLimit: 8_192 }, async (req, reply) => {
    if (errorLimit.allow(clientIp(req))) {
      const body = (req.body ?? {}) as Record<string, unknown>;
      const text = (key: string, max: number) => (typeof body[key] === "string" ? (body[key] as string).slice(0, max) : undefined);
      req.log.error(
        { clientError: { name: text("name", 80), message: text("message", 500), digest: text("digest", 80), path: text("path", 200), stack: text("stack", 2000) } },
        "client error"
      );
    }
    return reply.code(204).send();
  });
  registerAccountRoutes(app, presence);
  registerGameRoutes(app, service);
  const tournaments = registerTournamentRoutes(app, io, service, presence);
  await registerLabRoutes(app, io);
  await registerHandBrainRoutes(app, io);
  await registerBughouseRoutes(app, io);
  await registerMasterGamesRoutes(app);
  await registerPuzzleRoutes(app);
  await registerRepertoireRoutes(app);
  await registerDnaAndCustomBotRoutes(app);
  await registerPersonalPuzzleRoutes(app);

  return {
    app,
    io,
    service,
    /** Picks up the games and tournaments that were being played. */
    async bootstrap(options: { seedPuzzles?: boolean } = {}) {
      if (options.seedPuzzles !== false) void ensurePuzzlesSeeded();
      await service.restoreLiveGames();
      await tournaments.resume();
    },
  };
}
