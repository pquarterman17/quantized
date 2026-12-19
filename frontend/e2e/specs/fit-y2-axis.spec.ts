// A fit follows the Y axis of the curve it fits (pass 48 F10). Before, every fit overlay was drawn on the primary
// axis: the fit of a right-axis channel sat flat against the wrong scale (a 1e-3 A curve on a 0-100 V axis), on the
// canvas and in the export. Two channels on very different scales, one on the right axis; the Curve Fit panel fits the
// first plotted channel, so the plotted order picks which one is fitted.
//
// What is asserted is what the export request carries: the fit, its band edges and (through the real export view) the
// columns the figure draws on the right axis / on Y3. The canvas side is the same axis tag on the drawn series
// (lib/overlayAxis.test.ts pins it) and is looked at in the screenshot each test saves.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { exportFromView } from "../utils/exportView";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

type Store = { getState: () => Record<string, (...a: unknown[]) => void> };
interface Wire { y_keys: number[]; y2_keys?: number[]; y_axes?: { keys: number[] }[]; dataset: { labels: string[] } }

async function fitFirstChannel(page: Page, yKeys: number[], y2Keys: number[]): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-scale-decay.csv"));
  await waitForDatasetCount(page, 1);
  await page.evaluate(([y, y2]) => {
    const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
    s.setYKeys(y);
    s.setY2Keys(y2);
  }, [yKeys, y2Keys] as const);
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption({ value: "Exponential Decay" });
  await panel.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(panel.getByRole("cell", { name: "reduced χ²", exact: true })).toBeVisible({ timeout: 15_000 });
  await panel.getByText("Bands", { exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { fitOverlay: { band?: unknown[] } | null } } } }).__qz.useApp.getState().fitOverlay?.band?.length ?? 0)).toBeGreaterThan(0);
}

test("the fit of the right-axis channel is drawn on the right axis, in the export too", async ({ page }) => {
  await fitFirstChannel(page, [1, 0], [1]);
  await page.screenshot({ path: test.info().outputPath("fit-on-y2.png") });
  const { body } = await exportFromView<Wire>(page, "svg");
  const fitCols = body.dataset.labels.flatMap((l, k) => (l === "fit" || l.startsWith("95% CI") ? [k] : []));
  expect(fitCols).toHaveLength(3); // the curve and its two band edges
  expect(body.y2_keys).toEqual([1, ...fitCols]);
});

test("the fit of a left-axis channel stays on the left while a right-axis curve is plotted", async ({ page }) => {
  await fitFirstChannel(page, [0, 1], [1]);
  await page.screenshot({ path: test.info().outputPath("fit-on-y1.png") });
  const { body } = await exportFromView<Wire>(page, "svg");
  expect(body.y2_keys).toEqual([1]);
});

test("the fit of a Y3 channel rides the Y3 axis, in the export too", async ({ page }) => {
  await fitFirstChannel(page, [1, 0], []);
  // Right on a new Y3 (the same two fields the Inspector's Channels card writes).
  await page.evaluate(() => {
    const app = (window as unknown as { __qz: { useApp: { setState: (p: object) => void } } }).__qz.useApp;
    app.setState({ yAxes: [{ lim: null, scale: null, step: null, fmt: null, label: "", color: null }], yAxisOf: { 1: 3 } });
  });
  await page.waitForTimeout(800);
  await page.screenshot({ path: test.info().outputPath("fit-on-y3.png") });
  const { body } = await exportFromView<Wire>(page, "svg");
  const fitCols = body.dataset.labels.flatMap((l, k) => (l === "fit" || l.startsWith("95% CI") ? [k] : []));
  expect(body.y_axes?.[0]?.keys).toEqual([1, ...fitCols]);
  expect(body.y2_keys ?? []).toEqual([]);
});
