// The analysis batches (Curve Fit "Fit N worksheets", Peaks batch) bind every worksheet after the FIRST to the
// first one's X / Y columns by name and unit. Four files, the first active: A_peak (x (mm), signal (cts); Gaussian
// A=40 at 5), noise-first (x, noise (cts), signal (cts); A=25 at 4), kcts (x (cm), signal (kcts)), a line
// (T (K), R (ohm)). Before: every other worksheet fitted its default FIRST channel (the noise column; kcts and the
// line were fitted with no flag). Now: noise-first fits its signal; kcts and the line are listed with the reason and
// not analysed. The real UIs, the real backend; rows are logged as BATCH_ROWS for before/after comparison.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1280, height: 720 } });

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const FILES = ["batch-bind-a-peak.csv", "batch-bind-b-noise-first.csv", "batch-bind-c-kcts.csv", "batch-bind-d-line.csv"];

async function loadFour(page: Page): Promise<void> {
  await gotoApp(page);
  const lib = page.locator(".qzk-library");
  for (let i = 0; i < FILES.length; i++) {
    await dropFileOnto(page, lib, fixturePath(FILES[i]!));
    await waitForDatasetCount(page, i + 1);
  }
  // All four selected, the FIRST (A_peak) active and plotted: its channel is the reference.
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { datasets: { id: string }[]; setActive: (id: string) => void }; setState: (p: object) => void } } }).__qz.useApp;
    const ids = s.getState().datasets.map((d) => d.id);
    s.getState().setActive(ids[0]!);
    s.setState({ selectedIds: ids, yKeys: [0], xKey: null });
  });
}

const lastBatchRows = async (page: Page) => {
  // The result is registered when the whole batch has finished (the table above fills in row by row).
  await page.waitForFunction(() => (window as unknown as { __qz: { useApp: { getState: () => { analysisResults: unknown[] } } } }).__qz.useApp.getState().analysisResults.length > 0, null, { timeout: 45_000 });
  return page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { analysisResults: { tables: { columns: string[]; rows: (string | number | null)[][] }[] }[] } } } }).__qz.useApp.getState();
    const t = s.analysisResults[s.analysisResults.length - 1]!.tables[0]!;
    return { columns: t.columns, rows: t.rows };
  });
};

test("Curve Fit batch: noise-first fits its signal; kcts and the line are refused with the reason", async ({ page }) => {
  test.setTimeout(90_000);
  await loadFour(page);
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await expect(panel).toBeVisible();
  await panel.getByRole("combobox", { name: "Model", exact: true }).selectOption({ value: "Gaussian" });
  await panel.getByRole("button", { name: "Fit 4 worksheets" }).click();
  await expect(panel.getByRole("combobox", { name: /Match columns by/ })).toHaveValue("name");
  await panel.screenshot({ path: test.info().outputPath("curvefit-batch-before-run.png") });
  await panel.getByRole("button", { name: /^Run Curve Fit .* batch$/ }).click();
  await expect(panel.getByRole("button", { name: "Create summary worksheet" })).toBeVisible({ timeout: 45_000 });
  const { columns, rows } = await lastBatchRows(page);
  console.log("BATCH_ROWS curvefit " + JSON.stringify({ columns, rows }));
  await panel.screenshot({ path: test.info().outputPath("curvefit-batch-after-run.png") });
  const byName = (n: string) => rows.find((r) => r[0] === n)!;
  const iA = columns.findIndex((c) => c === "A");
  expect(Number(byName("batch-bind-b-noise-first.csv")[iA])).toBeGreaterThan(22);
  expect(Number(byName("batch-bind-b-noise-first.csv")[iA])).toBeLessThan(28);
  for (const n of ["batch-bind-c-kcts.csv", "batch-bind-d-line.csv"]) expect(byName(n)[1]).toBe("Failed");
  await expect(panel).toContainText("needs signal (cts); this sheet has signal (kcts)");
});

test("Peak detection batch: the noise-first sheet reads signal, kcts and the line are refused", async ({ page }) => {
  test.setTimeout(90_000);
  await loadFour(page);
  await runPaletteCommand(page, "Find peaks");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Peaks", { exact: true }) });
  await expect(panel).toBeVisible();
  await panel.getByRole("button", { name: /^Batch · 4 worksheets/ }).click();
  await expect(panel.getByRole("combobox", { name: /Match columns by/ })).toHaveValue("name");
  await panel.screenshot({ path: test.info().outputPath("peaks-batch-before-run.png") });
  await panel.getByRole("button", { name: "Run Peak detection batch" }).click();
  await expect(panel.getByText("Completed").first()).toBeVisible({ timeout: 45_000 });
  const { columns, rows } = await lastBatchRows(page);
  console.log("BATCH_ROWS peaks " + JSON.stringify({ columns, rows }));
  await panel.screenshot({ path: test.info().outputPath("peaks-batch-after-run.png") });
  const byName = (n: string) => rows.find((r) => r[0] === n)!;
  const centre = columns.findIndex((c) => c === "Strongest center");
  expect(Number(byName("batch-bind-b-noise-first.csv")[centre])).toBeCloseTo(4, 0);
  for (const n of ["batch-bind-c-kcts.csv", "batch-bind-d-line.csv"]) expect(byName(n)[1]).toBe("Failed");
});
