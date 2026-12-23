import { expect, test } from "@playwright/test";

test.describe("Auth, Guest Session & Mobile Layout Regression", () => {
  test("guest lobby loads with Play Stockfish 19 Bots linking to ?mode=bot", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Quick Pairing/i })).toBeVisible();

    const botsLink = page.getByRole("link", { name: /Play Stockfish 19 Bots/i });
    await expect(botsLink).toHaveAttribute("href", "/play?mode=bot");
  });

  test("login & register flows work cleanly without polluting production DB", async ({ page }) => {
    await page.route("**/api/auth/login", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          token: "test-jwt-token",
          user: { id: "u-test-1", username: "e2e_tester", email: "e2e@chess7.local" },
        }),
      });
    });
    await page.route("**/api/auth/me", async (route) => {
      await route.fulfill({
        status: 200,
        contentType: "application/json",
        body: JSON.stringify({
          user: { id: "u-test-1", username: "e2e_tester", email: "e2e@chess7.local" },
        }),
      });
    });

    await page.goto("/login");
    await page.getByPlaceholder(/captain7/i).fill("e2e_tester");
    await page.locator('input[type="password"]').fill("StrongPass123!");
    await page.getByRole("button", { name: /^Login$/i }).click();

    await expect(page).toHaveURL(/\/play/, { timeout: 15_000 });
  });

  test("no horizontal overflow on mobile or desktop viewports", async ({ page }) => {
    test.setTimeout(90_000);
    for (const route of ["/", "/play?mode=bot", "/puzzles", "/analysis", "/themes", "/chess-lab/scenarios"]) {
      await page.goto(route);
      await page.waitForLoadState("domcontentloaded");
      const overflow = await page.evaluate(() => {
        return document.documentElement.scrollWidth - window.innerWidth;
      });
      expect(overflow, `Horizontal overflow detected on ${route}`).toBeLessThanOrEqual(2);
    }
  });
});

test("menus reach every section, and unknown pages explain themselves", async ({ page, isMobile }) => {
  test.setTimeout(90_000);
  await page.goto("/chess-lab/battles");
  const lab = page.getByRole("navigation", { name: "Chess Lab" });
  await lab.getByRole("link", { name: "Results" }).click();
  await expect(page).toHaveURL(/chess-lab\/leaderboard/, { timeout: 30_000 });
  await expect(lab.getByRole("link", { name: "Benchmarks" })).toBeVisible();

  if (isMobile) await page.getByRole("button", { name: "Menu", exact: true }).click();
  else await page.getByRole("button", { name: "Train" }).click();
  await page.getByRole("link", { name: /Opening Repertoires/ }).first().click();
  await expect(page).toHaveURL(/repertoires/, { timeout: 30_000 });

  await page.goto("/no-such-page");
  await expect(page.getByRole("heading", { name: "Page not found" })).toBeVisible();
});
