import fs from "node:fs";
import { Chess } from "chess.js";
import type { LabCandidateMove, LabModelAnalysisResult } from "@chess7/shared-types";
import { UciEngineProcess, cpToWhiteWinPct } from "./uci.js";

export interface BerserkAnalyzeOptions {
  binaryPath?: string;
  fen: string;
  movetimeMs?: number;
  depth?: number;
  multiPv?: number;
  threads?: number;
  hashMb?: number;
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

export async function analyzeWithBerserk(
  opts: BerserkAnalyzeOptions
): Promise<LabModelAnalysisResult> {
  const started = Date.now();
  const binaryPath = opts.binaryPath?.trim();

  if (!binaryPath || !fs.existsSync(binaryPath)) {
    return {
      modelId: "berserk",
      modelName: "Berserk UCI",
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
      error: "Berserk binary not configured or missing",
    };
  }

  const chess = new Chess(opts.fen);
  const sideToMove = chess.turn();
  const proc = new UciEngineProcess({ binaryPath });

  try {
    const { name } = await proc.start();
    const res = await proc.analyzeFen({
      fen: opts.fen,
      movetimeMs: opts.movetimeMs ?? 800,
      depth: opts.depth,
      multiPv: opts.multiPv ?? 3,
      threads: opts.threads ?? 2,
      hashMb: opts.hashMb ?? 64,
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
        depth: line.depth,
        nodes: line.nodes,
      };
    });

    const top = candidates[0];
    const bestMoveUci = res.bestMoveUci ?? top?.uci ?? null;
    const bestSan = bestMoveUci ? uciPvToSan(opts.fen, [bestMoveUci])[0] ?? bestMoveUci : null;

    return {
      modelId: "berserk",
      modelName: name || "Berserk UCI",
      category: "SEARCH_ENGINE",
      status: "OK",
      selectedMoveUci: bestMoveUci,
      selectedMoveSan: bestSan,
      candidates,
      cp: top?.cp ?? null,
      mate: top?.mate ?? null,
      winPctWhite: top?.winPctWhite ?? null,
      depth: top?.depth ?? null,
      nodes: top?.nodes ?? null,
      nps: res.lines[0]?.nps ?? null,
      latencyMs: Date.now() - started,
      costUsd: 0,
    };
  } catch (err) {
    return {
      modelId: "berserk",
      modelName: "Berserk UCI",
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
      error: err instanceof Error ? err.message : "Berserk execution failed",
    };
  } finally {
    await proc.stopAndQuit();
  }
}
