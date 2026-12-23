"use client";

import { Chess } from "chess.js";
import type { LabCandidateMove, LabModelAnalysisResult } from "@chess7/shared-types";

function cpToWhiteWinPct(cp: number | null, mate: number | null, turn: "w" | "b"): number {
  if (mate !== null) {
    const mateWhite = turn === "w" ? mate : -mate;
    return mateWhite > 0 ? 99.9 : 0.1;
  }
  if (cp === null) return 50;
  const whiteCp = turn === "w" ? cp : -cp;
  const pct = 50 + 50 * (2 / (1 + Math.exp(-0.00368208 * whiteCp)) - 1);
  return Math.round(pct * 10) / 10;
}

function pvUciToSan(fen: string, pvUci: string[]): string[] {
  const chess = new Chess(fen);
  const sans: string[] = [];
  for (const uci of pvUci) {
    try {
      const m = chess.move({
        from: uci.slice(0, 2),
        to: uci.slice(2, 4),
        promotion: uci.length > 4 ? uci[4] : undefined,
      });
      if (!m) break;
      sans.push(m.san);
    } catch {
      break;
    }
  }
  return sans;
}

export async function runBrowserStockfishLab(opts: {
  fen: string;
  movetimeMs?: number;
  multiPv?: number;
  skillLevel?: number;
}): Promise<LabModelAnalysisResult> {
  const started = Date.now();
  if (typeof window === "undefined" || typeof Worker === "undefined") {
    return {
      modelId: "stockfish-wasm",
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
      error: "Web Workers unavailable",
    };
  }

  const chess = new Chess(opts.fen);
  const turn = chess.turn();
  const multiPv = Math.max(1, Math.min(5, opts.multiPv ?? 3));
  const movetimeMs = Math.max(100, Math.min(5000, opts.movetimeMs ?? 700));

  return new Promise((resolve) => {
    const worker = new Worker("/stockfish/stockfish-19-lite-single.js");
    const pvMap = new Map<
      number,
      { depth: number; nodes?: number; nps?: number; cp: number | null; mate: number | null; pv: string[] }
    >();
    let finished = false;

    const cleanup = () => {
      try {
        worker.terminate();
      } catch {
        // ignore
      }
    };

    const timer = setTimeout(() => {
      if (finished) return;
      finished = true;
      cleanup();
      resolve({
        modelId: "stockfish-wasm",
        modelName: "Stockfish 19 (Browser WASM)",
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
        error: "Browser Stockfish WASM timed out",
      });
    }, movetimeMs + 5000);

    worker.onmessage = (ev: MessageEvent<string>) => {
      const line = String(ev.data ?? "");
      if (line === "uciok") {
        if (typeof opts.skillLevel === "number") {
          worker.postMessage(`setoption name Skill Level value ${opts.skillLevel}`);
        }
        worker.postMessage(`setoption name MultiPV value ${multiPv}`);
        worker.postMessage(`position fen ${opts.fen}`);
        worker.postMessage(`go movetime ${movetimeMs}`);
        return;
      }

      if (line.startsWith("info ") && line.includes(" pv ")) {
        const tokens = line.trim().split(/\s+/);
        let mpv = 1;
        let depth = 0;
        let nodes: number | undefined;
        let nps: number | undefined;
        let cp: number | null = null;
        let mate: number | null = null;
        let pv: string[] = [];

        for (let i = 1; i < tokens.length; i++) {
          const tok = tokens[i];
          if (tok === "multipv" && tokens[i + 1]) mpv = Number(tokens[++i]) || 1;
          else if (tok === "depth" && tokens[i + 1]) depth = Number(tokens[++i]) || 0;
          else if (tok === "nodes" && tokens[i + 1]) nodes = Number(tokens[++i]);
          else if (tok === "nps" && tokens[i + 1]) nps = Number(tokens[++i]);
          else if (tok === "score" && tokens[i + 1] && tokens[i + 2]) {
            const kind = tokens[++i];
            const val = Number(tokens[++i]);
            if (kind === "cp" && Number.isFinite(val)) {
              cp = val;
              mate = null;
            } else if (kind === "mate" && Number.isFinite(val)) {
              mate = val;
              cp = null;
            }
          } else if (tok === "pv") {
            pv = tokens.slice(i + 1);
            break;
          }
        }
        if (pv.length > 0) {
          pvMap.set(mpv, { depth, nodes, nps, cp, mate, pv });
        }
        return;
      }

      if (line.startsWith("bestmove ") && !finished) {
        finished = true;
        clearTimeout(timer);
        cleanup();
        const parts = line.trim().split(/\s+/);
        const bestUci = parts[1] && parts[1] !== "(none)" ? parts[1] : null;
        const sorted = Array.from(pvMap.entries())
          .sort((a, b) => a[0] - b[0])
          .map(([, v]) => v);

        const candidates: LabCandidateMove[] = sorted.map((entry) => {
          const pvSan = pvUciToSan(opts.fen, entry.pv);
          const cpWhite = entry.cp === null ? null : turn === "w" ? entry.cp : -entry.cp;
          const mateWhite = entry.mate === null ? null : turn === "w" ? entry.mate : -entry.mate;
          return {
            uci: entry.pv[0],
            san: pvSan[0] ?? entry.pv[0],
            cp: cpWhite,
            mate: mateWhite,
            winPctWhite: cpToWhiteWinPct(entry.cp, entry.mate, turn),
            pvUci: entry.pv,
            pvSan,
            depth: entry.depth,
            nodes: entry.nodes,
          };
        });

        // A reduced skill level may play another move than the first line: report that move's score.
        const top = candidates.find((c) => c.uci === bestUci) ?? candidates[0];
        const chosenUci = bestUci ?? top?.uci ?? null;
        const chosenSan = chosenUci ? pvUciToSan(opts.fen, [chosenUci])[0] ?? chosenUci : null;

        resolve({
          modelId: "stockfish-wasm",
          modelName: "Stockfish 19 (Browser WASM)",
          category: "SEARCH_ENGINE",
          status: "OK",
          selectedMoveUci: chosenUci,
          selectedMoveSan: chosenSan,
          candidates,
          cp: top?.cp ?? null,
          mate: top?.mate ?? null,
          winPctWhite: top?.winPctWhite ?? null,
          depth: top?.depth ?? null,
          nodes: top?.nodes ?? null,
          nps: sorted[0]?.nps ?? null,
          latencyMs: Date.now() - started,
          costUsd: 0,
        });
      }
    };

    worker.onerror = () => {
      if (finished) return;
      finished = true;
      clearTimeout(timer);
      cleanup();
      resolve({
        modelId: "stockfish-wasm",
        modelName: "Stockfish 19 (Browser WASM)",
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
        error: "Failed to initialize Stockfish WASM worker",
      });
    };

    worker.postMessage("uci");
  });
}
