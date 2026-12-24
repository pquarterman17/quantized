// Text that was cut without a way to read it, at 1366x768 in each density (a sweep of 80 windows found these): long names in a
// legend all read "Sample stage thermometer chann…", the recipe library's controls ran out of the window, a dock caption was cut
// mid-word, and the cross-section list of a reflectometry data set was as wide as an older font needed ("no sp").

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

const DENSITIES = ["compact", "regular", "comfy"];

async function open(page: Page, file: string): Promise<void> {
  await page.route("**/api/prefs", (r) => r.abort());
  await page.setViewportSize({ width: 1366, height: 768 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), "text/plain");
  await waitForDatasetCount(page, 1);
}

const setDensity = (page: Page, d: string): Promise<void> =>
  page.evaluate((x) => (window as unknown as { __qz: { useApp: { getState: () => { setDensity: (v: string) => void } } } }).__qz.useApp.getState().setDensity(x), d);

/** What a select shows beyond the room it has for it, in px (0 = it fits; the native arrow takes about 16). */
const selectCut = (page: Page, selector: string): Promise<number> =>
  page.locator(selector).first().evaluate((el) => {
    const s = el as HTMLSelectElement;
    const c = getComputedStyle(s);
    const ctx = document.createElement("canvas").getContext("2d")!;
    ctx.font = `${c.fontStyle} ${c.fontWeight} ${c.fontSize} ${c.fontFamily}`;
    const need = ctx.measureText(s.selectedOptions[0].text).width + 16 + parseFloat(c.paddingLeft) + parseFloat(c.paddingRight) + 2;
    return Math.max(0, Math.round(need - s.getBoundingClientRect().width));
  });

test("long legend names are whole, and tell the curves apart", async ({ page }) => {
  await open(page, "long-labels-many.csv");
  const labels = page.locator(".qzk-stage > .qzk-legend .qzk-legend-label");
  await expect(labels).toHaveCount(10);
  for (const d of DENSITIES) {
    await setDensity(page, d);
    await expect.poll(() => labels.evaluateAll((els) => els.filter((e) => e.scrollHeight > e.clientHeight + 1 || e.scrollWidth > e.clientWidth + 1).map((e) => e.textContent)), { message: d }).toEqual([]);
  }
});

test("the recipe library's controls stay whole inside the window", async ({ page }) => {
  await open(page, "two-channel.csv");
  await runPaletteCommand(page, "Recipe library…");
  const bar = page.locator(".qz-recipe-library-toolbar");
  await expect(bar).toBeVisible();
  for (const d of DENSITIES) {
    await setDensity(page, d);
    await expect.poll(() => bar.evaluate((el) => {
      const r = el.getBoundingClientRect();
      return Array.from(el.children).filter((c) => c.getBoundingClientRect().right > r.right + 1).map((c) => c.textContent);
    }), { message: d }).toEqual([]);
    expect(await selectCut(page, '.qz-recipe-library-toolbar [aria-label="Recipe type"]'), d).toBe(0);
  }
});

test("a dock caption is shown whole or not at all", async ({ page }) => {
  await open(page, "grid-map-xyz.csv");
  await runPaletteCommand(page, "Contour from scattered XYZ…");
  await expect(page.locator(".qzk-wl-kind")).toBeVisible();
  for (const d of DENSITIES) {
    await setDensity(page, d);
    await expect.poll(() => page.locator(".qzk-wl-where").evaluateAll((els) => els.flatMap((el) => {
      const box = el.getBoundingClientRect();
      const range = document.createRange();
      range.selectNodeContents(el);
      const t = range.getClientRects()[range.getClientRects().length - 1];
      const shown = t.top < box.bottom - 1 && box.width > 1;
      return shown && (t.left < box.left - 1 || t.right > box.right + 1) ? [`${el.textContent} ${Math.round(t.width)} in ${Math.round(box.width)}`] : [];
    })), { message: d }).toEqual([]);
  }
});

test("a data set's cross section reads whole", async ({ page }) => {
  await open(page, "xrr-film.refl");
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.locator(".qzk-wsd-spinpick").first()).toBeVisible();
  for (const d of DENSITIES) {
    await setDensity(page, d);
    await expect.poll(() => selectCut(page, ".qzk-wsd-spinpick"), { message: d }).toBe(0);
  }
});
