export interface Sm2State {
  repetitions: number;
  intervalDays: number;
  easeFactor: number;
  lapses: number;
}

export interface Sm2Update extends Sm2State {
  nextDueAt: Date;
}

/**
 * SM-2 spaced-repetition update.
 * quality: 0..2 = forgotten/incorrect, 3 = hard recall, 4 = good recall, 5 = instant recall
 */
export function computeSm2Next(
  prev: Sm2State,
  quality: number,
  now: Date = new Date()
): Sm2Update {
  const q = Math.max(0, Math.min(5, Math.round(quality)));
  let { repetitions, intervalDays, easeFactor, lapses } = prev;

  if (q < 3) {
    repetitions = 0;
    intervalDays = 1;
    lapses += 1;
    easeFactor = Math.max(1.3, Number((easeFactor - 0.2).toFixed(2)));
  } else {
    if (repetitions === 0) {
      intervalDays = 1;
    } else if (repetitions === 1) {
      intervalDays = 6;
    } else {
      intervalDays = Math.max(1, Math.round(intervalDays * easeFactor));
    }
    repetitions += 1;
    const efDelta = 0.1 - (5 - q) * (0.08 + (5 - q) * 0.02);
    easeFactor = Math.max(1.3, Number((easeFactor + efDelta).toFixed(2)));
  }

  const nextDueAt = new Date(now.getTime() + intervalDays * 24 * 60 * 60 * 1000);
  return {
    repetitions,
    intervalDays,
    easeFactor,
    lapses,
    nextDueAt,
  };
}

export interface CardStatInput {
  repetitions: number;
  lapses: number;
  lastCorrect: boolean | null;
  dueAt: Date;
}

export function computeRepertoireStats(cards: CardStatInput[], now: Date = new Date()) {
  const total = cards.length;
  if (total === 0) {
    return {
      totalCards: 0,
      dueCards: 0,
      masteredCards: 0,
      forgottenCards: 0,
      completionPct: 0,
      retentionPct: 100,
    };
  }
  const dueCards = cards.filter((c) => c.dueAt.getTime() <= now.getTime()).length;
  const masteredCards = cards.filter((c) => c.repetitions >= 1 && c.lastCorrect !== false).length;
  const forgottenCards = cards.filter((c) => c.lapses > 0 && c.lastCorrect === false).length;
  const reviewed = cards.filter((c) => c.lastCorrect !== null);
  const correctReviewed = reviewed.filter((c) => c.lastCorrect === true).length;

  return {
    totalCards: total,
    dueCards,
    masteredCards,
    forgottenCards,
    completionPct: Math.round((masteredCards / total) * 100),
    retentionPct: reviewed.length > 0 ? Math.round((correctReviewed / reviewed.length) * 100) : 100,
  };
}
