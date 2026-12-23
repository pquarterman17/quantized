// Drift of a repeated group in the reflectometry workspace: insert the 2-layer x 20 stack of the superlattice fixture,
// turn Drift on (nothing about it is shown before), let the thickness drift be fitted, see the results name it in words
// and in percent with its error, save the project, open it in a FRESH browser and find the same numbers, the Drift
// control still on with the same value, and the fit's setup restored. Both layouts at 1440x900.

import { expect, test, type Browser, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { fitValue, openDetails, sampleTabFirst } from "../utils/reflWs";


async function openWorkspace(page: Page, file: string): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

const chip = (page: Page) => page.getByTestId("ws-status-chip");

async function runFit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(chip(page)).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 120_000 });
}

/** "Nickel thickness" -> its fitted value and error as the results list shows them. */
async function fitted(page: Page, label: string): Promise<{ value: number; error: number }> {
  await openDetails(page);
  const row = page.getByTestId("ws-param-row").filter({ hasText: label }).first();
  const value = Number((await row.locator('[role="cell"]').nth(0).innerText()).replace(/e.*$/, ""));
  const error = Number((await row.getByTestId("ws-param-err").innerText()).replace(/[^0-9.]/g, ""));
  return { value, error };
}

async function setNumber(page: Page, label: string, v: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

/** Every column and button of the model pane sits inside it, and nothing in the pane is wider than the pane. */
async function paneFits(page: Page): Promise<void> {
  const bad = await page.evaluate(() => {
    const pane = document.querySelector(".qzk-ws-model");
    if (!pane) return ["no model pane"];
    const box = pane.getBoundingClientRect();
    const out: string[] = [];
    for (const el of Array.from(pane.querySelectorAll<HTMLElement>("button, input, select, .qzk-ws-bracket, .qzk-ws-sform"))) {
      const r = el.getBoundingClientRect();
      if (r.width === 0 || r.height === 0) continue;
      if (el.closest(".qzk-ws-tablewrap") && !el.closest(".qzk-ws-bracket")) continue; // the table scrolls sideways by design
      if (r.right > box.right + 1 || r.left < box.left - 1) out.push(`${el.tagName} ${el.getAttribute("aria-label") ?? el.textContent?.slice(0, 20)} leaves the pane`);
    }
    return out;
  });
  expect(bad).toEqual([]);
}

/** Save the project through the File menu and open it in a fresh browser, the workspace open there. */
async function reopen(page: Page, browser: Browser, classic: boolean): Promise<Page> {
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByText("Save workspace as…", { exact: true }).click()]);
  const path = await saved.path();
  expect(path, "the .dwk download completed").toBeTruthy();
  const context = await browser.newContext();
  const fresh = await context.newPage();
  if (classic) await classicLayout(fresh);
  await sampleTabFirst(fresh);
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open workspace (.dwk)…", exact: true }).click(), path!);
  await waitForDatasetCount(fresh, 1);
  await runPaletteCommand(fresh, "Reflectometry workspace…");
  await expect(fresh.getByTestId("ws-r-plot")).toBeVisible();
  return fresh;
}

for (const layout of ["windows", "classic"] as const) {
  test.describe(`Drift of a repeated group (${layout} layout, 1440x900)`, () => {
    test.setTimeout(300_000);
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      if (layout === "classic") await classicLayout(page);
      await sampleTabFirst(page);
      await gotoApp(page);
    });

    test("turn drift on, fit it, save, reopen in a fresh browser with the same numbers", async ({ page, browser }) => {
      await openWorkspace(page, "xrr-superlattice.refl");
      await page.getByRole("button", { name: "Remove Nickel" }).click();
      await page.getByRole("button", { name: /^\+ Add layer/ }).click();
      await page.getByRole("menuitem", { name: "Superlattice" }).click();
      await page.getByRole("button", { name: "Insert", exact: true }).click();
      await fitValue(page, "Nickel thickness");
      await fitValue(page, "Titanium thickness");
      // The fixture's own roughness: with a wrong one held fixed, the drift takes up the difference and is not zero.
      await setNumber(page, "Titanium roughness", "2");
      await page.getByRole("button", { name: "Repeated 20 times, edit the count" }).click();

      // off by default: nothing about drift is on the screen except the control that turns it on
      await expect(page.getByRole("checkbox", { name: "Drift", exact: true })).not.toBeChecked();
      await expect(page.getByLabel("Thickness drift (%)")).toHaveCount(0);
      await page.getByRole("checkbox", { name: "Drift", exact: true }).check();
      await expect(page.getByLabel("Thickness drift (%)")).toBeVisible();
      await expect(page.getByLabel("Roughness drift (Å)")).toBeVisible();
      await page.getByRole("checkbox", { name: "Fit Thickness drift" }).check();
      await paneFits(page);
      // Restore setup brings back the values the fit STARTED from; the fit itself overwrites them.
      const driftBox = await page.getByLabel("Thickness drift (%)").inputValue();
      await runFit(page);
      expect(await page.getByLabel("Thickness drift (%)").inputValue(), "the fit wrote its value into the box").not.toBe(driftBox);

      await openDetails(page);
      const names = await page.getByTestId("ws-param-row").allInnerTexts();
      expect(names.some((t) => t.includes("Repeat 1 thickness drift")), "the result names the drift in words").toBe(true);
      const before = await fitted(page, "Repeat 1 thickness drift");
      // a number (percent) with its error, inside the bounds the request carried (50 %)
      expect(before.error).toBeGreaterThan(0);
      // The fixture's periods are identical, so an honest fit finds a drift of zero within its error.
      expect(Math.abs(before.value)).toBeLessThanOrEqual(3 * before.error);
      await expect(chip(page)).toHaveAttribute("data-state", "good");
      const row = page.getByTestId("ws-param-row").filter({ hasText: "Repeat 1 thickness drift" }).first();
      await expect(row).toContainText("%");
      const kept = [await fitted(page, "Nickel thickness"), await fitted(page, "Titanium thickness")];

      const records = (p: Page) => p.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { datasets: { reflFits?: { request: { parameters: { name: string }[] } }[] }[] } } } }).__qz.useApp.getState().datasets[0]?.reflFits?.map((r) => r.request.parameters.filter((x) => x.name.endsWith("_drift")).map((x) => x.name)) ?? []);
      expect(await records(page)).toEqual([["repeat1.thickness_drift", "repeat1.roughness_drift"]]);

      const fresh = await reopen(page, browser, layout === "classic");
      expect(await records(fresh)).toEqual([["repeat1.thickness_drift", "repeat1.roughness_drift"]]);
      expect(await fitted(fresh, "Repeat 1 thickness drift")).toEqual(before);
      expect([await fitted(fresh, "Nickel thickness"), await fitted(fresh, "Titanium thickness")]).toEqual(kept);
      await fresh.getByRole("button", { name: "Restore setup" }).click();
      await fresh.getByRole("button", { name: "Repeated 20 times, edit the count" }).click();
      await expect(fresh.getByRole("checkbox", { name: "Drift", exact: true })).toBeChecked();
      expect(await fresh.getByLabel("Thickness drift (%)").inputValue()).toBe(driftBox);
      await paneFits(fresh);

      // turning it off hides the cells and keeps what was typed for turning it on again
      await fresh.getByRole("checkbox", { name: "Drift", exact: true }).uncheck();
      await expect(fresh.getByLabel("Thickness drift (%)")).toHaveCount(0);
      await fresh.getByRole("checkbox", { name: "Drift", exact: true }).check();
      expect(await fresh.getByLabel("Thickness drift (%)").inputValue()).toBe(driftBox);
      await fresh.context().close();
    });
  });
}
