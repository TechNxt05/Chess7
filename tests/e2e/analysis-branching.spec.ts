import { expect, test } from "@playwright/test";

test.describe("Analysis Studio, Chess Branching, PGN & Key Moments Coach", () => {
  test("loads PGN into MoveTree, creates branch, and renders Coach + Predictor", async ({ page }) => {
    await page.goto("/analysis");

    const pgnInput = page.getByPlaceholder(/link, PGN, FEN, or UCI moves/i);
    await pgnInput.fill("1. e4 e5 2. Nf3 Nc6 3. Bb5 a6");
    await page.getByRole("button", { name: "Analyze", exact: true }).click();

    await expect(page.getByRole("button", { name: /^e4\b/ }).first()).toBeVisible();
    await expect(page.getByRole("button", { name: /^a6\b/ }).first()).toBeVisible();

    // Verify Next Move Predictor & Key Moments Coach sections are present
    await expect(page.getByText(/Next Move Predictor/i)).toBeVisible();
    await expect(page.getByText(/Post-Game Key Moments Coach/i)).toBeVisible();

    // Step back to 1...e5 and verify branch UI works
    await page.getByRole("button", { name: /^e5\b/ }).first().click();
    await expect(page.getByText(/Save Branches to Repertoire Trainer/i)).toBeVisible();
  });
});
