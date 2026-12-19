import { Chess } from "chess.js";
import type { BotStyle, Chess7Bot } from "./bots";

export interface DnaMoveRecord {
  ply: number;
  color: "w" | "b";
  san: string;
  uci: string;
  timeSpentMs?: number;
}

export interface DnaGameInput {
  id: string;
  userColor: "w" | "b";
  whiteName?: string;
  blackName?: string;
  result: string | null; // "1-0" | "0-1" | "1/2-1/2" | null
  openingName?: string | null;
  accuracy?: number | null;
  pgn?: string;
  moves?: DnaMoveRecord[];
  createdAt?: string;
}

export interface OpeningStat {
  name: string;
  count: number;
  wins: number;
  draws: number;
  losses: number;
  winRate: number;
  sampleLineUci: string[];
}

export interface RecurringPattern {
  id: string;
  label: string;
  detail: string;
  count: number;
  severity: "high" | "medium" | "low";
}

export interface ProgressPoint {
  index: number;
  label: string;
  winScore: number; // 100 win, 50 draw, 0 loss
  accuracy: number | null;
  result: "W" | "D" | "L";
}

export interface ChessDnaProfile {
  measured: {
    gamesCount: number;
    wins: number;
    draws: number;
    losses: number;
    winRate: number;
    whiteGames: number;
    whiteWinRate: number;
    blackGames: number;
    blackWinRate: number;
    avgMovesPerGame: number;
    hasEngineAccuracy: boolean;
    avgAccuracy: number | null;
    openingScore: number;
    tacticalScore: number;
    endgameConversion: number;
    defensiveResilience: number;
    estimatedElo: number;
    timeManagement: {
      hasClockData: boolean;
      avgMoveTimeMs: number | null;
      fastMovePct: number | null;
      slowMovePct: number | null;
    };
    phaseDistribution: {
      miniaturesPct: number; // < 20 moves
      middlegamePct: number; // 20..39 moves
      endgamePct: number; // >= 40 moves
    };
    topOpenings: OpeningStat[];
    recurringPatterns: RecurringPattern[];
    progressTimeline: ProgressPoint[];
  };
  inferred: {
    archetype: string;
    recommendedStyle: BotStyle;
    strengths: string[];
    weaknesses: string[];
    trainingFocus: string[];
    summary: string;
  };
}

export interface CustomBotRecord {
  id: string;
  ownerId: string;
  ownerUsername: string;
  isMine: boolean;
  name: string;
  avatar: string;
  elo: number;
  skill: number;
  style: BotStyle;
  thinkMs: number;
  gamesAnalyzed: number;
  isPublic: boolean;
  bio: string;
  openingBook: string[][];
  dna?: ChessDnaProfile;
  createdAt?: string;
}

function clamp(n: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, n));
}

function getOutcome(result: string | null, userColor: "w" | "b"): "W" | "D" | "L" {
  if (!result) return "D";
  const r = result.trim();
  if (r === "1/2-1/2" || r === "0.5-0.5") return "D";
  if (r === "1-0") return userColor === "w" ? "W" : "L";
  if (r === "0-1") return userColor === "b" ? "W" : "L";
  return "D";
}

function extractMovesFromGame(game: DnaGameInput): DnaMoveRecord[] {
  if (game.moves && game.moves.length > 0) return game.moves;
  if (!game.pgn || !game.pgn.trim()) return [];
  try {
    const chess = new Chess();
    chess.loadPgn(game.pgn);
    const verbose = chess.history({ verbose: true });
    return verbose.map((m, idx) => ({
      ply: idx + 1,
      color: m.color,
      san: m.san,
      uci: `${m.from}${m.to}${m.promotion ?? ""}`,
    }));
  } catch {
    return [];
  }
}

export function parsePgnToDnaGames(pgnText: string, usernameHint?: string): DnaGameInput[] {
  const trimmed = pgnText.trim();
  if (!trimmed) return [];

  // Split multi-game PGN by [Event headers or blank-line separated chunks
  const rawChunks = trimmed.split(/(?=\[Event\s+")/g).filter((c) => c.trim().length > 0);
  const chunks = rawChunks.length > 0 ? rawChunks : [trimmed];
  const hintLower = usernameHint?.trim().toLowerCase() ?? "";

  const parsed: DnaGameInput[] = [];
  for (let i = 0; i < chunks.length; i++) {
    const chunk = chunks[i]!;
    const chess = new Chess();
    try {
      chess.loadPgn(chunk);
    } catch {
      continue;
    }
    const headers = chess.getHeaders();
    const white = headers["White"] ?? "White";
    const black = headers["Black"] ?? "Black";
    const result = headers["Result"] ?? "*";
    const opening = headers["Opening"] ?? headers["ECO"] ?? "Custom / Unclassified";

    let userColor: "w" | "b" = "w";
    if (hintLower) {
      if (black.toLowerCase().includes(hintLower) && !white.toLowerCase().includes(hintLower)) {
        userColor = "b";
      }
    }

    const verbose = chess.history({ verbose: true });
    if (verbose.length === 0) continue;

    parsed.push({
      id: `pgn-${i + 1}`,
      userColor,
      whiteName: white,
      blackName: black,
      result,
      openingName: opening,
      pgn: chunk,
      moves: verbose.map((m, idx) => ({
        ply: idx + 1,
        color: m.color,
        san: m.san,
        uci: `${m.from}${m.to}${m.promotion ?? ""}`,
      })),
      createdAt: headers["Date"] ?? undefined,
    });
  }
  return parsed;
}

export function computeChessDna(
  games: DnaGameInput[],
  currentRating = 1200
): ChessDnaProfile {
  const gamesCount = games.length;
  if (gamesCount === 0) {
    return {
      measured: {
        gamesCount: 0,
        wins: 0,
        draws: 0,
        losses: 0,
        winRate: 0,
        whiteGames: 0,
        whiteWinRate: 0,
        blackGames: 0,
        blackWinRate: 0,
        avgMovesPerGame: 0,
        hasEngineAccuracy: false,
        avgAccuracy: null,
        openingScore: 0,
        tacticalScore: 0,
        endgameConversion: 0,
        defensiveResilience: 0,
        estimatedElo: currentRating,
        timeManagement: {
          hasClockData: false,
          avgMoveTimeMs: null,
          fastMovePct: null,
          slowMovePct: null,
        },
        phaseDistribution: {
          miniaturesPct: 0,
          middlegamePct: 0,
          endgamePct: 0,
        },
        topOpenings: [],
        recurringPatterns: [],
        progressTimeline: [],
      },
      inferred: {
        archetype: "Unprofiled Player",
        recommendedStyle: "BALANCED",
        strengths: [],
        weaknesses: [],
        trainingFocus: ["Play or import at least 5–20 completed games to generate your Chess DNA."],
        summary: "No completed games loaded yet. Play games or paste PGNs to compute measured Chess DNA.",
      },
    };
  }

  let wins = 0;
  let draws = 0;
  let losses = 0;
  let whiteGames = 0;
  let whiteScore = 0;
  let blackGames = 0;
  let blackScore = 0;
  let totalFullMoves = 0;

  let miniatures = 0;
  let middlegames = 0;
  let endgames = 0;

  let earlyLosses = 0; // lost in <= 20 moves
  let endgameWins = 0;
  let endgameDraws = 0;
  let endgameLosses = 0;
  let longGameSaves = 0; // draws or wins in >= 40 moves
  let longGames = 0;

  let capturesByUser = 0;
  let checksByUser = 0;
  let totalUserMoves = 0;

  const accuracyValues: number[] = [];
  const moveTimesMs: number[] = [];
  const openingMap = new Map<
    string,
    { count: number; wins: number; draws: number; losses: number; sampleLineUci: string[] }
  >();
  const progressTimeline: ProgressPoint[] = [];

  for (let i = 0; i < games.length; i++) {
    const g = games[i]!;
    const outcome = getOutcome(g.result, g.userColor);
    const score = outcome === "W" ? 1 : outcome === "D" ? 0.5 : 0;

    if (outcome === "W") wins++;
    else if (outcome === "D") draws++;
    else losses++;

    if (g.userColor === "w") {
      whiteGames++;
      whiteScore += score;
    } else {
      blackGames++;
      blackScore += score;
    }

    if (typeof g.accuracy === "number" && Number.isFinite(g.accuracy)) {
      accuracyValues.push(clamp(g.accuracy, 0, 100));
    }

    const moves = extractMovesFromGame(g);
    const fullMoves = Math.ceil(moves.length / 2);
    totalFullMoves += fullMoves;

    if (fullMoves < 20) miniatures++;
    else if (fullMoves < 40) middlegames++;
    else endgames++;

    if (fullMoves <= 20 && outcome === "L") earlyLosses++;

    if (fullMoves >= 35) {
      if (outcome === "W") endgameWins++;
      else if (outcome === "D") endgameDraws++;
      else endgameLosses++;
    }

    if (fullMoves >= 40) {
      longGames++;
      if (outcome === "W" || outcome === "D") longGameSaves++;
    }

    for (const m of moves) {
      if (m.color === g.userColor) {
        totalUserMoves++;
        if (m.san.includes("x")) capturesByUser++;
        if (m.san.includes("+") || m.san.includes("#")) checksByUser++;
        if (typeof m.timeSpentMs === "number" && m.timeSpentMs > 0) {
          moveTimesMs.push(m.timeSpentMs);
        }
      }
    }

    const openingKey = (g.openingName?.trim() || "Standard Opening").slice(0, 48);
    const existing = openingMap.get(openingKey) ?? {
      count: 0,
      wins: 0,
      draws: 0,
      losses: 0,
      sampleLineUci: moves.slice(0, 8).map((m) => m.uci),
    };
    existing.count++;
    if (outcome === "W") existing.wins++;
    else if (outcome === "D") existing.draws++;
    else existing.losses++;
    if (existing.sampleLineUci.length === 0 && moves.length > 0) {
      existing.sampleLineUci = moves.slice(0, 8).map((m) => m.uci);
    }
    openingMap.set(openingKey, existing);

    progressTimeline.push({
      index: i + 1,
      label: `G${i + 1}`,
      winScore: outcome === "W" ? 100 : outcome === "D" ? 50 : 0,
      accuracy: typeof g.accuracy === "number" ? Math.round(g.accuracy * 10) / 10 : null,
      result: outcome,
    });
  }

  const winRate = Math.round(((wins + draws * 0.5) / gamesCount) * 100);
  const whiteWinRate = whiteGames > 0 ? Math.round((whiteScore / whiteGames) * 100) : winRate;
  const blackWinRate = blackGames > 0 ? Math.round((blackScore / blackGames) * 100) : winRate;
  const avgMovesPerGame = Math.round(totalFullMoves / gamesCount);

  const hasEngineAccuracy = accuracyValues.length > 0;
  const avgAccuracy = hasEngineAccuracy
    ? Math.round((accuracyValues.reduce((a, b) => a + b, 0) / accuracyValues.length) * 10) / 10
    : null;

  // Opening score: combines overall survival beyond move 20 and win rate
  const survivedOpeningPct = Math.round(((gamesCount - earlyLosses) / gamesCount) * 100);
  const openingScore = clamp(Math.round(survivedOpeningPct * 0.6 + winRate * 0.4), 15, 98);

  // Tactical score: prefers measured Stockfish accuracy if present; otherwise capture/check activity + winRate
  const aggressionRatio = totalUserMoves > 0 ? (capturesByUser + checksByUser) / totalUserMoves : 0.25;
  const tacticalScore = hasEngineAccuracy
    ? clamp(Math.round(avgAccuracy!), 15, 99)
    : clamp(Math.round(winRate * 0.7 + aggressionRatio * 80), 20, 95);

  const endgameTotal = endgameWins + endgameDraws + endgameLosses;
  const endgameConversion =
    endgameTotal > 0
      ? clamp(Math.round(((endgameWins + endgameDraws * 0.5) / endgameTotal) * 100), 15, 98)
      : clamp(winRate, 20, 95);

  const defensiveResilience =
    longGames > 0
      ? clamp(Math.round((longGameSaves / longGames) * 100), 15, 98)
      : clamp(Math.round(((wins + draws) / gamesCount) * 100), 20, 95);

  const hasClockData = moveTimesMs.length >= 5;
  const avgMoveTimeMs = hasClockData
    ? Math.round(moveTimesMs.reduce((a, b) => a + b, 0) / moveTimesMs.length)
    : null;
  const fastMovePct = hasClockData
    ? Math.round((moveTimesMs.filter((t) => t < 2000).length / moveTimesMs.length) * 100)
    : null;
  const slowMovePct = hasClockData
    ? Math.round((moveTimesMs.filter((t) => t > 15000).length / moveTimesMs.length) * 100)
    : null;

  const topOpenings: OpeningStat[] = Array.from(openingMap.entries())
    .map(([name, s]) => ({
      name,
      count: s.count,
      wins: s.wins,
      draws: s.draws,
      losses: s.losses,
      winRate: Math.round(((s.wins + s.draws * 0.5) / s.count) * 100),
      sampleLineUci: s.sampleLineUci,
    }))
    .sort((a, b) => b.count - a.count)
    .slice(0, 6);

  const recurringPatterns: RecurringPattern[] = [];
  if (earlyLosses >= 2) {
    recurringPatterns.push({
      id: "early-tactics",
      label: "Early Opening Collapses",
      detail: `${earlyLosses} losses occurred within the first 20 moves.`,
      count: earlyLosses,
      severity: earlyLosses >= 4 ? "high" : "medium",
    });
  }
  if (Math.abs(whiteWinRate - blackWinRate) >= 18 && whiteGames >= 2 && blackGames >= 2) {
    const weaker = whiteWinRate < blackWinRate ? "White" : "Black";
    recurringPatterns.push({
      id: "color-imbalance",
      label: `${weaker} Repertoire Gap`,
      detail: `White score is ${whiteWinRate}% vs Black score ${blackWinRate}%.`,
      count: Math.abs(whiteWinRate - blackWinRate),
      severity: "medium",
    });
  }
  if (endgameTotal >= 3 && endgameConversion < 45) {
    recurringPatterns.push({
      id: "endgame-conversion",
      label: "Endgame Conversion Drops",
      detail: `Only ${endgameConversion}% score in games lasting 35+ moves.`,
      count: endgameLosses,
      severity: "high",
    });
  }
  if (hasClockData && fastMovePct !== null && fastMovePct > 65 && winRate < 50) {
    recurringPatterns.push({
      id: "impulsive-pace",
      label: "Rushed Move Cadence",
      detail: `${fastMovePct}% of moves were played in under 2 seconds.`,
      count: fastMovePct,
      severity: "medium",
    });
  }

  // Infer style & archetype from measured metrics
  let recommendedStyle: BotStyle = "BALANCED";
  let archetype = "Balanced All-Rounder";
  if (aggressionRatio > 0.34 && avgMovesPerGame < 34) {
    recommendedStyle = "AGGRESSIVE";
    archetype = "Aggressive Tactician";
  } else if (endgameConversion >= 60 && avgMovesPerGame >= 36) {
    recommendedStyle = "ENDGAME";
    archetype = "Endgame Grinder";
  } else if (defensiveResilience >= 60 && draws / gamesCount >= 0.2) {
    recommendedStyle = "SOLID";
    archetype = "Solid Positionalist";
  } else if (earlyLosses >= 2 && aggressionRatio > 0.3) {
    recommendedStyle = "GAMBIT";
    archetype = "Sharp Gambit Hunter";
  }

  const strengths: string[] = [];
  const weaknesses: string[] = [];
  const trainingFocus: string[] = [];

  if (openingScore >= 65) strengths.push(`Strong opening survival (${openingScore}/100 measured score)`);
  else {
    weaknesses.push(`Opening vulnerability (${earlyLosses} quick losses under 20 moves)`);
    trainingFocus.push("Drill your top 2 openings in Repertoire Trainer with SM-2 spaced repetition.");
  }

  if (tacticalScore >= 65) strengths.push(`Sharp tactical execution (${tacticalScore}/100)`);
  else {
    weaknesses.push(`Tactical accuracy needs reinforcement (${tacticalScore}/100)`);
    trainingFocus.push("Run 3-minute Puzzle Rush and review missed tactics in Key Moments Coach.");
  }

  if (endgameConversion >= 60) strengths.push(`Reliable endgame conversion (${endgameConversion}%)`);
  else if (endgameTotal >= 2) {
    weaknesses.push(`Lower conversion in 35+ move endgames (${endgameConversion}%)`);
    trainingFocus.push("Practice Rook & Pawn and opposition drills in Mastery Academy.");
  }

  if (strengths.length === 0) {
    strengths.push(`Consistent ${winRate}% overall score across ${gamesCount} analyzed games.`);
  }
  if (trainingFocus.length === 0) {
    trainingFocus.push("Challenge your Clone Bot or higher-rated Stockfish bots to stress-test your lines.");
  }

  const estimatedElo = clamp(
    Math.round(currentRating + (winRate - 50) * 3),
    400,
    2600
  );

  const summary = `Inferred from ${gamesCount} completed game${gamesCount === 1 ? "" : "s"} (${wins}W-${draws}D-${losses}L): your profile aligns with a ${archetype} (${recommendedStyle} style).`;

  return {
    measured: {
      gamesCount,
      wins,
      draws,
      losses,
      winRate,
      whiteGames,
      whiteWinRate,
      blackGames,
      blackWinRate,
      avgMovesPerGame,
      hasEngineAccuracy,
      avgAccuracy,
      openingScore,
      tacticalScore,
      endgameConversion,
      defensiveResilience,
      estimatedElo,
      timeManagement: {
        hasClockData,
        avgMoveTimeMs,
        fastMovePct,
        slowMovePct,
      },
      phaseDistribution: {
        miniaturesPct: Math.round((miniatures / gamesCount) * 100),
        middlegamePct: Math.round((middlegames / gamesCount) * 100),
        endgamePct: Math.round((endgames / gamesCount) * 100),
      },
      topOpenings,
      recurringPatterns,
      progressTimeline,
    },
    inferred: {
      archetype,
      recommendedStyle,
      strengths,
      weaknesses,
      trainingFocus,
      summary,
    },
  };
}

export function buildCloneBotFromDna(
  ownerName: string,
  dna: ChessDnaProfile,
  games: DnaGameInput[],
  isPublic: boolean,
  customName?: string
): {
  name: string;
  avatar: string;
  elo: number;
  skill: number;
  style: BotStyle;
  thinkMs: number;
  gamesAnalyzed: number;
  isPublic: boolean;
  bio: string;
  openingBook: string[][];
  dna: ChessDnaProfile;
} {
  const elo = dna.measured.estimatedElo;
  const skill = clamp(Math.round((elo - 250) / 145), 1, 20);
  const thinkMs = dna.measured.timeManagement.avgMoveTimeMs
    ? clamp(Math.round(dna.measured.timeManagement.avgMoveTimeMs / 6), 240, 850)
    : 380;

  const openingBook = dna.measured.topOpenings
    .map((o) => o.sampleLineUci)
    .filter((line) => line.length >= 2)
    .slice(0, 6);

  if (openingBook.length === 0) {
    openingBook.push(["e2e4", "e7e5", "g1f3", "b8c6"]);
  }

  const name = customName?.trim() || `${ownerName} Clone`;
  const topOp = dna.measured.topOpenings[0]?.name ?? "Mixed Openings";

  return {
    name,
    avatar: "🧬",
    elo,
    skill,
    style: dna.inferred.recommendedStyle,
    thinkMs,
    gamesAnalyzed: games.length,
    isPublic,
    bio: `${dna.inferred.archetype} built from ${games.length} games. Favors ${topOp} (${dna.measured.winRate}% score).`,
    openingBook,
    dna,
  };
}

export function customBotToChess7Bot(bot: CustomBotRecord): Chess7Bot {
  return {
    id: `custom-${bot.id}`,
    name: `${bot.name} (${bot.isPublic ? "Public" : "Private"} Clone)`,
    elo: bot.elo,
    tier:
      bot.elo >= 2050
        ? "MASTER"
        : bot.elo >= 1450
          ? "ADVANCED"
          : bot.elo >= 850
            ? "INTERMEDIATE"
            : "BEGINNER",
    style: bot.style,
    avatar: bot.avatar || "🧬",
    skill: bot.skill,
    thinkMs: bot.thinkMs,
    bio: `${bot.bio} • Created by ${bot.ownerUsername} (${bot.gamesAnalyzed} games analyzed)`,
    openingBook: Array.isArray(bot.openingBook) ? bot.openingBook : [["e2e4", "e7e5"]],
    quotes: {
      start: `Playing my own ${bot.style.toLowerCase()} repertoire from ${bot.gamesAnalyzed} analyzed games.`,
      capture: "That's a pattern from my games.",
      check: "Pressure on the king!",
      win: "My clone outplayed you this time!",
      lose: "Good game — you found a gap in my repertoire.",
    },
  };
}
