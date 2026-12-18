import type {
  LabHardwareProfile,
  LabModelDefinition,
  LabModelHealth,
  LabModelId,
  LabProviderStatus,
} from "@chess7/shared-types";

export const LAB_MODEL_DEFINITIONS: LabModelDefinition[] = [
  {
    id: "stockfish-wasm",
    name: "Stockfish 19 (Browser WASM)",
    shortName: "Stockfish WASM",
    category: "SEARCH_ENGINE",
    executionTier: "CLIENT_WASM",
    description: "Client-side Stockfish 19 NNUE running in WebAssembly at zero server cost.",
    isFreeTier: true,
    requiresWorker: false,
    adminOnlyByDefault: false,
    version: "19-lite",
    capabilities: {
      supportsMultiPv: true,
      supportsDepth: true,
      supportsNodes: true,
      supportsMovePreferences: false,
      supportsNaturalLanguage: false,
      isLiveEngine: true,
    },
  },
  {
    id: "lichess-cloud",
    name: "Lichess Cloud Evaluation",
    shortName: "Lichess Cloud",
    category: "CLOUD_REFERENCE",
    executionTier: "EXTERNAL_API",
    description: "Cached cloud evaluations and opening references from Lichess (not an independent live engine).",
    isFreeTier: true,
    requiresWorker: false,
    adminOnlyByDefault: false,
    capabilities: {
      supportsMultiPv: true,
      supportsDepth: true,
      supportsNodes: true,
      supportsMovePreferences: false,
      supportsNaturalLanguage: false,
      isLiveEngine: false,
    },
  },
  {
    id: "stockfish-native",
    name: "Stockfish 19 (Server UCI)",
    shortName: "Stockfish 19",
    category: "SEARCH_ENGINE",
    executionTier: "ENGINE_WORKER",
    description: "Full multi-threaded native Stockfish 19 UCI engine on the dedicated engine worker.",
    isFreeTier: false,
    requiresWorker: true,
    adminOnlyByDefault: true,
    version: "19",
    capabilities: {
      supportsMultiPv: true,
      supportsDepth: true,
      supportsNodes: true,
      supportsMovePreferences: false,
      supportsNaturalLanguage: false,
      isLiveEngine: true,
    },
  },
  {
    id: "lc0",
    name: "Leela Chess Zero (Lc0)",
    shortName: "Lc0",
    category: "NEURAL_ENGINE",
    executionTier: "ENGINE_WORKER",
    description: "MCTS + deep neural network chess engine (requires Lc0 binary and network weights).",
    isFreeTier: false,
    requiresWorker: true,
    adminOnlyByDefault: true,
    capabilities: {
      supportsMultiPv: true,
      supportsDepth: false,
      supportsNodes: true,
      supportsMovePreferences: true,
      supportsNaturalLanguage: false,
      isLiveEngine: true,
    },
  },
  {
    id: "maia",
    name: "Maia Chess (Human-Like NN)",
    shortName: "Maia",
    category: "NEURAL_ENGINE",
    executionTier: "ENGINE_WORKER",
    description: "Lc0 running human-aligned Maia weights to compare human intuition vs. superhuman engines.",
    isFreeTier: false,
    requiresWorker: true,
    adminOnlyByDefault: true,
    capabilities: {
      supportsMultiPv: true,
      supportsDepth: false,
      supportsNodes: true,
      supportsMovePreferences: true,
      supportsNaturalLanguage: false,
      isLiveEngine: true,
    },
  },
  {
    id: "berserk",
    name: "Berserk UCI",
    shortName: "Berserk",
    category: "SEARCH_ENGINE",
    executionTier: "ENGINE_WORKER",
    description: "Independent open-source alpha-beta NNUE chess engine for multi-engine benchmarks.",
    isFreeTier: false,
    requiresWorker: true,
    adminOnlyByDefault: true,
    capabilities: {
      supportsMultiPv: true,
      supportsDepth: true,
      supportsNodes: true,
      supportsMovePreferences: false,
      supportsNaturalLanguage: false,
      isLiveEngine: true,
    },
  },
  {
    id: "laya",
    name: "Laya (Open-Source System-1)",
    shortName: "Laya",
    category: "DECISION_MODEL",
    executionTier: "PYTHON_INFERENCE",
    description: "Non-autoregressive ModernBERT-large System-1 decision model via open-source chess inference.",
    isFreeTier: true,
    requiresWorker: false,
    adminOnlyByDefault: false,
    capabilities: {
      supportsMultiPv: false,
      supportsDepth: false,
      supportsNodes: false,
      supportsMovePreferences: true,
      supportsNaturalLanguage: false,
      isLiveEngine: false,
    },
  },
  {
    id: "jev",
    name: "Jev (TypeSafe AI System-1)",
    shortName: "Jev",
    category: "DECISION_MODEL",
    executionTier: "EXTERNAL_API",
    description: "Structured Choice/Score System-1 decision model (deactivated until JEV_API_KEY is configured).",
    isFreeTier: false,
    requiresWorker: false,
    adminOnlyByDefault: false,
    capabilities: {
      supportsMultiPv: false,
      supportsDepth: false,
      supportsNodes: false,
      supportsMovePreferences: true,
      supportsNaturalLanguage: false,
      isLiveEngine: false,
    },
  },
  {
    id: "gemini",
    name: "Google Gemini",
    shortName: "Gemini",
    category: "LLM_PROVIDER",
    executionTier: "EXTERNAL_API",
    description: "Grounded chess coaching, disagreement explanations, and strategic summaries.",
    isFreeTier: true,
    requiresWorker: false,
    adminOnlyByDefault: false,
    capabilities: {
      supportsMultiPv: false,
      supportsDepth: false,
      supportsNodes: false,
      supportsMovePreferences: false,
      supportsNaturalLanguage: true,
      isLiveEngine: false,
    },
  },
  {
    id: "groq",
    name: "Groq LPU Inference",
    shortName: "Groq",
    category: "LLM_PROVIDER",
    executionTier: "EXTERNAL_API",
    description: "Low-latency move commentary and interactive coaching.",
    isFreeTier: true,
    requiresWorker: false,
    adminOnlyByDefault: false,
    capabilities: {
      supportsMultiPv: false,
      supportsDepth: false,
      supportsNodes: false,
      supportsMovePreferences: false,
      supportsNaturalLanguage: true,
      isLiveEngine: false,
    },
  },
  {
    id: "openrouter",
    name: "OpenRouter Gateway",
    shortName: "OpenRouter",
    category: "LLM_PROVIDER",
    executionTier: "EXTERNAL_API",
    description: "Multi-model LLM gateway for comparing reasoning models and free-tier coaching models.",
    isFreeTier: true,
    requiresWorker: false,
    adminOnlyByDefault: false,
    capabilities: {
      supportsMultiPv: false,
      supportsDepth: false,
      supportsNodes: false,
      supportsMovePreferences: false,
      supportsNaturalLanguage: true,
      isLiveEngine: false,
    },
  },
];

export function getHardwareProfile(): LabHardwareProfile {
  return process.env.ENGINE_HARDWARE_PROFILE === "gpu" ? "gpu" : "cpu";
}

export function isLabAdminUser(username?: string | null): boolean {
  const allowlist = (process.env.LAB_ADMIN_USERNAMES || "")
    .split(",")
    .map((s) => s.trim().toLowerCase())
    .filter(Boolean);
  if (allowlist.length === 0) return false;
  if (!username) return false;
  return allowlist.includes(username.toLowerCase());
}

export function getProviderStatuses(): LabProviderStatus[] {
  const workerUrl = Boolean(process.env.ENGINE_WORKER_URL?.trim());
  const jevConfigured = Boolean(process.env.JEV_API_KEY?.trim());
  const layaConfigured = Boolean(process.env.LAYA_ENDPOINT_URL?.trim());
  const geminiConfigured = Boolean(process.env.GEMINI_API_KEY?.trim());
  const groqConfigured = Boolean(process.env.GROQ_API_KEY?.trim());
  const openrouterConfigured = Boolean(process.env.OPENROUTER_API_KEY?.trim());

  return [
    {
      id: "gemini",
      name: "Google Gemini",
      configured: geminiConfigured,
      active: geminiConfigured,
      isFreeTier: true,
      detail: geminiConfigured ? "API key configured on server" : "Set GEMINI_API_KEY to enable coaching",
    },
    {
      id: "groq",
      name: "Groq",
      configured: groqConfigured,
      active: groqConfigured,
      isFreeTier: true,
      detail: groqConfigured ? "API key configured on server" : "Set GROQ_API_KEY to enable fast commentary",
    },
    {
      id: "openrouter",
      name: "OpenRouter",
      configured: openrouterConfigured,
      active: openrouterConfigured,
      isFreeTier: true,
      detail: openrouterConfigured
        ? "API key configured on server"
        : "Set OPENROUTER_API_KEY for multi-model LLMs",
    },
    {
      id: "laya",
      name: "Laya (Open-Source)",
      configured: layaConfigured,
      active: layaConfigured,
      isFreeTier: true,
      detail: layaConfigured
        ? "Inference endpoint configured"
        : "Set LAYA_ENDPOINT_URL (HF Space or local Python sidecar)",
    },
    {
      id: "jev",
      name: "Jev (TypeSafe AI)",
      configured: jevConfigured,
      active: jevConfigured,
      isFreeTier: false,
      detail: jevConfigured
        ? "JEV_API_KEY configured"
        : "Deactivated (paid API — set JEV_API_KEY when ready)",
    },
    {
      id: "engine-worker",
      name: "Dedicated Engine Worker",
      configured: workerUrl,
      active: workerUrl,
      isFreeTier: false,
      detail: workerUrl
        ? `Worker configured (${getHardwareProfile().toUpperCase()} profile)`
        : "Optional local/VPS worker not connected (browser WASM remains active)",
    },
  ];
}

export async function checkModelHealth(username?: string | null): Promise<LabModelHealth[]> {
  const checkedAt = new Date().toISOString();
  const hardwareProfile = getHardwareProfile();
  const workerUrl = process.env.ENGINE_WORKER_URL?.trim();
  const isAdmin = isLabAdminUser(username);
  const adminRestrictionEnabled = Boolean(process.env.LAB_ADMIN_USERNAMES?.trim());

  let workerCapabilities: Partial<Record<LabModelId, { available: boolean; version?: string; reason?: string }>> = {};

  if (workerUrl) {
    try {
      const controller = new AbortController();
      const timeout = setTimeout(() => controller.abort(), 2000);
      const res = await fetch(`${workerUrl.replace(/\/$/, "")}/health`, {
        signal: controller.signal,
      });
      clearTimeout(timeout);
      if (res.ok) {
        const data = (await res.json()) as {
          engines?: Partial<Record<LabModelId, { available: boolean; version?: string; reason?: string }>>;
        };
        workerCapabilities = data.engines ?? {};
      }
    } catch {
      workerCapabilities = {};
    }
  }

  return LAB_MODEL_DEFINITIONS.map((model): LabModelHealth => {
    if (model.id === "stockfish-wasm" || model.id === "lichess-cloud") {
      return {
        id: model.id,
        status: "ACTIVE",
        available: true,
        hardwareProfile,
        version: model.version,
        checkedAt,
      };
    }

    if (model.id === "jev") {
      const enabled = Boolean(process.env.JEV_API_KEY?.trim());
      return {
        id: model.id,
        status: enabled ? "ACTIVE" : "DEACTIVATED",
        available: enabled,
        reason: enabled ? undefined : "Deactivated: JEV_API_KEY not configured (paid API)",
        checkedAt,
      };
    }

    if (model.id === "laya") {
      const enabled = Boolean(process.env.LAYA_ENDPOINT_URL?.trim());
      return {
        id: model.id,
        status: enabled ? "ACTIVE" : "UNAVAILABLE",
        available: enabled,
        reason: enabled ? undefined : "Set LAYA_ENDPOINT_URL to enable Laya inference",
        hardwareProfile,
        checkedAt,
      };
    }

    if (model.id === "gemini" || model.id === "groq" || model.id === "openrouter") {
      const envMap: Record<"gemini" | "groq" | "openrouter", string | undefined> = {
        gemini: process.env.GEMINI_API_KEY,
        groq: process.env.GROQ_API_KEY,
        openrouter: process.env.OPENROUTER_API_KEY,
      };
      const enabled = Boolean(envMap[model.id]?.trim());
      return {
        id: model.id,
        status: enabled ? "ACTIVE" : "UNAVAILABLE",
        available: enabled,
        reason: enabled ? undefined : `API key not configured on server`,
        checkedAt,
      };
    }

    if (model.requiresWorker) {
      if (adminRestrictionEnabled && !isAdmin) {
        return {
          id: model.id,
          status: "ADMIN_ONLY",
          available: false,
          reason: "Restricted to lab admin accounts in public deployment",
          hardwareProfile,
          checkedAt,
        };
      }
      if (!workerUrl) {
        return {
          id: model.id,
          status: "UNAVAILABLE",
          available: false,
          reason: "ENGINE_WORKER_URL not configured",
          hardwareProfile,
          checkedAt,
        };
      }
      const cap = workerCapabilities[model.id];
      return {
        id: model.id,
        status: cap?.available ? "ACTIVE" : "UNAVAILABLE",
        available: Boolean(cap?.available),
        version: cap?.version ?? model.version,
        reason: cap?.available ? undefined : cap?.reason || "Engine binary/weights not detected on worker",
        hardwareProfile,
        checkedAt,
      };
    }

    return {
      id: model.id,
      status: "UNAVAILABLE",
      available: false,
      checkedAt,
    };
  });
}
