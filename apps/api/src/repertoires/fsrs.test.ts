import { describe, expect, it } from "vitest";
import { computeFsrsNext, qualityToFsrsRating } from "./fsrs.js";

describe("FSRS Spaced Repetition Scheduler", () => {
  it("maps 0..5 quality scores to 1..4 FSRS ratings", () => {
    expect(qualityToFsrsRating(1)).toBe(1);
    expect(qualityToFsrsRating(3)).toBe(2);
    expect(qualityToFsrsRating(4)).toBe(3);
    expect(qualityToFsrsRating(5)).toBe(4);
  });

  it("assigns larger initial intervals for Good/Easy than Hard/Again", () => {
    const base = { repetitions: 0, intervalDays: 1, easeFactor: 2.5, lapses: 0 };
    const now = new Date("2026-01-01T00:00:00Z");

    const hard = computeFsrsNext(base, 3, true, now);
    const good = computeFsrsNext(base, 4, true, now);
    const easy = computeFsrsNext(base, 5, true, now);

    expect(hard.intervalDays).toBe(2);
    expect(good.intervalDays).toBe(4);
    expect(easy.intervalDays).toBe(7);
    expect(easy.difficulty).toBeLessThan(hard.difficulty);
  });

  it("retains partial stability on lapse without ease hell", () => {
    const mature = { repetitions: 4, intervalDays: 20, easeFactor: 4.5, lapses: 0 };
    const lapsed = computeFsrsNext(mature, 1, true);
    expect(lapsed.repetitions).toBe(0);
    expect(lapsed.lapses).toBe(1);
    expect(lapsed.intervalDays).toBe(5); // 25% of 20 days
    expect(lapsed.difficulty).toBeGreaterThan(4.5);
  });
});
