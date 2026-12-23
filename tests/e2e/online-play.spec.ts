import { expect, test, type Browser, type Page } from "@playwright/test";

const API = process.env.PLAYWRIGHT_API_URL || "http://127.0.0.1:4011";

/** One guest in their own browser session. */
async function guest(browser: Browser, name: string): Promise<Page> {
  const ctx = await browser.newContext();
  await ctx.addInitScript((n) => localStorage.setItem("chess7_guest_name", n), name);
  return ctx.newPage();
}

/** White opens a new game, then Black. Returns the game id. */
async function startGame(white: Page, black: Page, settings: Record<string, unknown>): Promise<string> {
  await white.goto("/play");
  const guestId = await white.evaluate(() => {
    localStorage.setItem("chess7_guest_id", localStorage.getItem("chess7_guest_id") ?? `g-e2e-${crypto.getRandomValues(new Uint32Array(3)).join("")}`);
    return localStorage.getItem("chess7_guest_id");
  });
  const res = await white.request.post(`${API}/api/games/challenge`, {
    data: { variant: "standard", baseSeconds: 300, incrementSeconds: 0, ...settings, color: "w", guestId, playerName: "Alice" },
  });
  expect(res.ok()).toBeTruthy();
  const { gameId } = (await res.json()) as { gameId: string };
  await white.goto(`/game/${gameId}`);
  await black.goto(`/game/${gameId}`);
  await expect(white.getByText(/Your move/)).toBeVisible();
  return gameId;
}

const plies = async (page: Page, id: string) =>
  ((await (await page.request.get(`${API}/api/games/${id}`)).json()) as { state: { moves: unknown[] } }).state.moves.length;

/** Clicks a move on the board and waits until the server has it. */
async function move(page: Page, id: string, uci: string, asBlack = false) {
  const before = await plies(page, id);
  const board = page.locator("cg-board").first();
  await board.scrollIntoViewIfNeeded();
  for (const sq of [uci.slice(0, 2), uci.slice(2, 4)]) {
    const box = (await board.boundingBox())!;
    let file = sq.charCodeAt(0) - 97;
    let row = 8 - Number(sq[1]);
    if (asBlack) [file, row] = [7 - file, 7 - row];
    await page.mouse.click(box.x + ((file + 0.5) * box.width) / 8, box.y + ((row + 0.5) * box.height) / 8);
  }
  await expect.poll(() => plies(page, id)).toBe(before + 1);
}

test.describe("Online games between two players", () => {
  test("a full game: moves, reconnect, checkmate and rematch", async ({ browser }) => {
    const [white, black] = [await guest(browser, "Alice"), await guest(browser, "Bob")];
    const id = await startGame(white, black, {});
    await move(white, id, "e2e4");
    await move(black, id, "e7e5", true);
    await move(white, id, "d1h5");
    await black.reload();
    // Only a seated player can resign: the server has given the seat back.
    await expect(black.getByRole("button", { name: "Resign" })).toBeVisible();
    await move(black, id, "b8c6", true);
    await move(white, id, "f1c4");
    await move(black, id, "g8f6", true);
    await move(white, id, "h5f7");
    for (const p of [white, black]) await expect(p.getByTestId("game-result")).toContainText("1-0");
    await white.getByRole("button", { name: /Rematch/ }).click();
    await black.getByRole("button", { name: /Rematch/ }).click();
    for (const p of [white, black]) await expect(p).not.toHaveURL(new RegExp(id));
  });

  test("Armageddon: White has more time and Black wins a draw", async ({ browser }) => {
    const [white, black] = [await guest(browser, "Alice"), await guest(browser, "Bob")];
    const id = await startGame(white, black, { isArmageddon: true });
    await expect(white.getByText("5:00", { exact: true })).toBeVisible();
    await expect(white.getByText("4:00", { exact: true })).toBeVisible();
    await move(white, id, "e2e4");
    await move(black, id, "e7e5", true);
    await white.getByRole("button", { name: /Draw/ }).first().click();
    await black.getByRole("button", { name: /Accept/ }).first().click();
    for (const p of [white, black]) await expect(p.getByTestId("game-result")).toContainText("0-1");
  });
});
