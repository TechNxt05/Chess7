import { describe, expect, it } from "vitest";
import { detectCriticalBattleEvent } from "./battleBroadcast";

describe("AI Battle Broadcast Critical Event Detector", () => {
  it("ignores routine quiet opening moves so LLM is never called on every move", () => {
    const ev = detectCriticalBattleEvent({
      ply: 3,
      moveSan: "Nf3",
      moveUci: "g1f3",
      prevCpWhite: 20,
      currCpWhite: 28,
      prevMate: null,
      currMate: null,
      isCheck: false,
      isCheckmate: false,
      isCapture: false,
    });
    expect(ev).toBeNull();
  });

  it("detects major evaluation swings with verified PV evidence", () => {
    const ev = detectCriticalBattleEvent({
      ply: 24,
      moveSan: "Qxf7+",
      moveUci: "h5f7",
      prevCpWhite: 40,
      currCpWhite: 390,
      prevMate: null,
      currMate: null,
      isCheck: true,
      isCheckmate: false,
      isCapture: true,
      pvSan: ["Kxf7", "Ng5+"],
    });
    expect(ev).not.toBeNull();
    expect(ev?.eventType).toBe("EVAL_SWING");
    expect(ev?.evalLabel).toBe("+3.90");
    expect(ev?.fallbackCommentary).toContain("Qxf7+");
  });

  it("detects engine disagreement when played move diverges from reference best move", () => {
    const ev = detectCriticalBattleEvent({
      ply: 18,
      moveSan: "a4",
      moveUci: "a2a4",
      prevCpWhite: 95,
      currCpWhite: 10,
      prevMate: null,
      currMate: null,
      isCheck: false,
      isCheckmate: false,
      isCapture: false,
      refBestUci: "d4d5",
      refBestSan: "d5",
    });
    expect(ev).not.toBeNull();
    expect(ev?.eventType).toBe("DISAGREEMENT");
    expect(ev?.fallbackCommentary).toContain("d5");
  });

  it("detects immediate mate threats", () => {
    const ev = detectCriticalBattleEvent({
      ply: 30,
      moveSan: "Qh7#",
      moveUci: "g6h7",
      prevCpWhite: 600,
      currCpWhite: 10000,
      prevMate: null,
      currMate: 1,
      isCheck: true,
      isCheckmate: true,
      isCapture: false,
    });
    expect(ev?.eventType).toBe("MATE_THREAT");
  });
});
