import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { describe, expect, it } from "vitest";
import { isActivePath, LAB_GROUPS, LAB_HOME, PLAY_ITEMS, REVIEW_ITEMS, TRAIN_ITEMS } from "./navigation";

const items = [...PLAY_ITEMS, ...TRAIN_ITEMS, ...REVIEW_ITEMS, LAB_HOME, ...LAB_GROUPS.flatMap((g) => g.items)];

describe("navigation", () => {
  it("lists each page once, and every page exists", () => {
    expect(new Set(items.map((i) => i.href)).size).toBe(items.length);
    for (const { href } of items) {
      expect(existsSync(resolve(__dirname, `../app${href}/page.tsx`)), href).toBe(true);
    }
  });
  it("matches sub-pages but not lookalikes", () => {
    expect(isActivePath("/bughouse/abc", "/bughouse")).toBe(true);
    expect(isActivePath("/playground", "/play")).toBe(false);
  });
});
