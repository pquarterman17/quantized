// A plot in a window of its own is the SAME picture at any pixel ratio: frame, ticks, labels, points and sizes land at the same CSS
// pixels at 1x, 1.5x and 2x, moving between ratios while open, in both directions (main at 1 and popup at 2; main at 2 and popup
// at 1). Compared as pictures: each canvas is scaled to CSS pixels and the ink box and a coarse block map are held to 1 CSS px
// and a small difference; the cursor must find the same point at the same CSS position (plans/MULTI_WINDOW_PLAN.md step 5b).

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { controllableRatio, expectSamePicture, moveTo, summary } from "../utils/pixelRatio";

const SHOTS = process.env.QZ_SHOTS_DIR;
test.use({ viewport: { width: 1440, height: 900 } });

type Q = { __qz: { useApp: { getState: () => { plotWindows: { id: string }[] } }; plots: (d: Document) => Plot[] } };
type Plot = { root: HTMLElement; over: HTMLElement; width: number; height: number; pxRatio: number; bbox: { width: number }; cursor: { idx: number | null; left: number; top: number }; setCursor: (p: { left: number; top: number }) => void };

/** Fixtures: the plot kinds the owner draws (log axis, legend, error bars, symbols, dashes, point labels, bars, a map). */
const FIXTURES: [string, string][] = [
  ["pnr-four-fields.refl", "log axis, legend, error bars, symbols, dashes"],
  ["decay-err.csv", "error bars on a decay"],
  ["point-labels-cluster.csv", "point labels"],
  ["hist-three-columns.csv", "bars"],
  ["grid-map-xyz.csv", "a map"],
  ["two-peaks-counts.csv", "peaks, counts"],
];

/** Hover at a fixed CSS position inside the plot and read what the cursor found. */
async function hover(popup: Page, fx: number, fy: number) {
  const o = (await popup.locator(".qzk-win-popped .u-over").boundingBox())!;
  await popup.mouse.move(o.x + o.width * fx, o.y + o.height * fy);
  await popup.mouse.move(o.x + o.width * fx + 1, o.y + o.height * fy + 1);
  return popup.evaluate(() => {
    const u = (window.opener as unknown as Q).__qz.plots(document)[0]!;
    return { idx: u.cursor.idx, left: Math.round(u.cursor.left), top: Math.round(u.cursor.top), pr: u.pxRatio };
  });
}

for (const [mainDpr, ratios] of [[1, [1, 1.5, 2, 1]], [2, [1, 2, 1]]] as const) {
  for (const [file, what] of FIXTURES) {
    test(`${file} (${what}): the same picture at ${ratios.join(", ")} in the window, main at ${mainDpr}`, async ({ page, context }) => {
      test.setTimeout(120_000);
      await controllableRatio(context, mainDpr);
      await gotoApp(page);
      await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file), file.endsWith(".refl") ? "text/plain" : undefined);
      await waitForDatasetCount(page, 1);
      const id = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows[0]!.id);
      const sel = `[data-wl-window="plot:${id}"], [data-tool-window="plot:${id}"], .qzk-plotwin`;
      const [popup] = await Promise.all([context.waitForEvent("page"), page.locator(sel).first().getByRole("button", { name: /to its own window/ }).click()]);
      await popup.waitForSelector(".qzk-win-popped .uplot canvas");
      // a notice under the content would shrink the plot while it is measured: put it away first
      for (const close of await popup.locator(".qzk-toast .qzk-toast-close").all()) await close.click().catch(() => undefined);
      await expect(popup.locator(".qzk-toast")).toHaveCount(0);
      const settle = async (r: number) => {
        await moveTo(popup, r);
        await expect.poll(async () => (await summary(popup)).ratio).toBeCloseTo(r, 1);
        await popup.waitForTimeout(250);
      };
      const out: { r: number; s: Awaited<ReturnType<typeof summary>>; h: Awaited<ReturnType<typeof hover>> }[] = [];
      for (const r of ratios) {
        await settle(r);
        out.push({ r, s: await summary(popup), h: await hover(popup, 0.4, 0.5) });
        if (SHOTS && mainDpr === 1) { // the canvas as drawn, in its own device pixels
          const png = await popup.evaluate(() => document.querySelector<HTMLCanvasElement>(".qzk-win-popped .uplot canvas")!.toDataURL("image/png").split(",")[1]!);
          writeFileSync(`${SHOTS}/px-${file.replace(/\W/g, "_")}-${r}x${out.length}.png`, Buffer.from(png, "base64"));
        }
      }
      const base = out[0]!;
      for (const o of out.slice(1)) {
        const tag = `ratio ${o.r} vs ${base.r}`;
        expectSamePicture(base.s, o.s, o.r, tag);
        expect(o.h.idx, `${tag}: the cursor finds the same point`).toBe(base.h.idx);
        expect(Math.abs(o.h.left - base.h.left), `${tag}: cursor x in CSS px`).toBeLessThanOrEqual(1);
        expect(Math.abs(o.h.top - base.h.top), `${tag}: cursor y in CSS px`).toBeLessThanOrEqual(1);
      }
    });
  }
}
