// Phase identification, end to end against the REAL backend, on fixtures/xrd-srtio3-gold.xy: a computed
// powder pattern of SrTiO3 with a minority of gold (Kα1 + Kα2, sloping background, counting noise; no
// wavelength or column names in the file). The peaks are found in the plotted pattern, both phases are named and nothing
// is left over; a candidate's lines go on the graph; Accept labels the peaks and saves the result.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

interface State { refLines: { groupLabel?: string }[]; annotations: { text: string }[]; analysisResults: { name: string }[] }
const state = <T>(page: Page, read: (s: State) => T): Promise<T> =>
  page.evaluate(`(${read.toString()})(window.__qz.useApp.getState())`) as Promise<T>;

test("names both phases of a mixture, draws one, and Accept labels and saves", async ({ page }) => {
  await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("xrd-srtio3-gold.xy"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Identify phases…");
  const panel = page.getByTestId("phase-identify");
  const run = panel.getByRole("button", { name: "Identify phases" });

  // The file names neither its x axis nor its wavelength: nothing runs on an assumption.
  await expect(run).toBeDisabled();
  await panel.getByRole("checkbox", { name: /The x axis is 2θ/ }).check();
  await expect(run).toBeDisabled();
  await panel.getByRole("checkbox", { name: /the file records none/ }).check();
  await run.click();

  await expect(panel.getByRole("region", { name: "Phase 1: SrTiO3" })).toContainText("Supported", { timeout: 30_000 });
  // Three gold peaks at ±0.2° also fit silver (0.2 % larger cell): the answer says both.
  await expect(panel.getByRole("region", { name: "Phase 2: Gold" })).toContainText("Could also be Silver");

  const lines = panel.getByRole("table", { name: "candidate phases" }).getByRole("button", { name: "Show the lines of SrTiO3 on the graph" });
  await lines.focus();
  await page.keyboard.press("Enter");
  await expect(lines).toHaveAttribute("aria-pressed", "true");
  expect(await state(page, (s) => s.refLines.filter((r) => r.groupLabel?.startsWith("SrTiO3")).length)).toBe(1);

  await panel.getByRole("button", { name: "Accept" }).click();
  await expect(panel.getByRole("button", { name: "Accepted" })).toBeDisabled();
  const texts = await state(page, (s) => s.annotations.map((a) => a.text));
  expect(texts).toContain("SrTiO3 (110)");
  expect(texts).toContain("Gold? (111)");
  expect(await state(page, (s) => s.analysisResults.map((r) => r.name))).toEqual(["Phases · xrd-srtio3-gold.xy"]);
});
