import { ensureCustomBotsTableExist } from "../dna/routes.js";
import { ensureRepertoireTablesExist } from "../repertoires/routes.js";
import { ensurePersonalPuzzlesTableExist } from "./personalRoutes.js";
import { importLichessCsvFile, seedCuratedPuzzles } from "./importLichessCsv.js";

await ensureRepertoireTablesExist();
await ensureCustomBotsTableExist();
await ensurePersonalPuzzlesTableExist();

const csvPath = process.argv[2];
const limit = Number(process.argv[3]) || 5000;

if (csvPath) {
  console.log(`Importing Lichess CC0 puzzles from ${csvPath} (limit=${limit})...`);
  const res = await importLichessCsvFile(csvPath, { limit });
  console.log("Import complete:", res);
} else {
  console.log("Seeding curated CC0 tactical puzzles into PostgreSQL...");
  const res = await seedCuratedPuzzles();
  console.log("Seed complete:", res);
}
process.exit(0);
