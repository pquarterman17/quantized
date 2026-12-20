// A fixed axis range that leaves not one point visible gives a blank plot. The plot says so, offers "Reset to autoscale"
// (one undoable step), and the notice goes away when a point is visible again. The range is never changed by itself.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Store = { getState(): { xLim: unknown; yLim: unknown; setXLim(l: unknown): void; setYLim(l: unknown): void; backView(): void } };
const app = (page: Page) => ({
  get: (k: "xLim" | "yLim") => page.evaluate((key) => (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState()[key], k),
  call: (fn: "setXLim" | "setYLim" | "backView", arg?: unknown) =>
    page.evaluate(([f, a]) => ((window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState() as unknown as Record<string, (x: unknown) => void>)[f as string](a), [fn, arg] as const),
});

test("a fixed range with no visible point says so, resets in one undoable step, and clears when data is visible", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-curves.csv"));
  await waitForDatasetCount(page, 1);
  const notice = page.locator("[data-range-hidden-notice]");
  await page.waitForTimeout(800);
  await expect(notice).toHaveCount(0); // autoscale: nothing to say

  const a = app(page);
  await a.call("setXLim", [1e6, 2e6]); // far outside the data
  await expect(notice).toBeVisible();
  await expect(notice).toContainText("No point is inside the fixed axis range");
  await page.screenshot({ path: test.info().outputPath("u12-range-notice.png") });
  await notice.evaluate((n) => { n.style.visibility = "hidden"; }); // the plot as it was before the notice existed
  await page.screenshot({ path: test.info().outputPath("u12-range-before.png") });
  await notice.evaluate((n) => { n.style.visibility = ""; });
  expect(await a.get("xLim"), "never changed by itself").toEqual([1e6, 2e6]);

  await a.call("setXLim", null); // the range now covers the data again: the notice goes away by itself
  await expect(notice).toHaveCount(0);
  await a.call("setYLim", [1e9, 2e9]); // y alone hides everything too
  await expect(notice).toBeVisible();
  await a.call("setYLim", null);
  await a.call("setXLim", [1e6, 2e6]);
  await expect(notice).toBeVisible();

  await notice.getByRole("button", { name: "Reset to autoscale" }).click();
  await expect(notice).toHaveCount(0);
  expect(await a.get("xLim")).toBeNull();
  await page.screenshot({ path: test.info().outputPath("u12-range-reset.png") });

  await a.call("backView"); // undoable
  expect(await a.get("xLim")).toEqual([1e6, 2e6]);
  await expect(notice).toBeVisible();
});
