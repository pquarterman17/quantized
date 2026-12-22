// A scale, an angle offset and a sample broadening for each data set, through the screen and a real fit. Synthetic data with the
// truth known (the fixtures' headers say it): two data sets of one film measured with scales 1.00 and 0.85, and two data sets
// whose angles are off by +0.03 and -0.02 degrees. Separate values recover each within its error; forcing one scale on both is a
// clearly worse fit; the engine's own count of free parameters is what the menus say in every state.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseIn, chooseRadiation, runCaptured, selectTab } from "../utils/reflWs";

async function open(page: Page, file: string): Promise<void> {
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await chooseRadiation(page, "Neutron");
  await expect(page.getByTestId("ws-data-set")).toHaveCount(0).catch(() => undefined);
}

test.describe("a scale for each data set", () => {
  test.setTimeout(300_000);

  test("1.00 and 0.85: separate recovers both, one shared scale is clearly worse, n_free in every state", async ({ page }) => {
    await open(page, "synthetic-two-scales.refl");
    await selectTab(page, "Sample");
    await chooseIn(page, "Nickel thickness", "Fit, one value for all data");
    await selectTab(page, "Data");
    await expect(page.getByTestId("ws-data-set")).toHaveCount(2);

    // Fixed: the baseline (thickness and the background).
    const fixed = await runCaptured(page);
    expect(fixed.request.filter((p) => p.vary && /scale$/.test(p.name))).toEqual([]);

    // Separate: two free scales, both found within their errors, a good fit.
    await chooseIn(page, "R1 scale", "Fit, separate for each data set");
    const separate = await runCaptured(page);
    expect(separate.request.filter((p) => p.vary && !p.tie && /scale$/.test(p.name)).map((p) => p.name).sort()).toEqual(["S2.scale", "scale"]);
    expect(separate.nFree).toBe(fixed.nFree + 2);
    const a = separate.values.get("scale")!;
    const b = separate.values.get("S2.scale")!;
    expect(a.stderr && b.stderr, "both scales have an error").toBeTruthy();
    expect(Math.abs(a.value - 1.0), `scale ${a.value} ± ${a.stderr}`).toBeLessThan(3 * (a.stderr as number));
    expect(Math.abs(b.value - 0.85), `second scale ${b.value} ± ${b.stderr}`).toBeLessThan(3 * (b.stderr as number));
    expect(separate.reduced).toBeLessThan(1.6);

    // One value for all: one free scale, and the fit is clearly worse.
    await chooseIn(page, "R1 scale", "Fit, one value for all data");
    const one = await runCaptured(page);
    expect(one.request.filter((p) => p.vary && !p.tie && /scale$/.test(p.name)).map((p) => p.name)).toEqual(["scale"]);
    expect(one.nFree).toBe(fixed.nFree + 1);
    expect(one.reduced, `shared ${one.reduced} against separate ${separate.reduced}`).toBeGreaterThan(2 * separate.reduced);
  });
});

test.describe("an angle offset and a sample broadening for each data set", () => {
  test.setTimeout(300_000);

  test("two angles off by +0.03 and -0.02 degrees, one broadening, in a real fit", async ({ page }) => {
    await open(page, "synthetic-instrument.refl");
    await selectTab(page, "Sample");
    await chooseIn(page, "Nickel thickness", "Fit, one value for all data");
    await selectTab(page, "Data");
    // each data set's own angle offset; one broadening for both, with the beam's divergence (the broadening needs it)
    for (const k of [0, 1]) await page.getByTestId("ws-data-set").nth(k).getByRole("button", { name: /^More/ }).click();
    await chooseIn(page, "R1 angle offset", "Fit, separate for each data set");
    await chooseIn(page, "R1 sample broadening", "Fit, one value for all data");
    // the beam: its wavelength (the file does not say it) and its divergence
    await page.getByLabel("wavelength override").fill("4.75");
    await page.getByLabel("wavelength override").press("Enter");
    for (const name of ["R1", "R2"]) {
      await page.getByLabel(`${name} beam divergence`).fill("0.02");
      await page.getByLabel(`${name} beam divergence`).press("Enter");
    }
    const out = await runCaptured(page);
    expect(out.request.filter((p) => p.vary && !p.tie && /(theta_offset|sample_broadening)$/.test(p.name)).map((p) => p.name).sort()).toEqual(["S2.theta_offset", "sample_broadening", "theta_offset"]);
    for (const [name, want] of [["theta_offset", 0.03], ["S2.theta_offset", -0.02], ["sample_broadening", 0.05]] as const) {
      const v = out.values.get(name)!;
      expect(v.stderr, `${name} has an error`).toBeTruthy();
      expect(Math.abs(v.value - want), `${name}: ${v.value} ± ${v.stderr} against ${want}`).toBeLessThan(3.5 * (v.stderr as number) + 1e-4);
    }
  });
});
