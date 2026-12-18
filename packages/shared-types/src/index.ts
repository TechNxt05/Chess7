export type LabModelId =
  | "stockfish-wasm"
  | "stockfish-native"
  | "lc0"
  | "maia"
  | "berserk"
  | "jev"
  | "laya"
  | "gemini"
  | "groq"
  | "openrouter"
  | "lichess-cloud";

export type LabModelCategory =
  | "SEARCH_ENGINE"
  | "NEURAL_ENGINE"
  | "DECISION_MODEL"
  | "LLM_PROVIDER"
  | "CLOUD_REFERENCE";

export type LabExecutionTier =
  | "CLIENT_WASM"
  | "EXTERNAL_API"
  | "ENGINE_WORKER"
  | "PYTHON_INFERENCE";

export type LabHardwareProfile = "cpu" | "gpu";

export type LabModelStatus =
  | "ACTIVE"
  | "DEACTIVATED"
  | "ADMIN_ONLY"
  | "UNAVAILABLE"
  | "ERROR";

export interface LabModelCapabilities {
  supportsMultiPv: boolean;
  supportsDepth: boolean;
  supportsNodes: boolean;
  supportsMovePreferences: boolean;
  supportsNaturalLanguage: boolean;
  isLiveEngine: boolean;
}

export interface LabModelDefinition {
  id: LabModelId;
  name: string;
  shortName: string;
  category: LabModelCategory;
  executionTier: LabExecutionTier;
  description: string;
  isFreeTier: boolean;
  requiresWorker: boolean;
  adminOnlyByDefault: boolean;
  capabilities: LabModelCapabilities;
  version?: string;
}

export interface LabModelHealth {
  id: LabModelId;
  status: LabModelStatus;
  available: boolean;
  reason?: string;
  hardwareProfile?: LabHardwareProfile;
  version?: string;
  checkedAt: string;
}

export interface LabProviderStatus {
  id: "jev" | "laya" | "gemini" | "groq" | "openrouter" | "engine-worker";
  name: string;
  configured: boolean;
  active: boolean;
  isFreeTier: boolean;
  detail: string;
}

export interface LabCandidateMove {
  uci: string;
  san: string;
  cp?: number | null;
  mate?: number | null;
  winPctWhite?: number | null;
  preferenceProb?: number | null;
  pvUci?: string[];
  pvSan?: string[];
  depth?: number;
  nodes?: number;
}

export interface LabModelAnalysisResult {
  modelId: LabModelId;
  modelName: string;
  category: LabModelCategory;
  status: "OK" | "ERROR" | "UNAVAILABLE";
  selectedMoveUci: string | null;
  selectedMoveSan: string | null;
  candidates: LabCandidateMove[];
  cp: number | null;
  mate: number | null;
  winPctWhite: number | null;
  depth: number | null;
  nodes: number | null;
  nps: number | null;
  latencyMs: number;
  costUsd: number | null;
  error?: string;
  rawMeta?: Record<string, unknown>;
}

export interface LabAnalyzeRequest {
  fen: string;
  modelIds: LabModelId[];
  movetimeMs?: number;
  depth?: number;
  multiPv?: number;
}

export interface LabComparisonResult {
  fen: string;
  legalMovesCount: number;
  results: LabModelAnalysisResult[];
  consensusMoveUci: string | null;
  hasDisagreement: boolean;
  uniqueMoveCount: number;
  createdAt: string;
}

export type LabTournamentFormat =
  | "ROUND_ROBIN"
  | "SWISS"
  | "MATCH_SERIES"
  | "OPENING_TEST"
  | "TACTICAL_TEST";

export interface LabHybridPolicy {
  id: string;
  name: string;
  description: string;
  primaryModel: LabModelId;
  verifierModel?: LabModelId;
  blunderThresholdCp?: number;
  topKCandidates?: number;
}

export interface LabCoachRequest {
  fen: string;
  provider: "gemini" | "groq" | "openrouter";
  question: string;
  playedMoveSan?: string;
  engineEvalSummary?: string;
}
