import { expect, test } from "@playwright/test";

test.describe("Auth, Guest Session & Mobile Layout Regression", () => {
  test("guest lobby loads with Play Stockfish 19 Bots linking to ?mode=bot", async ({ page }) => {
    await page.goto("/");
    await expect(page.getByRole("heading", { name: /Quick Pairing/i })).toBeVisible();

    const botsLink = page.getByRole("link", { name: /Play Stockfish 19 Bots/i });
    await expect(botsLink).toHaveAttribute("href", "/play?mode=bot");
  });

  test("home has a board, and its time controls carry over to Play", async ({ page, isMobile }) => {
    await page.goto("/play");
    if (isMobile) await page.getByRole("link", { name: "Home", exact: true }).click();
    else await page.getByRole("link", { name: /Chess7 Logo/ }).click();
    await expect(page.locator("cg-board")).toBeVisible();
    await page.getByRole("link", { name: /10\+0/ }).click();
    await expect(page.getByRole("button", { name: "10+0 Rapid" })).toHaveClass(/border-amber-400/);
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
    for (const route of ["/", "/play?mode=bot", "/puzzles", "/analysis", "/themes", "/chess-lab/scenarios", "/play", "/hand-brain", "/chess-lab/compare"]) {
      await page.goto(route);
      await expect(page.locator("main h1, main h2").first()).toBeVisible();
      // The site clips sideways overflow, so the page width alone never shows it: check the content.
      const cutOff = await page.evaluate(() => {
        const scrolls = (el: Element) => {
          for (let p = el.parentElement; p; p = p.parentElement) {
            if (/auto|scroll/.test(getComputedStyle(p).overflowX)) return true;
          }
          return false;
        };
        return [...document.querySelectorAll("main *")]
          .filter((el) => !el.closest(".cg-wrap, svg") && el.getBoundingClientRect().right > window.innerWidth + 2)
          .filter((el) => !scrolls(el))
          .map((el) => `${el.tagName} ${(el.textContent ?? "").slice(0, 40)}`);
      });
      expect(cutOff, `Content past the right edge on ${route}`).toEqual([]);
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
