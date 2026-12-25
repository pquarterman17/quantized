// A fixed axis range that leaves not one point of a MULTI-PANEL view in sight gives blank panels that say nothing. The view
// says so once ("Show all data" clears it in one undoable step); it stays silent while any panel still has a curve in view,
// and a page grid whose panels hold ranges of their own says so without offering a reset. Every view of the layers spec.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { showView, type View } from "../utils/viewLayers";

async function open(page: Page, fixture: string): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(fixture));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();
  await expect(page.locator(".qzk-stage .u-over").first()).toBeVisible();
}

test.use({ viewport: { width: 1280, height: 720 } });
test.beforeEach(async ({ page }) => { await classicLayout(page); });
const OUT = process.env.QZ_S11_PICS ?? "";

type Store = { getState(): { xLim: unknown; yLim: unknown; setXLim(l: unknown): void; setYLim(l: unknown): void; backView(): void } };
const app = (page: Page) => ({
  get: (k: "xLim" | "yLim") => page.evaluate((key) => (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState()[key], k),
  call: (fn: "setXLim" | "setYLim" | "backView", arg?: unknown) =>
    page.evaluate(([f, a]) => ((window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState() as unknown as Record<string, (x: unknown) => void>)[f as string](a), [fn, arg] as const),
});

const VIEWS: { view: View; fixture: string }[] = [
  { view: "stack", fixture: "three-channel.csv" },
  { view: "facet", fixture: "grouped-runs.csv" },
  { view: "breakx", fixture: "three-channel.csv" },
];

for (const { view, fixture } of VIEWS) {
  test(`${view}: one notice when no panel has a curve in the fixed X range, silent while one does, reset in one undoable step`, async ({ page }) => {
    test.setTimeout(90_000);
    await open(page, fixture);
    await showView(page, view);
    const notice = page.locator("[data-range-hidden-notice]");
    await expect(notice).toHaveCount(0); // autoscale: nothing to say
    const a = app(page);
    if (view === "breakx") await a.call("setYLim", [1e6, 2e6]); // a break row keeps each segment's own x: a typed Y range is what can hide it
    else await a.call("setXLim", [1e6, 2e6]);
    await expect(notice).toHaveCount(1); // ONE for the whole view, not one per panel
    await expect(notice).toContainText("Nothing to show in this view.");
    if (OUT) await page.screenshot({ path: `${OUT}/range-notice-${view}.png` });
    expect(await a.get(view === "breakx" ? "yLim" : "xLim"), "never changed by itself").toEqual([1e6, 2e6]);
    await notice.getByRole("button", { name: "Show all data" }).click();
    await expect(notice).toHaveCount(0);
    expect(await a.get(view === "breakx" ? "yLim" : "xLim")).toBeNull();
    await a.call("backView"); // undoable
    await expect(notice).toHaveCount(1);
    // a range that still holds data in every panel stays silent
    await a.call(view === "breakx" ? "setYLim" : "setXLim", view === "breakx" ? [-1e3, 1e3] : [-1e3, 1e3]);
    await expect(notice).toHaveCount(0);
  });
}

test("a stack stays silent while ONE panel's curve is still in view (a half-open range)", async ({ page }) => {
  await open(page, "three-channel.csv");
  await showView(page, "stack");
  const notice = page.locator("[data-range-hidden-notice]");
  // show the notice first: the (lazy) stack view is then known to be up, and its going away proves the next range was processed
  await app(page).call("setXLim", [1e6, 2e6]);
  await expect(notice).toHaveCount(1);
  await app(page).call("setXLim", [3, 1e6]); // part of the data is in view in every panel
  await expect(notice).toHaveCount(0);
});

test("a page grid whose panels hold ranges of their own says so (no reset: the ranges came with the page)", async ({ page }) => {
  test.setTimeout(90_000);
  await open(page, "three-channel.csv");
  await showView(page, "grid"); // two panels, X 0..10, Y 0..6: curves in view
  const notice = page.locator("[data-range-hidden-notice]");
  await page.waitForTimeout(800);
  await expect(notice).toHaveCount(0);
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { composition: { panels: { xLim: number[] }[] } }; setState: (p: unknown) => void } } }).__qz.useApp;
    const c = s.getState().composition;
    s.setState({ composition: { ...c, panels: c.panels.map((p) => ({ ...p, xLim: [1e6, 2e6] })) } });
  });
  await expect(notice).toHaveCount(1);
  await expect(notice).toContainText("Each panel of this page has its own fixed axis range");
  await expect(notice.getByRole("button")).toHaveCount(0);
  if (OUT) await page.screenshot({ path: `${OUT}/range-notice-grid.png` });
});
