// Reflectivity fit result honesty, in a real browser against the real backend:
//   * a fit that stopped normally but does not describe the data is RED with the
//     plain words, never the green "converged" it used to show;
//   * "Try several starting points" is off by default and, when on, the request
//     carries it;
//   * a multi-start result lists the other solutions the data allow.
// The first journey runs a REAL fit. The multi-start journey runs a real job too,
// but its RESULT is augmented in the browser with a second solution (a genuinely
// degenerate data set is slow and not reproducible in a spec), so it asserts the
// rendering of alternatives, not the optimiser; calc/refl_multistart is covered
// by tests/test_refl_multistart.py.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

async function openFitMode(page: Page) {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("xrr-film.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectivity model…");
  const win = page.locator(".qzk-win").filter({ has: page.getByText("Reflectivity", { exact: true }) });
  await expect(win).toBeVisible();
  await win.getByRole("radio", { name: "Fit", exact: true }).click();
  // The default film is not the data's film (300 A, SLD 3e-6): fit its thickness alone, so the
  // optimiser stops normally in a model that cannot describe the data.
  await win.getByRole("checkbox", { name: "vary L1.thickness" }).check();
  return win;
}

test.describe("Reflectivity fit status and multi-start", () => {
  test("a fit that does not describe the data is red, in plain words, and not green", async ({ page }, testInfo) => {
    const win = await openFitMode(page);
    // Off by default.
    await expect(win.getByRole("checkbox", { name: "Try several starting points" })).not.toBeChecked();
    await win.getByRole("button", { name: "Run fit", exact: true }).click();

    const quality = win.getByTestId("refl-fit-quality");
    await expect(quality).toBeVisible({ timeout: 30_000 });
    await expect(quality).toHaveAttribute("data-status", "poor");
    await expect(quality).toContainText("does not describe the data");
    const colour = await quality.evaluate((el) => getComputedStyle(el).color);
    const green = await page.evaluate(() => {
      const probe = document.createElement("span");
      probe.style.color = "var(--ok)";
      document.body.appendChild(probe);
      const c = getComputedStyle(probe).color;
      probe.remove();
      return c;
    });
    expect(colour).not.toBe(green);
    await expect(win.getByTestId("refl-fit-advice")).toContainText("Try several starting points");
    await win.getByTestId("refl-fit-quality").scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("reflectivity-poor-fit-red.png") });
  });

  test("several starting points: the request carries it, and alternatives are listed", async ({ page }, testInfo) => {
    const win = await openFitMode(page);
    const box = win.getByRole("checkbox", { name: "Try several starting points" });
    await box.check();
    await expect(win.getByLabel("number of starting points")).toBeVisible();

    let sent: Record<string, unknown> | null = null;
    page.on("request", (r) => {
      if (r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job")) sent = r.postDataJSON() as Record<string, unknown>;
    });
    // Augment the finished job's result with a second solution the data cannot reject.
    await page.route(/\/api\/jobs\/[^/]+\/result$/, async (route) => {
      const resp = await route.fetch();
      const body = (await resp.json()) as { result: Record<string, unknown> };
      body.result.multistart = {
        starts: 8, completed: 8, seed: 0, best_hits: 3, equivalent_delta: 11.8, ambiguous: true,
        solutions: [
          { objective: 250, reduced: 1.01, delta_chi2: 0, hits: 3, equivalent: true, parameters: { "L1.thickness": 300 } },
          { objective: 256, reduced: 1.03, delta_chi2: 6, hits: 2, equivalent: true, parameters: { "L1.thickness": 150 } },
          { objective: 600, reduced: 2.4, delta_chi2: 350, hits: 3, equivalent: false, parameters: { "L1.thickness": 90 } },
        ],
      };
      await route.fulfill({ response: resp, json: body });
    });
    await win.getByRole("button", { name: "Run fit", exact: true }).click();

    const ms = win.getByTestId("refl-fit-multistart");
    await expect(ms).toBeVisible({ timeout: 60_000 });
    expect(sent).toMatchObject({ starts: 8, seed: 0 });
    await expect(ms).toContainText("2 different solutions about equally well");
    await expect(ms).toContainText("fits about as well");
    await expect(ms).toContainText("clearly worse");
    // multi-start ran: the "try several starting points" advice is gone
    await expect(win.getByTestId("refl-fit-advice")).toHaveCount(0);
    await ms.scrollIntoViewIfNeeded();
    await page.screenshot({ path: testInfo.outputPath("reflectivity-multistart-alternatives.png") });
  });
});
