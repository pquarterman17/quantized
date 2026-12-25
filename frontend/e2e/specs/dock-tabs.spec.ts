// Tool windows in the default window layout (GUI redesign 2.5 / 4.4): tools
// share the right dock as tabs, the footer's primary runs on Enter, a long run
// can be cancelled, and the dock comes back after a reload.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, restoreLastSession, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

// Its own browser storage is enough; the server's prefs file is shared by every spec.
test.beforeEach(async ({ page }) => {
  await page.route("**/api/prefs", (route) => route.abort());
});

const tab = (page: Page, name: string) => page.getByRole("tab", { name, exact: true });

async function load(page: Page, file: string): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
  await waitForDatasetCount(page, 1);
}

test("two tools dock as tabs, switch by mouse and keyboard, and Enter runs the primary @core", async ({ page }) => {
  await load(page, "two-peaks.csv");
  await runPaletteCommand(page, "Curve fit…");
  await expect(tab(page, "Curve fit")).toHaveAttribute("aria-selected", "true");
  await runPaletteCommand(page, "Find peaks…");
  await expect(tab(page, "Peaks")).toHaveAttribute("aria-selected", "true");
  const fitWindow = page.getByRole("region", { name: "Curve fit", exact: true });
  await expect(fitWindow).toBeHidden();

  await tab(page, "Curve fit").click();
  await expect(fitWindow).toBeVisible();
  await page.keyboard.press("ArrowRight");
  await expect(tab(page, "Peaks")).toHaveAttribute("aria-selected", "true");
  await page.keyboard.press("Control+Tab");
  await expect(tab(page, "Style")).toHaveAttribute("aria-selected", "true");

  // Running an open tool's command brings its tab forward; Enter in a field fits.
  await runPaletteCommand(page, "Curve fit…");
  await expect(tab(page, "Curve fit")).toHaveAttribute("aria-selected", "true");
  // The model picker keeps Enter for opening its list, so press it in a settings field.
  await fitWindow.getByRole("combobox", { name: "Weighting", exact: true }).press("Enter");
  await expect(fitWindow.getByRole("button", { name: "Refit" })).toBeVisible({ timeout: 15_000 });

  // Escape closes the tool; its neighbour comes forward.
  await fitWindow.getByRole("button", { name: "Refit" }).focus();
  await page.keyboard.press("Escape");
  await expect(tab(page, "Curve fit")).toHaveCount(0);
  await expect(tab(page, "Peaks")).toHaveAttribute("aria-selected", "true");
});

test("a long model fit can be cancelled from the footer", async ({ page }) => {
  await load(page, "two-peaks.csv");
  let release = () => {};
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route("**/api/peaks/model-fit", async (route) => {
    await held;
    await route.abort().catch(() => undefined);
  });
  await runPaletteCommand(page, "Peak analyzer");
  const panel = page.getByRole("region", { name: "Peak analyzer", exact: true });
  await panel.locator(".qzk-wizard-step", { hasText: "Find peaks" }).click();
  await panel.getByRole("button", { name: "Find peaks", exact: true }).click();
  await expect(panel.getByRole("checkbox")).toHaveCount(2, { timeout: 15_000 });
  // Step 4 fits on entry.
  await panel.locator(".qzk-wizard-step", { hasText: "Fit & review" }).click();
  await expect(panel.getByRole("button", { name: /Fitting…/ })).toBeDisabled();
  await panel.getByRole("button", { name: "Cancel" }).click();
  await expect(panel.getByRole("button", { name: "Fit", exact: true })).toBeEnabled();
  release();
});

test("a reload restores the docked tools, their order and the front tab", async ({ page }) => {
  await load(page, "two-peaks.csv");
  // Each tool loads on its own time, then takes the front: wait for it before the next step.
  await runPaletteCommand(page, "Curve fit…");
  await expect(tab(page, "Curve fit")).toHaveAttribute("aria-selected", "true");
  await runPaletteCommand(page, "Find peaks…");
  await expect(tab(page, "Peaks")).toHaveAttribute("aria-selected", "true");
  await tab(page, "Curve fit").click();
  const names = () => page.locator(".qzk-wl-tab-name").allTextContents();
  await expect.poll(names).toEqual(["Style", "Curve fit", "Peaks"]);
  // The autosave has the layout once it names both tools and the front tab.
  await expect.poll(() => page.evaluate(() => new Promise<boolean>((resolve) => {
    const open = indexedDB.open("qz.autosave");
    open.onsuccess = () => {
      const db = open.result;
      const all = db.transaction(db.objectStoreNames[0]!).objectStore(db.objectStoreNames[0]!).getAll();
      all.onsuccess = () => {
        const text = JSON.stringify(all.result).replaceAll("\\", "");
        db.close();
        resolve(text.includes('"tabs":{"right":"tool:curvefit"}') && text.includes('"tool:peaks"'));
      };
    };
  })), { timeout: 15_000 }).toBe(true);

  await page.reload();
  await restoreLastSession(page);
  await expect.poll(names).toEqual(["Style", "Curve fit", "Peaks"]);
  await expect(tab(page, "Curve fit")).toHaveAttribute("aria-selected", "true");
});

test("Escape from a docked tool's field steps out to the title bar, then closes", async ({ page }) => {
  await load(page, "two-peaks.csv");
  await runPaletteCommand(page, "Find peaks…");
  const peaks = page.getByRole("region", { name: "Peaks", exact: true });
  await peaks.locator("summary", { hasText: "Advanced" }).click();
  const field = peaks.getByRole("spinbutton", { name: "SNR threshold" });
  await field.click();
  await page.keyboard.press("Escape");
  await expect(field).not.toBeFocused();
  await expect(tab(page, "Peaks")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(tab(page, "Peaks")).toHaveCount(0);
});

test("the only graph's close button is off without a box around it", async ({ page }) => {
  await load(page, "two-peaks.csv");
  const off = page.locator('.qzk-wl-close[aria-disabled="true"]');
  await expect(off).toHaveCount(1);
  await expect(off).toHaveCSS("border-top-width", "0px");
});

test("a tool's footer reaches both edges of its window", async ({ page }) => {
  await load(page, "two-peaks.csv");
  for (const [command, name] of [["Signal processing…", "Signal processing"], ["Baseline / background…", "Baseline"]] as const) {
    await runPaletteCommand(page, command);
    const tool = page.locator("[data-wl-window], [data-tool-window]").filter({ has: page.locator("[data-tool-footer]") }).filter({ hasText: name }).first();
    const footer = tool.locator("[data-tool-footer]");
    await expect(footer).toBeVisible();
    // 1 px is the window's own border.
    await expect.poll(async () => {
      const [outer, inner] = [await tool.boundingBox(), await footer.boundingBox()];
      return outer && inner ? [Math.round(inner.x - outer.x), Math.round(outer.x + outer.width - inner.x - inner.width)] : null;
    }).toEqual([1, 1]);
  }
});
