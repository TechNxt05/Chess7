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

export async function callGroundedChessCoach(
  req: LabCoachRequest,
  keys: {
    geminiKey?: string;
    groqKey?: string;
    openrouterKey?: string;
  },
  fetchImpl: typeof fetch = fetch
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
        model: "gemini-2.0-flash",
        answer: "",
        latencyMs: Date.now() - started,
        error: "GEMINI_API_KEY not configured on server",
      };
    }
    const model = "gemini-2.0-flash";
    try {
      const res = await fetchImpl(
        `https://generativelanguage.googleapis.com/v1beta/models/${model}:generateContent?key=${encodeURIComponent(key)}`,
        {
          method: "POST",
          headers: { "Content-Type": "application/json" },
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
      const text = data.candidates?.[0]?.content?.parts?.[0]?.text?.trim() || "";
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
  const model = isGroq ? "llama-3.3-70b-versatile" : "meta-llama/llama-3.3-70b-instruct:free";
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
