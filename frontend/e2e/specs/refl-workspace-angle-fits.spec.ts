// The reflectometry workspace with a second domain: a fit rebuilds each plot once, and the angle strip, opened under the SLD
// profile, is in view with the profile and the sample strip (nothing scrolled, nothing below the window's edge) on the same
// depth pixels, at 1440x900 and at 1366x768.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { evaluationDrawn } from "../utils/reflEvaluate";
import { chooseRadiation, fitValue, sampleTabFirst } from "../utils/reflWs";

async function setNumber(page: Page, label: string, v: string): Promise<void> {
  const box = page.getByLabel(label, { exact: true }).first();
  await box.fill(v);
  await box.press("Enter");
}

/** The parts of the SLD pane that are cut by the window or by the pane they scroll in. */
const cutParts = (page: Page): Promise<string[]> =>
  page.evaluate(() => {
    const out: string[] = [];
    for (const id of ["ws-r-plot", "ws-residual-plot", "ws-sld-plot", "ws-strip", "ws-angle-plot"]) {
      const el = document.querySelector(`[data-testid="${id}"]`);
      if (!el) { out.push(`${id} missing`); continue; }
      const b = el.getBoundingClientRect();
      for (let p = el.parentElement; p; p = p.parentElement) {
        if (getComputedStyle(p).overflowY === "visible") continue;
        const r = p.getBoundingClientRect();
        if (b.top < r.top - 1 || b.bottom > r.bottom + 1) out.push(`${id} ${Math.round(b.top)}..${Math.round(b.bottom)} cut by ${p.className} ${Math.round(r.top)}..${Math.round(r.bottom)}`);
      }
    }
    return out;
  });

test("a fit builds each plot once; the angle strip fits under the profile", async ({ page }) => {
  test.setTimeout(200_000);
  await page.setViewportSize({ width: 1440, height: 900 });
  await sampleTabFirst(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-two-domain.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await chooseRadiation(page, "Neutron");
  await setNumber(page, "Nickel mSLD", "1");
  await page.getByLabel("Second stack starts as").selectOption("domain");
  await page.getByRole("checkbox", { name: /Second domain/ }).check();
  await setNumber(page, "Angle from the field (degrees)", "40");
  await fitValue(page, "Nickel thickness");
  const lastEdit = evaluationDrawn(page, (ps) => ["L1.thickness", "L1.msld"].every((n) => ps.some((p) => p.name === n && p.vary)));
  await fitValue(page, "Nickel mSLD");
  await lastEdit(); // the live model of the last edit has answered and been drawn
  await page.waitForTimeout(1000); // the plots are built once more a moment later (no request, nothing on the page says so)

  await page.evaluate(() => {
    const built: string[] = [];
    (window as unknown as { __built: string[] }).__built = built;
    new MutationObserver((ms) => {
      for (const m of ms) for (const n of m.addedNodes) if ((n as HTMLElement).classList?.contains("uplot")) built.push((m.target as HTMLElement).getAttribute("aria-label") ?? "");
    }).observe(document.querySelector(".qzk-wsw")!, { childList: true, subtree: true });
  });
  const background = evaluationDrawn(page); // nothing else asks until the fit has written its values
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", "good", { timeout: 150_000 });
  await background(); // past the background evaluation of the fitted model
  await page.waitForTimeout(1500); // bounds "no second build": nothing on the page says one is not coming
  const built = await page.evaluate(() => (window as unknown as { __built: string[] }).__built);
  expect([...built].sort()).toEqual(["SLD profile", "data and model", "residuals"]);

  await page.getByRole("button", { name: "Magnetisation angle along the depth" }).click();
  for (const [width, height] of [[1440, 900], [1366, 768]] as const) {
    await page.setViewportSize({ width, height });
    await expect.poll(() => cutParts(page), { message: `${width}x${height}` }).toEqual([]);
    // The two plots share the depth axis: the same plot area, left edge and width.
    await expect.poll(() => page.evaluate(() => {
      const box = (label: string): number[] => (document.querySelector<HTMLElement>(`[aria-label="${label}"]`)?.dataset.qzBox ?? "").split(",").map(Number);
      const [a, b] = [box("SLD profile"), box("magnetisation angle")];
      return Math.max(Math.abs(a[0] - b[0]), Math.abs(a[2] - b[2]));
    })).toBeLessThanOrEqual(1);
    if (process.env.QZ_SHOTS) await page.screenshot({ path: `${process.env.QZ_SHOTS}/angle-${width}.png` });
  }
});
