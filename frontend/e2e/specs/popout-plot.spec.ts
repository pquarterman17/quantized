// Multi-window plan, step 2, in a real browser: a plot rendered into a
// `window.open("")` window (the shape of a desktop window of its own) draws,
// box-zooms and resizes there, with no console error in either window. The
// plot is put there by a test-only seam (`__qz.popoutPlot`, src/harnessPopout);
// nothing in the app opens such a window yet.

import { expect, test, type Page } from "@playwright/test";

import { gotoApp } from "../utils/harness";

type Seam = {
  popoutPlot: (w: Window) => Promise<{ plotRef: { current: { width: number; scales: { x: { min: number; max: number } } } | null } }>;
};

test("a plot in a second window draws, zooms and resizes there", async ({ page, context }) => {
  const errors: string[] = [];
  const watch = (p: Page, who: string) => {
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${who}: ${m.text()}`); });
    p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  };
  watch(page, "main");
  await gotoApp(page);
  await page.waitForFunction(() => typeof (window as unknown as { __qz?: Seam }).__qz?.popoutPlot === "function");
  await page.locator("body").click({ position: { x: 5, y: 5 } }); // a user gesture, so the popup is allowed

  const [popup] = await Promise.all([
    context.waitForEvent("page"),
    page.evaluate(() => {
      const w = window.open("") as Window;
      (window as unknown as { __pop: Window }).__pop = w;
      return (window as unknown as { __qz: Seam }).__qz.popoutPlot(w).then((r) => ((window as unknown as { __r: unknown }).__r = r));
    }),
  ]);
  watch(popup, "popup");
  await popup.setViewportSize({ width: 900, height: 640 });
  await popup.waitForSelector("#qz-popout-root .uplot canvas");

  // It drew: the plot has a size and its canvas holds ink.
  const inked = await popup.evaluate(() => {
    const c = document.querySelector("#qz-popout-root canvas") as HTMLCanvasElement;
    const d = c.getContext("2d")!.getImageData(0, 0, c.width, c.height).data;
    let n = 0;
    for (let i = 3; i < d.length; i += 4) if (d[i] > 0) n++;
    return { w: c.width, n };
  });
  expect(inked.w).toBeGreaterThan(100);
  expect(inked.n).toBeGreaterThan(500);

  const state = () => page.evaluate(() => {
    const u = (window as unknown as { __r: { plotRef: { current: { width: number; scales: { x: { min: number; max: number } } } } } }).__r.plotRef.current;
    return { width: u.width, min: u.scales.x.min, max: u.scales.x.max };
  });
  const before = await state();

  // Box zoom, with a real mouse in the popup window; the release lands in the popup's own document.
  const box = (await popup.locator("#qz-popout-root .u-over").boundingBox())!;
  await popup.mouse.move(box.x + box.width * 0.2, box.y + box.height * 0.5);
  await popup.mouse.down();
  await popup.mouse.move(box.x + box.width * 0.5, box.y + box.height * 0.5, { steps: 5 });
  await popup.mouse.move(box.x + box.width * 0.6, box.y + box.height * 0.5, { steps: 5 });
  await popup.mouse.up();
  await expect.poll(async () => (await state()).max - (await state()).min).toBeLessThan((before.max - before.min) * 0.8);
  await expect(popup.locator("#qz-popout-root .u-select")).toHaveCSS("width", "0px"); // the drag ended

  // Resize: the popup's own observer re-fits the plot.
  await popup.setViewportSize({ width: 600, height: 500 });
  await expect.poll(async () => (await state()).width).toBeLessThan(before.width - 100);

  expect(errors).toEqual([]);
});
