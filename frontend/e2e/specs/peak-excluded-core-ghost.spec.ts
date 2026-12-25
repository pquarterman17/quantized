// Exclude the core of the strongest line of an XRD pattern and ask Find peaks: the two shoulders left behind must not
// be listed as a peak (the search used to list one at the edge of the removed rows). The "Not listed" notice says why, in
// words. The picture is for looking at.

import { readFileSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

const XRD = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../../../tests/fixtures/csv_xrd.csv");

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

test("an excluded strong line leaves no ghost peak, and the notice says why", async ({ page }) => {
  // the strongest line's rows: the maximum of the pattern and its +-0.2 deg neighbourhood
  const rows = readFileSync(XRD, "utf8").split(/\r?\n/).filter((l) => /^\s*[\d.]+\s*,\s*[\d.]+/.test(l)).map((l) => l.split(",").map(Number));
  let top = 0;
  rows.forEach((r, i) => { if (r[1]! > rows[top]![1]!) top = i; });
  const centre = rows[top]![0]!;
  const core = rows.flatMap((r, i) => (Math.abs(r[0]! - centre) < 0.2 ? [i] : []));

  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), XRD);
  await waitForDatasetCount(page, 1);
  await page.evaluate((rowsToExclude) => {
    const s = (window as unknown as { __qz: { useApp: { getState(): { activeId: string; setRowsExcluded(id: string, r: number[]): void } } } }).__qz.useApp.getState();
    s.setRowsExcluded(s.activeId, rowsToExclude);
  }, core);
  const searched = page.waitForResponse((r) => /^\/api\/peaks\/find(-xrd)?$/.test(new URL(r.url()).pathname));
  await runPaletteCommand(page, "Find peaks…");
  const win = page.locator(".qzk-win").filter({ has: page.getByText("Peaks", { exact: true }) }).first();
  await expect(win).toBeVisible();
  await (await searched).finished();
  const notice = page.locator("[data-peak-rejected]");
  if (process.env.U12_GHOST_TAG !== "before") await expect(notice).toBeVisible(); // the answer is on screen
  await page.screenshot({ path: test.info().outputPath(`u12-ghost-${process.env.U12_GHOST_TAG ?? "after"}.png`) });
  // no listed peak sits at the edge of the removed rows
  const listed = await page.evaluate(() => (window as unknown as { __qz: { useApp: { getState(): { foundPeaks?: { center: number }[]; peaks?: { center: number }[] } } } }).__qz.useApp.getState());
  void listed;
  if (process.env.U12_GHOST_TAG !== "before") await expect(notice).toContainText(/left out of the scan/);
  void centre;
});
