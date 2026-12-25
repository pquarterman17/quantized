// What the first pixel-ratio pass left without a picture (plans/MULTI_WINDOW_PLAN.md step 5b, then the hidpi pass): notes with a halo or
// a box, shapes, measures, bubble sizes, a map with its colour bar, and the reflectometry workspace's R, residual and SLD plots with the
// layer strip and its handles. Each is drawn at 1, 1.5 and 2 in a window with the main window at 1 and at 2; the picture must be the same
// size and in the same place at every ratio (a denser screen must not make a note, a line or a handle smaller).

import { writeFileSync } from "node:fs";

import { expect, test, type Page } from "@playwright/test";

import { popOut as moveOut } from "../utils/actionBar";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { controllableRatio, expectSamePicture, installDrawSpy, moveTo, readDrawSpy, summary } from "../utils/pixelRatio";
import { runPaletteCommand } from "../utils/palette";
import { selectTab } from "../utils/reflWs";

const SHOTS = process.env.QZ_SHOTS_DIR;
test.use({ viewport: { width: 1440, height: 900 } });

// eslint-disable-next-line @typescript-eslint/no-explicit-any
type St = any; // the store, driven directly
type Q = { __qz: { useApp: { getState: () => St; setState: (p: unknown) => void } } };

async function popOut(page: Page, context: import("@playwright/test").BrowserContext, ref: string) {
  const [popup] = await Promise.all([context.waitForEvent("page"), moveOut(page.locator(ref).first())]);
  return popup;
}

/** Sweep the popup's canvas (`canvasSel`) over the ratios and hold every picture to the first. */
async function sweep(main: Page, popup: Page, name: string, canvasSel: string, overSel: string, ratios: readonly number[], mainDpr: number, spy = true) {
  for (const close of await popup.locator(".qzk-toast .qzk-toast-close").all()) await close.click().catch(() => undefined);
  const out: { r: number; s: Awaited<ReturnType<typeof summary>>; d: Awaited<ReturnType<typeof readDrawSpy>> }[] = [];
  await installDrawSpy(main); // uPlot makes its canvases in the MAIN realm, so the spy goes there
  for (const r of ratios) {
    await readDrawSpy(main, r); // forget what the last ratio drew
    await moveTo(popup, r);
    await expect.poll(async () => (await summary(popup, canvasSel, overSel)).ratio, { timeout: 20_000 }).toBeCloseTo(r, 1);
    await popup.waitForTimeout(400);
    out.push({ r, s: await summary(popup, canvasSel, overSel), d: await readDrawSpy(main, r) });
    if (SHOTS && mainDpr === 1) {
      const png = await popup.evaluate((sel) => document.querySelector<HTMLCanvasElement>(sel)!.toDataURL("image/png").split(",")[1]!, canvasSel);
      writeFileSync(`${SHOTS}/hd-${name}-${r}x${out.length}.png`, Buffer.from(png, "base64"));
    }
  }
  const base = out[0]!;
  if (spy) expect(base.d.lines.length, `${name}: the spy saw the lines drawn`).toBeGreaterThan(0);
  for (const o of out.slice(1)) {
    expectSamePicture(base.s, o.s, o.r, `${name}: ratio ${o.r} vs ${base.r}`);
    // what was drawn, in CSS px: every text at the same size and every line at the same width and dash as at the first ratio
    if (!spy) continue; // a canvas stage that scales its own context (the map) reports CSS px already: its picture is the check
    expect(o.d.fonts, `${name}: ratio ${o.r}: text sizes in CSS px`).toEqual(base.d.fonts);
    expect(o.d.lines, `${name}: ratio ${o.r}: line widths and dashes in CSS px`).toEqual(base.d.lines);
  }
}

/** Where the SLD plot's drag handles stand, in CSS px from the plot's own corner. */
async function handleBoxes(page: Page): Promise<number[][]> {
  return page.evaluate(() => {
    const p = document.querySelector<HTMLElement>('[data-testid="ws-sld-plot"]')!.getBoundingClientRect();
    return [...document.querySelectorAll<SVGGraphicsElement>(".qzk-wsh-grip, .qzk-wsh-line")].map((e) => {
      const r = e.getBoundingClientRect();
      return [r.x - p.x, r.y - p.y, r.width, r.height];
    });
  });
}

/** A plain note, a boxed one, an imported note over the curve (it gets a halo), and one of every kind of shape and measure. */
async function addObjects(page: Page): Promise<void> {
    await page.evaluate(() => {
      const q = (window as unknown as Q).__qz.useApp;
      const st = q.getState();
      st.addAnnotation(6, 2.2, "plain note");
      const boxed = st.addAnnotation(2.5, 0.6, "boxed note") as string;
      st.updateAnnotation(boxed, { frame: { pad: 4 } });
      q.setState({ annotations: [...q.getState().annotations, { id: "figann-1", x: 1.5, y: 2.1, text: "imported over the curve", dot: false }] });
      st.addShape({ kind: "arrow", x1: 7, y1: 1.2, x2: 8.5, y2: 0.4 });
      st.addShape({ kind: "line", x1: 5, y1: 3, x2: 8, y2: 3, dash: true });
      st.addShape({ kind: "rect", x1: 4, y1: 0.8, x2: 5.5, y2: 1.4 });
      st.addShape({ kind: "ellipse", x1: 8, y1: 1.5, x2: 9.5, y2: 2.2 });
      st.addShape({ kind: "distance", x1: 1, y1: 0.3, x2: 3, y2: 0.3 });
      st.addShape({ kind: "slope", x1: 3, y1: 2.0, x2: 5, y2: 1.0, triangle: true });
      st.addShape({ kind: "angle", x1: 6, y1: 0.4, x2: 8, y2: 0.9, x3: 8, y3: 0.1, arc: true });
      st.addShape({ kind: "scalebar", x1: 0.5, y1: 3.3, x2: 2.5, y2: 3.3, length: 2, orient: "h" });
      const sel = q.getState().shapes.at(-3)!.id;
      st.setSelectedShapeId(sel); // its handles show
    });
}

for (const [mainDpr, ratios] of [[1, [1, 1.5, 2, 1]], [2, [1, 2, 1]]] as const) {
  test(`notes with halo and box, shapes and measures, bubble sizes: the same picture at ${ratios.join(", ")}, main at ${mainDpr}`, async ({ page, context }) => {
    test.setTimeout(180_000);
    await controllableRatio(context, mainDpr);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("decay-err.csv"));
    await waitForDatasetCount(page, 1);
    await addObjects(page);
    const id = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows[0]!.id);
    const popup = await popOut(page, context, `[data-wl-window="plot:${id}"], [data-tool-window="plot:${id}"], .qzk-plotwin`);
    await popup.waitForSelector(".qzk-win-popped .uplot canvas");
    await sweep(page, popup, "notes-shapes", ".qzk-win-popped .uplot canvas", ".qzk-win-popped .u-over", ratios, mainDpr);
  });

  test(`bubble sizes: the same picture at ${ratios.join(", ")}, main at ${mainDpr}`, async ({ page, context }) => {
    test.setTimeout(180_000);
    await controllableRatio(context, mainDpr);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
    await waitForDatasetCount(page, 1);
    await page.evaluate(() => {
      const st = (window as unknown as Q).__qz.useApp.getState();
      st.setYKeys([0]);
      st.setSeriesStyle(0, { sizeBy: 1, marker: true, connect: false });
    });
    const id = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows[0]!.id);
    const popup = await popOut(page, context, `[data-wl-window="plot:${id}"], [data-tool-window="plot:${id}"], .qzk-plotwin`);
    await popup.waitForSelector(".qzk-win-popped .uplot canvas");
    await sweep(page, popup, "bubbles", ".qzk-win-popped .uplot canvas", ".qzk-win-popped .u-over", ratios, mainDpr);
  });

  test(`a map with its colour bar: the same picture at ${ratios.join(", ")}, main at ${mainDpr}`, async ({ page, context }) => {
    test.setTimeout(180_000);
    await controllableRatio(context, mainDpr);
    await gotoApp(page);
    await runPaletteCommand(page, "Sample gallery…");
    await page.getByRole("button", { name: "Open Intensity heat map" }).click();
    await expect.poll(() => page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows.some((w: { kind?: string }) => w.kind === "map")), { timeout: 30_000 }).toBe(true);
    await page.keyboard.press("Escape");
    const id = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows.find((w: { kind?: string }) => w.kind === "map")!.id);
    const popup = await popOut(page, context, `[data-wl-window="plot:${id}"], [data-tool-window="plot:${id}"], .qzk-plotwin`);
    await popup.waitForSelector(".qzk-win-popped canvas");
    await sweep(page, popup, "map", ".qzk-win-popped canvas", ".qzk-win-popped canvas", ratios, mainDpr, false);
  });

  test(`the reflectometry workspace: R, residual and SLD plots with the strip and handles at ${ratios.join(", ")}, main at ${mainDpr}`, async ({ page, context }) => {
    test.setTimeout(420_000);
    await controllableRatio(context, mainDpr);
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
    await waitForDatasetCount(page, 1);
    await runPaletteCommand(page, "Reflectometry workspace…");
    await expect(page.getByTestId("ws-r-plot")).toBeVisible();
    await page.getByRole("button", { name: "Run fit", exact: true }).click(); // a fit gives the residual plot and the SLD profile its handles
    await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 240_000 });
    const WIN = '[data-wl-window="tool:refl-workspace"], [data-tool-window="refl-workspace"]';
    const popup = await popOut(page, context, WIN);
    for (const id of ["ws-r-plot", "ws-residual-plot", "ws-sld-plot"]) await popup.locator(`[data-testid="${id}"] canvas`).first().waitFor({ timeout: 30_000 });
    await selectTab(popup, "Sample");
    await popup.getByTestId("ws-strip-layer").nth(1).click(); // a selected layer shows its drag handles on the strip and the SLD profile
    await expect(popup.getByTestId("ws-handles")).toBeVisible();
    const handlesAt: { r: number; h: number[][] }[] = [];
    for (const [i, r] of ratios.entries()) {
      void i;
      await moveTo(popup, r);
      await popup.waitForTimeout(800);
      handlesAt.push({ r, h: await handleBoxes(popup) });
    }
    // the handles stand on the same CSS pixels of the SLD plot at every ratio
    const h0 = handlesAt[0]!.h;
    expect(h0.length, "the SLD handles are drawn").toBeGreaterThan(2);
    for (const { r, h } of handlesAt.slice(1)) {
      expect(h.length, `ratio ${r}: the same handles`).toBe(h0.length);
      h.forEach((box, i) => box.forEach((v, j) => expect(Math.abs(v - h0[i]![j]!), `ratio ${r}: handle ${i} value ${j}`).toBeLessThanOrEqual(1.5)));
    }
    for (const id of ["ws-r-plot", "ws-residual-plot", "ws-sld-plot"]) {
      await sweep(page, popup, `refl-${id.replace("ws-", "").replace("-plot", "")}`, `[data-testid="${id}"] .uplot canvas`, `[data-testid="${id}"] .u-over`, ratios, mainDpr);
    }
    if (SHOTS) await popup.screenshot({ path: `${SHOTS}/hd-refl-popup-main${mainDpr}.png` });
  });
}

test("the MAIN window: notes, shapes and measures are the same size at 100, 125, 150 and 200 %", async ({ page, context }) => {
  test.setTimeout(180_000);
  await controllableRatio(context, 1);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("decay-err.csv"));
  await waitForDatasetCount(page, 1);
  await addObjects(page);
  const canvas = "[data-wl-window^='plot:'] .uplot canvas, .qzk-plotwin .uplot canvas";
  const over = "[data-wl-window^='plot:'] .u-over, .qzk-plotwin .u-over";
  await page.waitForSelector(canvas.split(", ")[0]!);
  await page.waitForTimeout(500);
  const toasts = page.locator(".qzk-toast .qzk-toast-close");
  for (const c of await toasts.all()) await c.click().catch(() => undefined);
  const out: { r: number; s: Awaited<ReturnType<typeof summary>>; d: Awaited<ReturnType<typeof readDrawSpy>> }[] = [];
  await installDrawSpy(page);
  for (const r of [1, 1.25, 1.5, 2, 1]) {
    await readDrawSpy(page, r);
    await moveTo(page, r);
    await expect.poll(async () => (await summary(page, canvas.split(", ")[0], over.split(", ")[0])).ratio, { timeout: 20_000 }).toBeCloseTo(r, 1);
    await page.waitForTimeout(400);
    out.push({ r, s: await summary(page, canvas.split(", ")[0], over.split(", ")[0]), d: await readDrawSpy(page, r) });
    if (SHOTS) {
      const png = await page.evaluate((sel) => document.querySelector<HTMLCanvasElement>(sel)!.toDataURL("image/png").split(",")[1]!, canvas.split(", ")[0]);
      writeFileSync(`${SHOTS}/hd-main-${r}x${out.length}.png`, Buffer.from(png, "base64"));
    }
  }
  // The first 1 is the page as loaded (no redraw: nothing changed); the last is 1 again after the others, drawn afresh: its draw is the base of what was drawn.
  const again = out.at(-1)!;
  expect(again.d.lines.length, "the spy saw the lines drawn").toBeGreaterThan(0);
  for (const o of out.slice(1, -1)) {
    expectSamePicture(out[0]!.s, o.s, o.r, `main window: ratio ${o.r} vs 1`);
    expect(o.d.fonts, `main window: ratio ${o.r}: text sizes in CSS px`).toEqual(again.d.fonts);
    expect(o.d.lines, `main window: ratio ${o.r}: line widths and dashes in CSS px`).toEqual(again.d.lines);
  }
});
