// Multi-window plan, step 5b: several plot windows out at once, with the worksheet and the reflectometry workspace out too (four
// desktop windows beside the main one). Whichever window a press is in, that plot is THE focused plot; the Data window follows it;
// each popped plot draws its own canvas; closing the windows puts every window back.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

const SHOTS = process.env.QZ_SHOTS_DIR;
test.use({ viewport: { width: 1440, height: 900 } });

type Q = { __qz: { useApp: { getState: () => { focusedWindowId: string | null; plotWindows: { id: string; title: string }[] } } } };
type Win = Window & { __dpr: number; __fire: () => void };
const focused = (p: Page) => p.evaluate(() => (window as unknown as Q).__qz.useApp.getState().focusedWindowId);

test("two plots, the worksheet and the reflectometry workspace out together", async ({ page, context }) => {
  test.setTimeout(240_000);
  const errors: string[] = [];
  const watch = (p: Page, who: string) => {
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${who}: ${m.text()}`); });
    p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  };
  watch(page, "main");
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await runPaletteCommand(page, "New graph window");
  await expect.poll(() => page.locator('[data-wl-window^="plot:"], .qzk-plotwin').count()).toBeGreaterThanOrEqual(2);
  await page.locator(".qzk-wl-toolbar").getByRole("button", { name: "Data", exact: true }).click();

  const out = async (sel: string, name: RegExp): Promise<Page> => {
    const [popup] = await Promise.all([context.waitForEvent("page"), page.locator(sel).first().getByRole("button", { name }).click()]);
    watch(popup, "popup");
    await popup.waitForSelector(".qzk-win-popped");
    return popup;
  };
  const plotIds = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows.map((w) => w.id));
  const plotA = await out(`[data-wl-window="plot:${plotIds[0]}"], [data-tool-window="plot:${plotIds[0]}"]`, /to its own window/);
  const plotB = await out(`[data-wl-window="plot:${plotIds[1]}"], [data-tool-window="plot:${plotIds[1]}"]`, /to its own window/);
  const data = await out('[data-wl-window="data"], [data-tool-window="data"]', /to its own window/);
  const refl = await out('[data-tool-window="refl-workspace"], [data-wl-window="tool:refl-workspace"]', /to its own window/);
  expect(context.pages().length).toBe(5);
  // the desk says where the plots went, once, instead of standing empty
  await expect(page.getByText("2 plots are in windows of their own")).toBeVisible();

  // each plot draws its own canvas in its own window
  for (const p of [plotA, plotB]) await expect(p.locator(".uplot canvas, canvas").first()).toBeVisible({ timeout: 20_000 });
  await expect(data.locator('[role="grid"]')).toBeVisible();
  await expect(refl.getByTestId("ws-r-plot")).toBeVisible();

  // a press in a plot, in whichever window, makes it THE focused plot
  await plotA.locator(".qzk-win-body").first().click({ position: { x: 30, y: 30 } });
  await expect.poll(() => focused(page)).toBe(plotIds[0]);
  await plotB.locator(".qzk-win-body").first().click({ position: { x: 30, y: 30 } });
  await expect.poll(() => focused(page)).toBe(plotIds[1]);
  if (SHOTS) {
    await plotA.screenshot({ path: `${SHOTS}/multi-plotA.png` });
    await plotB.screenshot({ path: `${SHOTS}/multi-plotB.png` });
    await data.screenshot({ path: `${SHOTS}/multi-data.png` });
    await refl.screenshot({ path: `${SHOTS}/multi-refl.png` });
    await page.screenshot({ path: `${SHOTS}/multi-main.png` });
  }

  // all four closed: every window is back in the layout
  for (const p of [refl, data, plotB, plotA]) await p.close();
  await expect.poll(() => context.pages().length).toBe(1);
  await expect(page.locator('[data-wl-window="data"], [data-tool-window="data"]').first()).toBeVisible();
  await expect(page.locator(`[data-wl-window="plot:${plotIds[0]}"], .qzk-plotwin`).first()).toBeVisible();
  expect(errors).toEqual([]);
});

test("a graph in a window on a monitor of another scaling is drawn sharp there, and again when the window moves", async ({ page, context }) => {
  // Headless Chrome fires no resolution change for a real monitor move, so the window gets a controllable devicePixelRatio and
  // resolution queries (what a window moved to a monitor of another scaling does), in every window of the context.
  await context.addInitScript(() => {
    const w = window as unknown as Win;
    const base = w.devicePixelRatio;
    const fns = new Set<(e: Event) => void>();
    w.__dpr = base;
    w.__fire = () => [...fns].forEach((f) => f(new Event("change")));
    Object.defineProperty(w, "devicePixelRatio", { configurable: true, get: () => w.__dpr });
    const real = w.matchMedia.bind(w);
    w.matchMedia = (q: string) =>
      /resolution/.test(q)
        ? ({ matches: true, media: q, addEventListener: (_: string, f: (e: Event) => void) => void fns.add(f), removeEventListener: (_: string, f: (e: Event) => void) => void fns.delete(f) } as unknown as MediaQueryList)
        : real(q);
  });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "New graph window");
  const id = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows.at(-1)!.id);
  const sel = `[data-wl-window="plot:${id}"], [data-tool-window="plot:${id}"]`;
  const [popup] = await Promise.all([context.waitForEvent("page"), page.locator(sel).first().getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped canvas");
  // the ratio of the plot's canvas: device pixels per CSS pixel, on the plot's own canvas
  const ratio = () => popup.evaluate(() => {
    const c = document.querySelector<HTMLCanvasElement>(".qzk-win-popped .uplot canvas")!;
    return c.width / c.getBoundingClientRect().width;
  });
  // the window "lands on a monitor" of this scaling: its devicePixelRatio changes and its resolution query fires (see the init script)
  const moveTo = (r: number) => popup.evaluate((n) => { const w = window as unknown as Win; w.__dpr = n; w.__fire(); }, r);
  await moveTo(1);
  await expect.poll(ratio).toBeCloseTo(1, 1);
  await moveTo(2);
  await expect.poll(ratio).toBeCloseTo(2, 1); // drawn sharp at 2x, not stretched from a 1x canvas
  // (that the cursor hit-tests with the same ratio is pinned in lib/mountUPlot.pxRatio.test.ts)
  await moveTo(1.5);
  await expect.poll(ratio).toBeCloseTo(1.5, 1);
  await moveTo(1);
  await expect.poll(ratio).toBeCloseTo(1, 1);
  if (SHOTS) await moveTo(2).then(() => popup.waitForTimeout(400)).then(() => popup.screenshot({ path: `${SHOTS}/plot-at-2x.png` }));
});

test("the desk says where a graph went, and brings it back", async ({ page, context }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("decay-err.csv"));
  await waitForDatasetCount(page, 1);
  const id = await page.evaluate(() => (window as unknown as Q).__qz.useApp.getState().plotWindows[0]!.id);
  const [popup] = await Promise.all([context.waitForEvent("page"), page.locator(`[data-wl-window="plot:${id}"], [data-tool-window="plot:${id}"], .qzk-plotwin`).first().getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped canvas");
  await expect(page.getByText("1 plot is in its own window")).toBeVisible();
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/desk-plot-out.png` });
  await page.getByRole("button", { name: "Bring back" }).click();
  await expect.poll(() => context.pages().length).toBe(1);
  await expect(page.getByText("1 plot is in its own window")).toHaveCount(0);
  await expect(page.locator(".qzk-plotwin, [data-wl-window^='plot:']").first()).toBeVisible();
});
