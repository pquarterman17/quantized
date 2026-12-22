// The reflectometry workspace in a real browser against the real backend, in BOTH layouts: classic
// shows it as a Stage tab, the window layout (the default) as its own window. Journey: open it from
// the palette, load a two-spin fixture (both curves bound, spin + and spin -), run a real fit, then
// leave and reopen: the fit on show is still there and the run is in the saved fits.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { openDetails } from "../utils/reflWs";

const LABEL = "Reflectometry workspace…";

async function openWorkspace(page: Page): Promise<void> {
  await runPaletteCommand(page, LABEL);
  await expect(page.getByRole("heading", { name: "Reflectometry", exact: true })).toBeVisible();
}

async function leave(page: Page, classic: boolean): Promise<void> {
  if (classic) await page.getByRole("button", { name: "Back to plot" }).click();
  else await page.getByRole("button", { name: "Close Reflectometry" }).click();
  await expect(page.getByRole("heading", { name: "Reflectometry", exact: true })).toHaveCount(0);
}

for (const layout of ["classic", "windows"] as const) {
  test.describe(`Reflectometry workspace (${layout} layout)`, () => {
    test.setTimeout(150_000);
    test.beforeEach(async ({ page }) => {
      if (layout === "classic") await classicLayout(page);
    });

    test("opens from the palette, binds both spin curves, fits, and survives leaving and reopening", async ({ page }) => {
      await gotoApp(page);
      await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-two-spin.refl"), "text/plain");
      await waitForDatasetCount(page, 1);
      await openWorkspace(page);

      await expect(page.getByLabel("data set 1 spin")).toHaveValue("+");
      await expect(page.getByLabel("data set 2 spin")).toHaveValue("-");
      await expect(page.getByTestId("ws-r-plot")).toBeVisible();

      // The mark after a number opens its menu: "Fit" frees it for the fit, and the absorption column is not there while unused.
      await page.getByRole("button", { name: /thickness fixed$/ }).first().click();
      await page.getByRole("group", { name: /is fitted$/ }).getByRole("button", { name: "Fit", exact: true }).click();
      await expect(page.getByRole("button", { name: /thickness fitted$/ }).first()).toHaveAttribute("data-state", "shared");
      await expect(page.getByLabel(/ iSLD$/)).toHaveCount(0);
      await page.getByRole("group", { name: /is fitted$/ }).getByRole("button", { name: "Fixed", exact: true }).click();

      await page.getByRole("button", { name: "Run fit", exact: true }).click();
      const chip = page.getByTestId("ws-status-chip");
      await expect(chip).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 90_000 });
      await openDetails(page);
      await expect(page.getByTestId("ws-param-row").first()).toBeVisible();

      await leave(page, layout === "classic");
      await openWorkspace(page);
      await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/);
      await expect(page.getByTestId("ws-objective")).toBeVisible();
    });
  });
}
