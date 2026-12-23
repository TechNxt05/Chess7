export function computeLevelFromXp(xp: number): number {
  return Math.floor(Math.sqrt(Math.max(0, xp) / 50)) + 1;
}

export function getLevelTitle(level: number): string {
  if (level >= 25) return "Cosmic Legend";
  if (level >= 15) return "Grandmaster";
  if (level >= 10) return "Captain Cool";
  if (level >= 6) return "Arena Strategist";
  if (level >= 3) return "Club Tactician";
  return "Novice Pawn";
}
