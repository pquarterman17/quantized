// A graph's title that wraps, or holds a line break, takes the room it needs: the title, the X axis' title and the plot frame all stand
// inside the stage, and the title clear of the frame. At a narrow and a normal stage, for the X-Y plot, a broken X axis and a statistics plot.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const LONG = "Resistance of the annealed film against the applied field at 4 K, first cooldown";
const BROKEN = "Gene defects predict peak in\nmRNA expression vs MOI";
const X_TITLE = "Applied field (Oe)";

interface Seen { title: number[]; lines: number; xTitle: number[] | null; frame: number[]; stage: number[] }

/** Client-px boxes [left, top, right, bottom] of what is drawn. The X axis' title is canvas text: its pixels are found from the last draw. */
const seen = (page: Page): Promise<Seen | null> => page.evaluate((want) => {
  const box = (r: DOMRect): number[] => [r.left, r.top, r.right, r.bottom];
  const stage = document.querySelector<HTMLElement>(".qzk-stage")!;
  const title = stage.querySelector<HTMLElement>(".u-title, [data-testid=stat-plot-title]");
  const over = stage.querySelector(".u-over") ?? stage.querySelector("canvas");
  if (!title || !over) return null;
  const range = document.createRange();
  range.selectNodeContents(title);
  let xTitle: number[] | null = null;
  for (const [c, texts] of (window as unknown as { __texts: Map<HTMLCanvasElement, { t: string; box: number[] }[]> }).__texts) {
    const at = stage.contains(c) ? texts.find((x) => x.t === want) : undefined;
    if (!at) continue;
    const r = c.getBoundingClientRect(), k = r.width / c.width;
    xTitle = [r.left + at.box[0] * k, r.top + at.box[1] * k, r.left + at.box[2] * k, r.top + at.box[3] * k];
  }
  const own = range.getBoundingClientRect(), clip = title.getBoundingClientRect(); // a shortened title's box ends at its last line shown
  const tops = [...range.getClientRects()].filter((r) => r.width > 1).map((r) => Math.round(r.top));
  return { title: [own.left, own.top, own.right, Math.min(own.bottom, clip.bottom)], lines: new Set(tops).size, xTitle, frame: box(over.getBoundingClientRect()), stage: box(stage.getBoundingClientRect()) };
}, X_TITLE);

/** Every canvas text of the last draw, with its box in canvas pixels. */
const watchTexts = (page: Page) => page.addInitScript(() => {
  const all = new Map<HTMLCanvasElement, { t: string; box: number[] }[]>();
  (window as unknown as { __texts: typeof all }).__texts = all;
  const C = CanvasRenderingContext2D.prototype;
  const clear = C.clearRect, fill = C.fillText;
  C.clearRect = function (x, y, w, h) { if (w >= this.canvas.width * 0.9 && h >= this.canvas.height * 0.9) all.set(this.canvas, []); return clear.call(this, x, y, w, h); };
  C.fillText = function (t, x, y, ...rest) {
    const m = this.measureText(t), T = this.getTransform();
    const p = [[x - m.actualBoundingBoxLeft, y - m.actualBoundingBoxAscent], [x + m.actualBoundingBoxRight, y + m.actualBoundingBoxDescent]].map(([a, b]) => T.transformPoint({ x: a, y: b }));
    all.set(this.canvas, [...(all.get(this.canvas) ?? []), { t, box: [p[0].x, p[0].y, p[1].x, p[1].y] }]);
    return fill.call(this, t, x, y, ...rest);
  };
});

const set = (page: Page, view: Record<string, unknown>) => page.evaluate((v) => {
  (window as unknown as { __qz: { useApp: { setState: (s: unknown) => void } } }).__qz.useApp.setState(v);
}, view);

/** The window sized so that the stage is `width` x `height` px, whatever panels stand beside it. */
async function sizeStage(page: Page, width: number, height: number): Promise<void> {
  await expect(async () => {
    const at = await page.evaluate(() => { const r = document.querySelector(".qzk-stage")!.getBoundingClientRect(); return [innerWidth - r.width, innerHeight - r.height]; });
    await page.setViewportSize({ width: Math.round(at[0] + width), height: Math.round(at[1] + height) });
    const b = (await page.locator(".qzk-stage").first().boundingBox())!;
    expect(Math.abs(b.width - width) + Math.abs(b.height - height)).toBeLessThan(4);
  }).toPass({ timeout: 8000 });
}

async function fits(page: Page, lines: number): Promise<void> {
  await expect(async () => {
    const s = (await seen(page))!;
    expect(s.lines).toBeGreaterThanOrEqual(lines);
    for (const [name, b] of Object.entries({ title: s.title, xTitle: s.xTitle ?? [], frame: s.frame })) {
      expect(b, name).toHaveLength(4);
      expect(b[0], `${name} left`).toBeGreaterThanOrEqual(s.stage[0] - 0.5);
      expect(b[1], `${name} top`).toBeGreaterThanOrEqual(s.stage[1] - 0.5);
      expect(b[2], `${name} right`).toBeLessThanOrEqual(s.stage[2] + 0.5);
      expect(b[3], `${name} bottom`).toBeLessThanOrEqual(s.stage[3] + 0.5);
    }
    expect(s.title[3], "the title stands over the frame").toBeLessThanOrEqual(s.frame[1] + 1);
    expect(s.frame[3] - s.frame[1], "a plot is left").toBeGreaterThan(60);
  }).toPass({ timeout: 8000 });
}

for (const [width, height] of [[500, 400], [900, 500]]) {
  test(`a wrapped and a broken plot title keep everything in a stage ${width} px wide`, async ({ page }) => {
    await watchTexts(page);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
    await waitForDatasetCount(page, 1);
    await set(page, { leftCollapsed: true, rightCollapsed: true, xAxisLabel: X_TITLE });
    await sizeStage(page, width, height);

    await set(page, { plotTitle: LONG });
    await fits(page, width === 500 ? 2 : 1);
    await set(page, { plotTitle: BROKEN });
    await fits(page, 2);
    await set(page, { plotTitle: BROKEN, titleFont: { size: 40 } }); // another font, the same text: measured again
    await fits(page, 2);
    await set(page, { plotTitle: `${LONG} `.repeat(8) }); // more than half the stage: smaller, then shortened
    await fits(page, 3);
    const share = (await seen(page))!;
    expect(share.title[3] - share.title[1]).toBeLessThan((share.stage[3] - share.stage[1]) / 2 + 1);
    await set(page, { plotTitle: LONG, titleFont: undefined });
    await fits(page, width === 500 ? 2 : 1);

    await set(page, { plotTitle: BROKEN, showLegend: true, legendXY: null, legendFrameXY: [0.5, -1] }); // a legend above the frame stands between the two
    await fits(page, 2);
    await expect(async () => {
      const [s, l] = [(await seen(page))!, (await page.locator(".qzk-stage > .qzk-legend").boundingBox())!];
      expect(l.y).toBeGreaterThanOrEqual(s.title[3] - 1);
      expect(l.y + l.height).toBeLessThanOrEqual(s.frame[1] + 1);
    }).toPass({ timeout: 8000 });
    if (process.env.QZ_E2E_SHOTS) await page.locator(".qzk-stage").first().screenshot({ path: `${process.env.QZ_E2E_SHOTS}/title-legend-${width}.png` });
  });
}

test("the statistics plot, a broken X axis and floating windows give such a title its room too", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await set(page, { leftCollapsed: true, rightCollapsed: true, plotTitle: BROKEN, titleFont: { size: 30 } });
  await sizeStage(page, 500, 400);
  /** Of every graph on screen: how far its title reaches into the plot, and its plot out of the box that cuts it. */
  const over = () => page.evaluate(() => [...document.querySelectorAll<HTMLElement>(".qzk-stage, .qzk-bg-stage")].flatMap((stage) => {
    const title = stage.querySelector<HTMLElement>(".u-title, [data-testid=stat-plot-title]");
    const plots = [...stage.querySelectorAll("canvas")].map((c) => c.getBoundingClientRect()).filter((r) => r.width > 40);
    if (!title || !plots.length) return [];
    const range = document.createRange();
    range.selectNodeContents(title);
    const t = range.getBoundingClientRect(), s = stage.getBoundingClientRect();
    return [{ lines: Math.round(t.height / 30), into: t.bottom - Math.min(...plots.map((r) => r.top)), out: Math.max(...plots.map((r) => r.bottom)) - s.bottom }];
  }));
  const holds = async (graphs: number) => expect(async () => {
    const all = await over();
    expect(all).toHaveLength(graphs);
    for (const g of all) {
      expect(g.lines).toBeGreaterThanOrEqual(2);
      expect(g.into).toBeLessThanOrEqual(1);
      expect(g.out).toBeLessThanOrEqual(0.5);
    }
  }).toPass({ timeout: 8000 });

  await holds(1);
  await set(page, { statMode: true });
  await expect(page.getByTestId("stat-plot-title")).toBeVisible();
  await holds(1);
  await set(page, { statMode: false });
  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { focusedWindowId: string; duplicateWindow: (id: string) => void; tileWindows: () => void } } } }).__qz.useApp.getState();
    s.duplicateWindow(s.focusedWindowId);
    s.tileWindows();
  });
  await holds(2);

  await page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => { activeId: string; breakAtGaps: (id: string, b: number[][]) => void } } } }).__qz.useApp.getState();
    s.breakAtGaps(s.activeId, [[60, 120]]);
  });
  await expect(page.locator(".qzk-stage .u-over")).toHaveCount(2);
  await set(page, { plotTitle: BROKEN, titleFont: { size: 30 } });
  await holds(await page.locator(".qzk-stage, .qzk-bg-stage").count());
});

test("a very short stage keeps its frame, and the statistics title follows its font after it was too large", async ({ page }) => {
  await watchTexts(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await set(page, { leftCollapsed: true, rightCollapsed: true, xAxisLabel: X_TITLE });
  await sizeStage(page, 404, 140);
  for (const plotTitle of [BROKEN, LONG, `${LONG} `.repeat(8)]) { // one long title after another
    await set(page, { plotTitle });
    await expect(async () => {
      const s = (await seen(page))!;
      expect(s.frame[3] - s.frame[1], "a frame is left").toBeGreaterThan(10);
      expect(s.title[3]).toBeLessThanOrEqual(s.frame[1] + 1);
    }).toPass({ timeout: 8000 });
  }

  await sizeStage(page, 500, 400);
  await set(page, { statMode: true, plotTitle: `${LONG} `.repeat(3), titleFont: { size: 40 } });
  const title = page.getByTestId("stat-plot-title");
  const px = () => title.locator("> div").evaluate((el) => parseFloat(getComputedStyle(el).fontSize));
  await expect.poll(px).toBeLessThan(40);
  const tall = (await title.boundingBox())!.height;
  await set(page, { titleFont: { size: 10 } });
  await expect.poll(px).toBe(10);
  expect((await title.boundingBox())!.height).toBeLessThan(tall / 2);
  await set(page, { titleFont: undefined });
  await expect.poll(px).toBe(14);
});
