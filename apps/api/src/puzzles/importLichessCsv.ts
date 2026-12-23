import fs from "node:fs";
import readline from "node:readline";
import { Chess } from "chess.js";
import { sql } from "drizzle-orm";
import { db } from "../db/index.js";
import { puzzles } from "../db/schema.js";
import { CURATED_PUZZLES } from "./curatedSeed.js";
import { classifyDifficulty, validatePuzzleDefinition } from "./puzzleLogic.js";

export async function seedCuratedPuzzles(): Promise<{ inserted: number; skipped: number }> {
  if (!db) return { inserted: 0, skipped: 0 };
  const seenFens = new Set<string>();
  let inserted = 0;
  let skipped = 0;

  for (const p of CURATED_PUZZLES) {
    if (seenFens.has(p.fen)) {
      skipped++;
      continue;
    }
    const check = validatePuzzleDefinition(p.fen, p.solutionUci);
    if (!check.valid) {
      skipped++;
      continue;
    }
    seenFens.add(p.fen);
    await db
      .insert(puzzles)
      .values({
        id: p.id,
        title: p.title,
        fen: p.fen,
        solutionUci: p.solutionUci,
        rating: p.rating,
        ratingDeviation: p.ratingDeviation,
        popularity: p.popularity,
        themes: p.themes,
        primaryTheme: p.primaryTheme,
        difficulty: p.difficulty,
        openingTags: p.openingTags ?? null,
        source: p.source,
      })
      .onConflictDoNothing({ target: puzzles.id });
    inserted++;
  }

  return { inserted, skipped };
}

export async function ensurePuzzlesSeeded(): Promise<void> {
  if (!db) return;
  try {
    const [{ count }] = await db
      .select({ count: sql<number>`count(*)::int` })
      .from(puzzles);
    if (count < CURATED_PUZZLES.length) {
      await seedCuratedPuzzles();
    }
  } catch (err) {
    console.warn("[puzzles] ensurePuzzlesSeeded skipped:", err instanceof Error ? err.message : err);
  }
}

export async function importLichessCsvFile(
  filePath: string,
  options: { limit?: number; minPopularity?: number } = {}
): Promise<{ imported: number; skipped: number }> {
  if (!db) throw new Error("DATABASE_URL not configured");
  const limit = options.limit ?? 5000;
  const minPopularity = options.minPopularity ?? 50;
  const seenFens = new Set<string>();

  const rl = readline.createInterface({
    input: fs.createReadStream(filePath, { encoding: "utf8" }),
    crlfDelay: Infinity,
  });

  let imported = 0;
  let skipped = 0;
  let isHeader = true;

  for await (const line of rl) {
    if (imported >= limit) break;
    if (!line.trim()) continue;
    if (isHeader && line.startsWith("PuzzleId,")) {
      isHeader = false;
      continue;
    }
    isHeader = false;

    const cols = line.split(",");
    if (cols.length < 8) {
      skipped++;
      continue;
    }

    const [puzzleId, rawFen, movesStr, ratingStr, rdStr, popStr, , themesStr, , openingTags] = cols;
    const popularity = Number(popStr) || 0;
    if (popularity < minPopularity) {
      skipped++;
      continue;
    }

    const allMoves = movesStr.trim().split(/\s+/).filter(Boolean);
    if (allMoves.length < 2) {
      skipped++;
      continue;
    }

    // Lichess CSV stores FEN *before* opponent's setup move (Moves[0]).
    // Apply Moves[0] to get the true starting FEN for the player.
    let startFen: string;
    try {
      const c = new Chess(rawFen);
      const setupUci = allMoves[0];
      const mv = c.move({
        from: setupUci.slice(0, 2),
        to: setupUci.slice(2, 4),
        promotion: setupUci.length > 4 ? (setupUci[4] as "q" | "r" | "b" | "n") : undefined,
      });
      if (!mv) {
        skipped++;
        continue;
      }
      startFen = c.fen();
    } catch {
      skipped++;
      continue;
    }

    if (seenFens.has(startFen)) {
      skipped++;
      continue;
    }

    const solutionUci = allMoves.slice(1);
    const check = validatePuzzleDefinition(startFen, solutionUci);
    if (!check.valid) {
      skipped++;
      continue;
    }

    const themes = themesStr.trim().split(/\s+/).filter(Boolean);
    const primaryTheme = themes[0] || "middlegame";
    const rating = Math.max(400, Math.min(3200, Number(ratingStr) || 1200));
    const ratingDeviation = Number(rdStr) || 75;
    const title = `${primaryTheme.replace(/([A-Z])/g, " $1").replace(/^./, (s) => s.toUpperCase())} #${puzzleId}`;

    seenFens.add(startFen);
    await db
      .insert(puzzles)
      .values({
        id: puzzleId,
        title,
        fen: startFen,
        solutionUci,
        rating,
        ratingDeviation,
        popularity,
        themes,
        primaryTheme,
        difficulty: classifyDifficulty(rating),
        openingTags: openingTags?.trim() || null,
        source: "LICHESS_CC0",
      })
      .onConflictDoNothing({ target: puzzles.id });
    imported++;
  }

  return { imported, skipped };
}
