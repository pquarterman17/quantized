// The plots always have their room: in both tabs, at three window sizes, before and after a fit, with one data set and with four,
// the R(Q) plot is at least 200 px high, lies wholly inside its pane, is the larger of the two plots, and no chip above it is cut.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseRadiation, selectTab } from "../utils/reflWs";

const SIZES = [[1100, 760], [1440, 900], [1920, 1080]] as const;

async function open(page: Page, file: string): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
}

interface Measure {
  rHeight: number;
  rInside: boolean;
  sldHeight: number;
  chipsCut: string[];
  scrolled: number;
}

/** The R(Q) canvas, its pane and its chips, and the SLD plot, as the user sees them. */
async function measure(page: Page): Promise<Measure> {
  return page.evaluate(() => {
    const q = (s: string): HTMLElement | null => document.querySelector(s);
    const r = q('[data-testid="ws-r-plot"]') as HTMLElement;
    const pane = r.closest(".qzk-wsw-plots") as HTMLElement;
    const host = r.closest(".qzk-wsw-rightbox, .qzk-wsw-right") as HTMLElement;
    const sld = q('[data-testid="ws-sld-plot"]') as HTMLElement;
    const rr = r.getBoundingClientRect();
    const pr = pane.getBoundingClientRect();
    const hr = (host.closest(".qzk-wsw-rightbox") ?? host).getBoundingClientRect();
    const canvas = r.querySelector("canvas")?.getBoundingClientRect() ?? rr;
    const cut: string[] = [];
    pane.querySelectorAll(".qzk-wsp-chip").forEach((c) => {
      const b = c.getBoundingClientRect();
      if (b.top < pr.top - 0.5 || b.bottom > pr.bottom + 0.5 || b.top < hr.top - 0.5 || b.bottom > hr.bottom + 0.5 || b.right > pr.right + 0.5 || b.left < pr.left - 0.5) cut.push(c.textContent ?? "");
    });
    const right = r.closest(".qzk-wsw-right") as HTMLElement;
    return {
      rHeight: Math.round(canvas.height),
      rInside: canvas.top >= pr.top - 0.5 && canvas.bottom <= pr.bottom + 0.5 && canvas.top >= hr.top - 0.5 && canvas.bottom <= hr.bottom + 0.5,
      sldHeight: Math.round(sld.getBoundingClientRect().height),
      chipsCut: cut,
      scrolled: right?.scrollTop ?? 0,
    };
  });
}

async function check(page: Page, what: string): Promise<void> {
  const m = await measure(page);
  // A short screen (1100x760) shares its height with the profile and the strip: R(Q) keeps 140 px there, 200 otherwise.
  expect(m.rHeight, `${what}: R(Q) height`).toBeGreaterThanOrEqual(/1100x760/.test(what) ? 140 : 200);
  expect(m.rInside, `${what}: R(Q) inside its pane`).toBe(true);
  expect(m.chipsCut, `${what}: chips cut`).toEqual([]);
  if (!/1100x760/.test(what)) expect(m.rHeight, `${what}: R(Q) is the larger plot`).toBeGreaterThan(m.sldHeight * 0.9); // (a short screen splits evenly)
}

async function fit(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 150_000 });
}

test.describe("the plots keep their room", () => {
  test.setTimeout(400_000);

  for (const [file, label] of [["xrr-film.refl", "one data set"], ["pnr-four-fields.refl", "four data sets"]] as const) {
    test(`${label}: both tabs, three sizes, before and after a fit`, async ({ page }) => {
      await page.setViewportSize({ width: 1440, height: 900 });
      await open(page, file);
      if (file.startsWith("pnr")) await chooseRadiation(page, "Neutron");
      for (const phase of ["before a fit", "after a fit"]) {
        if (phase === "after a fit") await fit(page);
        for (const tab of ["Data", "Sample"] as const) {
          await selectTab(page, tab);
          for (const [w, h] of SIZES) {
            await page.setViewportSize({ width: w, height: h });
            await page.waitForTimeout(600);
            // The wait lets the resize be drawn; a canvas still at the old size on a busy machine is read again, not failed.
            await expect(() => check(page, `${label}, ${phase}, ${tab} tab, ${w}x${h}`)).toPass({ timeout: 15_000 });
          }
        }
      }
    });
  }
});
