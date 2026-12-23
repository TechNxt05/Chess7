import { Chess } from "chess.js";
import type { LabCoachRequest } from "@chess7/shared-types";

export interface CoachResponse {
  ok: boolean;
  provider: "gemini" | "groq" | "openrouter";
  model: string;
  answer: string;
  latencyMs: number;
  inputTokens?: number;
  outputTokens?: number;
  error?: string;
}

/**
 * Providers retire models regularly, so each one can be changed from the environment without a
 * code change (GEMINI_MODEL, GROQ_MODEL, OPENROUTER_MODEL).
 */
const DEFAULT_MODELS = {
  gemini: "gemini-3.6-flash",
  groq: "openai/gpt-oss-120b",
  openrouter: "google/gemma-4-31b-it:free",
} as const;

function modelFor(provider: keyof typeof DEFAULT_MODELS): string {
  const env = typeof process === "undefined" ? undefined : process.env[`${provider.toUpperCase()}_MODEL`];
  return env?.trim() || DEFAULT_MODELS[provider];
}

export async function callGroundedChessCoach(
  req: LabCoachRequest,
  keys: {
    geminiKey?: string;
    groqKey?: string;
    openrouterKey?: string;
  },
  fetchImpl: typeof fetch = fetch,
  timeoutMs = 20_000
): Promise<CoachResponse> {
  const started = Date.now();
  const chess = new Chess(req.fen);
  const legalMoves = chess.moves().slice(0, 40).join(", ");

  const systemPrompt =
    "You are Chess7 AI Coach. Ground every explanation strictly in the provided FEN, legal moves, played move, and engine evaluation. Never invent engine evaluations or claim to have searched deeper than the provided data.";
  const userPrompt = [
    `FEN: ${req.fen}`,
    `Side to move: ${chess.turn() === "w" ? "White" : "Black"}`,
    `Legal moves (sample): ${legalMoves}`,
    req.playedMoveSan ? `Played move: ${req.playedMoveSan}` : null,
    req.engineEvalSummary ? `Engine evaluation & PV: ${req.engineEvalSummary}` : null,
    `Question: ${req.question}`,
  ]
    .filter(Boolean)
    .join("\n");

  if (req.provider === "gemini") {
    const key = keys.geminiKey?.trim();
    if (!key) {
      return {
        ok: false,
        provider: "gemini",
        model: modelFor("gemini"),
        answer: "",
        latencyMs: Date.now() - started,
        error: "GEMINI_API_KEY not configured on server",
      };
    }
    const model = modelFor("gemini");
    try {
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${encodeURIComponent(model)}:generateContent`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json", "x-goog-api-key": key },
          signal: AbortSignal.timeout(timeoutMs),
          body: JSON.stringify({
            systemInstruction: { parts: [{ text: systemPrompt }] },
            contents: [{ role: "user", parts: [{ text: userPrompt }] }],
          }),
        }
      );
      if (!res.ok) {
        return {
          ok: false,
          provider: "gemini",
          model,
          answer: "",
          latencyMs: Date.now() - started,
          error: `Gemini API HTTP ${res.status}`,
        };
      }
      const data = (await res.json()) as {
        candidates?: Array<{ content?: { parts?: Array<{ text?: string }> } }>;
        usageMetadata?: { promptTokenCount?: number; candidatesTokenCount?: number };
      };
      const text = data.candidates?.[0]?.content?.parts?.map((p) => p.text ?? "").join("").trim() || "";
      return {
        ok: Boolean(text),
        provider: "gemini",
        model,
        answer: text,
        latencyMs: Date.now() - started,
        inputTokens: data.usageMetadata?.promptTokenCount,
        outputTokens: data.usageMetadata?.candidatesTokenCount,
      };
    } catch (err) {
      return {
        ok: false,
        provider: "gemini",
        model,
        answer: "",
        latencyMs: Date.now() - started,
        error: err instanceof Error ? err.message : "Gemini request failed",
      };
    }
  }

  const isGroq = req.provider === "groq";
  const key = isGroq ? keys.groqKey?.trim() : keys.openrouterKey?.trim();
  const model = modelFor(isGroq ? "groq" : "openrouter");
  const url = isGroq
    ? "https://api.groq.com/openai/v1/chat/completions"
    : "https://openrouter.ai/api/v1/chat/completions";

  if (!key) {
    return {
      ok: false,
      provider: req.provider,
      model,
      answer: "",
      latencyMs: Date.now() - started,
      error: `${isGroq ? "GROQ_API_KEY" : "OPENROUTER_API_KEY"} not configured on server`,
    };
  }

  try {
    const res = await fetchImpl(url, {
      method: "POST",
      signal: AbortSignal.timeout(timeoutMs),
      headers: {
        "Content-Type": "application/json",
        Authorization: `Bearer ${key}`,
      },
      body: JSON.stringify({
        model,
        messages: [
          { role: "system", content: systemPrompt },
          { role: "user", content: userPrompt },
        ],
        temperature: 0.3,
      }),
    });
    if (!res.ok) {
      return {
        ok: false,
        provider: req.provider,
        model,
        answer: "",
        latencyMs: Date.now() - started,
        error: `${req.provider} API HTTP ${res.status}`,
      };
    }
    const data = (await res.json()) as {
      choices?: Array<{ message?: { content?: string } }>;
      usage?: { prompt_tokens?: number; completion_tokens?: number };
    };
    const text = data.choices?.[0]?.message?.content?.trim() || "";
    return {
      ok: Boolean(text),
      provider: req.provider,
      model,
      answer: text,
      latencyMs: Date.now() - started,
      inputTokens: data.usage?.prompt_tokens,
      outputTokens: data.usage?.completion_tokens,
    };
  } catch (err) {
    return {
      ok: false,
      provider: req.provider,
      model,
      answer: "",
      latencyMs: Date.now() - started,
      error: err instanceof Error ? err.message : `${req.provider} request failed`,
    };
  }
}

/**
 * Asks the chosen provider first and, if it fails or is slow, the other configured ones.
 * `provider` in the response names the one that answered.
 */
export async function askCoachWithFallback(
  req: LabCoachRequest,
  keys: Parameters<typeof callGroundedChessCoach>[1],
  fetchImpl: typeof fetch = fetch
): Promise<CoachResponse> {
  const keyOf = { gemini: keys.geminiKey, groq: keys.groqKey, openrouter: keys.openrouterKey };
  const others = (["groq", "gemini", "openrouter"] as const).filter(
    (p) => p !== req.provider && keyOf[p]?.trim()
  );
  const timeoutMs = others.length ? 9_000 : 20_000;
  const first = await callGroundedChessCoach(req, keys, fetchImpl, timeoutMs);
  if (first.ok) return first;
  for (const provider of others) {
    const next = await callGroundedChessCoach({ ...req, provider }, keys, fetchImpl, timeoutMs);
    if (next.ok) return next;
  }
  return first;
}
