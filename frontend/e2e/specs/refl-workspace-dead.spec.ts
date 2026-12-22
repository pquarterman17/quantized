// Magnetic dead layers through the screen and a real fit. Synthetic polarised data with the truth known (the fixture's header):
// a 300 A film with a dead layer of 14 A at its surface side and 22 A at its substrate side. The columns are off until asked
// for; a cell nobody touched sends no field; the two values, fitted, are recovered within their errors; and the engine's
// refusal of dead layers thicker than the layer is said with the layer's name.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, runCaptured, selectTab } from "../utils/reflWs";

async function type(page: Page, label: string, v: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

test.describe("magnetic dead layers", () => {
  test.setTimeout(300_000);

  test("off until asked, nothing sent untouched, fitted values recovered, the refusal in the layer's name", async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("synthetic-dead-layers.refl"), "text/plain");
    await waitForDatasetCount(page, 1);
    await runPaletteCommand(page, "Reflectometry workspace…");
    await expect(page.getByTestId("ws-r-plot")).toBeVisible();
    await chooseRadiation(page, "Neutron");
    await selectTab(page, "Sample");

    // The film as measured, apart from the dead layers; the dead layers are not a column yet.
    await type(page, "Nickel thickness", "300");
    await type(page, "Nickel mSLD", "1.8");
    await expect(page.getByLabel("Nickel dead layer above", { exact: true })).toHaveCount(0);
    const before = await runCaptured(page);
    expect(before.request.some((p) => /dead/.test(p.name)), "an untouched model sends no dead field").toBe(false);

    // Ask for the two columns: they hold nothing for the air or the substrate, and still send nothing.
    await page.getByRole("button", { name: "Columns", exact: true }).click();
    await page.getByRole("checkbox", { name: /Dead layer above/ }).check();
    await page.getByRole("checkbox", { name: /Dead layer below/ }).check();
    await expect(page.getByLabel("Nickel dead layer above", { exact: true })).toBeVisible();
    await expect(page.getByLabel("Air / Vacuum dead layer above", { exact: true })).toHaveCount(0);
    await expect(page.getByLabel("Silicon dead layer below", { exact: true })).toHaveCount(0);

    // Start near the truth, fit both: the request carries exactly these two, and the engine finds them.
    await type(page, "Nickel dead layer above", "12");
    await type(page, "Nickel dead layer below", "20");
    await chooseIn(page, "Nickel dead layer above", "Fit");
    await chooseIn(page, "Nickel dead layer below", "Fit");
    const out = await runCaptured(page);
    expect(out.request.filter((p) => /dead/.test(p.name) && p.vary).map((p) => p.name).sort()).toEqual(["L1.dead_above", "L1.dead_below"]);
    const above = out.values.get("L1.dead_above")!;
    const below = out.values.get("L1.dead_below")!;
    expect(above.stderr && below.stderr).toBeTruthy();
    expect(Math.abs(above.value - 14), `above ${above.value} ± ${above.stderr}`).toBeLessThan(3 * (above.stderr as number));
    expect(Math.abs(below.value - 22), `below ${below.value} ± ${below.stderr}`).toBeLessThan(3 * (below.stderr as number));
    expect(out.reduced).toBeLessThan(1.6);

    // The strip draws them at the ends of the film.
    await expect(page.getByTestId("ws-strip").locator(".qzk-wss-dead")).toHaveCount(2);

    // Thicker than the layer: the engine says no, and the sentence names the layer.
    await type(page, "Nickel dead layer above", "200");
    await type(page, "Nickel dead layer below", "150");
    await page.getByRole("button", { name: "Run fit", exact: true }).click();
    const alert = page.getByRole("alert").filter({ hasText: /dead/i }).first();
    await expect(alert).toBeVisible({ timeout: 60_000 });
    expect(await alert.textContent()).toMatch(/Nickel/);
    expect(await alert.textContent()).not.toMatch(/\bL1\./);

    // Giving one up sends nothing for it again.
    await type(page, "Nickel dead layer above", "12");
    await type(page, "Nickel dead layer below", "20");
    await page.getByRole("button", { name: /^Nickel dead layer above (fixed|fitted)/ }).click();
    await page.getByRole("group", { name: "How Nickel dead layer above is fitted" }).getByRole("button", { name: "Not used" }).click();
    const last = await runCaptured(page);
    expect(last.request.some((p) => p.name === "L1.dead_above")).toBe(false);
    expect(last.request.some((p) => p.name === "L1.dead_below")).toBe(true);
  });
});
