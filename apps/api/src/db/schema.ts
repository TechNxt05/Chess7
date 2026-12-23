import {
  boolean,
  index,
  integer,
  jsonb,
  pgTable,
  real,
  text,
  timestamp,
  uuid,
} from "drizzle-orm/pg-core";

export const users = pgTable("users", {
  id: uuid("id").defaultRandom().primaryKey(),
  username: text("username").notNull().unique(),
  email: text("email").notNull().unique(),
  friendCode: text("friend_code").notNull().unique(),
  passwordHash: text("password_hash").notNull(),
  preferredTheme: text("preferred_theme").default("dhoni").notNull(),
  preferredPieceSet: text("preferred_piece_set").default("cburnett").notNull(),
  preferredSound: text("preferred_sound").default("classic").notNull(),
  xp: integer("xp").default(0).notNull(),
  level: integer("level").default(1).notNull(),
  bestMoveCount: integer("best_move_count").default(0).notNull(),
  brilliantCount: integer("brilliant_count").default(0).notNull(),
  greatCount: integer("great_count").default(0).notNull(),
  inaccuracyCount: integer("inaccuracy_count").default(0).notNull(),
  mistakeCount: integer("mistake_count").default(0).notNull(),
  blunderCount: integer("blunder_count").default(0).notNull(),
  accuracySum: real("accuracy_sum").default(0).notNull(),
  accuracyGames: integer("accuracy_games").default(0).notNull(),
  lastSeenAt: timestamp("last_seen_at").defaultNow().notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const ratings = pgTable("ratings", {
  id: uuid("id").defaultRandom().primaryKey(),
  userId: uuid("user_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  category: text("category").notNull(), // BULLET, BLITZ, RAPID, CLASSICAL, CHESS960, PUZZLE
  rating: integer("rating").default(1200).notNull(),
  rd: real("rd").default(200).notNull(),
  volatility: real("volatility").default(0.06).notNull(),
  gamesPlayed: integer("games_played").default(0).notNull(),
  wins: integer("wins").default(0).notNull(),
  losses: integer("losses").default(0).notNull(),
  draws: integer("draws").default(0).notNull(),
});

export const games = pgTable("games", {
  id: text("id").primaryKey(),
  whiteId: uuid("white_id").references(() => users.id),
  blackId: uuid("black_id").references(() => users.id),
  whiteName: text("white_name").notNull(),
  blackName: text("black_name").notNull(),
  variant: text("variant").default("standard").notNull(),
  baseSeconds: integer("base_seconds").default(300).notNull(),
  incrementSeconds: integer("increment_seconds").default(0).notNull(),
  isRated: boolean("is_rated").default(true).notNull(),
  status: text("status").default("WAITING").notNull(), // WAITING, LIVE, COMPLETED, ABORTED
  result: text("result").default("*").notNull(),
  resultReason: text("result_reason"),
  openingEco: text("opening_eco"),
  openingName: text("opening_name"),
  inviteCode: text("invite_code"),
  liveAnalysisEnabled: boolean("live_analysis_enabled").default(false).notNull(),
  whiteAccuracy: real("white_accuracy"),
  blackAccuracy: real("black_accuracy"),
  whiteBestMoves: integer("white_best_moves").default(0).notNull(),
  blackBestMoves: integer("black_best_moves").default(0).notNull(),
  analysisJson: jsonb("analysis_json"),
  stateJson: jsonb("state_json").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const tournaments = pgTable("tournaments", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  format: text("format").default("SWISS").notNull(), // SWISS, ARENA, ROUND_ROBIN
  variant: text("variant").default("standard").notNull(),
  baseSeconds: integer("base_seconds").default(300).notNull(),
  incrementSeconds: integer("increment_seconds").default(2).notNull(),
  rounds: integer("rounds").default(5).notNull(),
  status: text("status").default("UPCOMING").notNull(),
  createdBy: uuid("created_by").references(() => users.id),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const tournamentPlayers = pgTable("tournament_players", {
  id: uuid("id").defaultRandom().primaryKey(),
  tournamentId: uuid("tournament_id")
    .notNull()
    .references(() => tournaments.id, { onDelete: "cascade" }),
  userId: uuid("user_id").references(() => users.id),
  playerName: text("player_name").notNull(),
  score: real("score").default(0).notNull(),
  wins: integer("wins").default(0).notNull(),
});

/** One row per tournament pairing. `gameId` and the opponent are null for a bye. */
export const tournamentGames = pgTable(
  "tournament_games",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    tournamentId: uuid("tournament_id")
      .notNull()
      .references(() => tournaments.id, { onDelete: "cascade" }),
    round: integer("round").notNull(),
    gameId: text("game_id"),
    whitePlayerId: uuid("white_player_id").notNull(),
    blackPlayerId: uuid("black_player_id"),
    result: text("result").default("*").notNull(),
  },
  (t) => ({ tournamentIdx: index("tournament_games_tournament_idx").on(t.tournamentId) })
);

/** Bughouse and Hand & Brain rooms, so they survive a server restart. */
export const teamGames = pgTable(
  "team_games",
  {
    id: text("id").primaryKey(),
    kind: text("kind").notNull(), // bughouse, hand-brain
    inviteCode: text("invite_code").notNull(),
    status: text("status").notNull(),
    stateJson: jsonb("state_json").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (t) => ({ codeIdx: index("team_games_code_idx").on(t.inviteCode) })
);

export const friendships = pgTable("friendships", {
  id: uuid("id").defaultRandom().primaryKey(),
  requesterId: uuid("requester_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  addresseeId: uuid("addressee_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  status: text("status").default("PENDING").notNull(), // PENDING, ACCEPTED, DECLINED, BLOCKED
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const friendLinks = pgTable("friend_links", {
  id: uuid("id").defaultRandom().primaryKey(),
  creatorId: uuid("creator_id")
    .notNull()
    .references(() => users.id, { onDelete: "cascade" }),
  code: text("code").notNull().unique(),
  maxUses: integer("max_uses").default(25).notNull(),
  uses: integer("uses").default(0).notNull(),
  expiresAt: timestamp("expires_at").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

// ============================================================================
// CHESS LAB SCHEMA
// ============================================================================

export const labModels = pgTable("lab_models", {
  id: text("id").primaryKey(),
  name: text("name").notNull(),
  category: text("category").notNull(),
  executionTier: text("execution_tier").notNull(),
  version: text("version"),
  isEnabled: boolean("is_enabled").default(true).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const labModelConfigs = pgTable("lab_model_configs", {
  id: uuid("id").defaultRandom().primaryKey(),
  modelId: text("model_id")
    .notNull()
    .references(() => labModels.id, { onDelete: "cascade" }),
  configName: text("config_name").notNull(),
  hardwareProfile: text("hardware_profile").default("cpu").notNull(),
  settingsJson: jsonb("settings_json").notNull(),
  isDefault: boolean("is_default").default(false).notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labPositions = pgTable("lab_positions", {
  id: uuid("id").defaultRandom().primaryKey(),
  fen: text("fen").notNull(),
  source: text("source").default("manual").notNull(),
  gamePhase: text("game_phase"),
  openingEco: text("opening_eco"),
  openingName: text("opening_name"),
  tagsJson: jsonb("tags_json"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labAnalyses = pgTable("lab_analyses", {
  id: uuid("id").defaultRandom().primaryKey(),
  positionId: uuid("position_id").references(() => labPositions.id, { onDelete: "cascade" }),
  fen: text("fen").notNull(),
  modelId: text("model_id").notNull(),
  status: text("status").notNull(),
  selectedMoveUci: text("selected_move_uci"),
  selectedMoveSan: text("selected_move_san"),
  cp: integer("cp"),
  mate: integer("mate"),
  winPctWhite: real("win_pct_white"),
  depth: integer("depth"),
  nodes: integer("nodes"),
  nps: integer("nps"),
  latencyMs: integer("latency_ms").notNull(),
  costUsd: real("cost_usd"),
  outputJson: jsonb("output_json").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labBattles = pgTable("lab_battles", {
  id: uuid("id").defaultRandom().primaryKey(),
  whiteModelId: text("white_model_id").notNull(),
  blackModelId: text("black_model_id").notNull(),
  initialFen: text("initial_fen").notNull(),
  baseSeconds: integer("base_seconds").default(180).notNull(),
  incrementSeconds: integer("increment_seconds").default(2).notNull(),
  status: text("status").default("QUEUED").notNull(),
  result: text("result").default("*").notNull(),
  resultReason: text("result_reason"),
  pgn: text("pgn"),
  configJson: jsonb("config_json").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const labTournaments = pgTable("lab_tournaments", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  format: text("format").default("ROUND_ROBIN").notNull(),
  rounds: integer("rounds").default(3).notNull(),
  baseSeconds: integer("base_seconds").default(180).notNull(),
  incrementSeconds: integer("increment_seconds").default(2).notNull(),
  status: text("status").default("UPCOMING").notNull(),
  configJson: jsonb("config_json").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labTournamentPlayers = pgTable("lab_tournament_players", {
  id: uuid("id").defaultRandom().primaryKey(),
  tournamentId: uuid("tournament_id")
    .notNull()
    .references(() => labTournaments.id, { onDelete: "cascade" }),
  modelId: text("model_id").notNull(),
  displayName: text("display_name").notNull(),
  score: real("score").default(0).notNull(),
  wins: integer("wins").default(0).notNull(),
  losses: integer("losses").default(0).notNull(),
  draws: integer("draws").default(0).notNull(),
  estimatedElo: integer("estimated_elo"),
});

export const labBenchmarks = pgTable("lab_benchmarks", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  mode: text("mode").notNull(),
  status: text("status").default("QUEUED").notNull(),
  configJson: jsonb("config_json").notNull(),
  summaryJson: jsonb("summary_json"),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
  completedAt: timestamp("completed_at"),
});

export const labBenchmarkResults = pgTable("lab_benchmark_results", {
  id: uuid("id").defaultRandom().primaryKey(),
  benchmarkId: uuid("benchmark_id")
    .notNull()
    .references(() => labBenchmarks.id, { onDelete: "cascade" }),
  modelId: text("model_id").notNull(),
  fen: text("fen").notNull(),
  selectedMoveUci: text("selected_move_uci"),
  referenceMoveUci: text("reference_move_uci"),
  evalRegretCp: real("eval_regret_cp"),
  latencyMs: integer("latency_ms").notNull(),
  costUsd: real("cost_usd"),
  metricsJson: jsonb("metrics_json").notNull(),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labDisagreements = pgTable("lab_disagreements", {
  id: uuid("id").defaultRandom().primaryKey(),
  fen: text("fen").notNull(),
  gamePhase: text("game_phase"),
  category: text("category").default("GENERAL").notNull(),
  maxEvalDeltaCp: integer("max_eval_delta_cp"),
  modelsJson: jsonb("models_json").notNull(),
  referenceJson: jsonb("reference_json"),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labHybridConfigs = pgTable("lab_hybrid_configs", {
  id: uuid("id").defaultRandom().primaryKey(),
  name: text("name").notNull(),
  primaryModelId: text("primary_model_id").notNull(),
  verifierModelId: text("verifier_model_id"),
  policyJson: jsonb("policy_json").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labProviderUsage = pgTable("lab_provider_usage", {
  id: uuid("id").defaultRandom().primaryKey(),
  provider: text("provider").notNull(),
  modelName: text("model_name").notNull(),
  inputTokens: integer("input_tokens").default(0).notNull(),
  outputTokens: integer("output_tokens").default(0).notNull(),
  estimatedCostUsd: real("estimated_cost_usd").default(0).notNull(),
  latencyMs: integer("latency_ms").default(0).notNull(),
  userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const labReports = pgTable("lab_reports", {
  id: uuid("id").defaultRandom().primaryKey(),
  title: text("title").notNull(),
  reportType: text("report_type").notNull(),
  payloadJson: jsonb("payload_json").notNull(),
  createdBy: uuid("created_by").references(() => users.id, { onDelete: "set null" }),
  createdAt: timestamp("created_at").defaultNow().notNull(),
});

export const puzzles = pgTable(
  "puzzles",
  {
    id: text("id").primaryKey(),
    title: text("title").notNull(),
    fen: text("fen").notNull(),
    solutionUci: jsonb("solution_uci").$type<string[]>().notNull(),
    rating: integer("rating").notNull(),
    ratingDeviation: integer("rating_deviation").default(75).notNull(),
    popularity: integer("popularity").default(100).notNull(),
    themes: jsonb("themes").$type<string[]>().notNull(),
    primaryTheme: text("primary_theme").notNull(),
    difficulty: text("difficulty").notNull(), // BEGINNER, INTERMEDIATE, ADVANCED, MASTER
    openingTags: text("opening_tags"),
    source: text("source").default("LICHESS_CC0").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("puzzles_rating_idx").on(table.rating),
    index("puzzles_primary_theme_idx").on(table.primaryTheme),
    index("puzzles_difficulty_idx").on(table.difficulty),
  ]
);

export const puzzleAttempts = pgTable(
  "puzzle_attempts",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "cascade" }),
    puzzleId: text("puzzle_id")
      .notNull()
      .references(() => puzzles.id, { onDelete: "cascade" }),
    solved: boolean("solved").notNull(),
    attempts: integer("attempts").default(1).notNull(),
    timeMs: integer("time_ms").default(0).notNull(),
    ratingBefore: integer("rating_before").notNull(),
    ratingAfter: integer("rating_after").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("puzzle_attempts_user_idx").on(table.userId),
    index("puzzle_attempts_puzzle_idx").on(table.puzzleId),
  ]
);

export const puzzleRushRuns = pgTable(
  "puzzle_rush_runs",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id").references(() => users.id, { onDelete: "set null" }),
    playerName: text("player_name").notNull(),
    mode: text("mode").notNull(), // RUSH_3M, RUSH_5M, SURVIVAL, SPEEDRUN
    score: integer("score").notNull(),
    bestStreak: integer("best_streak").default(0).notNull(),
    strikes: integer("strikes").default(0).notNull(),
    durationMs: integer("duration_ms").notNull(),
    highestPuzzleRating: integer("highest_puzzle_rating").default(1200).notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("puzzle_rush_mode_score_idx").on(table.mode, table.score),
  ]
);

export const puzzleUserStats = pgTable("puzzle_user_stats", {
  userId: uuid("user_id")
    .primaryKey()
    .references(() => users.id, { onDelete: "cascade" }),
  rating: integer("rating").default(1200).notNull(),
  currentStreak: integer("current_streak").default(0).notNull(),
  bestStreak: integer("best_streak").default(0).notNull(),
  totalSolved: integer("total_solved").default(0).notNull(),
  totalAttempted: integer("total_attempted").default(0).notNull(),
  bestRush3m: integer("best_rush_3m").default(0).notNull(),
  bestRush5m: integer("best_rush_5m").default(0).notNull(),
  bestSurvival: integer("best_survival").default(0).notNull(),
  bestSpeedrun: integer("best_speedrun").default(0).notNull(),
  updatedAt: timestamp("updated_at").defaultNow().notNull(),
});

export const repertoires = pgTable(
  "repertoires",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    name: text("name").notNull(),
    side: text("side").notNull(), // "w" | "b"
    treeJson: jsonb("tree_json").notNull(),
    pgn: text("pgn").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [index("repertoires_user_idx").on(table.userId)]
);

export const repertoireCards = pgTable(
  "repertoire_cards",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    repertoireId: uuid("repertoire_id")
      .notNull()
      .references(() => repertoires.id, { onDelete: "cascade" }),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    nodeId: text("node_id").notNull(),
    fenBefore: text("fen_before").notNull(),
    expectedUci: text("expected_uci").notNull(),
    expectedSan: text("expected_san").notNull(),
    lineLabel: text("line_label").notNull(),
    repetitions: integer("repetitions").default(0).notNull(),
    intervalDays: real("interval_days").default(0).notNull(),
    /** Which algorithm last wrote easeFactor: FSRS stores difficulty there, SM2 stores ease. */
    scheduler: text("scheduler").default("FSRS").notNull(),
    easeFactor: real("ease_factor").default(2.5).notNull(),
    lapses: integer("lapses").default(0).notNull(),
    lastCorrect: boolean("last_correct"),
    dueAt: timestamp("due_at").defaultNow().notNull(),
    lastReviewedAt: timestamp("last_reviewed_at"),
  },
  (table) => [
    index("repertoire_cards_rep_due_idx").on(table.repertoireId, table.dueAt),
    index("repertoire_cards_user_idx").on(table.userId),
  ]
);

export const customBots = pgTable(
  "custom_bots",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    ownerId: uuid("owner_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    ownerUsername: text("owner_username").notNull(),
    name: text("name").notNull(),
    avatar: text("avatar").default("🧬").notNull(),
    elo: integer("elo").default(1400).notNull(),
    skill: integer("skill").default(9).notNull(),
    style: text("style").default("BALANCED").notNull(),
    thinkMs: integer("think_ms").default(380).notNull(),
    gamesAnalyzed: integer("games_analyzed").default(0).notNull(),
    isPublic: boolean("is_public").default(false).notNull(),
    bio: text("bio").notNull(),
    openingBookJson: jsonb("opening_book_json").$type<string[][]>().notNull(),
    dnaJson: jsonb("dna_json").notNull(),
    createdAt: timestamp("created_at").defaultNow().notNull(),
    updatedAt: timestamp("updated_at").defaultNow().notNull(),
  },
  (table) => [
    index("custom_bots_owner_idx").on(table.ownerId),
    index("custom_bots_public_idx").on(table.isPublic),
  ]
);

export const personalPuzzles = pgTable(
  "personal_puzzles",
  {
    id: uuid("id").defaultRandom().primaryKey(),
    userId: uuid("user_id")
      .notNull()
      .references(() => users.id, { onDelete: "cascade" }),
    sourceGameId: text("source_game_id"),
    sourceLabel: text("source_label").notNull(),
    ply: integer("ply").default(0).notNull(),
    title: text("title").notNull(),
    theme: text("theme").default("tactic").notNull(),
    difficulty: text("difficulty").default("INTERMEDIATE").notNull(),
    rating: integer("rating").default(1400).notNull(),
    fen: text("fen").notNull(),
    playedSan: text("played_san").notNull(),
    solutionUci: jsonb("solution_uci").$type<string[]>().notNull(),
    solutionSan: jsonb("solution_san").$type<string[]>().notNull(),
    evalGapCp: integer("eval_gap_cp").default(0).notNull(),
    explanation: text("explanation").notNull(),
    attempts: integer("attempts").default(0).notNull(),
    solvedCount: integer("solved_count").default(0).notNull(),
    lastSolvedAt: timestamp("last_solved_at"),
    createdAt: timestamp("created_at").defaultNow().notNull(),
  },
  (table) => [
    index("personal_puzzles_user_idx").on(table.userId),
    index("personal_puzzles_user_fen_idx").on(table.userId, table.fen),
  ]
);
