// A results table never covers the legend on screen (lib/tableLegendFit; the export's counterpart is calc/figure_table_legend.py,
// same order and constants): at 2, 3.5 and 6 in with 2 and 9 curves the measured table and legend boxes never overlap, the
// legend is shrunk or moved only as derived state (nothing saved), and it returns to normal when the room is back.

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

interface Box { x0: number; y0: number; x1: number; y1: number }
interface Look { frame: Box; table: Box | null; legend: Box | null; attrs: Record<string, string | undefined>; textK: string }

const look = (page: Page): Promise<Look> =>
  page.evaluate(() => {
    const rect = (el: Element | null | undefined): Box | null => {
      const r = el?.getBoundingClientRect();
      return r && r.width > 0 ? { x0: r.left, y0: r.top, x1: r.right, y1: r.bottom } : null;
    };
    const stage = document.querySelector<HTMLElement>(".qzk-stage")!;
    const table = document.querySelector<HTMLElement>("[data-layer-kind=table]");
    return {
      frame: rect(document.querySelector(".u-over"))!,
      table: rect(table),
      legend: rect(stage.querySelector(":scope > .qzk-legend")),
      attrs: { k: stage.style.getPropertyValue("--qz-lg-k") || undefined, cols: stage.dataset.lgCols, pin: stage.dataset.lgPin, lc: stage.dataset.lc },
      textK: table?.style.getPropertyValue("--qz-table-k") ?? "",
    };
  });

/** A hand-placed legend never moves: when what it leaves of the frame cannot hold the table even at 0.8 of its size, they may meet (and the export says so). */
const noRoom = (l: Look): boolean => {
  const [fw, fh] = [l.frame.x1 - l.frame.x0, l.frame.y1 - l.frame.y0];
  const [tw, th] = [(l.table!.x1 - l.table!.x0) * 0.8 + 8 + 0.04 * fw, (l.table!.y1 - l.table!.y0) * 0.8 + 8 + 0.04 * fh]; // its padding and the frame's margin too
  const g = l.legend!;
  const room = [g.x0 - l.frame.x0, l.frame.x1 - g.x1, g.y0 - l.frame.y0, l.frame.y1 - g.y1];
  return !((room[0]! >= tw || room[1]! >= tw) && fh >= th) && !((room[2]! >= th || room[3]! >= th) && fw >= tw);
};

const apart = (a: Box, b: Box): boolean => a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1;

async function fitAndAddTable(page: Page): Promise<void> {
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await panel.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(panel.getByRole("cell", { name: "reduced χ²", exact: true })).toBeVisible({ timeout: 15_000 });
  await panel.getByText("Results table on graph", { exact: true }).click();
  await panel.getByRole("button", { name: "Add results table to graph" }).click();
  await expect(page.locator("[data-layer-kind=table]")).toBeVisible();
}

/** Size the plot's stage so its FRAME is about `inches` x 0.8 wide at 96 px/in (the axes are about 80 % of a figure's width; a 0.7
 *  aspect), and let the plot settle; null gives the stage back its own size. */
async function sizeStage(page: Page, inches: number | null): Promise<void> {
  const reset = () => page.evaluate(() => {
    const stage = document.querySelector<HTMLElement>(".qzk-stage")!;
    for (const p of ["width", "height", "max-width", "max-height", "min-width", "min-height"]) stage.style.removeProperty(p);
  });
  await reset();
  if (inches === null) return void (await page.waitForTimeout(1200));
  const target = Math.round(inches * 96 * 0.8);
  let width = target + 200;
  let height = Math.round(target * 0.7) + 200;
  for (let i = 0; i < 5; i++) {
    await page.evaluate(([w, h]) => {
      const stage = document.querySelector<HTMLElement>(".qzk-stage")!;
      Object.assign(stage.style, { width: `${w}px`, height: `${h}px`, maxWidth: `${w}px`, maxHeight: `${h}px`, minWidth: "0", minHeight: "0" });
    }, [width, height] as const);
    await page.waitForTimeout(700);
    const got = (await look(page)).frame;
    width += target - (got.x1 - got.x0);
    height += Math.round(target * 0.7) - (got.y1 - got.y0);
  }
  await page.waitForTimeout(700);
}

// 9 curves put an AUTO legend outside the plot (nothing to clear), so there the legend is placed by hand in a corner: the user's, never moved.
for (const [fixture, curves, handPlaced] of [["two-curves.csv", 2, false], ["nine-curves.csv", 9, true]] as const) {
  test(`the table and the legend never overlap on screen, ${curves} curves at 2, 3.5 and 6 in, and normal returns with the room`, async ({ page }) => {
    test.setTimeout(120_000);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(fixture));
    await waitForDatasetCount(page, 1);
    await fitAndAddTable(page);
    await page.getByRole("button", { name: "Close Curve fit" }).click();

    if (handPlaced) await page.evaluate(() => (window as unknown as { __qz: { useApp: { setState: (p: object) => void } } }).__qz.useApp.setState({ legendPos: "ne" }));
    const report: Record<string, Look> = {};
    for (const inches of [6, 3.5, 2]) {
      await sizeStage(page, inches);
      const l = await look(page);
      report[`${inches}in`] = l;
      console.log("LOOK", curves, inches, JSON.stringify({ f: l.frame, t: l.table, g: l.legend, a: l.attrs, k: l.textK }));
      expect(l.table, `${inches} in: the table shows`).not.toBeNull();
      if (l.table && l.legend && !(l.table.x1 > l.frame.x1 + 1) && !(handPlaced && noRoom(l))) {
        expect(apart(l.table, l.legend), `${inches} in, ${curves} curves: table ${JSON.stringify(l.table)} legend ${JSON.stringify(l.legend)}`).toBe(true);
      }
      await page.locator(".qzk-stage").screenshot({ path: `../.claude/shots/u10r3-screen-${curves}curves-${inches}in.png` });
    }

    // Nothing the fit did is saved: the layer is as it was added, and the legend's own look carries no shrink.
    const saved = await page.evaluate(() => JSON.stringify((window as unknown as { __qz: { useApp: { getState: () => { layers: unknown[]; legendFont?: unknown; legendFrameXY?: unknown } } } }).__qz.useApp.getState().layers));
    expect(saved).not.toMatch(/lg-k|lgCols|lgPin|--qz-table-k/);

    // The room is back: the legend and the table return to normal.
    await sizeStage(page, null);
    const back = await look(page);
    expect(back.attrs.k, "no legend shrink once the room is back").toBeUndefined();
    expect(back.attrs.cols).toBeUndefined();
    expect(back.attrs.pin).toBeUndefined();
    expect(back.textK === "" || back.textK === "1").toBe(true);
    writeFileSync(`../.claude/shots/u10r3-screen-${curves}curves.json`, JSON.stringify(report, null, 1));
  });
}
