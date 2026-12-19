import { expect, test } from "@playwright/test";

test.describe("Hypothetical Battle Studio (4x4 to 256x256)", () => {
  test("supports custom army generation, 64x64 canvas, opt-in brush & Eval Bar video toggle", async ({
    page,
  }) => {
    await page.goto("/chess-lab/scenarios");
    await expect(page.getByRole("heading", { name: /Hypothetical Battle Studio/i })).toBeVisible();

    // Painter is opt-in (disabled by default)
    await expect(page.getByText(/Paint Pieces \(Select to enable\)/i)).toBeVisible();

    // Generate 64x64 Canvas scenario (4 Queens vs 256 Pawns)
    await page.getByRole("button", { name: /Generate 64×64 Battle/i }).click();
    await expect(page.locator("canvas")).toBeVisible();
    await expect(page.getByText(/Eval Bar in Video/i)).toBeVisible();
    await expect(page.getByRole("button", { name: "Prev", exact: true })).toBeVisible();
    await expect(page.getByRole("button", { name: "Next", exact: true })).toBeVisible();
  });
});
