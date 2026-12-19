import { expect, test } from "@playwright/test";

test.describe("Play Hub & Vs Bots Flow", () => {
  test("?mode=bot opens Setup Bot Match modal and closing defaults to 1500 Elo Captain Cool #7", async ({
    page,
  }) => {
    await page.goto("/play?mode=bot");

    const modalHeading = page.getByRole("heading", { name: /Setup Bot Match/i });
    await expect(modalHeading).toBeVisible();

    await page.getByRole("button", { name: /Close bot setup/i }).click();
    await expect(modalHeading).toBeHidden();

    await expect(page.getByText(/Captain Cool #7/i).first()).toBeVisible();
    await expect(page.getByText(/1500/).first()).toBeVisible();

    // Clicking New Game re-opens the Bot Setup modal
    await page.getByRole("button", { name: /New Game/i }).click();
    await expect(modalHeading).toBeVisible();
  });

  test("Online matchmaking & Pass & Play tabs render properly", async ({ page }) => {
    await page.goto("/play");
    await expect(page.getByText(/TIME CONTROL/i)).toBeVisible();
    await page.getByRole("button", { name: /Pass & Play/i }).click();
    await expect(page.getByText(/Pass & Play/i).first()).toBeVisible();
  });
});
