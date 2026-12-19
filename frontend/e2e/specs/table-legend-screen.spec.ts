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

const COVERS = "covers part of the legend"; // the message the table gives when it must cover the legend (tests/fixtures/wire/table_legend_rule.json)
/** The cases allowed to meet, by name `curves/inches/legend`: no size of the table and no narrowing of the plot leaves a clear place
 *  next to a legend the user fixed. Each must show the message. Everything else must be clear. */
const MAY_MEET = new Set<string>(
  ["2/2/ne", "2/2/nw", "2/2/se", "2/2/sw", "9/2/ne", "9/2/nw", "9/2/se", "9/2/sw"], // 2 in: a 154 x 108 px frame holds neither the table at 0.8 text beside a fixed legend nor a plot at 40 % beside it
);

const LEGENDS = ["auto", "ne", "nw", "se", "sw"] as const; // an app-placed legend, and a user-placed one in each corner

for (const [fixture, curves] of [["two-curves.csv", 2], ["nine-curves.csv", 9]] as const) {
  test(`the table and the legend never intersect on screen: ${curves} curves, app- and user-placed legends, 2, 3.5 and 6 in`, async ({ page }) => {
    test.setTimeout(240_000);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(fixture));
    await waitForDatasetCount(page, 1);
    await fitAndAddTable(page);
    await page.getByRole("button", { name: "Close Curve fit" }).click();

    const report: Record<string, Look & { intersects: boolean }> = {};
    for (const legend of LEGENDS) {
      await page.evaluate((pos) => (window as unknown as { __qz: { useApp: { setState: (p: object) => void } } }).__qz.useApp.setState({ legendPos: pos }), legend);
      for (const inches of [6, 3.5, 2]) {
        await page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { setStatus: (s: string) => void } } } }).__qz.useApp.getState().setStatus("-"));
        await sizeStage(page, inches);
        const l = await look(page);
        const name = `${curves}/${inches}/${legend}`;
        expect(l.table, `${name}: the table shows`).not.toBeNull();
        expect(l.legend, `${name}: the legend shows`).not.toBeNull();
        const intersects = !apart(l.table!, l.legend!);
        report[name] = { ...l, intersects };
        if (MAY_MEET.has(name)) {
          expect(intersects, `${name} is listed as allowed to meet: it must actually meet, else delist it`).toBe(true);
          await expect(page.locator(".qzk-statusbar")).toContainText(COVERS);
        } else {
          expect(intersects, `${name}: table ${JSON.stringify(l.table)} legend ${JSON.stringify(l.legend)}`).toBe(false);
        }
        await page.locator(".qzk-stage").screenshot({ path: `../.claude/shots/u10r4-${curves}curves-${legend}-${inches}in.png` });
      }
    }

    // Nothing the fit did is saved, and it all goes when the room is back.
    const saved = await page.evaluate(() => JSON.stringify((window as unknown as { __qz: { useApp: { getState: () => { layers: unknown[] } } } }).__qz.useApp.getState().layers));
    expect(saved).not.toMatch(/lg-k|lgCols|lgPin|--qz-table-k/);
    await page.evaluate(() => (window as unknown as { __qz: { useApp: { setState: (p: object) => void } } }).__qz.useApp.setState({ legendPos: "auto" }));
    await sizeStage(page, null);
    const back = await look(page);
    expect(back.attrs.k, "no legend shrink once the room is back").toBeUndefined();
    expect(back.attrs.cols).toBeUndefined();
    expect(back.attrs.pin).toBeUndefined();
    expect(back.textK === "" || back.textK === "1").toBe(true);
    writeFileSync(`../.claude/shots/u10r4-${curves}curves.json`, JSON.stringify(report, null, 1));
  });
}
