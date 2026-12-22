// Superlattices in the reflectometry workspace: insert a 2-layer x 20 stack through the Add menu (a handful of
// actions), fit a synthetic superlattice whose truth is in the fixture's header (Ni 33 A, Ti 14 A, 20 repeats; made by
// tools/make_superlattice_fixture.py), see the count change mark the fit out of date, save the project, open it in a
// FRESH browser and find the same fit and the same count; and group and ungroup rows that are already there.
// Both layouts at 1440x900.

import { expect, test, type Browser, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { sampleTabFirst } from "../utils/reflWs";

const TRUTH = { Nickel: 33, Titanium: 14, count: 20 };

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
  test.describe(`Superlattices (${layout} layout, 1440x900)`, () => {
    test.setTimeout(300_000);
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      if (layout === "classic") await classicLayout(page);
      await sampleTabFirst(page);
      await gotoApp(page);
    });

    test("insert 2 x 20 through the menu, fit it, change the count, save, reopen in a fresh browser", async ({ page, browser }) => {
      await openWorkspace(page, "xrr-superlattice.refl");
      let actions = 0;
      const act = async (go: () => Promise<unknown>): Promise<void> => {
        actions++;
        await go();
      };
      // The starter film goes; the superlattice takes its place before the substrate.
      await act(() => page.getByRole("button", { name: "Remove Nickel" }).click());
      await act(() => page.getByRole("button", { name: /^\+ Add layer/ }).click());
      await act(() => page.getByRole("menuitem", { name: "Superlattice" }).click());
      await paneFits(page);
      await expect(page.getByRole("group", { name: "Insert a superlattice" })).toContainText("Period 45 Å, total 900 Å");
      await act(() => page.getByRole("button", { name: "Insert", exact: true }).click());
      await expect(page.getByRole("button", { name: "Repeated 20 times, edit the count" })).toBeVisible();
      await act(() => page.getByRole("button", { name: "Nickel thickness fixed" }).click());
      await act(() => page.getByRole("button", { name: "Titanium thickness fixed" }).click());
      await paneFits(page);
      await act(() => runFit(page));
      expect(actions, "from an empty workspace to a fit").toBeLessThan(10);

      for (const [name, truth] of [["Nickel", TRUTH.Nickel], ["Titanium", TRUTH.Titanium]] as const) {
        const f = await fitted(page, `${name} thickness`);
        expect(Math.abs(f.value - truth), `${name}: ${f.value} +- ${f.error} against ${truth}`).toBeLessThanOrEqual(Math.max(3 * f.error, 0.3));
      }
      await expect(page.getByTestId("ws-repeats")).toHaveText("×20");
      const before = [await fitted(page, "Nickel thickness"), await fitted(page, "Titanium thickness")];

      // the count is the fit's: changing it marks the fit out of date, putting it back clears that
      await page.getByRole("button", { name: "Repeated 20 times, edit the count" }).click();
      await expect(page.getByRole("textbox", { name: "Repeat count" })).toBeFocused();
      await setNumber(page, "Repeat count", "21");
      await expect(chip(page)).toHaveAttribute("data-state", "stale");
      await setNumber(page, "Repeat count", "20");
      await expect(chip(page)).not.toHaveAttribute("data-state", "stale");

      // saved, opened in a fresh browser: the same fit, the same count
      const records = (p: Page) => p.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { datasets: { reflFits?: { version: number; request: { repeats?: { count: number }[] } }[] }[] } } } }).__qz.useApp.getState().datasets[0]?.reflFits?.map((r) => ({ version: r.version, counts: r.request.repeats?.map((x) => x.count) })) ?? []);
      expect(await records(page)).toEqual([{ version: 3, counts: [20] }]);
      const fresh = await reopen(page, browser, layout === "classic");
      expect(await records(fresh)).toEqual([{ version: 3, counts: [20] }]);
      await expect(fresh.getByTestId("ws-repeats")).toHaveText("×20");
      const after = [await fitted(fresh, "Nickel thickness"), await fitted(fresh, "Titanium thickness")];
      expect(after).toEqual(before);
      await fresh.getByRole("button", { name: "Restore setup" }).click();
      await expect(fresh.getByRole("button", { name: "Repeated 20 times, edit the count" })).toBeVisible();
      await paneFits(fresh);
      await fresh.context().close();
    });

    test("group rows that are already there, then ungroup them", async ({ page }) => {
      await openWorkspace(page, "xrr-film.refl");
      await page.getByRole("button", { name: /^\+ Add layer/ }).click();
      await page.getByRole("menuitem", { name: "Layer" }).click();
      const rows = page.locator(".qzk-ws-table tbody tr[data-layer-id]");
      await expect(rows).toHaveCount(4);
      await rows.nth(1).locator("th").click({ position: { x: 3, y: 3 } });
      await rows.nth(2).locator("th").click({ modifiers: ["Shift"], position: { x: 3, y: 3 } });
      await expect(rows.nth(1)).toHaveAttribute("aria-selected", "true");
      await expect(rows.nth(2)).toHaveAttribute("aria-selected", "true");
      await page.getByRole("button", { name: "Repeat…" }).click();
      await setNumber(page, "Number of repeats", "12");
      await page.getByRole("button", { name: "Repeat", exact: true }).click();
      await expect(page.getByRole("button", { name: "Repeated 12 times, edit the count" })).toHaveText("×12");
      await paneFits(page);
      await page.setViewportSize({ width: 1360, height: 900 });
      await page.waitForTimeout(300);
      await paneFits(page);
      await page.getByRole("button", { name: "Ungroup" }).click();
      await expect(page.getByTestId("ws-bracket")).toHaveCount(0);
      await expect(rows).toHaveCount(4);
    });
  });
}
