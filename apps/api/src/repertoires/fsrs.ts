import type { Sm2State, Sm2Update } from "./sm2.js";

export type FsrsRating = 1 | 2 | 3 | 4; // 1=Again, 2=Hard, 3=Good, 4=Easy

export interface FsrsUpdate extends Sm2Update {
  scheduler: "FSRS";
  difficulty: number;
  stabilityDays: number;
}

const INITIAL_STABILITY_DAYS: Record<FsrsRating, number> = {
  1: 1,
  2: 2,
  3: 4,
  4: 7,
};

function clamp(v: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, v));
}

export function qualityToFsrsRating(quality: number): FsrsRating {
  if (quality <= 2) return 1;
  if (quality === 3) return 2;
  if (quality === 4) return 3;
  return 4;
}

/**
 * FSRS-inspired spaced-repetition update.
 * Models difficulty (1.3..9.5, stored in easeFactor) and stability (days, stored in intervalDays)
 * separately, avoiding SM-2's "ease hell" while preserving full compatibility with existing card columns.
 */
export function computeFsrsNext(
  prev: Sm2State,
  ratingOrQuality: number,
  isQuality0To5: boolean = true,
  now: Date = new Date()
): FsrsUpdate {
  const rating: FsrsRating = isQuality0To5
    ? qualityToFsrsRating(ratingOrQuality)
    : (clamp(Math.round(ratingOrQuality), 1, 4) as FsrsRating);

  // When a card is brand new (repetitions === 0 && lapses === 0), start at neutral difficulty 5.0
  const prevDifficulty =
    prev.repetitions === 0 && prev.lapses === 0 && Math.abs(prev.easeFactor - 2.5) < 0.01
      ? 5.0
      : clamp(prev.easeFactor, 1.3, 9.5);

  const rawDiff = prevDifficulty - 0.65 * (rating - 3);
  const difficulty = Number(clamp(rawDiff + 0.1 * (5.0 - rawDiff), 1.3, 9.5).toFixed(2));

  let repetitions = prev.repetitions;
  let lapses = prev.lapses;
  let stabilityDays: number;

  if (rating === 1) {
    // Again / Lapse: retain partial stability rather than permanently crippling ease
    repetitions = 0;
    lapses += 1;
    stabilityDays = prev.intervalDays > 1 ? Math.max(1, Math.round(prev.intervalDays * 0.25)) : 1;
  } else if (repetitions === 0) {
    repetitions = 1;
    stabilityDays = INITIAL_STABILITY_DAYS[rating];
  } else {
    repetitions += 1;
    const prevS = Math.max(1, prev.intervalDays);
    const ratingFactor = rating === 2 ? 0.65 : rating === 4 ? 1.35 : 1.0;
    const growth = 1 + (10.5 - difficulty) * 0.18 * Math.pow(prevS, -0.15) * ratingFactor;
    stabilityDays = clamp(Math.round(prevS * Math.max(1.15, growth)), 1, 365);
  }

  const nextDueAt = new Date(now.getTime() + stabilityDays * 24 * 60 * 60 * 1000);
  return {
    repetitions,
    intervalDays: stabilityDays,
    easeFactor: difficulty,
    lapses,
    nextDueAt,
    scheduler: "FSRS",
    difficulty,
    stabilityDays,
  };
}
