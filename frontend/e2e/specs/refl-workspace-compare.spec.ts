// Compare saved fits against the real backend, for the cases the first ranking got wrong because it asked a saved fit differently from
// the way it was run: one film at four fields with a scale and a magnetic SLD of its own per field, a second domain, a fitted
// superlattice, and an angle offset of each data set. Two fits of the same data in each (the second frees one more value); both must
// rank, none may be "Can't be compared", and the numbers on screen are the records' own.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, fitIt, fitValue, selectTab } from "../utils/reflWs";

test.setTimeout(420_000);

async function open(page: Page, file: string, neutron = true): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  if (neutron) await chooseRadiation(page, "Neutron");
  await selectTab(page, "Sample");
}

const runFit = async (page: Page): Promise<void> => {
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 180_000 });
};

/** Compare fits #1 and #2: both rank with a verdict, the numbers are the records' own, and nothing is "Can't be compared". */
async function compareTwo(page: Page): Promise<void> {
  await page.getByRole("button", { name: /^Compare fits/ }).click();
  await page.getByRole("checkbox", { name: "Compare fit #1" }).check();
  await page.getByRole("checkbox", { name: "Compare fit #2" }).check();
  await page.getByRole("button", { name: "Compare", exact: true }).click();
  const ranking = page.getByRole("table", { name: "Ranking" });
  await expect(ranking).toBeVisible({ timeout: 120_000 });
  await expect(ranking).not.toContainText("Can't be compared");
  await expect(ranking.getByRole("row")).toHaveCount(3);
  const words = await ranking.locator("tbody td.qzk-wck-word").allTextContents();
  expect(words, "a verdict for each fit").toHaveLength(2);
  for (const w of words) expect(w).toMatch(/^(Best supported|As good|No better|Worse|Can't tell)/);
  const listed = await page.getByTestId("ws-compare").locator("ul label").allTextContents();
  for (const line of listed) {
    const name = /(#\d+)/.exec(line)![1];
    const saved = Number(/χ² ([\d.e+-]+)/.exec(line)![1]);
    const ranked = Number(await ranking.getByRole("row", { name: new RegExp(`^${name}\\b`) }).locator("td").nth(1).textContent());
    expect(Math.abs(ranked - saved) / saved, `${name}: the ranking reproduces its saved fit (${ranked} against ${saved})`).toBeLessThan(2e-3);
  }
}

test.describe("compare saved fits that name values of other data sets", () => {
  test("one film at four fields: a scale and a magnetic SLD of its own for each", async ({ page }) => {
    await open(page, "pnr-four-fields.refl");
    await selectTab(page, "Data");
    await chooseIn(page, "R1 scale", "Fit, separate for each data set");
    await selectTab(page, "Sample");
    await chooseIn(page, "Nickel mSLD", "Fit, separate for each data set");
    await fitIt(page, "Nickel thickness");
    await runFit(page);
    await fitIt(page, "Nickel roughness");
    await runFit(page);
    await compareTwo(page);
  });

  test("a second domain", async ({ page }) => {
    await open(page, "pnr-two-domain.refl");
    await page.getByLabel("Second stack starts as").selectOption("domain");
    await page.getByRole("checkbox", { name: /Second domain/ }).check();
    await page.getByTestId("ws-strip-layer").filter({ hasText: "Nickel" }).first().click();
    await fitIt(page, "Nickel thickness");
    await runFit(page);
    await fitIt(page, "Angle from the field (degrees)");
    await runFit(page);
    await compareTwo(page);
  });

  test("a superlattice with a fitted repeat", async ({ page }) => {
    await open(page, "xrr-superlattice.refl", false);
    await page.getByRole("button", { name: "Remove Nickel" }).click();
    await page.getByRole("button", { name: "Add layer", exact: true }).click();
    await page.getByRole("menuitem", { name: "Superlattice" }).click();
    await page.getByRole("button", { name: "Insert", exact: true }).click();
    await expect(page.getByRole("button", { name: "Repeated 20 times, edit the count" })).toBeVisible();
    await fitValue(page, "Nickel thickness");
    await fitValue(page, "Titanium thickness");
    await runFit(page);
    await fitValue(page, "Nickel roughness");
    await runFit(page);
    await compareTwo(page);
  });

  test("an angle offset of each data set, with a wavelength", async ({ page }) => {
    await open(page, "synthetic-instrument.refl");
    await selectTab(page, "Sample");
    await fitValue(page, "Nickel thickness");
    await selectTab(page, "Data");
    for (const k of [0, 1]) await page.getByTestId("ws-data-set").nth(k).getByRole("button", { name: /^More/ }).click();
    await chooseIn(page, "R1 angle offset", "Fit, separate for each data set");
    await chooseIn(page, "R1 sample broadening", "Fit, one value for all data");
    await page.getByLabel("wavelength override").fill("4.75");
    await page.getByLabel("wavelength override").press("Enter");
    for (const name of ["R1", "R2"]) {
      await page.getByLabel(`${name} beam divergence`).fill("0.02");
      await page.getByLabel(`${name} beam divergence`).press("Enter");
    }
    await selectTab(page, "Sample");
    await runFit(page);
    await fitValue(page, "Nickel roughness");
    await runFit(page);
    await compareTwo(page);
  });
});
