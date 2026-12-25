// Ctrl+Z reaches the zoom (GUI_REDESIGN 5.4): one order over edits and view changes of the graph in front. Real pointer,
// wheel and key events in Chromium; every wait is on the store's state.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Lim = [number, number] | null;
type Store = { xLim: Lim; yLim: Lim; datasets: unknown[]; history: unknown[]; viewHistory: unknown[]; viewFuture: unknown[]; plotTitle: string; setPlotTitle: (t: string) => void };
const read = (page: Page) =>
  page.evaluate(() => {
    const s = (window as never as { __qz: { useApp: { getState: () => Store } } }).__qz.useApp.getState();
    const u = (document.querySelector(".qzk-stage .uplot") as never as { __qzPlot: { scales: Record<string, { min: number; max: number }> } } | null)?.__qzPlot;
    return {
      xLim: s.xLim, yLim: s.yLim, datasets: s.datasets.length, edits: s.history.length, views: s.viewHistory.length, title: s.plotTitle,
      drawn: u ? [u.scales.x.min, u.scales.x.max, u.scales.y.min, u.scales.y.max] : null,
    };
  });
const over = async (page: Page) => (await page.locator(".qzk-stage .u-over").first().boundingBox())!;

/** Three wheel ticks in ONE task: a loaded runner cannot pull them apart into two bursts. */
async function wheelBurst(page: Page): Promise<void> {
  const b = await over(page);
  await page.evaluate(([x, y]) => {
    const el = document.querySelector(".qzk-stage .u-over")!;
    for (let n = 0; n < 3; n++) el.dispatchEvent(new WheelEvent("wheel", { clientX: x, clientY: y, deltaY: -100, bubbles: true, cancelable: true }));
  }, [b.x + b.width / 3, b.y + b.height / 3] as const);
}

test("@core import, box zoom, wheel, title: Ctrl+Z takes them newest first and never the import before the zooms", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-stage .u-over").first()).toBeVisible();
  const start = await read(page);
  expect(start.xLim).toBeNull();

  const b = await over(page);
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.7, { steps: 8 });
  await page.mouse.up();
  await expect.poll(async () => (await read(page)).views).toBe(1);
  const boxed = await read(page);

  await wheelBurst(page);
  await expect.poll(async () => (await read(page)).views).toBe(2);
  const wheeled = await read(page);
  await page.evaluate(() => (window as never as { __qz: { useApp: { getState: () => Store } } }).__qz.useApp.getState().setPlotTitle("mine"));

  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await read(page)).title).toBe("");
  expect((await read(page)).xLim).toEqual(wheeled.xLim);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await read(page)).drawn).toEqual(boxed.drawn);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await read(page)).drawn).toEqual(start.drawn);
  expect(await read(page)).toMatchObject({ xLim: null, yLim: null, datasets: 1 });
  // One notice for the run, naming the last of it.
  await expect(page.getByText(/^Undid: zoom/)).toHaveCount(1);
  await page.keyboard.press("Control+z");
  await waitForDatasetCount(page, 0);

  for (let i = 0; i < 4; i++) await page.keyboard.press("Control+Shift+z");
  await expect.poll(async () => (await read(page)).title).toBe("mine");
  await expect.poll(async () => (await read(page)).drawn).toEqual(wheeled.drawn);
});

test("Ctrl+Z right after the last wheel tick undoes the burst, not the import; in a text field it stays there", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.locator(".qzk-stage .u-over").first()).toBeVisible();
  const start = await read(page);
  const b = await over(page);
  // The key arrives in the same task as the ticks: well inside the 160 ms a burst waits.
  await page.evaluate(([x, y]) => {
    const el = document.querySelector(".qzk-stage .u-over")!;
    for (let n = 0; n < 3; n++) el.dispatchEvent(new WheelEvent("wheel", { clientX: x, clientY: y, deltaY: -100, bubbles: true, cancelable: true }));
    document.body.dispatchEvent(new KeyboardEvent("keydown", { key: "z", ctrlKey: true, bubbles: true, cancelable: true }));
  }, [b.x + b.width / 3, b.y + b.height / 3] as const);
  await expect(page.getByText("Undid: zoom")).toHaveCount(1);
  await expect.poll(async () => (await read(page)).drawn).toEqual(start.drawn);
  expect(await read(page)).toMatchObject({ datasets: 1, views: 0 });

  await wheelBurst(page);
  await expect.poll(async () => (await read(page)).views).toBe(1);
  const zoomed = await read(page);
  const search = page.getByPlaceholder(/Filter/).first();
  await search.fill("abc");
  await search.press("Control+z");
  expect(await read(page)).toEqual(zoomed);
});

type Win = { id: string; view: { xLim: Lim } };
type WinStore = Store & {
  focusedWindowId: string; plotWindows: Win[]; duplicateWindow: (id: string) => string; cycleWindowLinkGroup: (id: string) => void; tileWindows: () => void;
  setCellValue: (id: string, row: number, col: number, v: number) => void; setStackMode: (on: boolean) => void;
};
/** The X range of every plot on screen. */
const allX = (page: Page) =>
  page.evaluate(() => [...document.querySelectorAll(".uplot")].map((e) => {
    const { x } = (e as never as { __qzPlot: { scales: Record<string, { min: number; max: number }> } }).__qzPlot.scales;
    return [Math.round(x.min), Math.round(x.max)];
  }));
async function boxZoom(page: Page): Promise<void> {
  const b = await over(page);
  await page.mouse.move(b.x + b.width * 0.2, b.y + b.height * 0.2);
  await page.mouse.down();
  await page.mouse.move(b.x + b.width * 0.7, b.y + b.height * 0.7, { steps: 8 });
  await page.mouse.up();
}

test("a zoom of a linked graph stays on screen in both windows, and Ctrl+Z takes it back in both", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => {
    const s = (window as never as { __qz: { useApp: { getState: () => WinStore } } }).__qz.useApp.getState();
    const front = s.focusedWindowId;
    const other = s.duplicateWindow(front);
    for (const id of [front, other]) s.cycleWindowLinkGroup(id);
    s.tileWindows();
  });
  await expect.poll(() => allX(page)).toEqual([[0, 200], [0, 200]]);
  await boxZoom(page);
  await expect.poll(async () => (await read(page)).views).toBe(1);
  const [lo, hi] = (await read(page)).xLim!;
  const zoomed = [Math.round(lo), Math.round(hi)];
  // The name of the next Undo is up: whatever it renders has rendered.
  await page.getByRole("button", { name: "Edit", exact: true }).or(page.getByRole("menuitem", { name: "Edit", exact: true })).first().click();
  await expect(page.getByRole("menuitem", { name: /Undo zoom/ })).toBeVisible();
  expect(await allX(page)).toEqual([zoomed, zoomed]);
  await page.keyboard.press("Escape");
  await page.keyboard.press("Control+z");
  await expect.poll(() => allX(page)).toEqual([[0, 200], [0, 200]]);
});

test("stacked panels: Ctrl+Z takes the zoom before the edit made before it", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => {
    const s = (window as never as { __qz: { useApp: { getState: () => WinStore } } }).__qz.useApp.getState();
    s.setStackMode(true);
    s.setCellValue((s.datasets[0] as { id: string }).id, 0, 0, 99);
  });
  await expect.poll(() => allX(page)).toEqual([[0, 200], [0, 200]]);
  const { edits } = await read(page);
  await boxZoom(page);
  await expect.poll(async () => (await allX(page))[0][0]).toBeGreaterThan(0);
  await page.keyboard.press("Control+z");
  await expect.poll(() => allX(page)).toEqual([[0, 200], [0, 200]]);
  expect((await read(page)).edits).toBe(edits);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await read(page)).edits).toBe(edits - 1);
});
