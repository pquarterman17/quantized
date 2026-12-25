// A four-channel (spin-flip) fit in the reflectometry workspace, in a real browser against the real
// backend, in BOTH layouts. The fixture (fixtures/pnr-four-spin.refl, made by
// tools/make_pnr_four_spin_fixture.py) is a 260 A nickel film whose magnetisation lies 55 degrees from the
// guide field, with 4 % noise from a fixed seed. Journey: drop the file, the four cross sections bind
// themselves, free thickness, magnetic SLD and angle, fit, find the angle within its error bar of the
// truth and the chip saying a good fit, save the project, reopen it in a fresh browser and read the same
// numbers. An ordinary polarised fit never shows the angle.

import { expect, test, type Browser, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { fitValue, openDetails, sampleTabFirst, chooseRadiation, expectSpins } from "../utils/reflWs";

const TRUTH = { thickness: 260, msld: 1.2, angle: 55 };

async function setNumber(page: Page, label: string, v: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

async function openWorkspace(page: Page, file: string): Promise<void> {
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

/** Every fitted parameter as the results pane shows it: wire name -> value and error. */
async function fitted(page: Page): Promise<Record<string, { value: number; error: number | null }>> {
  await openDetails(page);
  const rows = await page.getByTestId("ws-param-row").evaluateAll((els) =>
    els.map((el) => ({
      name: el.querySelector("[role=rowheader]")?.getAttribute("title") ?? "",
      cells: [...el.querySelectorAll("[role=cell]")].map((c) => c.textContent ?? ""),
    })),
  );
  const num = (s: string): number | null => (/^[-+0-9.e]+$/i.test(s.replace("± ", "").trim()) ? Number(s.replace("± ", "")) : null);
  return Object.fromEntries(rows.map((r) => [r.name, { value: Number(r.cells[0]), error: num(r.cells[1]) }]));
}

async function save(page: Page, browser: Browser, classic: boolean): Promise<Page> {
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
  test.describe(`spin-flip fit (${layout} layout)`, () => {
    test.setTimeout(240_000);
    test.beforeEach(async ({ page }) => {
      if (layout === "classic") await classicLayout(page);
      await sampleTabFirst(page);
      await gotoApp(page);
    });

    test("an ordinary polarised fit has no angle column", async ({ page }) => {
      await openWorkspace(page, "pnr-two-spin.refl");
      await expectSpins(page, ["+", "-"]);
      await expect(page.getByLabel("Layers", { exact: true }).getByRole("columnheader", { name: /mSLD/ })).toBeVisible();
      await expect(page.getByLabel("Layers", { exact: true }).getByRole("columnheader", { name: /angle/ })).toHaveCount(0);
      await expect(page.getByLabel("Nickel angle", { exact: true })).toHaveCount(0);
    });

    test("four channels: bind, fit the angle, save, reopen", async ({ page, browser }) => {
      await openWorkspace(page, "pnr-four-spin.refl");
      await chooseRadiation(page, "Neutron"); // the file does not say its probe
      await expectSpins(page, ["+", "+-", "-+", "-"]);
      await expect(page.locator('[data-testid="ws-plot-chip"][title*="++"]')).toBeVisible();
      await expect(page.locator('[data-testid="ws-plot-chip"][title*="+-"]')).toBeVisible();
      await expect(page.locator('[data-testid="ws-plot-chip"][title*="-+"]')).toBeVisible();
      await expect(page.locator('[data-testid="ws-plot-chip"][title*="--"]')).toBeVisible();

      // no magnetic layer yet: the model says so before any request is sent
      await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "blocked");
      await setNumber(page, "Nickel mSLD", "1");
      await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "idle");

      await expect(page.getByLabel("Layers", { exact: true }).getByRole("columnheader", { name: /angle/ })).toBeVisible();
      // The angle column joins the magnetic one without pushing any column or row button out of the pane.
      const wrap = page.locator(".qzk-ws-tablewrap", { has: page.getByRole("columnheader", { name: /angle/ }) }).first();
      expect(await wrap.evaluate((el) => el.scrollWidth - el.clientWidth)).toBeLessThanOrEqual(0);
      await setNumber(page, "Nickel angle", "40");
      await setNumber(page, "Nickel thickness", "240");
      await wrap.evaluate((el) => el.scrollIntoView({ block: "center" }));
      const clear = await wrap.locator("tr[aria-selected=true], tr:focus-within").first().evaluate((tr) => {
        const box = (sel: string) => [...tr.querySelectorAll(sel)].map((e) => e.getBoundingClientRect());
        const values = Math.max(...box(".qzk-ws-cell, .qzk-ws-dot, input").map((r) => r.right));
        return Math.min(...box(".qzk-ws-actions button").map((r) => r.left)) - values;
      });
      expect(clear, "the row buttons stay clear of the values").toBeGreaterThanOrEqual(0);
      await page.screenshot({ path: test.info().outputPath("table.png") });
      for (const f of ["thickness", "mSLD", "angle"]) await fitValue(page, `Nickel ${f}`);
      await page.getByRole("button", { name: "Run fit", exact: true }).click();
      await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "good", { timeout: 120_000 });

      const first = await fitted(page);
      const angle = first["L1.mangle"];
      expect(angle.error, "the angle has an error bar").not.toBeNull();
      expect(Math.abs(angle.value - TRUTH.angle)).toBeLessThanOrEqual(2 * (angle.error as number) + 0.5);
      expect(Math.abs(first["L1.thickness"].value - TRUTH.thickness)).toBeLessThanOrEqual(3 * (first["L1.thickness"].error as number) + 1);
      // One angle in every magnetic layer: a sentence, not a plot (the profile and the strip keep the room).
      await expect(page.getByTestId("ws-angle-note")).toContainText(/angle 5\d/);
      await expect(page.getByTestId("ws-angle-plot")).toHaveCount(0);
      await expect(page.getByTestId("ws-sld-plot")).toBeVisible();

      const fresh = await save(page, browser, layout === "classic");
      // The project keeps the fit, not the sample table: until the fit's values are back, the chip gives no verdict.
      await expect(fresh.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "other-values");
      expect(await fitted(fresh)).toEqual(first);
      // The reopened workspace draws the table's values; the saved fit is drawn when it is picked.
      await fresh.locator("#ws-history-pick").selectOption({ index: 1 });
      await expect(fresh.getByTestId("ws-angle-note")).toBeVisible();
      await fresh.getByRole("button", { name: "Restore setup" }).click();
      await expectSpins(fresh, ["+", "+-", "-+", "-"]);
      await expect(fresh.getByRole("checkbox", { name: "Fit Nickel angle" })).toBeChecked();
      await expect(fresh.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "start-values");
      await fresh.getByRole("button", { name: "Apply to model" }).click();
      await expect(fresh.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "good");
      await fresh.context().close();

      // DREAM: the angle's interval is in degrees and holds the fitted value, and the bands draw.
      await setNumber(page, "samples", "3000");
      await page.getByRole("button", { name: "Estimate uncertainty (DREAM)" }).click();
      const intervals = page.getByRole("table", { name: "posterior intervals" });
      await expect(intervals).toBeVisible({ timeout: 120_000 });
      const row = intervals.getByRole("row").filter({ hasText: "angle" });
      const [lo, hi] = ((await row.getByRole("cell").nth(2).textContent()) ?? "").match(/[\d.]+/g)!.map(Number);
      expect(lo).toBeLessThan(angle.value);
      expect(hi).toBeGreaterThan(angle.value);
      expect(hi - lo, "a 95% interval near four error bars wide").toBeLessThan(8 * (angle.error as number));
      await page.waitForTimeout(500);
      await page.screenshot({ path: test.info().outputPath("dream.png") });
    });
  });
}
