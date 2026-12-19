// Measuring and sizing the plot stage for the table / legend specs: boxes, a stage of a given size, and a wait that returns only when the
// layout has gone quiet (the same boxes over consecutive samples) and FAILS, with the samples, when it never does: waiting must not hide
// a layout that keeps changing.

import { expect, type Page } from "@playwright/test";

import { runPaletteCommand } from "./palette";

export interface Box { x0: number; y0: number; x1: number; y1: number }
export interface Look { frame: Box; table: Box | null; legend: Box | null; attrs: Record<string, string | undefined>; textK: string }

export const look = (page: Page): Promise<Look> =>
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

export const apart = (a: Box, b: Box): boolean => a.x1 <= b.x0 || a.x0 >= b.x1 || a.y1 <= b.y0 || a.y0 >= b.y1;

/** The boxes as one comparable string (whole pixels: a move under one pixel is no move). */
export const boxes = (l: Look): string => JSON.stringify([l.frame, l.table, l.legend, l.attrs, l.textK], (_k, v: unknown) => (typeof v === "number" ? Math.round(v) : v));

/** Fix the stage at `w` x `h` px (null: give it back its own size). */
export const setStage = (page: Page, w: number | null, h = 0): Promise<void> =>
  page.evaluate(([W, H]) => {
    const stage = document.querySelector<HTMLElement>(".qzk-stage")!;
    for (const p of ["width", "height", "max-width", "max-height", "min-width", "min-height"]) stage.style.removeProperty(p);
    if (W !== null) Object.assign(stage.style, { width: `${W}px`, height: `${H}px`, maxWidth: `${W}px`, maxHeight: `${H}px`, minWidth: "0", minHeight: "0" });
  }, [w, h] as const);

/** Stamp the plot's frame element; a plot rebuilt later has a new element and no stamp. */
export const stampPlot = (page: Page): Promise<void> => page.evaluate(() => { document.querySelector<HTMLElement>(".u-over")!.dataset.stamp = "kept"; });
export const plotKept = (page: Page): Promise<boolean> => page.evaluate(() => document.querySelector<HTMLElement>(".u-over")?.dataset.stamp === "kept");

/** Wait until `quiet` consecutive samples (`every` ms apart) show the same boxes; fail with the last samples after `timeoutMs`. */
export async function waitStable(page: Page, what: string, { quiet = 6, every = 100, timeoutMs = 10_000 } = {}): Promise<Look> {
  const seen: string[] = [];
  let run = 0;
  let last = "";
  let l = await look(page);
  const t0 = Date.now();
  while (Date.now() - t0 < timeoutMs) {
    await page.waitForTimeout(every);
    l = await look(page);
    const now = boxes(l);
    run = now === last ? run + 1 : 0;
    if (now !== last) seen.push(now);
    last = now;
    if (run >= quiet) return l;
  }
  throw new Error(`${what}: the layout never went quiet in ${timeoutMs} ms; last distinct states:\n${seen.slice(-6).join("\n")}`);
}

/** The stage sized so its FRAME is about `inches` x 0.8 wide at 96 px/in (a 0.7 aspect); null gives the stage its own size back. */
export async function sizeStage(page: Page, inches: number | null): Promise<void> {
  if (inches === null) { await setStage(page, null); await waitStable(page, "own size"); return; }
  const target = Math.round(inches * 96 * 0.8);
  let width = target + 200;
  let height = Math.round(target * 0.7) + 200;
  for (let i = 0; i < 5; i++) {
    await setStage(page, width, height);
    const got = (await waitStable(page, `${inches} in, step ${i}`)).frame;
    width += target - (got.x1 - got.x0);
    height += Math.round(target * 0.7) - (got.y1 - got.y0);
  }
  await setStage(page, width, height);
  await waitStable(page, `${inches} in`);
}

export async function fitAndAddTable(page: Page): Promise<void> {
  await runPaletteCommand(page, "Curve fit…");
  const panel = page.locator(".qzk-win").filter({ has: page.getByText("Curve fit", { exact: true }) });
  await panel.getByRole("button", { name: "Fit", exact: true }).click();
  await expect(panel.getByRole("cell", { name: "reduced χ²", exact: true })).toBeVisible({ timeout: 15_000 });
  await panel.getByText("Results table on graph", { exact: true }).click();
  await panel.getByRole("button", { name: "Add results table to graph" }).click();
  await expect(page.locator("[data-layer-kind=table]")).toBeVisible();
}
