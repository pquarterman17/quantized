// The scale a reflectivity fit starts at: the beam intensity a refl1d file states in its header (made by
// tools/make_refl1d_intensity_fixture.py: intensity 0.75, R measured, theory = 0.75 x model). The Scale field shows
// it, the live "Starting model" chi-squared uses it, and a scale the user types sticks, also after Add data set.
// Both layouts at 1440x900.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

async function openWorkspace(page: Page): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("refl1d-intensity-refl.dat"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

const scaleBox = (page: Page) => page.getByLabel("Scale value", { exact: true });
const note = (page: Page) => page.getByRole("note").filter({ hasText: "From the file." });

/** The starting model's reduced chi-squared as the results pane shows it. */
async function startChi(page: Page): Promise<number> {
  const text = await page.getByTestId("ws-start-chi").innerText();
  return Number(/chi-squared\s+([0-9.e+-]+)/.exec(text)?.[1]);
}

for (const layout of ["windows", "classic"] as const) {
  test.describe(`The starting scale (${layout} layout, 1440x900)`, () => {
    test.setTimeout(120_000);
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      if (layout === "classic") await classicLayout(page);
      await gotoApp(page);
      await openWorkspace(page);
    });

    test("the file's intensity is the scale, the starting chi-squared uses it, an edit sticks", async ({ page }) => {
      await expect(scaleBox(page)).toHaveValue("0.75");
      await expect(note(page)).toBeVisible();
      await expect(page.getByRole("button", { name: "Scale fixed" })).toBeVisible(); // free or fixed is unchanged
      await expect.poll(() => startChi(page)).toBeLessThan(2.5);
      const withFile = await startChi(page);

      // Add data set keeps the seeded value and its note.
      await page.getByRole("button", { name: "Add data set", exact: true }).click();
      await expect(scaleBox(page)).toHaveValue("0.75");
      await expect(note(page)).toBeVisible();

      // Typing 1 makes it the user's: the note goes, the chi-squared follows, and Add data set / Remove leave it.
      await scaleBox(page).fill("1");
      await scaleBox(page).press("Enter");
      await expect(note(page)).toHaveCount(0);
      await expect.poll(() => startChi(page)).toBeGreaterThan(5 * withFile);
      await page.getByRole("button", { name: "Add data set", exact: true }).click();
      await page.getByRole("button", { name: "Remove data set 2" }).click();
      await expect(scaleBox(page)).toHaveValue("1");
      await expect(note(page)).toHaveCount(0);
    });
  });
}
