import { Chess } from "chess.js";
import type { LabModelAnalysisResult, LabModelCategory, LabModelId } from "@chess7/shared-types";

export interface DebateParticipantEntry {
  modelId: LabModelId;
  modelName: string;
  category: LabModelCategory;
  // Round 1 (Blind)
  round1MoveUci: string;
  round1MoveSan: string;
  round1Reasoning: string;
  // Strictly separated metric domains
  engineEval: {
    cp: number | null;
    mate: number | null;
    depth: number | null;
    pvSan: string[];
  } | null;
  humanPrediction: {
    predictedSan: string;
    probability: number | null;
  } | null;
  decisionConfidence: {
    preferenceScore: number | null;
    latencyMs: number;
  } | null;
  // Round 2 (Re-evaluation after seeing competing proposals)
  round2MoveUci: string;
  round2MoveSan: string;
  changedMind: boolean;
  round2Reasoning: string;
}

export interface SkippedDebateModel {
  modelId: LabModelId;
  reason: string;
}

export interface DebateVerificationSummary {
  verifiedBy: string;
  bestMoveUci: string | null;
  bestMoveSan: string | null;
  cp: number | null;
  mate: number | null;
  depth: number | null;
  pvSan: string[];
  candidateRankings: Array<{
    uci: string;
    san: string;
    cp: number | null;
    mate: number | null;
    supportersRound1: string[];
    supportersRound2: string[];
  }>;
}

export interface DebateRecord {
  id: string;
  timestamp: string;
  fen: string;
  participants: DebateParticipantEntry[];
  skippedModels: SkippedDebateModel[];
  disagreementCount: number;
  consensusReached: boolean;
  finalSummary: DebateVerificationSummary;
}

export function validateLegalMove(
  fen: string,
  uci: string | null | undefined
): { uci: string; san: string } | null {
  if (!uci || uci.length < 4) return null;
  try {
    const chess = new Chess(fen);
    const m = chess.move({
      from: uci.slice(0, 2),
      to: uci.slice(2, 4),
      promotion: uci.length > 4 ? (uci[4] as "q" | "r" | "b" | "n") : undefined,
    });
    if (!m) return null;
    return {
      uci: `${m.from}${m.to}${m.promotion ?? ""}`,
      san: m.san,
    };
  } catch {
    return null;
  }
}

/** Engine scores are from White's side; a debater wants the best move for the side to play. */
function moverScore(turn: "w" | "b", e: { cp?: number | null; mate?: number | null }): number | null {
  const white = e.mate != null ? (e.mate > 0 ? 10_000 - e.mate : -10_000 - e.mate) : (e.cp ?? null);
  return white === null ? null : turn === "w" ? white : -white;
}

export async function runAiDebate(opts: {
  fen: string;
  modelIds: LabModelId[];
  analyzeModelsFn: (
    fen: string,
    modelIds: LabModelId[]
  ) => Promise<LabModelAnalysisResult[]>;
  verifyEngineFn: (fen: string) => Promise<LabModelAnalysisResult>;
}): Promise<DebateRecord> {
  // Round 1: Blind independent recommendations
  const rawResults = await opts.analyzeModelsFn(opts.fen, opts.modelIds);

  const validResults: Array<{
    raw: LabModelAnalysisResult;
    legal: { uci: string; san: string };
  }> = [];
  const skippedModels: SkippedDebateModel[] = [];

  for (const r of rawResults) {
    if (r.status !== "OK" || !r.selectedMoveUci) {
      skippedModels.push({
        modelId: r.modelId,
        reason: r.error || `Unavailable (${r.status})`,
      });
      continue;
    }
    const legal = validateLegalMove(opts.fen, r.selectedMoveUci);
    if (!legal) {
      skippedModels.push({
        modelId: r.modelId,
        reason: `Rejected illegal move recommendation: ${r.selectedMoveUci}`,
      });
      continue;
    }
    validResults.push({ raw: r, legal });
  }

  // Round 3 verification data (used both as structured evidence & final verification)
  const verificationRes = await opts.verifyEngineFn(opts.fen);
  const verifiedTopLegal = validateLegalMove(opts.fen, verificationRes.selectedMoveUci);

  const candidateScoreMap = new Map<string, { cp: number | null; mate: number | null; san: string }>();
  for (const c of verificationRes.candidates) {
    const leg = validateLegalMove(opts.fen, c.uci);
    if (leg) {
      candidateScoreMap.set(leg.uci, {
        cp: c.cp ?? null,
        mate: c.mate ?? null,
        san: leg.san,
      });
    }
  }

  // Unique Round 1 proposals
  const round1Unique = new Map<string, { uci: string; san: string; supporters: string[] }>();
  for (const v of validResults) {
    const existing = round1Unique.get(v.legal.uci) ?? {
      uci: v.legal.uci,
      san: v.legal.san,
      supporters: [],
    };
    existing.supporters.push(v.raw.modelName);
    round1Unique.set(v.legal.uci, existing);
  }

  // Round 2: Re-evaluation after seeing competing candidates & structured evidence
  const turn = opts.fen.split(" ")[1] === "b" ? "b" : "w";
  const participants: DebateParticipantEntry[] = validResults.map(({ raw, legal }) => {
    const isSearch = raw.category === "SEARCH_ENGINE";
    const isHuman = raw.modelId === "maia";
    const topCand = raw.candidates[0];
    const pvSan = topCand?.pvSan ?? [];

    const ownScore = candidateScoreMap.get(legal.uci);
    // Outside the verifier's list: at best as good as the weakest line on it.
    const listed = [...candidateScoreMap.values()].map((c) => moverScore(turn, c)).filter((v) => v !== null);
    const ownCp =
      (ownScore ? moverScore(turn, ownScore) : listed.length > 0 ? Math.min(...listed) : moverScore(turn, raw)) ?? 0;

    // Find strongest competing proposal from Round 1
    let bestCompeting: { uci: string; san: string; cp: number; supporters: string[] } | null = null;
    for (const prop of round1Unique.values()) {
      if (prop.uci === legal.uci) continue;
      const ver = candidateScoreMap.get(prop.uci);
      const cp = (ver ? moverScore(turn, ver) : null) ?? -99_999;
      if (!bestCompeting || cp > bestCompeting.cp) {
        bestCompeting = { uci: prop.uci, san: prop.san, cp, supporters: prop.supporters };
      }
    }

    let round2MoveUci = legal.uci;
    let round2MoveSan = legal.san;
    let changedMind = false;
    let round2Reasoning = `Maintained ${legal.san} after reviewing ${round1Unique.size} competing proposal(s).`;

    if (
      bestCompeting &&
      bestCompeting.cp - ownCp >= 65 &&
      !isHuman // Maia preserves human-like move prediction rather than pretending to be Stockfish
    ) {
      round2MoveUci = bestCompeting.uci;
      round2MoveSan = bestCompeting.san;
      changedMind = true;
      round2Reasoning = `Switched from ${legal.san} to ${bestCompeting.san} (proposed by ${bestCompeting.supporters.join(", ")}) due to +${((bestCompeting.cp - ownCp) / 100).toFixed(2)} tactical advantage.`;
    } else if (isHuman && bestCompeting && bestCompeting.cp - ownCp >= 80) {
      round2Reasoning = `Maintained human prediction ${legal.san}; noted engine preference for ${bestCompeting.san} (+${((bestCompeting.cp - ownCp) / 100).toFixed(2)}).`;
    }

    const round1Reasoning = isSearch
      ? `Search depth ${raw.depth ?? "?"}: ${legal.san}${pvSan.length > 0 ? ` (PV: ${pvSan.slice(0, 4).join(" ")})` : ""}`
      : isHuman
        ? `Human-style move prediction: ${legal.san}`
        : `Decision-model selection: ${legal.san} (${raw.latencyMs}ms)`;

    return {
      modelId: raw.modelId,
      modelName: raw.modelName,
      category: raw.category,
      round1MoveUci: legal.uci,
      round1MoveSan: legal.san,
      round1Reasoning,
      engineEval: isSearch
        ? {
            cp: raw.cp ?? null,
            mate: raw.mate ?? null,
            depth: raw.depth ?? null,
            pvSan,
          }
        : null,
      humanPrediction: isHuman
        ? {
            predictedSan: legal.san,
            probability: topCand?.preferenceProb ?? null,
          }
        : null,
      decisionConfidence:
        !isSearch && !isHuman
          ? {
              preferenceScore: topCand?.preferenceProb ?? null,
              latencyMs: raw.latencyMs,
            }
          : null,
      round2MoveUci,
      round2MoveSan,
      changedMind,
      round2Reasoning,
    };
  });

  // Final candidate rankings
  const r2SupportMap = new Map<string, string[]>();
  for (const p of participants) {
    const arr = r2SupportMap.get(p.round2MoveUci) ?? [];
    arr.push(p.modelName);
    r2SupportMap.set(p.round2MoveUci, arr);
  }

  const candidateRankings = Array.from(round1Unique.values()).map((prop) => {
    const ver = candidateScoreMap.get(prop.uci);
    return {
      uci: prop.uci,
      san: prop.san,
      cp: ver?.cp ?? null,
      mate: ver?.mate ?? null,
      supportersRound1: prop.supporters,
      supportersRound2: r2SupportMap.get(prop.uci) ?? [],
    };
  });

  const round2UniqueMoves = new Set(participants.map((p) => p.round2MoveUci));

  return {
    id: `debate-${Date.now()}`,
    timestamp: new Date().toISOString(),
    fen: opts.fen,
    participants,
    skippedModels,
    disagreementCount: round1Unique.size,
    consensusReached: participants.length > 0 && round2UniqueMoves.size === 1,
    finalSummary: {
      verifiedBy: verificationRes.modelName || "Stockfish 19",
      bestMoveUci: verifiedTopLegal?.uci ?? verificationRes.selectedMoveUci ?? null,
      bestMoveSan: verifiedTopLegal?.san ?? verificationRes.selectedMoveSan ?? null,
      cp: verificationRes.cp ?? null,
      mate: verificationRes.mate ?? null,
      depth: verificationRes.depth ?? null,
      pvSan: verificationRes.candidates[0]?.pvSan ?? [],
      candidateRankings,
    },
  };
}
