import { expect, test, type Browser, type Page } from "@playwright/test";

async function guest(browser: Browser, name: string, viewport: Page["viewportSize"] extends () => infer V ? V : never) {
  const ctx = await browser.newContext({ viewport });
  await ctx.addInitScript((n) => localStorage.setItem("chess7_guest_name", n), name);
  return ctx.newPage();
}

test("Hand & Brain role switch: each team enters its own number and roles trade", async ({ browser, page }, info) => {
  const size = page.viewportSize();
  const [ann, bob] = [await guest(browser, "Ann", size), await guest(browser, "Bob", size)];

  await ann.goto("/hand-brain");
  await ann.getByRole("button", { name: "Switch: each team picks" }).click();
  await ann.getByRole("textbox", { name: "Moves before roles switch" }).fill("12");
  await ann.screenshot({ path: info.outputPath("lobby.png"), fullPage: true });
  await ann.getByRole("button", { name: /Create Friendly Room/ }).click();
  await ann.waitForURL(/hand-brain\/hb_/);

  await bob.goto(ann.url());
  await bob.getByRole("button", { name: "Claim Seat" }).nth(1).click(); // Black Brain
  await expect(bob.getByText("Your Seat: Black Brain")).toBeVisible();

  const mine = (p: Page, team: string) => p.getByRole("textbox", { name: `${team}: moves before roles switch` });
  await expect(mine(ann, "White")).toHaveValue("12");
  // With a person on the other team, its number is theirs alone.
  await expect(mine(ann, "Black")).toHaveCount(0);
  await expect(mine(bob, "White")).toHaveCount(0);
  await mine(ann, "White").fill("1");
  await mine(bob, "Black").fill("3");
  await expect(ann.getByText("3 moves")).toBeVisible();
  await expect(bob.getByText("1 move", { exact: true })).toBeVisible();
  await ann.screenshot({ path: info.outputPath("room.png"), fullPage: true });

  await ann.getByRole("button", { name: "Start", exact: true }).click();
  await expect(ann.getByText("Roles switch after the next move")).toBeVisible();
  await expect(ann.getByText("Roles switch in 3 moves")).toBeVisible();
  await ann.getByRole("button", { name: /Pawn/ }).click();

  // The bot Hand moves, and White's roles trade straight away. Black's do not.
  await expect(ann.getByText("Roles switched! You are now the Hand.")).toBeVisible();
  await expect(ann.getByText("Your Seat: White Hand")).toBeVisible();
  await expect(bob.getByText("Your Seat: Black Brain")).toBeVisible();
  await ann.screenshot({ path: info.outputPath("switched.png"), fullPage: true });

  // Black moves, then White's bot calls a piece and Ann is the one who has to play it.
  await bob.getByRole("button", { name: /Pawn/ }).click();
  await expect(ann.getByText("YOUR MOVE!")).toBeVisible();
  await expect(bob.getByText("Your Seat: Black Brain")).toBeVisible();
});
