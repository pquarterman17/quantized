// Gestures on an axis strip (GUI_REDESIGN 5.1): drag the middle to pan, an end to stretch, wheel / pinch to zoom, and
// the same from the keyboard. Real pointer and wheel events in Chromium; the range is checked in the store, the Axis
// popup and the exported SVG. Set QZ_E2E_SHOTS to a folder to keep screenshots mid-gesture.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { exportFromView } from "../utils/exportView";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { openAxisPopup } from "../utils/objectPopup";
import { readSvgFigure } from "../utils/svgFigure";

type Lim = [number, number] | null;
interface View {
  xLim: Lim;
  yLim: Lim;
  y2Lim: Lim;
  history: number;
  x: [number, number];
  y: [number, number];
  y2: [number, number] | null;
}

const view = (page: Page): Promise<View> =>
  page.evaluate(() => {
    const s = (window as never as { __qz: { useApp: { getState: () => { xLim: Lim; yLim: Lim; y2Lim: Lim; history: unknown[] } } } }).__qz.useApp.getState();
    const u = (document.querySelector(".qzk-stage .uplot") as never as { __qzPlot: { scales: Record<string, { min: number; max: number }> } }).__qzPlot;
    const of = (k: string): [number, number] => [u.scales[k].min, u.scales[k].max];
    return { xLim: s.xLim, yLim: s.yLim, y2Lim: s.y2Lim, history: s.history.length, x: of("x"), y: of("y"), y2: u.scales.y2 ? of("y2") : null };
  });

const shots = process.env.QZ_E2E_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

const strip = (page: Page, key: string) => page.locator(`.qzk-stage .u-axis[data-qz-axis="${key}"]`);
const box = async (page: Page, key: string) => (await strip(page, key).boundingBox())!;
const over = async (page: Page) => (await page.locator(".qzk-stage .u-over").first().boundingBox())!;

async function open(page: Page, file = "two-channel.csv") {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
  await waitForDatasetCount(page, 1);
  await expect(strip(page, "x")).toHaveAttribute("tabindex", "0");
}

/** Press on `from`, move to `to`, (screenshot,) release. */
async function drag(page: Page, from: [number, number], to: [number, number], name?: string) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 8 });
  if (name) await shot(page, name);
  await page.mouse.up();
}

const near = (got: number, want: number, span: number) => expect(Math.abs(got - want)).toBeLessThan(Math.abs(span) * 0.01);

test("@core wheel on the X axis zooms about the cursor: one undo step, the popup and the SVG agree", async ({ page }) => {
  await open(page);
  const [start, ax, plot] = [await view(page), await box(page, "x"), await over(page)];
  const t = 0.25; // a quarter of the way along
  const at = (v: View) => v.x[0] + t * (v.x[1] - v.x[0]);
  await page.mouse.move(plot.x + t * plot.width, ax.y + ax.height / 2);
  // Three ticks in ONE task: sent one at a time, a loaded runner can put them further apart than the burst's idle
  // time (axisGestureDom's BURST_MS), which is then rightly two gestures and two undo steps.
  await page.evaluate(([x, y]) => {
    const strip = document.elementFromPoint(x, y)!;
    for (let n = 0; n < 3; n++) strip.dispatchEvent(new WheelEvent("wheel", { clientX: x, clientY: y, deltaY: -100, bubbles: true, cancelable: true }));
  }, [plot.x + t * plot.width, ax.y + ax.height / 2] as const);
  await expect.poll(async () => (await view(page)).history).toBe(start.history + 1); // one burst, one step
  const zoomed = await view(page);
  expect(zoomed.x[1] - zoomed.x[0]).toBeCloseTo((start.x[1] - start.x[0]) / 1.18 ** 3, 6);
  near(at(zoomed), at(start), zoomed.x[1] - zoomed.x[0]);
  expect(zoomed.xLim).toEqual(zoomed.x);
  expect(zoomed.y).toEqual(start.y); // that axis only
  expect(await page.evaluate(() => [window.scrollX, window.scrollY])).toEqual([0, 0]);
  await shot(page, "x-wheel");

  const popup = await openAxisPopup(page, "X");
  near(Number(await popup.getByRole("textbox", { name: "X axis From", exact: true }).inputValue()), zoomed.x[0], 200);
  near(Number(await popup.getByRole("textbox", { name: "X axis To", exact: true }).inputValue()), zoomed.x[1], 200);
  await page.keyboard.press("Escape");

  const { text } = await exportFromView(page, "svg");
  const fig = await readSvgFigure(page, text);
  for (const i of [0, 1] as const) {
    near(fig.x[i], zoomed.x[i], zoomed.x[1] - zoomed.x[0]);
    near(fig.y[i], zoomed.y[i], zoomed.y[1] - zoomed.y[0]);
    near(fig.y2![i], zoomed.y2![i], zoomed.y2![1] - zoomed.y2![0]);
  }
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await view(page)).x).toEqual(start.x);
});

test("@core drag pans one axis, an end third stretches that end, Escape cancels", async ({ page }) => {
  await open(page);
  const [start, ax, plot] = [await view(page), await box(page, "y"), await over(page)];
  const cx = ax.x + ax.width / 2;
  const y = (f: number) => plot.y + f * plot.height;
  const span = start.y[1] - start.y[0];

  // The cursor says which gesture a press would start.
  for (const [f, cursor] of [[0.1, "ns-resize"], [0.5, "grab"], [0.9, "ns-resize"]] as const) {
    await page.mouse.move(cx, y(f));
    await expect(strip(page, "y")).toHaveCSS("cursor", cursor);
  }
  await page.mouse.move((await over(page)).x + plot.width * 0.9, (await box(page, "x")).y + 10);
  await expect(strip(page, "x")).toHaveCSS("cursor", "ew-resize");

  await drag(page, [cx, y(0.5)], [cx, y(0.7)], "y-pan"); // down: the values follow the pointer
  const panned = await view(page);
  near(panned.y[0], start.y[0] + 0.2 * span, span);
  near(panned.y[1], start.y[1] + 0.2 * span, span);
  expect(panned.x).toEqual(start.x);
  expect(panned.history).toBe(start.history + 1);

  await drag(page, [cx, y(0.1)], [cx, y(0.4)], "y-stretch-top");
  const stretched = await view(page);
  expect(stretched.y[0]).toBe(panned.y[0]); // only the max moved
  expect(stretched.y[1]).toBeGreaterThan(panned.y[1]);
  expect(stretched.history).toBe(start.history + 2);

  await drag(page, [cx, y(0.95)], [cx, y(0.75)]);
  const low = await view(page);
  expect(low.y[1]).toBe(stretched.y[1]);
  expect(low.y[0]).toBeLessThan(stretched.y[0]);

  await page.mouse.move(cx, y(0.5));
  await page.mouse.down();
  await page.mouse.move(cx, y(0.2), { steps: 5 });
  await page.keyboard.press("Escape");
  await page.mouse.up();
  const cancelled = await view(page);
  expect(cancelled.y).toEqual(low.y);
  expect(cancelled.history).toBe(low.history);

  // The right axis on its own.
  const right = await box(page, "y2");
  await drag(page, [right.x + right.width / 2, y(0.5)], [right.x + right.width / 2, y(0.3)]);
  const y2 = await view(page);
  expect(y2.y2![0]).toBeLessThan(start.y2![0]);
  expect(y2.y).toEqual(low.y);

  const { text } = await exportFromView(page, "svg");
  const fig = await readSvgFigure(page, text);
  for (const i of [0, 1] as const) {
    near(fig.y[i], y2.y[i], y2.y[1] - y2.y[0]);
    near(fig.y2![i], y2.y2![i], y2.y2![1] - y2.y2![0]);
  }
  for (let n = 0; n < 4; n++) await page.keyboard.press("Control+z");
  await expect.poll(async () => (await view(page)).y2).toEqual(start.y2);
  expect((await view(page)).y).toEqual(start.y);
});

test("a log axis pans by decades and stays positive; pinch zooms the axis, not the page", async ({ page }) => {
  await open(page);
  await page.evaluate(() => (window as never as { __qz: { useApp: { setState: (p: object) => void } } }).__qz.useApp.setState({ yScale: "log" }));
  await expect.poll(async () => (await view(page)).y[0]).toBeGreaterThan(0);
  await expect(strip(page, "y")).toHaveAttribute("tabindex", "0");
  const [start, ax, plot] = [await view(page), await box(page, "y"), await over(page)];
  const cx = ax.x + ax.width / 2;
  await drag(page, [cx, plot.y + plot.height * 0.4], [cx, plot.y + plot.height * 0.65]);
  const panned = await view(page);
  expect(panned.y[1] / panned.y[0]).toBeCloseTo(start.y[1] / start.y[0], 3);
  expect(panned.y[0]).toBeGreaterThan(start.y[0]);
  await drag(page, [cx, plot.y + plot.height * 0.9], [cx, plot.y + plot.height * 0.1]); // hard stretch of the low end
  expect((await view(page)).y[0]).toBeGreaterThan(0);

  const before = await view(page);
  await page.mouse.move(cx, plot.y + plot.height / 2);
  await page.keyboard.down("Control");
  await page.mouse.wheel(0, -10);
  await page.keyboard.up("Control");
  await expect.poll(async () => (await view(page)).history).toBe(before.history + 1);
  expect((await view(page)).y[1]).toBeLessThan(before.y[1]);
  expect(await page.evaluate(() => window.visualViewport!.scale)).toBe(1);

  const { text } = await exportFromView(page, "svg");
  const now = await view(page);
  const fig = await readSvgFigure(page, text, { y: true });
  for (const i of [0, 1] as const) expect(Math.log10(fig.y[i])).toBeCloseTo(Math.log10(now.y[i]), 2);
});

test("an axis takes focus and is announced; arrows pan, +/- zoom, Home autoscales, Enter opens its popup", async ({ page }) => {
  await open(page);
  const start = await view(page);
  const x = strip(page, "x");
  await expect(x).toHaveAttribute("aria-label", /^X axis, Temperature \(K\), 0 to 200\./);
  await page.locator(".qzk-stage [aria-roledescription='2-D plot']").focus();
  await page.keyboard.press("Tab");
  await expect(x).toBeFocused();
  await shot(page, "x-focused");

  await page.keyboard.press("ArrowRight");
  await page.keyboard.press("ArrowRight");
  await expect.poll(async () => (await view(page)).history).toBe(start.history + 1); // a held key is one step
  expect((await view(page)).x[0]).toBeCloseTo(40, 6);
  await expect(page.locator("[data-axis-live]")).toHaveText(/X axis, Temperature \(K\), 40 to 240/);
  await page.keyboard.press("-");
  await expect.poll(async () => { const v = await view(page); return v.x[1] - v.x[0]; }).toBeCloseTo(236, 6);
  await page.keyboard.press("Home");
  await expect.poll(async () => (await view(page)).xLim).toBeNull();
  await expect(x).toBeFocused(); // the rebuilt plot gives focus back

  await page.keyboard.press("Tab");
  await expect(strip(page, "y")).toBeFocused();
  await page.keyboard.press("ArrowUp"); // not the global "previous dataset"
  await expect.poll(async () => (await view(page)).y[0]).toBeCloseTo(start.y[0] + 0.1 * (start.y[1] - start.y[0]), 6);

  await page.keyboard.press("Enter");
  await expect(page.getByRole("textbox", { name: "Y axis From", exact: true })).toBeVisible();
});

test("double-click still opens the axis popup, and changes no range", async ({ page }) => {
  await open(page);
  const [start, ax] = [await view(page), await box(page, "x")];
  await page.mouse.dblclick(ax.x + ax.width / 2, ax.y + ax.height / 2);
  await expect(page.getByRole("dialog", { name: /axis/i })).toBeVisible();
  expect(await view(page)).toEqual(start);
});

test("stacked panels share X: its axis zooms every panel; a panel's own Y is not offered", async ({ page }) => {
  await open(page);
  await page.evaluate(() => (window as never as { __qz: { useApp: { getState: () => { setStackMode: (on: boolean) => void } } } }).__qz.useApp.getState().setStackMode(true));
  const axes = page.locator(".qzk-stage .u-axis[data-qz-axis]");
  await expect(axes.first()).toHaveAttribute("data-qz-axis", "x");
  expect(await page.locator('.qzk-stage .u-axis[data-qz-axis="y"]').count()).toBe(0);
  const spans = () => page.evaluate(() => [...document.querySelectorAll(".qzk-stage .uplot")].map((el) => {
    const x = (el as never as { __qzPlot: { scales: { x: { min: number; max: number } } } }).__qzPlot.scales.x;
    return Math.round(x.max - x.min);
  }));
  const before = await spans();
  const ax = (await axes.last().boundingBox())!;
  await page.mouse.move(ax.x + ax.width / 2, ax.y + ax.height / 2);
  await page.mouse.wheel(0, -100);
  await expect.poll(async () => (await view(page)).xLim).not.toBeNull();
  await expect.poll(spans).toEqual(before.map((w) => Math.round(w / 1.18)));
  await shot(page, "stack-x-wheel");
});
