// Peak labels, end to end against the REAL backend on fixtures/transmittance-bands.csv (three dips).
//
// "Label all fitted peaks" puts each peak's centre beside its dot. The labels are placed from the plot's real
// geometry: every dot sits on its dip's lowest point, no two texts meet, and every text stays inside the frame.
// Each label carries the peak's signed strength in its look (what a saved project keeps and the export lays out
// again). The save-and-reopen round trip is unit-tested in lib/noteOffset.test.ts.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

const win = (page: Page) => page.locator(".qzk-win").filter({ has: page.getByText("Peaks", { exact: true }) }).first();

interface Note { id: string; x: number; y: number; text: string; look?: { rot?: number; dx?: number; dy?: number; auto?: number } }

async function labelled(page: Page): Promise<Note[]> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("transmittance-bands.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-stage .u-over")).toBeVisible();
  await runPaletteCommand(page, "Find peaks…");
  await expect(win(page)).toBeVisible();
  await win(page).getByRole("button", { name: "Fit all together" }).click();
  await expect(win(page).getByRole("table", { name: "fitted peaks" })).toBeVisible({ timeout: 30_000 });
  await win(page).getByRole("button", { name: /^Label/ }).click();
  await page.getByRole("button", { name: "Label", exact: true }).click();
  await expect.poll(() => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState(): { annotations: unknown[] } } } }).__qz.useApp.getState().annotations.length)).toBe(3);
  return page.evaluate(() => (window as unknown as { __qz: { useApp: { getState(): { annotations: Note[] } } } }).__qz.useApp.getState().annotations);
}

/** What this spec reads from the live uPlot. */
interface LivePlot {
  axes: { font?: unknown }[];
  ctx: CanvasRenderingContext2D;
  bbox: { left: number; top: number; width: number; height: number };
  data: unknown[];
  valToPos(value: number, scale: string, canvasPixels: boolean): number;
}

test("labels every dip, each dot on its lowest point, no text on text, all inside the frame", async ({ page }) => {
  const notes = await labelled(page);
  const m = await page.evaluate((notes) => {
    const u = (window as unknown as { __qz: { livePlot(): LivePlot } }).__qz.livePlot();
    const font = String(u.axes[1].font ?? u.axes[0].font);
    u.ctx.font = font;
    const fpx = parseFloat(font);
    const lineH = fpx * 1.3;
    const frame = { x0: u.bbox.left, y0: u.bbox.top, x1: u.bbox.left + u.bbox.width, y1: u.bbox.top + u.bbox.height };
    const xs = u.data[0] as number[];
    const ys = u.data[1] as number[];
    const boxes = notes.map((n: Note) => {
      const w = u.ctx.measureText(n.text).width;
      const X = u.valToPos(n.x, "x", true);
      const Y = u.valToPos(n.y, "y", true);
      const off = n.look && (n.look.dx !== undefined || n.look.dy !== undefined);
      const px = off ? X + (n.look!.dx ?? 0) * fpx : X + 6;
      const py = off ? Y - (n.look!.dy ?? 0) * fpx : Y - 2;
      return n.look?.rot === 90 ? { x0: px - lineH, x1: px, y0: py - w, y1: py } : { x0: px, x1: px + w, y0: py - lineH, y1: py };
    });
    let lowest = 0;
    for (const n of notes as Note[]) {
      let best = Infinity;
      for (let i = 0; i < xs.length; i++) best = Math.min(best, Math.hypot(u.valToPos(xs[i]!, "x", true) - u.valToPos(n.x, "x", true), u.valToPos(ys[i]!, "y", true) - u.valToPos(n.y, "y", true)));
      lowest = Math.max(lowest, best);
    }
    type Box = { x0: number; x1: number; y0: number; y1: number };
    const meet = (a: Box, b: Box) => a.x0 < b.x1 && b.x0 < a.x1 && a.y0 < b.y1 && b.y0 < a.y1;
    let overlaps = 0;
    boxes.forEach((a, i) => boxes.slice(i + 1).forEach((b) => { if (meet(a, b)) overlaps++; }));
    const outside = boxes.filter((b) => b.x0 < frame.x0 || b.x1 > frame.x1 || b.y0 < frame.y0 || b.y1 > frame.y1).length;
    return { lowest, overlaps, outside };
  }, notes);
  expect(m.overlaps).toBe(0);
  expect(m.outside).toBe(0);
  expect(m.lowest).toBeLessThan(2); // the dot is within 2 canvas px of the drawn curve (its dip)
  notes.forEach((n) => expect(typeof n.look?.auto).toBe("number")); // placed by Label peaks, so the export lays it out again
  notes.forEach((n) => expect(n.look!.auto!).toBeLessThan(0)); // a dip: the strength is signed
  await page.screenshot({ path: test.info().outputPath("dip-labels.png") });
});
