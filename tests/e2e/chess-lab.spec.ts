import { expect, test, type Page } from "@playwright/test";

// The engine runs in the page, so slow CI machines need generous waits.
const slow = { timeout: 45_000 };
test.describe.configure({ timeout: 90_000 });

async function importGame(page: Page, text: string) {
  await page.goto("/analysis");
  await page.getByPlaceholder(/link, PGN, FEN, or UCI moves/i).fill(text);
  await page.getByRole("button", { name: "Analyze", exact: true }).click();
}

async function play(page: Page, from: string, to: string) {
  const board = page.locator("cg-board").first();
  await board.scrollIntoViewIfNeeded();
  const box = (await board.boundingBox())!;
  const size = box.width / 8;
  for (const sq of [from, to]) {
    await page.mouse.click(
      box.x + size * (sq.charCodeAt(0) - 97 + 0.5),
      box.y + size * (8 - Number(sq[1]) + 0.5)
    );
  }
}

test("Analysis Studio evaluates a position from late in a game", async ({ page }) => {
  await importGame(page, "8/5k2/8/3Q4/8/8/5K2/8 b - - 12 57");
  await expect(page.getByText("Loaded FEN Position!")).toBeVisible(slow);
  await expect(page.getByRole("button", { name: /Play Best \(K/ })).toBeVisible(slow);
});

test("Analysis Studio hides the answer in retry mode and accepts the best move", async ({ page }) => {
  await importGame(page, "1. e4 e5 2. Bc4 Nc6 3. Qh5 Nf6 4. Qxf7# 1-0");
  await page.getByRole("button", { name: "Retry From Here" }).click(slow);
  await expect(page.getByText("Hidden while you look for the best move.")).toBeVisible(slow);
  await play(page, "a7", "a6");
  await expect(page.getByText(/a6 is not the best continuation/)).toBeVisible(slow);
});

test("Chess Lab battle runs with only the browser engine", async ({ page }) => {
  await page.goto("/chess-lab/battles");
  await page.getByRole("button", { name: "Start Battle" }).click();
  await expect(page.getByText(/^1\. \S+ \S+ 2\./)).toBeVisible(slow);
});

test("Chess Lab debate and hybrid give a decision with only the browser engine", async ({ page }) => {
  await page.goto("/chess-lab/debate");
  await page.getByRole("button", { name: "Run AI Debate" }).click();
  await expect(page.getByText(/Verified Best:/)).toBeVisible(slow);
  await page.goto("/chess-lab/hybrid");
  await page.getByRole("button", { name: /Run Hybrid/ }).click();
  await expect(page.getByText("Final Hybrid Decision")).toBeVisible(slow);
});

test("Hypothetical battles move on boards Stockfish cannot load", async ({ page }) => {
  await page.goto("/chess-lab/scenarios");
  await page.getByRole("button", { name: "Next", exact: true }).click();
  await expect(page.getByText("Battle Move Log (1)")).toBeVisible(slow);
});
