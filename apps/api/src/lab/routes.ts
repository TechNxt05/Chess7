import type { FastifyInstance } from "fastify";
import type { Server } from "socket.io";
import { Chess } from "chess.js";
import { desc, eq } from "drizzle-orm";
import {
  callGroundedChessCoach,
  evaluateHybridDecision,
} from "@chess7/ai-orchestrator";
import {
  computePercentile,
  estimateEloWithCI,
  generateRoundRobinPairings,
} from "@chess7/benchmarking";
import { analyzeWithJev, analyzeWithLaya } from "@chess7/decision-models";
import { summarizeComparison } from "@chess7/evaluation";
import type {
  LabAnalyzeRequest,
  LabCandidateMove,
  LabCoachRequest,
  LabHybridPolicy,
  LabModelAnalysisResult,
  LabModelId,
} from "@chess7/shared-types";
import { db } from "../db/index.js";
import {
  labBattles,
  labBenchmarkResults,
  labBenchmarks,
  labDisagreements,
  labProviderUsage,
  labTournamentPlayers,
  labTournaments,
} from "../db/schema.js";
import { getAuthUser } from "../lib/auth.js";
import {
  LAB_MODEL_DEFINITIONS,
  checkModelHealth,
  getHardwareProfile,
  getProviderStatuses,
  isLabAdminUser,
} from "./registry.js";

async function analyzeWithLichessCloud(
  fen: string,
  multiPv: number
): Promise<LabModelAnalysisResult> {
  const started = Date.now();
  try {
    const chess = new Chess(fen);
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3500);
    const url = `https://lichess.org/api/cloud-eval?fen=${encodeURIComponent(fen)}&multiPv=${multiPv}`;
    const res = await fetch(url, {
      signal: controller.signal,
      headers: { Accept: "application/json" },
    });
    clearTimeout(timeout);

    if (!res.ok) {
      return {
        modelId: "lichess-cloud",
        modelName: "Lichess Cloud Evaluation",
        category: "CLOUD_REFERENCE",
        status: "UNAVAILABLE",
        selectedMoveUci: null,
        selectedMoveSan: null,
        candidates: [],
        cp: null,
        mate: null,
        winPctWhite: null,
        depth: null,
        nodes: null,
        nps: null,
        latencyMs: Date.now() - started,
        costUsd: 0,
        error: res.status === 404 ? "Position not in Lichess cloud cache" : `Lichess API ${res.status}`,
      };
    }

    const data = (await res.json()) as {
      depth?: number;
      knodes?: number;
      pvs?: Array<{ moves?: string; cp?: number; mate?: number }>;
    };

    const candidates: LabCandidateMove[] = (data.pvs ?? []).flatMap((pv) => {
      const pvUci = (pv.moves ?? "").trim().split(/\s+/).filter(Boolean);
      if (pvUci.length === 0) return [];
      const firstUci = pvUci[0];
      let firstSan = firstUci;
      try {
        const clone = new Chess(chess.fen());
        const m = clone.move({
          from: firstUci.slice(0, 2),
          to: firstUci.slice(2, 4),
          promotion: firstUci.length > 4 ? firstUci[4] : undefined,
        });
        if (m) firstSan = m.san;
      } catch {
        // fallback to UCI
      }
      const cp = typeof pv.cp === "number" ? pv.cp : null;
      const mate = typeof pv.mate === "number" ? pv.mate : null;
      const winPctWhite =
        mate !== null
          ? mate > 0
            ? 99.9
            : 0.1
          : cp !== null
            ? Math.round((50 + 50 * (2 / (1 + Math.exp(-0.00368208 * cp)) - 1)) * 10) / 10
            : 50;

      return [
        {
          uci: firstUci,
          san: firstSan,
          cp,
          mate,
          winPctWhite,
          pvUci,
          depth: data.depth,
          nodes: data.knodes ? data.knodes * 1000 : undefined,
        },
      ];
    });

    const top = candidates[0];
    return {
      modelId: "lichess-cloud",
      modelName: "Lichess Cloud Evaluation",
      category: "CLOUD_REFERENCE",
      status: "OK",
      selectedMoveUci: top?.uci ?? null,
      selectedMoveSan: top?.san ?? null,
      candidates,
      cp: top?.cp ?? null,
      mate: top?.mate ?? null,
      winPctWhite: top?.winPctWhite ?? null,
      depth: data.depth ?? null,
      nodes: data.knodes ? data.knodes * 1000 : null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
    };
  } catch (err) {
    return {
      modelId: "lichess-cloud",
      modelName: "Lichess Cloud Evaluation",
      category: "CLOUD_REFERENCE",
      status: "ERROR",
      selectedMoveUci: null,
      selectedMoveSan: null,
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
      error: err instanceof Error ? err.message : "Lichess Cloud Eval failed",
    };
  }
}

async function analyzeViaWorker(
  modelId: LabModelId,
  body: LabAnalyzeRequest,
  username?: string | null
): Promise<LabModelAnalysisResult> {
  const started = Date.now();
  const adminRestrictionEnabled = Boolean(process.env.LAB_ADMIN_USERNAMES?.trim());
  if (adminRestrictionEnabled && !isLabAdminUser(username)) {
    return {
      modelId,
      modelName: modelId,
      category: "SEARCH_ENGINE",
      status: "UNAVAILABLE",
      selectedMoveUci: null,
      selectedMoveSan: null,
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
      error: "Restricted to lab admin accounts in public deployment",
    };
  }

  const workerUrl = process.env.ENGINE_WORKER_URL?.trim();
  if (!workerUrl) {
    return {
      modelId,
      modelName: modelId,
      category: "SEARCH_ENGINE",
      status: "UNAVAILABLE",
      selectedMoveUci: null,
      selectedMoveSan: null,
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
      error: "ENGINE_WORKER_URL not configured",
    };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 15000);
    const secret = process.env.WORKER_SHARED_SECRET?.trim();
    const res = await fetch(`${workerUrl.replace(/\/$/, "")}/analyze`, {
      method: "POST",
      signal: controller.signal,
      headers: {
        "Content-Type": "application/json",
        ...(secret ? { "x-worker-secret": secret } : {}),
      },
      body: JSON.stringify({
        fen: body.fen,
        modelId,
        movetimeMs: body.movetimeMs,
        depth: body.depth,
        multiPv: body.multiPv,
      }),
    });
    clearTimeout(timeout);
    if (!res.ok) {
      const errBody = (await res.json().catch(() => ({}))) as { error?: string };
      return {
        modelId,
        modelName: modelId,
        category: "SEARCH_ENGINE",
        status: "ERROR",
        selectedMoveUci: null,
        selectedMoveSan: null,
        candidates: [],
        cp: null,
        mate: null,
        winPctWhite: null,
        depth: null,
        nodes: null,
        nps: null,
        latencyMs: Date.now() - started,
        costUsd: 0,
        error: errBody.error || `Worker HTTP ${res.status}`,
      };
    }
    return (await res.json()) as LabModelAnalysisResult;
  } catch (err) {
    return {
      modelId,
      modelName: modelId,
      category: "SEARCH_ENGINE",
      status: "ERROR",
      selectedMoveUci: null,
      selectedMoveSan: null,
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: Date.now() - started,
      costUsd: 0,
      error: err instanceof Error ? err.message : "Worker request failed",
    };
  }
}

export async function registerLabRoutes(app: FastifyInstance, io?: Server): Promise<void> {
  app.get("/api/lab/models", async (req) => {
    const authUser = getAuthUser(req);
    const health = await checkModelHealth(authUser?.username);
    const healthById = new Map(health.map((h) => [h.id, h]));

    return {
      hardwareProfile: getHardwareProfile(),
      isLabAdmin: isLabAdminUser(authUser?.username),
      models: LAB_MODEL_DEFINITIONS.map((m) => ({
        ...m,
        health: healthById.get(m.id),
      })),
    };
  });

  app.get("/api/lab/models/health", async (req) => {
    const authUser = getAuthUser(req);
    const health = await checkModelHealth(authUser?.username);
    return {
      hardwareProfile: getHardwareProfile(),
      checkedAt: new Date().toISOString(),
      health,
    };
  });

  app.get("/api/lab/providers/status", async (req) => {
    const authUser = getAuthUser(req);
    return {
      hardwareProfile: getHardwareProfile(),
      isLabAdmin: isLabAdminUser(authUser?.username),
      providers: getProviderStatuses(),
    };
  });

  async function runModel(
    modelId: LabModelId,
    body: LabAnalyzeRequest,
    multiPv: number,
    username?: string | null,
    userId?: string | null
  ): Promise<LabModelAnalysisResult> {
    if (modelId === "lichess-cloud") {
      return analyzeWithLichessCloud(body.fen, multiPv);
    }
    if (
      modelId === "stockfish-native" ||
      modelId === "lc0" ||
      modelId === "maia" ||
      modelId === "berserk"
    ) {
      return analyzeViaWorker(modelId, { ...body, multiPv }, username);
    }
    if (modelId === "jev") {
      const jevRes = await analyzeWithJev(body.fen, {
        apiKey: process.env.JEV_API_KEY,
        apiUrl: process.env.JEV_API_URL,
      });
      if (jevRes.status === "OK" && db) {
        const inputTokens = Number((jevRes.rawMeta?.inputTokens as number | undefined) ?? 0);
        void db
          .insert(labProviderUsage)
          .values({
            provider: "jev",
            modelName: "jev-system-1",
            inputTokens,
            outputTokens: 0,
            estimatedCostUsd: jevRes.costUsd ?? 0,
            latencyMs: jevRes.latencyMs,
            userId: userId ?? null,
          })
          .catch(() => undefined);
      }
      return jevRes;
    }
    if (modelId === "laya") {
      return analyzeWithLaya(body.fen, {
        endpointUrl: process.env.LAYA_ENDPOINT_URL,
      });
    }
    if (modelId === "stockfish-wasm") {
      return {
        modelId,
        modelName: "Stockfish 19 (Browser WASM)",
        category: "SEARCH_ENGINE",
        status: "UNAVAILABLE",
        selectedMoveUci: null,
        selectedMoveSan: null,
        candidates: [],
        cp: null,
        mate: null,
        winPctWhite: null,
        depth: null,
        nodes: null,
        nps: null,
        latencyMs: 0,
        costUsd: 0,
        error: "Stockfish WASM executes client-side in the browser",
      };
    }
    return {
      modelId,
      modelName: modelId,
      category: "DECISION_MODEL",
      status: "UNAVAILABLE",
      selectedMoveUci: null,
      selectedMoveSan: null,
      candidates: [],
      cp: null,
      mate: null,
      winPctWhite: null,
      depth: null,
      nodes: null,
      nps: null,
      latencyMs: 0,
      costUsd: 0,
      error: "Model adapter scheduled for upcoming phase",
    };
  }

  app.post("/api/lab/analyze", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as Partial<LabAnalyzeRequest>;
    if (!body.fen) {
      return reply.code(400).send({ error: "fen is required" });
    }
    let legalMovesCount = 0;
    try {
      const chess = new Chess(body.fen);
      legalMovesCount = chess.moves().length;
    } catch {
      return reply.code(400).send({ error: "Invalid FEN" });
    }

    const modelIds: LabModelId[] =
      Array.isArray(body.modelIds) && body.modelIds.length > 0
        ? body.modelIds
        : ["lichess-cloud"];
    const multiPv = Math.max(1, Math.min(5, Number(body.multiPv || 3)));

    const results = await Promise.all(
      modelIds.map((modelId) =>
        runModel(
          modelId,
          {
            fen: body.fen!,
            modelIds,
            movetimeMs: body.movetimeMs,
            depth: body.depth,
            multiPv,
          },
          multiPv,
          authUser?.username,
          authUser?.userId
        )
      )
    );

    return {
      fen: body.fen,
      legalMovesCount,
      results,
      createdAt: new Date().toISOString(),
    };
  });

  app.post("/api/lab/compare", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as Partial<LabAnalyzeRequest>;
    if (!body.fen) {
      return reply.code(400).send({ error: "fen is required" });
    }
    try {
      new Chess(body.fen);
    } catch {
      return reply.code(400).send({ error: "Invalid FEN" });
    }

    const modelIds: LabModelId[] =
      Array.isArray(body.modelIds) && body.modelIds.length > 0
        ? body.modelIds
        : ["lichess-cloud", "laya", "jev", "stockfish-native", "lc0", "berserk"];
    const multiPv = Math.max(1, Math.min(5, Number(body.multiPv || 3)));

    const results = await Promise.all(
      modelIds.map((modelId) =>
        runModel(
          modelId,
          {
            fen: body.fen!,
            modelIds,
            movetimeMs: body.movetimeMs,
            depth: body.depth,
            multiPv,
          },
          multiPv,
          authUser?.username,
          authUser?.userId
        )
      )
    );

    const summary = summarizeComparison(body.fen, results);
    if (summary.hasDisagreement && db) {
      void db
        .insert(labDisagreements)
        .values({
          fen: body.fen,
          category: "MULTI_MODEL",
          maxEvalDeltaCp: summary.maxEvalDeltaCp,
          modelsJson: results,
        })
        .catch(() => undefined);
    }
    return summary;
  });

  app.get("/api/lab/disagreements", async () => {
    if (!db) return { disagreements: [] };
    const rows = await db
      .select()
      .from(labDisagreements)
      .orderBy(desc(labDisagreements.createdAt))
      .limit(30);
    return { disagreements: rows };
  });

  // ==========================================================================
  // BATTLES, TOURNAMENTS & LEADERBOARD
  // ==========================================================================

  app.get("/api/lab/battles", async () => {
    if (!db) return { battles: [] };
    const rows = await db.select().from(labBattles).orderBy(desc(labBattles.createdAt)).limit(30);
    return { battles: rows };
  });

  app.post("/api/lab/battles", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as {
      whiteModelId?: LabModelId;
      blackModelId?: LabModelId;
      initialFen?: string;
      baseSeconds?: number;
      incrementSeconds?: number;
      movetimeMs?: number;
      pgn?: string;
      result?: string;
      resultReason?: string;
      mode?: "CLIENT_RECORD" | "SERVER_RUN";
    };

    const whiteModelId = body.whiteModelId ?? "stockfish-wasm";
    const blackModelId = body.blackModelId ?? "laya";
    const initialFen = body.initialFen || new Chess().fen();

    try {
      new Chess(initialFen);
    } catch {
      return reply.code(400).send({ error: "Invalid initialFen" });
    }

    // Client-orchestrated battles (e.g. stockfish-wasm vs any model) persist results directly
    if (body.mode === "CLIENT_RECORD" || body.result) {
      if (!db) {
        return {
          id: `local-${Date.now()}`,
          whiteModelId,
          blackModelId,
          result: body.result ?? "*",
          status: "COMPLETED",
        };
      }
      const [inserted] = await db
        .insert(labBattles)
        .values({
          whiteModelId,
          blackModelId,
          initialFen,
          baseSeconds: body.baseSeconds ?? 180,
          incrementSeconds: body.incrementSeconds ?? 2,
          status: body.result && body.result !== "*" ? "COMPLETED" : "QUEUED",
          result: body.result ?? "*",
          resultReason: body.resultReason ?? null,
          pgn: body.pgn ?? null,
          configJson: { movetimeMs: body.movetimeMs ?? 500 },
          createdBy: authUser?.userId ?? null,
          completedAt: body.result && body.result !== "*" ? new Date() : null,
        })
        .returning();
      return inserted;
    }

    if (!db) {
      return reply.code(503).send({ error: "Database not configured for server-side battle persistence" });
    }

    const [battle] = await db
      .insert(labBattles)
      .values({
        whiteModelId,
        blackModelId,
        initialFen,
        baseSeconds: body.baseSeconds ?? 180,
        incrementSeconds: body.incrementSeconds ?? 2,
        status: "LIVE",
        result: "*",
        configJson: { movetimeMs: body.movetimeMs ?? 500 },
        createdBy: authUser?.userId ?? null,
      })
      .returning();

    // Run server-side battle asynchronously without blocking HTTP response
    void (async () => {
      const chess = new Chess(initialFen);
      const movetimeMs = Math.max(150, Math.min(3000, body.movetimeMs ?? 500));
      let plies = 0;

      while (!chess.isGameOver() && plies < 160) {
        const currentModel = chess.turn() === "w" ? whiteModelId : blackModelId;
        const moveRes = await runModel(
          currentModel,
          { fen: chess.fen(), modelIds: [currentModel], movetimeMs, multiPv: 1 },
          1,
          authUser?.username,
          authUser?.userId
        );
        if (moveRes.status !== "OK" || !moveRes.selectedMoveUci) {
          await db!
            .update(labBattles)
            .set({
              status: "ABORTED",
              result: "*",
              resultReason: `${currentModel} unavailable: ${moveRes.error ?? "error"}`,
              pgn: chess.pgn(),
              completedAt: new Date(),
            })
            .where(eq(labBattles.id, battle.id));
          io?.emit("lab:battle_update", { battleId: battle.id, status: "ABORTED", fen: chess.fen() });
          return;
        }
        const uci = moveRes.selectedMoveUci;
        const m = chess.move({
          from: uci.slice(0, 2),
          to: uci.slice(2, 4),
          promotion: uci.length > 4 ? uci[4] : undefined,
        });
        if (!m) break;
        plies += 1;
        io?.emit("lab:battle_update", {
          battleId: battle.id,
          status: "LIVE",
          fen: chess.fen(),
          pgn: chess.pgn(),
          lastMoveSan: m.san,
        });
      }

      const finalResult = chess.isCheckmate()
        ? chess.turn() === "w"
          ? "0-1"
          : "1-0"
        : chess.isDraw() || plies >= 160
          ? "1/2-1/2"
          : "*";
      const reason = chess.isCheckmate()
        ? "Checkmate"
        : chess.isStalemate()
          ? "Stalemate"
          : chess.isThreefoldRepetition()
            ? "Repetition"
            : chess.isInsufficientMaterial()
              ? "Insufficient Material"
              : plies >= 160
                ? "Move limit"
                : "Completed";

      await db!
        .update(labBattles)
        .set({
          status: "COMPLETED",
          result: finalResult,
          resultReason: reason,
          pgn: chess.pgn(),
          completedAt: new Date(),
        })
        .where(eq(labBattles.id, battle.id));

      io?.emit("lab:battle_update", {
        battleId: battle.id,
        status: "COMPLETED",
        result: finalResult,
        resultReason: reason,
        fen: chess.fen(),
        pgn: chess.pgn(),
      });
    })();

    return battle;
  });

  app.get("/api/lab/tournaments", async () => {
    if (!db) return { tournaments: [] };
    const rows = await db
      .select()
      .from(labTournaments)
      .orderBy(desc(labTournaments.createdAt))
      .limit(20);
    const players = await db.select().from(labTournamentPlayers);
    const byTournament = new Map<string, typeof players>();
    for (const p of players) {
      const arr = byTournament.get(p.tournamentId) ?? [];
      arr.push(p);
      byTournament.set(p.tournamentId, arr);
    }
    return {
      tournaments: rows.map((t) => ({
        ...t,
        players: byTournament.get(t.id) ?? [],
      })),
    };
  });

  app.post("/api/lab/tournaments", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as {
      name?: string;
      format?: string;
      modelIds?: LabModelId[];
      rounds?: number;
      baseSeconds?: number;
      incrementSeconds?: number;
      doubleRoundRobin?: boolean;
    };

    const modelIds = body.modelIds ?? ["stockfish-wasm", "laya"];
    if (modelIds.length < 2) {
      return reply.code(400).send({ error: "Select at least 2 competitors" });
    }

    const pairings = generateRoundRobinPairings(modelIds, body.doubleRoundRobin ?? true);

    if (!db) {
      return {
        id: `local-tourney-${Date.now()}`,
        name: body.name || "Chess Lab Experiment",
        format: body.format || "ROUND_ROBIN",
        pairings,
        players: modelIds.map((id) => ({ modelId: id, score: 0, wins: 0, losses: 0, draws: 0 })),
      };
    }

    const [created] = await db
      .insert(labTournaments)
      .values({
        name: body.name || "Chess Lab Experiment",
        format: body.format || "ROUND_ROBIN",
        rounds: body.rounds ?? pairings.length,
        baseSeconds: body.baseSeconds ?? 180,
        incrementSeconds: body.incrementSeconds ?? 2,
        status: "UPCOMING",
        configJson: { modelIds, pairings },
        createdBy: authUser?.userId ?? null,
      })
      .returning();

    const playerRows = await db
      .insert(labTournamentPlayers)
      .values(
        modelIds.map((id) => ({
          tournamentId: created.id,
          modelId: id,
          displayName: id,
        }))
      )
      .returning();

    return { ...created, pairings, players: playerRows };
  });

  app.get("/api/lab/leaderboard", async () => {
    if (!db) return { leaderboard: [] };
    const battles = await db.select().from(labBattles);
    const stats = new Map<
      string,
      { modelId: string; wins: number; draws: number; losses: number; asWhite: number; asBlack: number }
    >();

    const ensure = (id: string) => {
      let s = stats.get(id);
      if (!s) {
        s = { modelId: id, wins: 0, draws: 0, losses: 0, asWhite: 0, asBlack: 0 };
        stats.set(id, s);
      }
      return s;
    };

    for (const b of battles) {
      if (b.status !== "COMPLETED") continue;
      const w = ensure(b.whiteModelId);
      const bl = ensure(b.blackModelId);
      w.asWhite += 1;
      bl.asBlack += 1;
      if (b.result === "1-0") {
        w.wins += 1;
        bl.losses += 1;
      } else if (b.result === "0-1") {
        w.losses += 1;
        bl.wins += 1;
      } else if (b.result === "1/2-1/2") {
        w.draws += 1;
        bl.draws += 1;
      }
    }

    const leaderboard = Array.from(stats.values())
      .map((s) => {
        const est = estimateEloWithCI(s.wins, s.draws, s.losses, 1500);
        return {
          ...s,
          games: s.wins + s.draws + s.losses,
          ...est,
        };
      })
      .sort((a, b) => b.elo - a.elo);

    return { leaderboard };
  });

  // ==========================================================================
  // BENCHMARKS, HYBRID AI & GROUNDED AI COACH
  // ==========================================================================

  app.get("/api/lab/benchmarks", async () => {
    if (!db) return { benchmarks: [] };
    const rows = await db.select().from(labBenchmarks).orderBy(desc(labBenchmarks.createdAt)).limit(20);
    return { benchmarks: rows };
  });

  app.post("/api/lab/benchmarks", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as {
      name?: string;
      mode?: string;
      modelIds?: LabModelId[];
      positions?: Array<{ fen: string; referenceMoveUci?: string }>;
      clientResults?: Array<{
        modelId: string;
        fen: string;
        selectedMoveUci: string | null;
        referenceMoveUci?: string | null;
        evalRegretCp?: number | null;
        latencyMs: number;
        costUsd?: number | null;
      }>;
    };

    if (Array.isArray(body.clientResults) && body.clientResults.length > 0) {
      const latencies = body.clientResults.map((r) => r.latencyMs);
      const agreementCount = body.clientResults.filter(
        (r) => r.referenceMoveUci && r.selectedMoveUci === r.referenceMoveUci
      ).length;
      const summary = {
        totalSamples: body.clientResults.length,
        top1AgreementPct: Math.round((agreementCount / body.clientResults.length) * 1000) / 10,
        p50LatencyMs: computePercentile(latencies, 50),
        p95LatencyMs: computePercentile(latencies, 95),
        p99LatencyMs: computePercentile(latencies, 99),
      };

      if (!db) {
        return {
          id: `local-bench-${Date.now()}`,
          name: body.name || "Benchmark Run",
          mode: body.mode || "FIXED_POSITION",
          status: "COMPLETED",
          summaryJson: summary,
          results: body.clientResults,
        };
      }

      const [bench] = await db
        .insert(labBenchmarks)
        .values({
          name: body.name || "Benchmark Run",
          mode: body.mode || "FIXED_POSITION",
          status: "COMPLETED",
          configJson: { modelIds: body.modelIds ?? [] },
          summaryJson: summary,
          createdBy: authUser?.userId ?? null,
          completedAt: new Date(),
        })
        .returning();

      await db.insert(labBenchmarkResults).values(
        body.clientResults.map((r) => ({
          benchmarkId: bench.id,
          modelId: r.modelId,
          fen: r.fen,
          selectedMoveUci: r.selectedMoveUci,
          referenceMoveUci: r.referenceMoveUci ?? null,
          evalRegretCp: r.evalRegretCp ?? null,
          latencyMs: r.latencyMs,
          costUsd: r.costUsd ?? 0,
          metricsJson: {},
        }))
      );

      return { ...bench, summaryJson: summary };
    }

    return reply.code(400).send({ error: "clientResults array is required" });
  });

  app.post("/api/lab/hybrid/run", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as {
      fen?: string;
      policy?: LabHybridPolicy;
      primaryResult?: LabModelAnalysisResult;
      verifierResult?: LabModelAnalysisResult;
    };

    if (!body.fen || !body.policy) {
      return reply.code(400).send({ error: "fen and policy are required" });
    }
    try {
      new Chess(body.fen);
    } catch {
      return reply.code(400).send({ error: "Invalid FEN" });
    }

    const primary =
      body.primaryResult ??
      (await runModel(
        body.policy.primaryModel,
        { fen: body.fen, modelIds: [body.policy.primaryModel], multiPv: 3 },
        3,
        authUser?.username,
        authUser?.userId
      ));

    const verifier =
      body.verifierResult ??
      (body.policy.verifierModel
        ? await runModel(
            body.policy.verifierModel,
            { fen: body.fen, modelIds: [body.policy.verifierModel], multiPv: 3 },
            3,
            authUser?.username,
            authUser?.userId
          )
        : null);

    const decision = evaluateHybridDecision(body.policy, primary, verifier);
    return {
      fen: body.fen,
      primary,
      verifier,
      decision,
    };
  });

  app.post("/api/lab/coach", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as Partial<LabCoachRequest>;
    if (!body.fen || !body.question || !body.provider) {
      return reply.code(400).send({ error: "fen, provider, and question are required" });
    }
    try {
      new Chess(body.fen);
    } catch {
      return reply.code(400).send({ error: "Invalid FEN" });
    }

    const coachRes = await callGroundedChessCoach(
      {
        fen: body.fen,
        provider: body.provider,
        question: body.question,
        playedMoveSan: body.playedMoveSan,
        engineEvalSummary: body.engineEvalSummary,
      },
      {
        geminiKey: process.env.GEMINI_API_KEY,
        groqKey: process.env.GROQ_API_KEY,
        openrouterKey: process.env.OPENROUTER_API_KEY,
      }
    );

    if (coachRes.ok && db) {
      void db
        .insert(labProviderUsage)
        .values({
          provider: coachRes.provider,
          modelName: coachRes.model,
          inputTokens: coachRes.inputTokens ?? 0,
          outputTokens: coachRes.outputTokens ?? 0,
          estimatedCostUsd: 0,
          latencyMs: coachRes.latencyMs,
          userId: authUser?.userId ?? null,
        })
        .catch(() => undefined);
    }

    return coachRes;
  });

  // In-memory LRU cache & rate limiter for AI Battle Broadcast Commentary
  const broadcastCache = new Map<string, { commentary: string; provider: string; model: string }>();
  const broadcastRateMap = new Map<string, number>();

  app.post("/api/lab/broadcast-commentary", async (req, reply) => {
    const authUser = getAuthUser(req);
    const body = (req.body ?? {}) as {
      fen?: string;
      provider?: "gemini" | "groq" | "openrouter";
      playedMoveSan?: string;
      eventType?: string;
      engineEvalSummary?: string;
      fallbackText?: string;
    };

    if (!body.fen || !body.playedMoveSan) {
      return reply.code(400).send({ error: "fen and playedMoveSan are required" });
    }
    try {
      new Chess(body.fen);
    } catch {
      return reply.code(400).send({ error: "Invalid FEN" });
    }

    const provider = body.provider ?? "groq";
    const cacheKey = `${provider}:${body.fen}:${body.playedMoveSan}:${body.eventType ?? "CRITICAL"}`;
    const cached = broadcastCache.get(cacheKey);
    if (cached) {
      return { ok: true, cached: true, fallback: false, ...cached };
    }

    const callerKey = authUser?.userId ?? req.ip ?? "anon";
    const now = Date.now();
    const lastCall = broadcastRateMap.get(callerKey) ?? 0;
    if (now - lastCall < 3500) {
      return {
        ok: true,
        cached: false,
        fallback: true,
        provider: "engine-deterministic",
        model: "stockfish-19",
        commentary: body.fallbackText || `${body.playedMoveSan}: ${body.engineEvalSummary ?? "Critical moment."}`,
      };
    }
    broadcastRateMap.set(callerKey, now);

    const coachRes = await callGroundedChessCoach(
      {
        fen: body.fen,
        provider,
        playedMoveSan: body.playedMoveSan,
        engineEvalSummary: body.engineEvalSummary,
        question: `You are a live chess tournament commentator. In 2 concise sentences (max 45 words), narrate why ${body.playedMoveSan} is a ${body.eventType ?? "critical moment"} using ONLY the provided engine evaluation and principal variation. Do not invent variations.`,
      },
      {
        geminiKey: process.env.GEMINI_API_KEY,
        groqKey: process.env.GROQ_API_KEY,
        openrouterKey: process.env.OPENROUTER_API_KEY,
      }
    );

    if (!coachRes.ok || !coachRes.answer) {
      return {
        ok: true,
        cached: false,
        fallback: true,
        provider: "engine-deterministic",
        model: "stockfish-19",
        commentary: body.fallbackText || `${body.playedMoveSan}: ${body.engineEvalSummary ?? "Critical position."}`,
      };
    }

    if (broadcastCache.size >= 300) {
      const oldestKey = broadcastCache.keys().next().value;
      if (oldestKey) broadcastCache.delete(oldestKey);
    }
    broadcastCache.set(cacheKey, {
      commentary: coachRes.answer,
      provider: coachRes.provider,
      model: coachRes.model,
    });

    if (db) {
      void db
        .insert(labProviderUsage)
        .values({
          provider: coachRes.provider,
          modelName: coachRes.model,
          inputTokens: coachRes.inputTokens ?? 0,
          outputTokens: coachRes.outputTokens ?? 0,
          estimatedCostUsd: 0,
          latencyMs: coachRes.latencyMs,
          userId: authUser?.userId ?? null,
        })
        .catch(() => undefined);
    }

    return {
      ok: true,
      cached: false,
      fallback: false,
      provider: coachRes.provider,
      model: coachRes.model,
      commentary: coachRes.answer,
    };
  });
}
