// GUI redesign 5.3: the small bar beside a selected curve or axis. Real
// Chromium, because the promises are geometric (it does not cover what it
// edits, it follows a zoom) and about native gestures (it takes no wheel or
// drag from the plot). Set QZ_E2E_SHOTS to a folder for screenshots.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

interface Snap {
  style: { color?: string; width?: number; marker?: boolean };
  hidden: number[];
  xLim: unknown;
  yLim: unknown;
  yScale: string;
  steps: number;
  views: number;
  fitOpen: boolean;
}
type Store = {
  seriesStyles: Record<number, Snap["style"]>; hiddenChannels: number[]; xLim: unknown; yLim: unknown; yScale: string;
  history: unknown[]; viewHistory: unknown[]; curveFitOpen: boolean;
};
const state = (page: Page): Promise<Snap> =>
  page.evaluate(() => {
    const s = (window as unknown as { __qz: { useApp: { getState: () => Store } } }).__qz.useApp.getState();
    return {
      style: s.seriesStyles[0] ?? {}, hidden: s.hiddenChannels, xLim: s.xLim, yLim: s.yLim, yScale: s.yScale,
      steps: s.history.length, views: s.viewHistory.length, fitOpen: s.curveFitOpen,
    };
  });
const shots = process.env.QZ_E2E_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

const curveBar = (page: Page) => page.getByRole("toolbar", { name: "Format this curve" });
const axisBar = (page: Page) => page.getByRole("toolbar", { name: "Format this axis" });
const over = (page: Page) => page.locator(".qzk-stage .u-over").first();
const box = async (l: Locator) => (await l.boundingBox())!;

async function open(page: Page, file = "linear-ramp.csv") {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
  await waitForDatasetCount(page, 1);
  await expect(over(page)).toBeVisible();
  await page.evaluate(() => document.fonts.load("12px Arimo").then(() => undefined));
}

/** A point of the curve with the plot on top of it. The cursor marks the curve at the pointer's x, and a bar already up may
 *  lie over any part of the plot (an axis bar can sit over its middle), so look for a place where neither is covered. */
async function pointOnCurve(page: Page) {
  const onPlot = (p: { x: number; y: number }) =>
    page.evaluate(({ x, y }) => !!document.elementFromPoint(x, y)?.closest(".qzk-stage .u-over"), p);
  const o = await box(over(page));
  for (const fy of [0.5, 0.15, 0.85]) {
    for (const fx of [0.5, 0.2, 0.8]) {
      const at = { x: o.x + o.width * fx, y: o.y + o.height * fy };
      if (!(await onPlot(at))) continue;
      await page.mouse.move(at.x, at.y);
      const c = await page.locator(".qzk-stage .u-cursor-pt").first().boundingBox();
      const pt = c && { x: c.x + c.width / 2, y: c.y + c.height / 2 };
      if (pt && (await onPlot(pt))) return pt;
    }
  }
  return null;
}

/** Click the curve at such a point (see select-curve-inspector.spec.ts for why it is retried as one step). */
async function selectCurve(page: Page) {
  await expect(async () => {
    const pt = await pointOnCurve(page);
    expect(pt).not.toBeNull();
    await page.mouse.click(pt!.x, pt!.y);
    await expect(page.locator(".qzk-selection-halo")).toHaveAttribute("data-selection", /^series:/, { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await expect(curveBar(page)).toBeVisible();
}

const selectAxis = async (page: Page, axis: "x" | "y") => {
  // One retried step, as for a curve: the click handler is a lazy chunk, and the plot is rebuilt once when its font lands.
  await expect(async () => {
    const b = await box(page.locator(`.qzk-stage [data-qz-axis="${axis}"]`));
    await page.mouse.click(b.x + b.width / 2, b.y + b.height / 2);
    await expect(page.locator(".qzk-selection-halo")).toHaveAttribute("data-selection", `axis:${axis}`, { timeout: 1500 });
  }).toPass({ timeout: 15_000 });
  await expect(axisBar(page)).toBeVisible();
};

/** How many drawn points of the selected curve's halo lie under the bar (sampled along the path, in client pixels). */
const covered = (page: Page) =>
  page.evaluate(() => {
    const bar = document.querySelector(".qzk-obj-bar")!.getBoundingClientRect();
    const path = document.querySelector<SVGPathElement>(".qzk-selection-curve")!;
    const plot = document.querySelector(".qzk-stage .u-over")!.getBoundingClientRect();
    const o = path.ownerSVGElement!.getBoundingClientRect();
    const len = path.getTotalLength();
    let hits = 0;
    for (let d = 0; d <= len; d += 2) {
      const p = path.getPointAtLength(d);
      const [x, y] = [p.x + o.left, p.y + o.top];
      const drawn = x >= plot.left && x <= plot.right && y >= plot.top && y <= plot.bottom; // the halo is clipped to the plot
      if (drawn && x >= bar.left && x <= bar.right && y >= bar.top && y <= bar.bottom) hits++;
    }
    return { hits, len };
  });

test.describe("Mini-bars @core", () => {
  test("a selected curve gets a bar beside it, never on it; it styles live, one undo step each", async ({ page }) => {
    await open(page);
    await selectCurve(page);
    await shot(page, "curve-bar");
    const c = await covered(page);
    expect(c.len).toBeGreaterThan(100);
    expect(c.hits).toBe(0);
    const stage = await box(page.locator(".qzk-stage").first());
    const b = await box(curveBar(page));
    expect(b.x).toBeGreaterThanOrEqual(stage.x);
    expect(b.x + b.width).toBeLessThanOrEqual(stage.x + stage.width);

    const { steps } = await state(page);
    await curveBar(page).getByRole("combobox", { name: "Curve color" }).click();
    await page.getByRole("option", { name: "Series 4" }).click();
    await curveBar(page).getByRole("radio", { name: "Line + symbol" }).click();
    const width = curveBar(page).getByRole("combobox", { name: "Curve line width" });
    await width.fill("");
    await width.pressSequentially("3.5");
    await expect.poll(() => state(page).then((s) => s.style)).toMatchObject({ color: "--series-4", marker: true, width: 3.5 });
    expect((await state(page)).steps).toBe(steps + 3);
    await shot(page, "curve-bar-styled");
    await width.blur();
    await page.keyboard.press("Control+z");
    await expect.poll(() => state(page).then((s) => s.style.width)).toBeUndefined();

    await curveBar(page).getByRole("button", { name: "Format curve…" }).click();
    await expect(page.getByRole("dialog", { name: "Format curves" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(curveBar(page)).toBeVisible(); // Escape closed the popup only
    await page.keyboard.press("Escape");
    await expect(curveBar(page)).toHaveCount(0);
  });

  test("the bar follows a zoom, and a wheel over it zooms the plot under it", async ({ page }) => {
    await open(page);
    await selectCurve(page);
    const b = await box(curveBar(page));
    // On the bar's own padding, not on a control.
    await page.mouse.move(b.x + 2, b.y + b.height / 2);
    const before = await state(page);
    await page.mouse.wheel(0, -240);
    await expect.poll(() => state(page).then((s) => JSON.stringify(s.xLim))).not.toBe(JSON.stringify(before.xLim));
    await expect(curveBar(page)).toBeVisible();
    await expect.poll(() => covered(page).then((c) => c.hits)).toBe(0);
    await shot(page, "curve-bar-zoomed");
  });

  test("a box-zoom drag passes through the bar", async ({ page }) => {
    await open(page);
    await selectCurve(page);
    const o = await box(over(page));
    const b = await box(curveBar(page));
    const inside = { x: b.x + b.width / 2, y: b.y + b.height / 2 };
    // From a free corner of the plot, ending on the bar.
    const from = { x: o.x + o.width - 12, y: o.y + o.height - 12 };
    await page.mouse.move(from.x, from.y);
    await page.mouse.down();
    await page.mouse.move((from.x + inside.x) / 2, (from.y + inside.y) / 2, { steps: 4 });
    await page.mouse.move(inside.x, inside.y, { steps: 4 });
    await expect(curveBar(page)).toHaveAttribute("data-through", "");
    await page.mouse.up();
    await expect.poll(() => state(page).then((s) => s.xLim)).not.toBeNull();
    const lim = (await state(page)).xLim as [number, number];
    // The zoomed range starts where the pointer was let go, over the bar.
    expect(lim[0]).toBeLessThan(lim[1]);
    await expect(curveBar(page)).not.toHaveAttribute("data-through", "");
  });

  test("a selected axis: range, autoscale and log act on that axis; the numbers stay uncovered", async ({ page }) => {
    await open(page);
    await selectAxis(page, "y");
    await shot(page, "axis-bar-y");
    const strip = await box(page.locator('.qzk-stage [data-qz-axis="y"]'));
    expect((await box(axisBar(page))).x).toBeGreaterThanOrEqual(strip.x + strip.width);
    await axisBar(page).getByLabel("Y axis range, minimum").fill("1");
    await axisBar(page).getByLabel("Y axis range, maximum").fill("5");
    await axisBar(page).getByLabel("Y axis range, maximum").press("Enter");
    await expect.poll(() => state(page).then((s) => s.yLim)).toEqual([1, 5]);
    await axisBar(page).getByRole("button", { name: "Autoscale" }).click();
    await expect.poll(() => state(page).then((s) => s.yLim)).toBeNull();
    await axisBar(page).getByLabel("Y axis type").selectOption("log");
    await expect.poll(() => state(page).then((s) => s.yScale)).toBe("log");
    await expect(axisBar(page)).toBeVisible(); // the plot was rebuilt under it

    // A curve instead: the axis bar goes, the curve's comes.
    await selectCurve(page);
    await expect(axisBar(page)).toHaveCount(0);

    await selectAxis(page, "x");
    const xs = await box(page.locator('.qzk-stage [data-qz-axis="x"]'));
    const xb = await box(axisBar(page));
    expect(xb.y + xb.height).toBeLessThanOrEqual(xs.y);
    await shot(page, "axis-bar-x");
    // Escape from a field closes the bar and drops what was typed.
    await axisBar(page).getByLabel("X axis range, minimum").fill("2");
    await page.keyboard.press("Escape");
    await expect(axisBar(page)).toHaveCount(0);
    expect((await state(page)).xLim).toBeNull();
  });

  const setY = (page: Page, yLim: [number, number] | null) =>
    page.evaluate((lim) => (window as unknown as { __qz: { useApp: { setState: (s: object) => void } } }).__qz.useApp.setState({ yLim: lim }), yLim);

  test("a curve is picked with the axis bar over the middle of the plot (forced)", async ({ page }) => {
    // The bar may lie over the middle of the plot (it is put there by hand): selectCurve looks elsewhere.
    await open(page);
    await selectAxis(page, "y");
    await expect(axisBar(page)).not.toHaveAttribute("data-off", "");
    const overMiddle = await page.evaluate(() => {
      const o = document.querySelector(".qzk-stage .u-over")!.getBoundingClientRect();
      const bar = document.querySelector<HTMLElement>(".qzk-obj-bar")!;
      const s = bar.parentElement!.getBoundingClientRect();
      const [x, y] = [o.left + o.width / 2, o.top + o.height / 2];
      Object.assign(bar.style, { left: `${x - s.left - bar.offsetWidth / 2}px`, top: `${y - s.top - bar.offsetHeight / 2}px` });
      return !!document.elementFromPoint(x, y)?.closest(".qzk-obj-bar");
    });
    expect(overMiddle).toBe(true);
    await selectCurve(page);
    await expect(axisBar(page)).toHaveCount(0);
  });

  test("an axis bar placed while no curve was drawn moves off the curve when it comes back (forced)", async ({ page }) => {
    await open(page);
    // Where the curve is drawn, in client pixels, read from its halo while it is selected.
    await selectCurve(page);
    const curve = await page.evaluate(() => {
      const path = document.querySelector<SVGPathElement>(".qzk-selection-curve")!;
      const o = path.ownerSVGElement!.getBoundingClientRect();
      const len = path.getTotalLength();
      return Array.from({ length: Math.floor(len / 2) + 1 }, (_, i) => {
        const p = path.getPointAtLength(i * 2);
        return { x: p.x + o.left, y: p.y + o.top };
      });
    });
    expect(curve.length).toBeGreaterThan(50);
    await page.keyboard.press("Escape");
    await expect(curveBar(page)).toHaveCount(0);
    const under = () =>
      page.evaluate((pts) => {
        const b = document.querySelector(".qzk-obj-bar")!.getBoundingClientRect();
        return pts.filter((p) => p.x >= b.left && p.x <= b.right && p.y >= b.top && p.y <= b.bottom).length;
      }, curve);

    await setY(page, [60, 80]); // off the data (0 to 20), with labels as wide, so the plot frame stays where it is
    await selectAxis(page, "y");
    await expect(axisBar(page)).not.toHaveAttribute("data-off", "");
    expect(await under()).toBeGreaterThan(0); // the bar sits where the curve will be drawn
    await setY(page, null);
    await expect.poll(under).toBe(0);
    const strip = await box(page.locator('.qzk-stage [data-qz-axis="y"]'));
    expect((await box(axisBar(page))).x).toBeGreaterThanOrEqual(strip.x + strip.width);

    const mid = curve[curve.length >> 1]!;
    await page.mouse.click(mid.x, mid.y);
    await expect(page.locator(".qzk-selection-halo")).toHaveAttribute("data-selection", /^series:/);
    await expect(axisBar(page)).toHaveCount(0);
  });

  test("an axis drag and the axis wheel still work while its bar is up", async ({ page }) => {
    await open(page);
    await selectAxis(page, "x");
    const b = await box(page.locator('.qzk-stage [data-qz-axis="x"]'));
    const [cx, cy] = [b.x + b.width / 2, b.y + 8];
    await page.mouse.move(cx, cy);
    await page.mouse.down();
    await page.mouse.move(cx + 80, cy, { steps: 5 });
    await page.mouse.up();
    await expect.poll(() => state(page).then((s) => s.xLim)).not.toBeNull();
    const panned = JSON.stringify((await state(page)).xLim);
    await page.mouse.move(cx, cy);
    await page.mouse.wheel(0, -240);
    await expect.poll(() => state(page).then((s) => JSON.stringify(s.xLim))).not.toBe(panned);
    await expect(axisBar(page)).toBeVisible();
  });

  test("with a bar up the plot keeps its own: the data cursor, a double-click, a right-click, a legend drag onto the bar, a click on empty plot", async ({ page }) => {
    await open(page, "two-channel.csv");
    await selectCurve(page);
    const o = await box(over(page));
    const onCurve = async () => {
      await over(page).hover();
      const pt = await box(page.locator(".qzk-stage .u-cursor-pt").first());
      return { x: pt.x + pt.width / 2, y: pt.y + pt.height / 2 };
    };

    // The data cursor still follows the pointer.
    await page.mouse.move(o.x + o.width * 0.7, o.y + o.height * 0.3);
    await expect(page.locator(".qzk-stage .u-cursor-pt").first()).toBeVisible();

    // A double-click on the curve opens its popup; closing it leaves the bar.
    const at = await onCurve();
    await page.mouse.dblclick(at.x, at.y);
    await expect(page.getByRole("dialog", { name: "Format curves" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("dialog")).toHaveCount(0);
    await expect(curveBar(page)).toBeVisible();

    // A right-click on the curve opens its menu; Escape closes the menu only.
    await page.mouse.click(at.x, at.y, { button: "right" });
    await expect(page.getByRole("menu")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    await expect(curveBar(page)).toBeVisible();

    // A legend row dragged and let go over the bar: the legend lands there, and the bar moves off it and stays off the curve.
    const b = await box(curveBar(page));
    const row = await box(page.locator(".qzk-stage .qzk-legend .it[data-channel='1'] .qzk-legend-label"));
    await page.mouse.move(row.x + row.width / 2, row.y + row.height / 2);
    await page.mouse.down();
    await page.mouse.move(b.x + b.width / 2, b.y + b.height / 2, { steps: 10 });
    await page.mouse.up();
    await expect.poll(() => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { legendXY: unknown } } } }).__qz.useApp.getState().legendXY)).not.toBeNull();
    await expect(curveBar(page)).toBeVisible();
    await expect
      .poll(async () => {
        const [l, n] = [await box(page.locator(".qzk-stage .qzk-legend").first()), await box(curveBar(page))];
        return l.x < n.x + n.width && l.x + l.width > n.x && l.y < n.y + n.height && l.y + l.height > n.y;
      })
      .toBe(false);
    await expect.poll(() => covered(page).then((c) => c.hits)).toBe(0);
    await shot(page, "curve-bar-legend-dropped");

    // A click on empty plot closes the bar with the selection.
    await page.mouse.click(o.x + o.width - 20, o.y + o.height * 0.5);
    await expect(curveBar(page)).toHaveCount(0);
  });

  test("two curves: Hide and Show, Fit takes this curve, and the bar goes with another tool", async ({ page }) => {
    await open(page, "two-channel.csv");
    await expect(async () => {
      await page.locator(".qzk-stage .qzk-legend .it[data-channel='1'] .qzk-legend-label").click();
      await expect(curveBar(page)).toBeVisible({ timeout: 1500 });
    }).toPass({ timeout: 15_000 });
    await expect.poll(() => covered(page).then((c) => c.hits)).toBe(0);
    await curveBar(page).getByRole("button", { name: "Hide" }).click();
    await expect.poll(() => state(page).then((s) => s.hidden)).toEqual([1]);
    await curveBar(page).getByRole("button", { name: "Show" }).click();
    await expect.poll(() => state(page).then((s) => s.hidden)).toEqual([]);
    await curveBar(page).getByRole("button", { name: "Fit this curve…" }).click();
    await expect.poll(() => state(page).then((s) => s.fitOpen)).toBe(true);
    await page.evaluate(() => (window as never as { __qz: { useApp: { setState: (s: object) => void } } }).__qz.useApp.setState({ plotTool: "pan" }));
    await expect(curveBar(page)).toHaveCount(0);
  });

  test("keyboard: Tab reaches the bar from the plot, its controls work, and Escape gives the focus back", async ({ page }) => {
    await open(page);
    await page.getByRole("region", { name: "Selection" }).getByLabel("Select plot object").selectOption({ index: 1 });
    await expect(curveBar(page)).toBeVisible();
    await page.locator('.qzk-stage [data-qz-axis="y"]').focus();
    const inBar = () => page.evaluate(() => !!document.activeElement?.closest(".qzk-obj-bar"));
    await expect(async () => {
      await page.keyboard.press("Tab");
      expect(await inBar()).toBe(true);
    }).toPass({ timeout: 10_000, intervals: [50] });
    await expect(curveBar(page).getByRole("combobox", { name: "Curve color" })).toBeFocused();
    await page.keyboard.press("Enter");
    await page.keyboard.press("End");
    await page.keyboard.press("Enter");
    await expect.poll(() => state(page).then((s) => s.style.color)).toBe("#ffffff");
    await page.keyboard.press("Tab");
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => state(page).then((s) => [s.style.marker, s.style.width])).toEqual([true, 0]);
    await page.keyboard.press("Escape");
    await expect(curveBar(page)).toHaveCount(0);
    expect(await page.evaluate(() => !!document.activeElement?.closest(".qzk-stage"))).toBe(true);
  });
});
