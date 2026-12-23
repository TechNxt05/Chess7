import type { LabHybridPolicy, LabModelAnalysisResult } from "@chess7/shared-types";

export interface HybridDecisionOutput {
  policyId: string;
  selectedMoveUci: string | null;
  selectedMoveSan: string | null;
  sourceModel: string;
  vetoedMoveUci: string | null;
  evalDeltaCp: number | null;
  rationale: string;
  totalLatencyMs: number;
  totalCostUsd: number;
}

/** Centipawns, with forced mates counted as far better than any material advantage. */
function score(e: { cp?: number | null; mate?: number | null }): number | null {
  if (e.mate != null) return e.mate > 0 ? 100_000 - e.mate : -100_000 - e.mate;
  return e.cp ?? null;
}

export function evaluateHybridDecision(
  policy: LabHybridPolicy,
  primary: LabModelAnalysisResult | null,
  verifier: LabModelAnalysisResult | null
): HybridDecisionOutput {
  const thresholdCp = policy.blunderThresholdCp ?? 80;
  const totalLatencyMs = (primary?.latencyMs ?? 0) + (verifier?.latencyMs ?? 0);
  const totalCostUsd = (primary?.costUsd ?? 0) + (verifier?.costUsd ?? 0);

  if ((!primary || primary.status !== "OK" || !primary.selectedMoveUci) && verifier?.status === "OK") {
    return {
      policyId: policy.id,
      selectedMoveUci: verifier.selectedMoveUci,
      selectedMoveSan: verifier.selectedMoveSan,
      sourceModel: verifier.modelId,
      vetoedMoveUci: null,
      evalDeltaCp: null,
      rationale: `Primary model (${policy.primaryModel}) unavailable; fell back to ${verifier.modelId}.`,
      totalLatencyMs,
      totalCostUsd,
    };
  }

  if (!primary || primary.status !== "OK" || !primary.selectedMoveUci) {
    return {
      policyId: policy.id,
      selectedMoveUci: null,
      selectedMoveSan: null,
      sourceModel: "none",
      vetoedMoveUci: null,
      evalDeltaCp: null,
      rationale: "Neither primary nor verifier model returned a valid move.",
      totalLatencyMs,
      totalCostUsd,
    };
  }

  if (!verifier || verifier.status !== "OK" || !verifier.selectedMoveUci) {
    return {
      policyId: policy.id,
      selectedMoveUci: primary.selectedMoveUci,
      selectedMoveSan: primary.selectedMoveSan,
      sourceModel: primary.modelId,
      vetoedMoveUci: null,
      evalDeltaCp: null,
      rationale: `Verifier unavailable; accepted ${primary.modelId} choice (${primary.selectedMoveSan ?? primary.selectedMoveUci}).`,
      totalLatencyMs,
      totalCostUsd,
    };
  }

  if (primary.selectedMoveUci === verifier.selectedMoveUci) {
    return {
      policyId: policy.id,
      selectedMoveUci: primary.selectedMoveUci,
      selectedMoveSan: primary.selectedMoveSan,
      sourceModel: `${primary.modelId}+${verifier.modelId}`,
      vetoedMoveUci: null,
      evalDeltaCp: 0,
      rationale: `Consensus: both ${primary.modelId} and ${verifier.modelId} selected ${primary.selectedMoveSan ?? primary.selectedMoveUci}.`,
      totalLatencyMs,
      totalCostUsd,
    };
  }

  // Check if verifier scored primary's move in its Multi-PV candidates
  const bestCp = score(verifier);
  const primaryInVerifier = verifier.candidates.find(
    (c) => c.uci === primary.selectedMoveUci
  );

  const primaryCp = primaryInVerifier ? score(primaryInVerifier) : null;
  if (bestCp !== null && primaryCp !== null) {
    const delta = Math.abs(bestCp - primaryCp);
    if (delta > thresholdCp) {
      return {
        policyId: policy.id,
        selectedMoveUci: verifier.selectedMoveUci,
        selectedMoveSan: verifier.selectedMoveSan,
        sourceModel: verifier.modelId,
        vetoedMoveUci: primary.selectedMoveUci,
        evalDeltaCp: delta,
        rationale: `Blunder shield triggered: ${primary.modelId}'s ${primary.selectedMoveSan} differs by ${delta} cp (> ${thresholdCp} cp), switched to ${verifier.selectedMoveSan}.`,
        totalLatencyMs,
        totalCostUsd,
      };
    }
    return {
      policyId: policy.id,
      selectedMoveUci: primary.selectedMoveUci,
      selectedMoveSan: primary.selectedMoveSan,
      sourceModel: primary.modelId,
      vetoedMoveUci: null,
      evalDeltaCp: delta,
      rationale: `Accepted ${primary.modelId}'s ${primary.selectedMoveSan} (within ${delta} cp <= ${thresholdCp} cp threshold).`,
      totalLatencyMs,
      totalCostUsd,
    };
  }

  return {
    policyId: policy.id,
    selectedMoveUci: verifier.selectedMoveUci,
    selectedMoveSan: verifier.selectedMoveSan,
    sourceModel: verifier.modelId,
    vetoedMoveUci: primary.selectedMoveUci,
    evalDeltaCp: null,
    rationale: `${primary.modelId}'s ${primary.selectedMoveSan} was outside ${verifier.modelId}'s top candidates; deferred to ${verifier.selectedMoveSan}.`,
    totalLatencyMs,
    totalCostUsd,
  };
}
