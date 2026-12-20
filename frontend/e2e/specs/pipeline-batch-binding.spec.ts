// Pipeline > Batch… binds EACH file's columns by name and unit before any step runs (the reported bug: the fit
// read a bare column index, so a noise column, a kilocounts column and a straight line were "fitted" with no
// flag). Record on A (x (mm), signal (cts)): a y offset correction and a Gaussian fit; save the recipe; run
// Batch… over four files. The file with another column in front fits ITS signal; the kcts / cm file and the
// T (K), R (ohm) file are FAILED rows with the reason, no fit and no report; the batch goes on.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

interface StoreDs {
  id: string;
  name: string;
  data: { time: number[]; values: number[][]; labels: string[]; metadata: Record<string, unknown> };
}

const state = (page: Page) =>
  page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { datasets: StoreDs[]; reports: unknown[] } } } }).__qz.useApp.getState();
    return { datasets: s.datasets, reports: s.reports.length };
  });

test.describe("Batch… binds columns before running", () => {
  test("a noise column in front is skipped; kcts and a straight line are failed rows with no fit and no report", async ({ page }) => {
    await gotoApp(page);
    const library = page.locator(".qzk-library");
    await dropFileOnto(page, library, fixturePath("batch-bind-a-peak.csv"));
    await waitForDatasetCount(page, 1);
    const a = (await state(page)).datasets[0]!;

    // The recording: a y offset, then a Gaussian fit of channel 0 against X (as the app records them).
    await page.evaluate((id) => {
      const s = (window as unknown as { __qz: { useApp: { getState: () => Record<string, (...a: unknown[]) => void> } } }).__qz.useApp.getState();
      s.setActive(id);
      s.loadSteps([
        { id: "1", kind: "correction", label: "Corrections", code: "", params: { params: { yOff: 2 }, bg: undefined }, enabled: true },
        { id: "2", kind: "fit", label: "Fit Gaussian", code: 'qz.fit("Gaussian")', params: { model: "Gaussian", yKey: 0, xKey: null }, enabled: true },
      ]);
    }, a.id);
    await runPaletteCommand(page, "Pipeline…");
    await expect(page.getByRole("note", { name: "Expected input" })).toContainText("columns signal (cts)");
    await expect(page.getByRole("note", { name: "Expected input" })).toContainText("x x (mm)");
    await page.getByRole("textbox", { name: "Template name" }).fill("peak");
    await page.getByRole("button", { name: "Save", exact: true }).click();
    await expect(page.getByRole("textbox", { name: "Template name" })).toHaveValue("");
    await page.getByRole("combobox", { name: "Saved template" }).selectOption("peak");
    await expect(page.getByRole("combobox", { name: "Match columns by" })).toHaveValue("name");

    const files = ["batch-bind-b-noise-first.csv", "batch-bind-c-kcts.csv", "batch-bind-d-line.csv"].map(fixturePath);
    await chooseFiles(page, () => page.getByRole("button", { name: "Batch…", exact: true }).click(), files);
    await expect.poll(async () => (await state(page)).datasets.some((d) => d.name.startsWith("peak summary")), { timeout: 30_000 }).toBe(true);

    const after = await state(page);
    const summary = after.datasets.find((d) => d.name.startsWith("peak summary"))!;
    const failures = summary.data.metadata.failures as string[];
    expect(failures).toHaveLength(2);
    expect(failures[0]).toContain("batch-bind-c-kcts.csv");
    expect(failures[0]).toContain("needs signal (cts); this file has signal (kcts)");
    expect(failures[1]).toContain("batch-bind-d-line.csv");
    expect(failures[1]).toContain("needs signal (cts); this file has T (K), R (ohm)");
    // File 1 fitted ITS signal column (true amplitude 25, centre 4), not the noise column in front of it.
    const [row1, row2, row3] = summary.data.values;
    expect(row1![0]).toBeGreaterThan(22);
    expect(row1![0]).toBeLessThan(28);
    expect(row1![1]).toBeCloseTo(4, 0);
    expect(row2!.every(Number.isNaN) || row2!.every((v) => v === null)).toBe(true);
    expect(row3!.every(Number.isNaN) || row3!.every((v) => v === null)).toBe(true);
    expect(summary.data.metadata.column_matching).toBe("name");
    // One report (the fitted file), none for the refused ones; the recording's own dataset is untouched.
    expect(after.reports).toBe(1);
  });
});
