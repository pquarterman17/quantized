// The mini-bars (mini-bars.spec.ts) wherever a graph can be: a floating
// window, the classic layout, a desktop window of its own, a graph full of
// data, and one too small for a bar. In each the bar stays inside its graph
// and off its curve.

import { expect, test, type Page } from "@playwright/test";

import { pickInWindow, popOut } from "../utils/actionBar";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Qz = {
  __qz: { useApp: { getState: () => {
    setLayoutMode: (m: "classic" | "windows") => Promise<string>; resizeWindow: (id: string, w: number, h: number) => void;
    plotWindows: { id: string }[]; seriesStyles: Record<number, { marker?: boolean; width?: number }>;
  } } };
};
const shots = process.env.QZ_E2E_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };
const bar = (page: Page) => page.getByRole("toolbar", { name: "Format this curve" });
const plotId = (page: Page) => page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().plotWindows[0]!.id);
const mode = (page: Page) => page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().seriesStyles[0]);

async function open(page: Page, file = "linear-ramp.csv") {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-stage .u-over").first()).toBeVisible();
  await page.evaluate(() => document.fonts.load("12px Arimo").then(() => undefined));
}

/** Click the curve's legend row in the window `page` shows. */
async function select(page: Page) {
  // One retried step: the click handler is a lazy chunk, and the plot is rebuilt once when its font lands.
  await expect(async () => {
    await page.locator(".qzk-stage .qzk-legend .it[data-channel='0'] .qzk-legend-label").click();
    await expect(page.locator(".qzk-selection-halo")).toHaveAttribute("data-selection", "series:0", { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
}

/** The bar is inside its stage and over none of the drawn curve. */
async function clear(page: Page) {
  await expect(bar(page)).toBeVisible();
  await expect.poll(() => page.evaluate(() => {
    const el = document.querySelector(".qzk-obj-bar")!;
    const b = el.getBoundingClientRect();
    const s = el.closest(".qzk-stage")!.getBoundingClientRect();
    const plot = document.querySelector(".qzk-stage .u-over")!.getBoundingClientRect();
    const path = document.querySelector<SVGPathElement>(".qzk-selection-curve")!;
    const o = path.ownerSVGElement!.getBoundingClientRect();
    let hits = 0;
    for (let d = 0, n = path.getTotalLength(); d <= n; d += 3) {
      const p = path.getPointAtLength(d);
      const [x, y] = [p.x + o.left, p.y + o.top];
      if (x >= plot.left && x <= plot.right && y >= plot.top && y <= plot.bottom && x >= b.left && x <= b.right && y >= b.top && y <= b.bottom) hits++;
    }
    return { hits, inside: b.left >= s.left && b.right <= s.right && b.top >= s.top && b.bottom <= s.bottom };
  })).toEqual({ hits: 0, inside: true });
}

test.describe("Mini-bars in every kind of window @core", () => {
  test("floating window, resized: the bar stays in it, wraps, and is not shown where there is no room", async ({ page }) => {
    await open(page);
    const id = await plotId(page);
    await pickInWindow(page.locator(`[data-wl-window="plot:${id}"]`), "Float");
    await expect(page.locator(".qzk-plotwin").first()).toBeVisible();
    const resize = (w: number, h: number) => page.evaluate(([i, ww, hh]) => (window as unknown as Qz).__qz.useApp.getState().resizeWindow(i as string, ww as number, hh as number), [id, w, h] as const);
    await resize(640, 460);
    await select(page);
    await clear(page);
    await shot(page, "win-floating");
    await resize(520, 440);
    await clear(page);
    await shot(page, "win-floating-narrow");
    await resize(200, 200);
    await expect(bar(page)).toBeHidden();
  });

  test("classic layout: clear of the plot's own toolbar", async ({ page }) => {
    await open(page);
    await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().setLayoutMode("classic"));
    await expect(page.locator(".qzk-float-tools")).toBeVisible();
    await select(page);
    await clear(page);
    const t = (await page.locator(".qzk-float-tools").boundingBox())!;
    const b = (await bar(page).boundingBox())!;
    expect(b.y >= t.y + t.height || b.y + b.height <= t.y).toBe(true);
    await bar(page).getByRole("radio", { name: "Scatter" }).click();
    await expect.poll(() => mode(page)).toMatchObject({ marker: true, width: 0 });
    await shot(page, "win-classic");
  });

  test("a graph in a desktop window of its own: the bar, its list and Escape are there", async ({ page, context }) => {
    await open(page);
    const id = await plotId(page);
    const [popup] = await Promise.all([context.waitForEvent("page"), popOut(page.locator(`[data-wl-window="plot:${id}"]`).first())]);
    await popup.waitForSelector(".qzk-stage .uplot canvas");
    await select(popup);
    await clear(popup);
    await expect(bar(page)).toHaveCount(0);
    await bar(popup).getByRole("combobox", { name: "Curve color" }).click();
    await popup.getByRole("option", { name: "Series 3" }).click();
    await expect.poll(() => mode(page)).toMatchObject({ color: "--series-3" });
    await shot(popup, "win-popped");
    await popup.keyboard.press("Escape");
    await expect(bar(popup)).toHaveCount(0);
  });

  test("a graph full of data: the bar leaves the plot area rather than cover the curve", async ({ page }) => {
    await open(page, "dense-scatter.csv");
    await select(page);
    await clear(page);
    await shot(page, "win-dense");
  });
});
