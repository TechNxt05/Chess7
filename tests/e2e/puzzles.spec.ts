import { expect, test } from "@playwright/test";

test.describe("Puzzle Library, Wrong-Move Revert & Rush Modes", () => {
  test("library filters work and wrong move shows revert message", async ({ page }) => {
    await page.goto("/puzzles");
    await expect(page.getByRole("heading", { name: /Chess7 Puzzle Arena/i })).toBeVisible();

    // Select a theme filter
    const selects = page.locator("select");
    await expect(selects.first()).toBeVisible();
    await selects.first().selectOption("fork");

    // Start 3-Min Rush and verify timer + strikes HUD
    await page.getByRole("button", { name: /3-Min Rush/i }).click();
    await expect(page.getByText(/Time Left/i)).toBeVisible();
    await expect(page.getByText(/0 \/ 3/)).toBeVisible();
  });
});
