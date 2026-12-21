import { describe, expect, it } from "vitest";
import { CHESS_LAB_SECTION_INFO, FORMAT_RULES, type ChessFormatId } from "./formatRules.js";

describe("FORMAT_RULES & CHESS_LAB_SECTION_INFO", () => {
  it("provides complete rules and onboarding steps for all 11 formats", () => {
    const expectedFormats: ChessFormatId[] = [
      "standard",
      "chess960",
      "crazyhouse",
      "kingofthehill",
      "threecheck",
      "atomic",
      "antichess",
      "horde",
      "racingkings",
      "handbrain",
      "bughouse",
    ];
    for (const id of expectedFormats) {
      const spec = FORMAT_RULES[id];
      expect(spec).toBeDefined();
      expect(spec.keyRules.length).toBeGreaterThan(0);
      expect(spec.winConditions.length).toBeGreaterThan(0);
      expect(spec.onboardingSteps.length).toBeGreaterThan(0);
    }
  });

  it("provides short explanations for all Chess Lab sections", () => {
    expect(Object.keys(CHESS_LAB_SECTION_INFO).length).toBeGreaterThanOrEqual(12);
  });
});
