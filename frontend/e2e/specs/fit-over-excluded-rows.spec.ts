// A fit curve is one model with one set of parameters, so excluding rows from the fit must not leave a hole in the drawn
// curve: it goes on across the excluded rows, on the canvas and in the exported figure. A row that merely has no value
// (outside the fit) still ends the curve. The canvas side is looked at in the screenshots this test saves; the export side
// is asserted on the request the Export view sends: the smooth curve rides as appended rows, one run = one separator.

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { exportView } from "../utils/exportView";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

type Store = { getState: () => { activeId: string | null; setRowsExcluded: (id: string, rows: number[]) => void; setYKeys: (k: number[]) => void } };
interface Wire { dataset: { labels: string[]; time: number[]; values: number[][] } }

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

test("the fit curve is drawn across excluded rows, on screen and in the export", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-scale-decay.csv"));
  await waitForDatasetCount(page, 1);
  // A block of excluded rows in the middle of the decay (rows 14-26 of 41: a quarter of the x range).
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: Store } }).__qz.useApp.getState();
    s.setYKeys([0]);
    s.setRowsExcluded(s.activeId!, Array.from({ length: 13 }, (_v, i) => 14 + i));
  });
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption({ value: "Exponential Decay" });
  await panel.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(panel.getByRole("cell", { name: "reduced χ²", exact: true })).toBeVisible({ timeout: 15_000 });
  await page.waitForTimeout(600);
  await page.locator(".qzk-stage").screenshot({ path: test.info().outputPath("canvas.png") });

  // Plot > Export figure…, PNG, then the "Excluded rows" question (gray or leave out) answered with its default.
  await runPaletteCommand(page, "Export figure…");
  const view = exportView(page);
  await expect(view.getByAltText("figure preview")).toBeVisible({ timeout: 15_000 });
  await view.getByRole("radio", { name: "PNG", exact: true }).click();
  const request = page.waitForRequest((r) => r.method() === "POST" && new URL(r.url()).pathname === "/api/export/figure");
  const download = page.waitForEvent("download");
  await view.getByRole("button", { name: "Export PNG…", exact: true }).click();
  await page.getByRole("dialog", { name: "Excluded rows" }).getByRole("button", { name: "Export", exact: true }).click();
  const body = (await request).postDataJSON() as Wire;
  await (await download).saveAs(test.info().outputPath("export.png"));
  const fit = body.dataset.labels.indexOf("fit");
  expect(fit).toBeGreaterThan(-1);
  const grid = body.dataset.values.slice(41).map((r) => r[fit]!); // after the 41 data rows (28 kept, 13 grayed): the smooth curve's rows
  expect(grid.length).toBeGreaterThan(500);
  expect(grid.filter((v) => v === null || Number.isNaN(v))).toHaveLength(1); // one run: the separator that ends it, no hole
});
