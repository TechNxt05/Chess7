import fs from "node:fs";
import { Chess } from "chess.js";
import type {
  LabCandidateMove,
  LabHardwareProfile,
  LabModelAnalysisResult,
} from "@chess7/shared-types";
import { UciEngineProcess, cpToWhiteWinPct } from "./uci.js";

export interface Lc0AnalyzeOptions {
  binaryPath?: string;
  weightsPath?: string;
  fen: string;
  modelId?: "lc0" | "maia";
  hardwareProfile?: LabHardwareProfile;
  backend?: string;
  movetimeMs?: number;
  nodes?: number;
  multiPv?: number;
  threads?: number;
}

function uciPvToSan(fen: string, pvUci: string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pvUci) {
    const from = uci.slice(0, 2);
    const to = uci.slice(2, 4);
    const promotion = uci.length > 4 ? uci[4] : undefined;
    try {
      const move = chess.move({ from, to, promotion });
      if (!move) break;
      sans.push(move.san);
    } catch {
      break;
    }
  }
  return sans;
}

export function buildLc0Args(opts: {
  weightsPath: string;
  hardwareProfile?: LabHardwareProfile;
  backend?: string;
}): string[] {
  const backend =
    opts.backend?.trim() || (opts.hardwareProfile === "gpu" ? "cuda-auto" : "blas");
  return [`--weights=${opts.weightsPath}`, `--backend=${backend}`];
}

export async function analyzeWithLc0(opts: Lc0AnalyzeOptions): Promise<LabModelAnalysisResult> {
  const started = Date.now();
  const modelId = opts.modelId ?? "lc0";
  const modelName =
    modelId === "maia" ? "Maia Chess (Human-Like NN)" : "Leela Chess Zero (Lc0)";

  const binaryPath = opts.binaryPath?.trim();
  const weightsPath = opts.weightsPath?.trim();

  if (!binaryPath || !fs.existsSync(binaryPath)) {
    return {
      modelId,
      modelName,
      category: "NEURAL_ENGINE",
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
      error: "Lc0 binary not configured or missing",
    };
  }

  if (!weightsPath || !fs.existsSync(weightsPath)) {
    return {
      modelId,
      modelName,
      category: "NEURAL_ENGINE",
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
      error: `Network weights file missing for ${modelId}`,
    };
  }

  const chess = new Chess(opts.fen);
  const sideToMove = chess.turn();
  const args = buildLc0Args({
    weightsPath,
    hardwareProfile: opts.hardwareProfile,
    backend: opts.backend,
  });
  const proc = new UciEngineProcess({ binaryPath, args, startupTimeoutMs: 12000 });

  try {
    const { name } = await proc.start();
    const defaultThreads = opts.hardwareProfile === "gpu" ? 2 : opts.threads ?? 2;
    const res = await proc.analyzeFen({
      fen: opts.fen,
      movetimeMs: opts.movetimeMs ?? 1200,
      multiPv: opts.multiPv ?? 3,
      threads: defaultThreads,
    });

    const candidates: LabCandidateMove[] = res.lines.map((line) => {
      const pvSan = uciPvToSan(opts.fen, line.pv);
      const cpWhite = line.cp === null ? null : sideToMove === "w" ? line.cp : -line.cp;
      const mateWhite = line.mate === null ? null : sideToMove === "w" ? line.mate : -line.mate;
      return {
        uci: line.pv[0],
        san: pvSan[0] ?? line.pv[0],
        cp: cpWhite,
        mate: mateWhite,
        winPctWhite: cpToWhiteWinPct(line.cp, line.mate, sideToMove),
        pvUci: line.pv,
        pvSan,
        // Intentionally omit alpha-beta equivalent depth for MCTS neural engine
        depth: undefined,
        nodes: line.nodes,
      };
    });

    const top = candidates[0];
    const bestMoveUci = res.bestMoveUci ?? top?.uci ?? null;
    const bestSan = bestMoveUci ? uciPvToSan(opts.fen, [bestMoveUci])[0] ?? bestMoveUci : null;

    return {
      modelId,
      modelName: name || modelName,
      category: "NEURAL_ENGINE",
      status: "OK",
      selectedMoveUci: bestMoveUci,
      selectedMoveSan: bestSan,
      candidates,
      cp: top?.cp ?? null,
      mate: top?.mate ?? null,
      winPctWhite: top?.winPctWhite ?? null,
      depth: null,
      nodes: top?.nodes ?? null,
      nps: res.lines[0]?.nps ?? null,
      latencyMs: Date.now() - started,
      costUsd: 0,
      rawMeta: { hardwareProfile: opts.hardwareProfile ?? "cpu" },
    };
  } catch (err) {
    return {
      modelId,
      modelName,
      category: "NEURAL_ENGINE",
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
      error: err instanceof Error ? err.message : `${modelName} execution failed`,
    };
  } finally {
    await proc.stopAndQuit();
  }
}
