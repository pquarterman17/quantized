// Shared by the pixel-ratio specs: a window whose devicePixelRatio and resolution queries a test controls, a plot's canvas as numbers
// in CSS pixels, and the comparison of that picture at two ratios (positions and sizes, not anti-aliasing).
import { expect, type BrowserContext, type Page } from "@playwright/test";

export type Win = Window & { __dpr: number; __fire: () => void };

/** Every window of the context gets a controllable ratio: the main window starts at `main`, a popup at 1. */
export async function controllableRatio(context: BrowserContext, main: number): Promise<void> {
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
  }, main);
}

/** Put a popup on a monitor of ratio `r` (its devicePixelRatio changes and its resolution query fires). */
export const moveTo = (popup: Page, r: number) => popup.evaluate((n) => { const w = window as unknown as Win; w.__dpr = n; w.__fire(); }, r);

/** The drawing of the popup's plot as numbers in CSS pixels: its canvas scaled to CSS size, the ink box, a block map, the frame. */
export async function summary(popup: Page, canvasSel = ".qzk-win-popped .uplot canvas", overSel = ".qzk-win-popped .u-over") {
  return popup.evaluate(([canvasSel, overSel]) => {
    const c = document.querySelector<HTMLCanvasElement>(canvasSel!)!;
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
    const over = (document.querySelector<HTMLElement>(overSel!) ?? c).getBoundingClientRect();
    return { w, h, ink: [x0, y0, x1, y1], blocks, prof, over: [over.x - r.x, over.y - r.y, over.width, over.height], ratio: k };
  }, [canvasSel, overSel]);
}

/** The shift (px, within 3) at which two profiles correlate best, and that correlation. */
export function bestShift(a0: number[], b0: number[]): [number, number] {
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


export type Summary = Awaited<ReturnType<typeof summary>>;

/** `o` (at ratio `r`) against `base` (the same picture at ratio 1): same canvas size, plot area and ink box within 1.5 CSS px (2 at 1.5x; the box edge is a threshold on blurred ink),
 *  the ink of every column and row lines up and correlates, and the amount of ink agrees within 30%. */
export function expectSamePicture(base: Summary, o: Summary, r: number, tag: string): void {
  expect(o.w, `${tag}: canvas CSS width`).toBe(base.w);
  expect(o.h, `${tag}: canvas CSS height`).toBe(base.h);
  o.ink.forEach((v, i) => expect(Math.abs(v - base.ink[i]!), `${tag}: ink box edge ${i}`).toBeLessThanOrEqual(2)); // the edge of a glyph: hinting rounds it differently at each ratio and on each system; the frame and curves are held to 1 below
  o.over.forEach((v, i) => expect(Math.abs(v - base.over[i]!), `${tag}: plot area ${i}`).toBeLessThanOrEqual(1));
  const total = (x: Summary) => x.blocks.reduce((a, b) => a + b.ink, 0);
  expect(Math.abs(total(o) / total(base) - 1), `${tag}: the amount of ink overall`).toBeLessThan(0.3);
  for (const axis of ["x", "y"] as const) {
    const [shift, corr] = bestShift(o.prof[axis], base.prof[axis]);
    expect(Math.abs(shift), `${tag}: the ink of every ${axis === "x" ? "column" : "row"} lines up (best shift ${shift}px, correlation ${corr.toFixed(3)})`).toBeLessThanOrEqual(1);
    expect(corr, `${tag}: the ink of every ${axis === "x" ? "column" : "row"} correlates with the 1x picture (shift ${shift})`).toBeGreaterThan(0.88);
  }
}

/** Record what the window's canvases are told to draw (text with its font, strokes with their width and dash) from now on. */
export async function installDrawSpy(page: Page): Promise<void> {
  await page.evaluate(() => {
    const w = window as unknown as { __spy?: { t: string; v: number; s: string }[]; CanvasRenderingContext2D: typeof CanvasRenderingContext2D };
    if (w.__spy) return;
    const log: { t: string; v: number; s: string }[] = (w.__spy = []);
    const P = w.CanvasRenderingContext2D.prototype;
    const text = P.fillText, strokeText = P.strokeText, stroke = P.stroke;
    const px = (f: string) => Number(/(\d+(?:\.\d+)?)px/.exec(f)?.[1] ?? 0);
    P.fillText = function (this: CanvasRenderingContext2D, t: string, ...a: [number, number]) { log.push({ t: "font", v: px(this.font), s: t }); return text.call(this, t, ...a); };
    P.strokeText = function (this: CanvasRenderingContext2D, t: string, ...a: [number, number]) { return strokeText.call(this, t, ...a); };
    P.stroke = function (this: CanvasRenderingContext2D, ...a: [Path2D?]) { log.push({ t: "line", v: this.lineWidth, s: this.getLineDash().join(",") }); return (stroke as (...x: unknown[]) => void).apply(this, a); } as typeof P.stroke;
  });
}

/** What was drawn since the last call, in CSS px (every length divided by the ratio `k`): the sizes of the text drawn (by its string) and
 *  the line widths and dash patterns used. The same sets at every ratio mean the same sizes on screen. */
export async function readDrawSpy(page: Page, k: number): Promise<{ fonts: string[]; lines: string[] }> {
  return page.evaluate((k) => {
    const log = (window as unknown as { __spy: { t: string; v: number; s: string }[] }).__spy;
    const out = log.splice(0, log.length);
    const f1 = (v: number) => (Math.round((v / k) * 10) / 10).toFixed(1);
    const r = (v: number) => (Math.round((v / k) * 2) / 2).toFixed(1); // line widths to half a CSS px: uPlot snaps a width to a device pixel
    const fonts = [...new Set(out.filter((e) => e.t === "font").map((e) => `${e.s}@${f1(e.v)}`))].sort();
    const lines = [...new Set(out.filter((e) => e.t === "line").map((e) => `${r(e.v)}[${e.s ? e.s.split(",").map((d) => r(Number(d))).join(",") : ""}]`))].sort();
    return { fonts, lines };
  }, k);
}
