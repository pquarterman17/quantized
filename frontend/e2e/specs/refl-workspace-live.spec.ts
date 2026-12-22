// The live model in the reflectometry workspace, in a real browser against the real backend, in BOTH layouts.
// Drop the four-cross-section fixture, choose neutron, and the model curves and SLD profiles are drawn at once, with no
// fit run; change the thickness and the curve moves; the status stays "Not run", the reduced chi-squared shown is named
// as the starting model's, and no fit job is started and no record is written.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { sampleTabFirst, chooseRadiation } from "../utils/reflWs";

interface Answer {
  curves: { model: (number | null)[]; spin: string | null }[];
  sld_profiles: unknown[];
  magnetic_profiles?: unknown[];
  reduced_chi2: number | null;
}

for (const layout of ["windows", "classic"] as const) {
  test.describe(`live model (${layout} layout)`, () => {
    test.setTimeout(120_000);
    test.beforeEach(async ({ page }) => {
      await page.setViewportSize({ width: Number(process.env.QZ_W ?? 1440), height: Number(process.env.QZ_H ?? 900) });
      if (layout === "classic") await classicLayout(page);
      await sampleTabFirst(page);
      await gotoApp(page);
    });

    test("four cross sections show their model before any fit, and it moves with the thickness", async ({ page }: { page: Page }) => {
      const answers: Answer[] = [];
      let fits = 0;
      page.on("response", (r) => {
        if (r.url().includes("/api/reflectivity/evaluate") && r.ok()) void r.json().then((j: Answer) => answers.push(j));
      });
      page.on("request", (r) => {
        if (r.url().includes("/api/reflectivity/fit")) fits += 1;
      });
      const latest = (): Answer | undefined => answers[answers.length - 1];

      await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-two-domain.refl"), "text/plain");
      await waitForDatasetCount(page, 1);
      await runPaletteCommand(page, "Reflectometry workspace…");
      await expect(page.getByTestId("ws-r-plot")).toBeVisible();
      await chooseRadiation(page, "Neutron");
      const mag = page.getByLabel("Nickel mSLD", { exact: true }).first();
      await mag.fill("1");
      await mag.press("Enter");

      // Four cross sections, each with a model curve through its data, and the profiles of the sample, with no fit run.
      await expect.poll(() => latest()?.curves.length, { timeout: 30_000 }).toBe(4);
      const first = latest()!;
      for (const c of first.curves) expect(c.model.every((v) => v !== null && Number.isFinite(v) && v >= 0), `model of ${c.spin}`).toBe(true);
      expect(first.curves[0].model.some((v) => (v ?? 0) > 0), "the first cross section has a curve").toBe(true);
      expect(first.sld_profiles.length + (first.magnetic_profiles?.length ?? 0)).toBeGreaterThan(0);
      await expect(page.getByTestId("ws-plot-chip")).not.toHaveCount(0);
      const start = page.getByTestId("ws-start-chi");
      await expect(start).toHaveText(/^Starting model: reduced chi-squared [0-9.e+-]+$/);
      await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "idle");
      await expect(page.getByTestId("ws-status-chip")).toContainText("Not run");
      await page.waitForTimeout(500);
      const dir = process.env.QZ_SHOTS ?? "";
      if (dir) await page.screenshot({ path: `${dir}/${layout}-live-before.png` });
      const plotBefore = await page.getByTestId("ws-r-plot").screenshot();
      const chiBefore = await start.textContent();

      // Change the thickness: the answer changes, the curve is redrawn, the starting line follows.
      const thickness = page.getByLabel("Nickel thickness", { exact: true }).first();
      const now = Number(await thickness.inputValue());
      const seen = answers.length;
      await thickness.fill(String(now + 40));
      await thickness.press("Enter");
      await expect.poll(() => answers.length, { timeout: 30_000 }).toBeGreaterThan(seen);
      await expect.poll(() => JSON.stringify(latest()!.curves[0].model) !== JSON.stringify(first.curves[0].model), { timeout: 30_000 }).toBe(true);
      await expect(start).not.toHaveText(chiBefore ?? "");
      await page.waitForTimeout(500);
      expect((await page.getByTestId("ws-r-plot").screenshot()).equals(plotBefore), "the plotted curve moved").toBe(false);
      if (dir) await page.screenshot({ path: `${dir}/${layout}-live-after.png` });

      // Nothing was fitted or saved.
      expect(fits, "no fit was started").toBe(0);
      await expect(page.locator("[data-ds-id]")).toHaveCount(1);
      await expect(page.getByTestId("ws-status-chip")).toContainText("Not run");
    });
  });
}
