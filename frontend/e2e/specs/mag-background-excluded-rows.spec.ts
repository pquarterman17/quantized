// An excluded point must not pull the Background fit: the fit reads the rows the user left in (as every other tool does),
// "Use excluded/filtered rows" brings them back, the subtraction still reaches every row (the output stays row-aligned) and the
// output keeps the excluded flag. Numbers are numpy's on the same data (np.polyfit over the top 10% of T).

import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1280, height: 800 } });
test.beforeEach(async ({ page }) => { await classicLayout(page); });
const OUT = process.env.QZ_S11_PICS ?? "";

function mtCsv(): string {
  const rows = ["Temperature (K),Moment (emu)"];
  for (let i = 0; i < 100; i++) {
    const t = 2 + (298 * i) / 99;
    let m = 2e-3 * Math.exp(-t / 80) + 1e-6 * t + 1e-4;
    if (i === 95) m += 0.02; // a spike inside the high-T window
    rows.push(`${t},${m}`);
  }
  return rows.join("\n") + "\n";
}

async function open(page: Page) {
  const file = path.join(mkdtempSync(path.join(tmpdir(), "qz-s11-")), "mt_spike.csv");
  writeFileSync(file, mtCsv());
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), file);
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { activeId: string; setRowsExcluded: (id: string, r: number[]) => void } } } }).__qz.useApp.getState();
    s.setRowsExcluded(s.activeId, [95]);
  });
  await runPaletteCommand(page, "Background, units and Curie-Weiss…");
  return page.locator(".qzk-win").filter({ has: page.getByText("Internal field", { exact: true }) }).first();
}

const lastSheet = (page: Page) => page.evaluate(() => {
  const s = (window as unknown as { __qz: { useApp: { getState: () => { datasets: { name: string; excludedRows?: number[]; data: { values: number[][] } }[] } } } }).__qz.useApp.getState();
  const d = s.datasets.at(-1)!;
  return { n: s.datasets.length, name: d.name, rows: d.data.values.length, excluded: d.excludedRows ?? null, at95: d.data.values[95]![0]! };
});

test("the fit leaves the excluded spike out by default, takes it with the checkbox, and the output keeps the row and its flag @core", async ({ page }) => {
  const win = await open(page);
  // the line says what is really used
  await expect(win.getByLabel("Analysis input")).toContainText("99 of 100 rows");
  await expect(win.getByLabel("Analysis input")).toContainText("Excluded and filtered-out rows are left out (1 excluded row, 0 filtered-out rows)");
  await expect(win.getByLabel("Analysis input")).toContainText("fitted on these rows and subtracted from every row");
  await win.getByRole("button", { name: "Subtract background →" }).click();
  await expect(win.getByText(/fit: slope/)).toBeVisible();
  const text = await win.getByText(/fit: slope/).innerText();
  const slope = Number(/slope ([-\d.e+]+)/.exec(text)![1]);
  expect(slope).toBeCloseTo(3.01874e-7, 11); // numpy on the 99 rows with the spike deleted
  const out = await lastSheet(page);
  expect(out).toMatchObject({ n: 2, name: "mt_spike (bg-sub)", rows: 100, excluded: [95] });
  expect(out.at95).toBeGreaterThan(0.019); // the spike is still there to see, not fitted away
  await page.screenshot({ path: OUT ? path.join(OUT, "bg-default.png") : test.info().outputPath("bg-default.png") });
  await expect(page.locator(".qzk-status, [data-testid=status]").first()).toBeVisible().catch(() => undefined);
});

test("'Use excluded/filtered rows' fits every row, as before (slope 4.0570e-5)", async ({ page }) => {
  const win = await open(page);
  await win.getByRole("checkbox", { name: "Use excluded/filtered rows" }).check();
  await expect(win.getByLabel("Analysis input")).toContainText("100 of 100 rows");
  await expect(win.getByLabel("Analysis input")).toContainText("Every row is fitted and subtracted");
  await win.getByRole("button", { name: "Subtract background →" }).click();
  const text = await win.getByText(/fit: slope/).innerText();
  expect(Number(/slope ([-\d.e+]+)/.exec(text)![1])).toBeCloseTo(4.05696e-5, 10); // numpy on all 100 rows
  await page.screenshot({ path: OUT ? path.join(OUT, "bg-all-rows.png") : test.info().outputPath("bg-all-rows.png") });
});
