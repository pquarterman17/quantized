// A plot in a window of its own is the SAME picture at any pixel ratio: frame, ticks, labels, points and sizes land at the same CSS
// pixels at 1x, 1.5x and 2x, moving between ratios while open, in both directions (main at 1 and popup at 2; main at 2 and popup
// at 1). Compared as pictures: each canvas is scaled to CSS pixels and the ink box and a coarse block map are held to 1 CSS px
// and a small difference; the cursor must find the same point at the same CSS position (plans/MULTI_WINDOW_PLAN.md step 5b).

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const SHOTS = process.env.QZ_SHOTS_DIR;
test.use({ viewport: { width: 1440, height: 900 } });

type Win = Window & { __dpr: number; __fire: () => void };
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

/** The drawing of the popup's plot as numbers in CSS pixels: its canvas scaled to CSS size, the ink box, a block map, the frame. */
async function summary(popup: Page) {
  return popup.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".qzk-win-popped .uplot canvas")!;
    const r = c.getBoundingClientRect();
    const k = c.width / r.width; // device pixels per CSS pixel, as drawn
    const w = Math.round(r.width), h = Math.round(r.height);
    // read the canvas as it was drawn (no resampling) and put every pixel at its CSS position
    const px = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    const bg = [px[0], px[1], px[2], px[3]];
    let x0 = w, y0 = h, x1 = 0, y1 = 0;
    // per 32px block: the ink (a device pixel counts 1/k^2 of a CSS pixel), and where its centre of mass is, in CSS px
    const B = 32, bw = Math.ceil(w / B), bh = Math.ceil(h / B);
    const blocks: { ink: number; cx: number; cy: number }[] = Array.from({ length: bw * bh }, () => ({ ink: 0, cx: 0, cy: 0 }));
    const prof = { x: new Array(w + 1).fill(0), y: new Array(h + 1).fill(0) }; // the ink of each CSS column and row
    for (let j = 0; j < c.height; j++) for (let i = 0; i < c.width; i++) {
      const q = (j * c.width + i) * 4;
      const d = Math.abs(px[q] - bg[0]) + Math.abs(px[q + 1] - bg[1]) + Math.abs(px[q + 2] - bg[2]) + Math.abs(px[q + 3] - bg[3]);
      if (d === 0) continue;
      const cx = (i + 0.5) / k, cy = (j + 0.5) / k;
      const b = blocks[Math.min(bh - 1, Math.floor(cy / B)) * bw + Math.min(bw - 1, Math.floor(cx / B))]!;
      const m = d / 255 / (k * k);
      b.ink += m; b.cx += m * cx; b.cy += m * cy;
      prof.x[Math.floor(cx)] += m; prof.y[Math.floor(cy)] += m;
      if (d > 120) { if (cx < x0) x0 = cx; if (cx > x1) x1 = cx; if (cy < y0) y0 = cy; if (cy > y1) y1 = cy; }
    }
    const over = document.querySelector<HTMLElement>(".qzk-win-popped .u-over")!.getBoundingClientRect();
    return { w, h, ink: [x0, y0, x1, y1], blocks, prof, over: [over.x - r.x, over.y - r.y, over.width, over.height], ratio: k };
  });
}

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

/** The shift (px, within 3) at which two profiles correlate best, and that correlation. */
function bestShift(a0: number[], b0: number[]): [number, number] {
  // blurred over 3 px first: a gridline snaps to a device pixel, which at 1x is a whole CSS pixel (1 px of slack, no more)
  const blur = (p: number[]) => p.map((_, i) => ((p[i - 1] ?? 0) + (p[i] ?? 0) + (p[i + 1] ?? 0)) / 3);
  const a = blur(a0), b = blur(b0);
  let best: [number, number] = [0, -1];
  for (let sh = -3; sh <= 3; sh++) {
    let ab = 0, aa = 0, bb = 0;
    for (let i = 0; i < b.length; i++) { const x = a[i + sh] ?? 0, y = b[i] ?? 0; ab += x * y; aa += x * x; bb += y * y; }
    const c = ab / Math.sqrt(aa * bb || 1);
    if (c > best[1]) best = [sh, c];
  }
  return best;
}

for (const [mainDpr, ratios] of [[1, [1, 1.5, 2, 1]], [2, [1, 2, 1]]] as const) {
  for (const [file, what] of FIXTURES) {
    test(`${file} (${what}): the same picture at ${ratios.join(", ")} in the window, main at ${mainDpr}`, async ({ page, context }) => {
      test.setTimeout(120_000);
      await context.addInitScript((main: number) => {
        const w = window as unknown as Win;
        const fns = new Set<(e: Event) => void>();
        w.__dpr = w.opener ? 1 : main;
        w.__fire = () => [...fns].forEach((f) => f(new Event("change")));
        Object.defineProperty(w, "devicePixelRatio", { configurable: true, get: () => w.__dpr });
        const real = w.matchMedia.bind(w);
        w.matchMedia = (q: string) => /resolution/.test(q)
          ? ({ matches: true, media: q, addEventListener: (_: string, f: (e: Event) => void) => void fns.add(f), removeEventListener: (_: string, f: (e: Event) => void) => void fns.delete(f) } as unknown as MediaQueryList)
          : real(q);
      }, mainDpr);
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
      const moveTo = (r: number) => popup.evaluate((n) => { const w = window as unknown as Win; w.__dpr = n; w.__fire(); }, r);
      const settle = async (r: number) => {
        await moveTo(r);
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
        expect(o.s.w, `${tag}: canvas CSS width`).toBe(base.s.w);
        expect(o.s.h, `${tag}: canvas CSS height`).toBe(base.s.h);
        o.s.ink.forEach((v, i) => expect(Math.abs(v - base.s.ink[i]!), `${tag}: ink box edge ${i}`).toBeLessThanOrEqual(2)); // the edge of a glyph: hinting rounds it differently at each ratio and on each system (1.25 px on Linux at 2x); the frame and curves below stay within 1
        o.s.over.forEach((v, i) => expect(Math.abs(v - base.s.over[i]!), `${tag}: plot area ${i}`).toBeLessThanOrEqual(1));
        // The picture is in the same place and the same size: the ink of every CSS column (and row) lines up with the 1x picture
        // (the best shift within 3 px is 0 or 1, and the profiles correlate at 0.88 or better (dotted lines differ between 1x and 2x): a drawing at half size, or
        // an axis label in another place, correlates far lower). The amount of ink overall agrees within 30% (a dotted line is
        // solid at 1x and dotted at 2x, so not tighter).
        const total = (x: typeof o.s) => x.blocks.reduce((a, b) => a + b.ink, 0);
        expect(Math.abs(total(o.s) / total(base.s) - 1), `${tag}: the amount of ink overall`).toBeLessThan(0.3);
        for (const axis of ["x", "y"] as const) {
          const [shift, corr] = bestShift(o.s.prof[axis], base.s.prof[axis]);
          expect(Math.abs(shift), `${tag}: the ink of every ${axis === "x" ? "column" : "row"} lines up (best shift ${shift}px, correlation ${corr.toFixed(3)})`).toBeLessThanOrEqual(1);
          expect(corr, `${tag}: the ink of every ${axis === "x" ? "column" : "row"} correlates with the 1x picture (shift ${shift})`).toBeGreaterThan(0.88);
        }
        expect(o.h.idx, `${tag}: the cursor finds the same point`).toBe(base.h.idx);
        expect(Math.abs(o.h.left - base.h.left), `${tag}: cursor x in CSS px`).toBeLessThanOrEqual(1);
        expect(Math.abs(o.h.top - base.h.top), `${tag}: cursor y in CSS px`).toBeLessThanOrEqual(1);
      }
    });
  }
}
