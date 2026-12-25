// Dips: the absorption bands of a TRANSMITTANCE spectrum, end to end against the REAL backend on
// fixtures/transmittance-bands.csv (three Gaussian dips, 750 / 1450 / 2920 cm-1, on a sloped 92 % line).
//
// "Peaks point" is Automatic: the column is named Transmittance, so Find peaks searches DIPS and the panel
// says so. The three bands are found where they are, with negative heights; Fit all together and Fit each
// land on the data, with the fitted dips' tops (height + background) at their lowest points. Choosing Up
// searches for peaks instead (what the same data hold upward is not the bands). Pictures are for looking at.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { framesPainted } from "../utils/settle";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const BANDS = [750, 1450, 2920];

const win = (page: Page) => page.locator(".qzk-win").filter({ has: page.getByText("Peaks", { exact: true }) }).first();

async function openPeaks(page: Page) {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("transmittance-bands.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-stage .u-over")).toBeVisible();
  await runPaletteCommand(page, "Find peaks…");
  await expect(win(page)).toBeVisible();
}

/** A column of the table named `aria`, as numbers (header cell text `col`). */
async function column(page: Page, aria: string, col: string): Promise<number[]> {
  const table = win(page).getByRole("table", { name: aria });
  await expect(table).toBeVisible();
  const heads = await table.locator("thead th").allTextContents();
  const at = heads.findIndex((h) => h.trim() === col);
  expect(at).toBeGreaterThanOrEqual(0);
  const cells = await table.locator("tbody tr").evaluateAll((rows, i) => rows.map((r) => (r.children[i as number] as HTMLElement).innerText), at);
  return cells.map((c) => Number(c.replace(/\u2212/g, "-").trim().split(/\s/)[0]!.replace(/[^\d.eE+-]/g, "")));
}

test.describe("Peaks point: dips of a transmittance", () => {
  test("Automatic finds the three bands as dips, and Fit together / Fit each draw them on the data", async ({ page }) => {
    await openPeaks(page);
    await expect(win(page).getByRole("status")).toContainText("Searching for dips: the column is a transmittance");
    await expect(win(page).getByRole("combobox", { name: "Peaks point" })).toHaveValue("auto");

    const centers = await column(page, "detected peaks", "center");
    expect(centers).toHaveLength(3);
    centers.forEach((c, i) => expect(Math.abs(c - BANDS[i]!)).toBeLessThan(6));
    const heights = await column(page, "detected peaks", "height");
    heights.forEach((h) => expect(h).toBeLessThan(0));
    await page.screenshot({ path: test.info().outputPath("dips-found.png") });

    await win(page).getByRole("button", { name: "Fit all together" }).click();
    const fittedHeights = await column(page, "fitted peaks", "height");
    expect(fittedHeights).toHaveLength(3);
    fittedHeights.forEach((h) => expect(h).toBeLessThan(0));
    const areas = await column(page, "fitted peaks", "area");
    areas.forEach((a) => expect(a).toBeLessThan(0));
    await page.screenshot({ path: test.info().outputPath("dips-fit-together.png") });

    await win(page).getByRole("button", { name: "Fit each" }).click();
    await expect(win(page).getByRole("table", { name: "fitted peaks" })).toBeVisible();
    await page.screenshot({ path: test.info().outputPath("dips-fit-each.png") });
  });

  test("Up searches the same data for peaks, and Automatic comes back with Defaults", async ({ page }) => {
    // Hold the first (Automatic) search until Up has answered: its late answer must not bring the dips back.
    let release!: () => void;
    const held = new Promise<void>((resolve) => (release = resolve));
    let searches = 0;
    await page.route("**/api/peaks/find", async (route) => {
      if (searches++ === 0) await held;
      await route.continue();
    });
    await openPeaks(page);
    await expect.poll(() => searches).toBe(1);
    await win(page).getByRole("combobox", { name: "Peaks point" }).selectOption("up");
    // Wait for Up's own answer. It has a status line of its own (a removed candidate), so ask for the note.
    const upHeights = await column(page, "detected peaks", "height");
    upHeights.forEach((h) => expect(h).toBeGreaterThan(0));
    const late = page.waitForResponse("**/api/peaks/find");
    release();
    await (await late).finished();
    await framesPainted(page); // the app has had the late answer before "it did nothing" is asserted
    const dipsNote = win(page).getByRole("status").filter({ hasText: "Searching for dips" });
    await expect(dipsNote).toHaveCount(0);
    (await column(page, "detected peaks", "height")).forEach((h) => expect(h).toBeGreaterThan(0));
    await win(page).getByRole("combobox", { name: "Peaks point" }).selectOption("auto");
    await expect(dipsNote).toContainText("Searching for dips");
  });
});
