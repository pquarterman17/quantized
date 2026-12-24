// A toast must not cover an axis title or tick label of a plot, in the default (window) layout and the classic one.
// A toast is docked over a side panel; with the plot windows TILED the right-hand plot's X axis title sits where the stack
// was drawn ("made a live graph" over the X title). The rule is checked against every plot on screen, with the toast of
// an import (the same stack, the same place as every other toast).

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

type R = { l: number; t: number; r: number; b: number };

/** Every toast box against every plot's axis text (uPlot draws the axis titles and ticks in the strips below and left of
 *  the plot frame, `.u-over`); returns the pairs that overlap. */
async function overlaps(page: Page): Promise<{ toast: R; strip: R; what: string }[]> {
  return page.evaluate(() => {
    const box = (e: Element): R => { const r = e.getBoundingClientRect(); return { l: r.left, t: r.top, r: r.right, b: r.bottom }; };
    const toasts = [...document.querySelectorAll(".qzk-toast")].map(box).filter((r) => r.r > r.l && r.b > r.t);
    const out: { toast: R; strip: R; what: string }[] = [];
    for (const u of document.querySelectorAll(".uplot")) {
      const over = u.querySelector(".u-over");
      if (!over) continue;
      const p = box(u);
      const f = box(over);
      const strips: [string, R][] = [
        ["x axis title and ticks", { l: p.l, t: f.b, r: p.r, b: p.b }],
        ["y axis title and ticks", { l: p.l, t: p.t, r: f.l, b: p.b }],
      ];
      for (const t of toasts) for (const [what, s] of strips) {
        if (t.l < s.r && t.r > s.l && t.t < s.b && t.b > s.t) out.push({ toast: t, strip: s, what });
      }
    }
    return out;
  });
}

type Setup = (page: Page) => Promise<void>;
const STATES: Record<string, Setup> = {
  "one plot": async () => undefined,
  "two plots tiled": async (page) => {
    await runPaletteCommand(page, "New Graph Window");
    await page.getByRole("button", { name: "Tile all" }).click();
  },
  "two plots side by side, Style closed": async (page) => {
    await runPaletteCommand(page, "New Graph Window");
    await page.getByRole("button", { name: "Tile all" }).click();
    await page.getByTitle(/^Close/).last().click().catch(() => undefined);
  },
};

const SIZES = [[1360, 900], [1280, 720]] as const;
for (const layout of ["windows", "classic"] as const) for (const [w, h] of SIZES) for (const [name, setup] of Object.entries(STATES)) {
  if (layout === "classic" && name !== "one plot") continue;
  test(`a toast stays off the graph's axis text (${layout}, ${w}x${h}, ${name})`, async ({ page }) => {
    await page.setViewportSize({ width: w, height: h });
    if (layout === "classic") await classicLayout(page);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
    await waitForDatasetCount(page, 1);
    await setup(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-b.csv"));
    await waitForDatasetCount(page, 2);
    await expect(page.locator(".qzk-toast").first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`u12-toast-${layout}-${w}-${name.replace(/\W+/g, "-")}.png`) });
    expect(await overlaps(page)).toEqual([]);
  });
}
