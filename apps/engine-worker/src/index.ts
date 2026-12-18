import fs from "node:fs";
import Fastify from "fastify";
import { Chess } from "chess.js";
import {
  analyzeWithBerserk,
  analyzeWithLc0,
  analyzeWithStockfish,
} from "@chess7/engine-adapters";
import type { LabHardwareProfile, LabModelId } from "@chess7/shared-types";

const app = Fastify({ logger: true });

function binaryExists(p?: string): boolean {
  if (!p?.trim()) return false;
  try {
    return fs.existsSync(p.trim());
  } catch {
    return false;
  }
}

function getHardwareProfile(): LabHardwareProfile {
  return process.env.ENGINE_HARDWARE_PROFILE === "gpu" ? "gpu" : "cpu";
}

app.get("/health", async () => {
  const sfOk = binaryExists(process.env.STOCKFISH_PATH);
  const lc0Ok = binaryExists(process.env.LC0_PATH) && binaryExists(process.env.LC0_WEIGHTS_PATH);
  const maiaOk = binaryExists(process.env.LC0_PATH) && binaryExists(process.env.MAIA_WEIGHTS_PATH);
  const berserkOk = binaryExists(process.env.BERSERK_PATH);

  const engines: Partial<Record<LabModelId, { available: boolean; reason?: string }>> = {
    "stockfish-native": {
      available: sfOk,
      reason: sfOk ? undefined : "STOCKFISH_PATH not configured or binary missing",
    },
    lc0: {
      available: lc0Ok,
      reason: lc0Ok ? undefined : "LC0_PATH or LC0_WEIGHTS_PATH missing",
    },
    maia: {
      available: maiaOk,
      reason: maiaOk ? undefined : "LC0_PATH or MAIA_WEIGHTS_PATH missing",
    },
    berserk: {
      available: berserkOk,
      reason: berserkOk ? undefined : "BERSERK_PATH not configured or binary missing",
    },
  };

  return {
    ok: true,
    service: "chess7-engine-worker",
    hardwareProfile: getHardwareProfile(),
    engines,
  };
});

app.post("/analyze", async (req, reply) => {
  const expectedSecret = process.env.WORKER_SHARED_SECRET?.trim();
  if (expectedSecret) {
    const provided = req.headers["x-worker-secret"];
    if (provided !== expectedSecret) {
      return reply.code(401).send({ error: "Unauthorized worker request" });
    }
  }

  const body = (req.body ?? {}) as {
    fen?: string;
    modelId?: LabModelId;
    movetimeMs?: number;
    depth?: number;
    multiPv?: number;
  };

  if (!body.fen) {
    return reply.code(400).send({ error: "fen is required" });
  }

  try {
    new Chess(body.fen);
  } catch {
    return reply.code(400).send({ error: "Invalid FEN" });
  }

  const modelId = body.modelId ?? "stockfish-native";
  const hardwareProfile = getHardwareProfile();
  const threads = Math.max(1, Math.min(8, Number(process.env.ENGINE_THREADS || 2)));
  const hashMb = Math.max(16, Math.min(1024, Number(process.env.ENGINE_HASH_MB || 64)));
  const movetimeMs = Math.max(100, Math.min(10000, Number(body.movetimeMs || 800)));
  const multiPv = Math.max(1, Math.min(5, Number(body.multiPv || 3)));

  if (modelId === "stockfish-native") {
    const sfPath = process.env.STOCKFISH_PATH?.trim();
    if (!binaryExists(sfPath)) {
      return reply.code(503).send({ error: "STOCKFISH_PATH not configured on engine worker" });
    }
    return analyzeWithStockfish({
      binaryPath: sfPath!,
      fen: body.fen,
      movetimeMs,
      depth: body.depth ? Math.min(24, Math.max(1, body.depth)) : undefined,
      multiPv,
      threads,
      hashMb,
    });
  }

  if (modelId === "lc0" || modelId === "maia") {
    const weightsPath =
      modelId === "maia" ? process.env.MAIA_WEIGHTS_PATH : process.env.LC0_WEIGHTS_PATH;
    return analyzeWithLc0({
      binaryPath: process.env.LC0_PATH,
      weightsPath,
      fen: body.fen,
      modelId,
      hardwareProfile,
      backend: process.env.LC0_BACKEND,
      movetimeMs,
      multiPv,
      threads,
    });
  }

  if (modelId === "berserk") {
    return analyzeWithBerserk({
      binaryPath: process.env.BERSERK_PATH,
      fen: body.fen,
      movetimeMs,
      depth: body.depth ? Math.min(24, Math.max(1, body.depth)) : undefined,
      multiPv,
      threads,
      hashMb,
    });
  }

  return reply.code(400).send({ error: `Unsupported worker model: ${modelId}` });
});

const PORT = Number(process.env.WORKER_PORT || 4002);
await app.listen({ port: PORT, host: "0.0.0.0" });
