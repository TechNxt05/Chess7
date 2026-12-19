export type BroadcastEventType =
  | "MATE_THREAT"
  | "EVAL_SWING"
  | "DISAGREEMENT"
  | "TACTICAL_SHOT";

export interface CriticalEventInput {
  ply: number;
  moveSan: string;
  moveUci: string;
  prevCpWhite: number;
  currCpWhite: number;
  prevMate: number | null;
  currMate: number | null;
  isCheck: boolean;
  isCheckmate: boolean;
  isCapture: boolean;
  refBestUci?: string | null;
  refBestSan?: string | null;
  pvSan?: string[];
}

export interface CriticalBattleEvent {
  ply: number;
  moveSan: string;
  eventType: BroadcastEventType;
  cpSwing: number;
  evalLabel: string;
  pvText: string;
  fallbackCommentary: string;
}

export function formatEvalDisplay(cpWhite: number, mate: number | null): string {
  if (mate !== null) return mate > 0 ? `+M${mate}` : `-M${Math.abs(mate)}`;
  const pawns = cpWhite / 100;
  return `${pawns >= 0 ? "+" : ""}${pawns.toFixed(2)}`;
}

export function detectCriticalBattleEvent(
  input: CriticalEventInput
): CriticalBattleEvent | null {
  const cpSwing = Math.round(input.currCpWhite - input.prevCpWhite);
  const absSwing = Math.abs(cpSwing);
  const evalLabel = formatEvalDisplay(input.currCpWhite, input.currMate);
  const pvText = (input.pvSan ?? []).slice(0, 5).join(" ");

  let eventType: BroadcastEventType | null = null;
  if (input.isCheckmate || (input.currMate !== null && input.prevMate === null)) {
    eventType = "MATE_THREAT";
  } else if (input.ply >= 6 && absSwing >= 130) {
    eventType = "EVAL_SWING";
  } else if (
    input.ply >= 6 &&
    input.refBestUci &&
    input.refBestUci !== input.moveUci &&
    absSwing >= 75
  ) {
    eventType = "DISAGREEMENT";
  } else if (input.isCheck && input.isCapture) {
    eventType = "TACTICAL_SHOT";
  }

  if (!eventType) return null;

  const fallbackCommentary =
    eventType === "MATE_THREAT"
      ? `${input.moveSan} creates an immediate mating net (${evalLabel})${pvText ? ` — Stockfish line: ${pvText}` : ""}.`
      : eventType === "EVAL_SWING"
        ? `Sharp evaluation swing (${cpSwing >= 0 ? "+" : ""}${(cpSwing / 100).toFixed(2)}) after ${input.moveSan} (${evalLabel})${pvText ? `. Key line: ${pvText}` : ""}.`
        : eventType === "DISAGREEMENT"
          ? `Engine disagreement: ${input.moveSan} was played, while reference analysis favored ${input.refBestSan ?? input.refBestUci} (${evalLabel}).`
          : `Forcing tactical shot ${input.moveSan} (${evalLabel})${pvText ? ` with continuation ${pvText}` : ""}.`;

  return {
    ply: input.ply,
    moveSan: input.moveSan,
    eventType,
    cpSwing,
    evalLabel,
    pvText,
    fallbackCommentary,
  };
}

export function speakBroadcastText(text: string, enabled: boolean): void {
  if (!enabled || typeof window === "undefined" || !("speechSynthesis" in window)) return;
  try {
    window.speechSynthesis.cancel();
    const utter = new SpeechSynthesisUtterance(text);
    utter.rate = 1.04;
    window.speechSynthesis.speak(utter);
  } catch {
    // Ignore speech synthesis failures
  }
}
