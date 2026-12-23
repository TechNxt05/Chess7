import { Chess } from "chess.js";

export type PredictorRatingTier = "CLUB_1400" | "EXPERT_2000" | "GM_2500";

export type PredictorSource =
  | "MASTERS_DB"
  | "LICHESS_DB"
  | "PLAYER_DB"
  | "SYZYGY"
  | "STOCKFISH_SOFTMAX";

export interface PredictedMove {
  uci: string;
  san: string;
  probability: number; // 0..100
  games?: number;
  whiteWinPct?: number;
  drawPct?: number;
  blackWinPct?: number;
  evalLabel?: string;
}

export interface MovePredictionResult {
  fen: string;
  source: PredictorSource;
  sourceLabel: string;
  totalGames: number;
  predictions: PredictedMove[];
}

interface RawExplorerMove {
  uci: string;
  san: string;
  white: number;
  draws: number;
  black: number;
}

function uciToSanSafe(fen: string, uci: string): string {
  try {
    const c = new Chess(fen);
    const mv = c.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
    });
    return mv?.san ?? uci;
  } catch {
    return uci;
  }
}

function formatExplorerMoves(moves: RawExplorerMove[]): {
  totalGames: number;
  predictions: PredictedMove[];
} {
  const totalGames = moves.reduce((acc, m) => acc + m.white + m.draws + m.black, 0);
  if (totalGames <= 0) return { totalGames: 0, predictions: [] };

  const predictions: PredictedMove[] = moves
    .map((m) => {
      const g = m.white + m.draws + m.black;
      const pct = (g / totalGames) * 100;
      return {
        uci: m.uci,
        san: m.san,
        probability: Math.round(pct * 10) / 10,
        games: g,
        whiteWinPct: Math.round((m.white / Math.max(1, g)) * 100),
        drawPct: Math.round((m.draws / Math.max(1, g)) * 100),
        blackWinPct: Math.round((m.black / Math.max(1, g)) * 100),
      };
    })
    .filter((m) => m.probability >= 0.5)
    .slice(0, 5);

  return { totalGames, predictions };
}

/** Databases that need a Lichess login (or are down) are not asked again for a few minutes. */
const blockedUntil = new Map<string, number>();

async function fetchExplorer(db: "masters" | "lichess" | "player", query: string): Promise<RawExplorerMove[]> {
  if ((blockedUntil.get(db) ?? 0) > Date.now()) return [];
  try {
    const res = await fetch(`https://explorer.lichess.ovh/${db}?${query}`, { signal: AbortSignal.timeout(4000) });
    if (!res.ok) {
      const seconds = res.status === 401 || res.status === 403 ? 600 : res.status === 429 ? 60 : 10;
      blockedUntil.set(db, Date.now() + seconds * 1000);
      return [];
    }
    const data = (await res.json()) as { moves?: RawExplorerMove[] };
    // The explorer writes castling as "king takes rook".
    return (data.moves ?? []).map((m) => ({ ...m, uci: CASTLING_UCI[`${m.san}:${m.uci}`] ?? m.uci }));
  } catch {
    blockedUntil.set(db, Date.now() + 10_000);
    return [];
  }
}

const CASTLING_UCI: Record<string, string> = Object.fromEntries(
  ["", "+", "#"].flatMap((suffix) => [
    [`O-O${suffix}:e1h1`, "e1g1"],
    [`O-O${suffix}:e8h8`, "e8g8"],
    [`O-O-O${suffix}:e1a1`, "e1c1"],
    [`O-O-O${suffix}:e8a8`, "e8c8"],
  ])
);

async function predictWithStockfishSoftmax(
  fen: string,
  tier: PredictorRatingTier
): Promise<MovePredictionResult> {
  if (typeof window === "undefined") {
    return {
      fen,
      source: "STOCKFISH_SOFTMAX",
      sourceLabel: "Stockfish MultiPV Softmax",
      totalGames: 0,
      predictions: [],
    };
  }

  try {
    const c = new Chess(fen);
    if (c.isGameOver()) {
      return {
        fen,
        source: "STOCKFISH_SOFTMAX",
        sourceLabel: "Game Over",
        totalGames: 0,
        predictions: [],
      };
    }
  } catch {
    return {
      fen,
      source: "STOCKFISH_SOFTMAX",
      sourceLabel: "Invalid Position",
      totalGames: 0,
      predictions: [],
    };
  }

  const turn = fen.split(" ")[1] === "b" ? "b" : "w";
  const tau = tier === "GM_2500" ? 38 : tier === "EXPERT_2000" ? 75 : 145;

  const pvs = await new Promise<
    Array<{ uci: string; cpSide: number; mateSide: number | null }>
  >((resolve) => {
    const w = new Worker("/stockfish/stockfish-19-lite-single.js");
    let gotUci = false;
    const pvMap = new Map<number, { uci: string; cpSide: number; mateSide: number | null; depth: number }>();

    const finish = () => {
      w.removeEventListener("message", onMsg);
      w.terminate();
      const sorted = Array.from(pvMap.entries())
        .sort((a, b) => a[0] - b[0])
        .map((x) => ({ uci: x[1].uci, cpSide: x[1].cpSide, mateSide: x[1].mateSide }));
      resolve(sorted);
    };

    const timeout = setTimeout(finish, 1800);

    const onMsg = (e: MessageEvent<string>) => {
      const line = typeof e.data === "string" ? e.data : String(e.data);
      if (!gotUci && line.includes("uciok")) {
        gotUci = true;
        w.postMessage("setoption name MultiPV value 5");
        w.postMessage("isready");
      } else if (gotUci && line.includes("readyok")) {
        w.postMessage(`position fen ${fen}`);
        w.postMessage("go movetime 420");
      } else if (line.startsWith("info ") && line.includes(" pv ")) {
        if (line.includes("upperbound") || line.includes("lowerbound")) return;
        const idxM = /\bmultipv (\d+)/.exec(line);
        const depthM = /\bdepth (\d+)/.exec(line);
        const pvM = /\bpv ([a-h][1-8][a-h][1-8][qrbn]?)/.exec(line);
        const mateM = /\bscore mate (-?\d+)/.exec(line);
        const cpM = /\bscore cp (-?\d+)/.exec(line);
        if (!pvM) return;

        const idx = idxM ? Number(idxM[1]) : 1;
        const depth = depthM ? Number(depthM[1]) : 0;
        const prev = pvMap.get(idx);
        if (prev && depth < prev.depth) return;

        let cpSide = 0;
        let mateSide: number | null = null;
        if (mateM) {
          mateSide = Number(mateM[1]);
          cpSide = mateSide > 0 ? 1500 - mateSide * 10 : -1500 - mateSide * 10;
        } else if (cpM) {
          cpSide = Number(cpM[1]);
        }

        pvMap.set(idx, { uci: pvM[1], cpSide, mateSide, depth });
      } else if (line.startsWith("bestmove ")) {
        clearTimeout(timeout);
        finish();
      }
    };

    w.addEventListener("message", onMsg);
    w.postMessage("uci");
  });

  if (pvs.length === 0) {
    return {
      fen,
      source: "STOCKFISH_SOFTMAX",
      sourceLabel: "Stockfish 19 MultiPV Softmax",
      totalGames: 0,
      predictions: [],
    };
  }

  const bestCp = Math.max(...pvs.map((p) => p.cpSide));
  const weights = pvs.map((p) => Math.exp(Math.max(-1500, p.cpSide - bestCp) / tau));
  const sumW = weights.reduce((a, b) => a + b, 0) || 1;

  const predictions: PredictedMove[] = pvs.map((p, i) => {
    const prob = Math.round((weights[i] / sumW) * 1000) / 10;
    const whiteCp = turn === "b" ? -p.cpSide : p.cpSide;
    const whiteMate = p.mateSide !== null ? (turn === "b" ? -p.mateSide : p.mateSide) : null;
    const evalLabel =
      whiteMate !== null
        ? whiteMate > 0
          ? `M${whiteMate}`
          : `-M${Math.abs(whiteMate)}`
        : `${whiteCp >= 0 ? "+" : ""}${(whiteCp / 100).toFixed(1)}`;
    return {
      uci: p.uci,
      san: uciToSanSafe(fen, p.uci),
      probability: prob,
      evalLabel,
    };
  });

  return {
    fen,
    source: "STOCKFISH_SOFTMAX",
    sourceLabel: `Stockfish 19 Softmax (${
      tier === "GM_2500" ? "2500+ GM" : tier === "EXPERT_2000" ? "2000 Expert" : "1400 Club"
    })`,
    totalGames: 0,
    predictions,
  };
}

export async function predictNextMoves(
  fen: string,
  options: {
    tier: PredictorRatingTier;
    playerUsername?: string;
  }
): Promise<MovePredictionResult> {
  const player = options.playerUsername?.trim();
  const position = `fen=${encodeURIComponent(fen)}`;
  const note = player ? ` — no public history found for ${player}` : "";

  // 0. Optional Specific Player Repertoire Lookup
  if (player) {
    const parsed = formatExplorerMoves(
      await fetchExplorer("player", `player=${encodeURIComponent(player)}&color=${fen.split(" ")[1] === "b" ? "black" : "white"}&${position}`)
    );
    if (parsed.totalGames >= 1) {
      return {
        fen,
        source: "PLAYER_DB",
        sourceLabel: `${player} History (${parsed.totalGames.toLocaleString()} gms)`,
        ...parsed,
      };
    }
  }

  // 1A. Lichess Masters Database (OTB GM games)
  const fromMasters = async (minGames: number): Promise<MovePredictionResult | null> => {
    const parsed = formatExplorerMoves(await fetchExplorer("masters", position));
    if (parsed.totalGames < minGames) return null;
    return {
      fen,
      source: "MASTERS_DB",
      sourceLabel: `Masters DB (${parsed.totalGames.toLocaleString()} gms)${note}`,
      ...parsed,
    };
  };
  // 1B. Lichess Rated Games Database (Rating-filtered human games)
  const fromRated = async (): Promise<MovePredictionResult | null> => {
    const ratings =
      options.tier === "GM_2500" ? "2200,2500" : options.tier === "EXPERT_2000" ? "1800,2000" : "1200,1400,1600";
    const parsed = formatExplorerMoves(
      await fetchExplorer("lichess", `${position}&ratings=${ratings}&speeds=blitz,rapid,classical`)
    );
    if (parsed.totalGames < 5) return null;
    return {
      fen,
      source: "LICHESS_DB",
      sourceLabel: `Lichess DB (${parsed.totalGames.toLocaleString()} gms)${note}`,
      ...parsed,
    };
  };
  // Below master level, games between players of that rating come first.
  const found =
    options.tier === "GM_2500"
      ? ((await fromMasters(3)) ?? (await fromRated()))
      : ((await fromRated()) ?? (await fromMasters(10)));
  if (found) return found;

  // 2. Syzygy 7-Piece Endgame Tablebase
  const pieceCount = (fen.split(" ")[0] ?? "").replace(/[^pnbrqkPNBRQK]/g, "").length;
  if (pieceCount <= 7) {
    try {
      const res = await fetch(
        `https://tablebase.lichess.ovh/standard?fen=${encodeURIComponent(fen)}`,
        { signal: AbortSignal.timeout(4000) }
      );
      if (res.ok) {
        const tb = (await res.json()) as {
          moves?: Array<{ uci: string; san: string; category: string }>;
        };
        const tbMoves = tb.moves?.slice(0, 5) ?? [];
        if (tbMoves.length > 0) {
          // Tablebase returns moves ordered from best to worst for side to move
          const weights = tbMoves.map((m, idx) => {
            const catScore =
              m.category === "loss"
                ? 4
                : m.category === "cursed-win" || m.category === "blessed-loss"
                  ? 2
                  : m.category === "draw"
                    ? 1.5
                    : 0.4;
            return catScore * Math.exp(-idx * 0.65);
          });
          const sumW = weights.reduce((a, b) => a + b, 0) || 1;
          return {
            fen,
            source: "SYZYGY",
            sourceLabel: "Syzygy 7-Piece Tablebase",
            totalGames: 0,
            predictions: tbMoves.map((m, i) => ({
              uci: m.uci,
              san: m.san,
              probability: Math.round((weights[i] / sumW) * 1000) / 10,
              evalLabel:
                m.category === "loss"
                  ? "Win"
                  : m.category === "win"
                    ? "Loss"
                    : m.category.toUpperCase(),
            })),
          };
        }
      }
    } catch {
      // fall through to Stockfish Softmax
    }
  }

  // 3. Full-Match Fallback: Stockfish 19 MultiPV Softmax Human Probability Model
  const predicted = await predictWithStockfishSoftmax(fen, options.tier);
  return { ...predicted, sourceLabel: predicted.sourceLabel + note };
}
