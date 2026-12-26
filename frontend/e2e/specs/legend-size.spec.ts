// A legend the user drags and resizes: every name whole and no scrollbar, its reorder arrows in reach of mouse and keyboard, the same box
// after undo and reopen, and, on a polar plot, an exported legend that stays beside the circle as on screen.

import { expect, test, type Page } from "@playwright/test";

import { chooseFiles } from "../utils/fileChooser";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

type State = { legendXY: number[] | null; legendSize: [number, number] | null; seriesOrder: number[] | null };
type Qz = { __qz: { useApp: { getState: () => State; setState: (s: object) => void } } };

const NAMES = ["Moment after field cooling, sample A on SrTiO3 substrate", "Moment after zero-field cooling, sample B reference", "Resistance"];

test.describe.configure({ timeout: 90_000 }); // a busy machine loads the plot's lazy parts late

async function open(page: Page, names: string[], polar = false): Promise<void> {
  await gotoApp(page);
  await page.evaluate(({ names, polar }) => {
    const time = Array.from({ length: 121 }, (_, i) => (polar ? 3 * i : i / 6 - 10));
    (window as unknown as Qz).__qz.useApp.setState({
      datasets: [{ id: "d1", name: "demo", data: { time, values: time.map((_, i) => names.map((_, k) => 1 + k * 0.1 + 0.001 * i)), labels: names, units: names.map(() => "emu"), metadata: {} } }],
      activeId: "d1", xKey: null, yKeys: names.map((_, k) => k), plotTool: "pointer", showLegend: true, polarMode: polar, legendXY: [0.3, 0.3], legendFrameXY: null, legendSize: null,
    });
  }, { names, polar });
  await expect(page.locator(".qzk-stage > .qzk-legend .it")).toHaveCount(names.length, { timeout: 30_000 });
}

const box = (page: Page) => page.locator(".qzk-stage > .qzk-legend");
const state = (page: Page) => page.evaluate((): State => {
  const { legendXY, legendSize, seriesOrder } = (window as unknown as Qz).__qz.useApp.getState();
  return { legendXY, legendSize, seriesOrder };
});

async function resize(page: Page, edge: string, dx: number, dy: number): Promise<void> {
  await expect(async () => {
    const h = (await page.locator(`.qzk-stage > .qzk-legend .qzk-legend-resize-${edge}`).boundingBox())!;
    const [x, y] = [h.x + h.width / 2, h.y + h.height / 2];
    await page.mouse.move(x, y);
    await page.mouse.down();
    await page.mouse.move(x + dx, y + dy, { steps: 6 });
    await page.mouse.up();
    await expect.poll(async () => (await state(page)).legendSize, { timeout: 1500 }).not.toBeNull();
  }).toPass({ timeout: 20_000 });
}

/** What of the box cannot be read without scrolling, and what is cut: all 0 for a box that shows its names whole. */
const hidden = (page: Page) => box(page).evaluate((el) => {
  const scrolls = [el, ...el.querySelectorAll<HTMLElement>("*")].filter((n) => /auto|scroll/.test(getComputedStyle(n).overflowX + getComputedStyle(n).overflowY));
  const r = el.getBoundingClientRect();
  return {
    across: Math.max(0, ...scrolls.map((n) => n.scrollWidth - n.clientWidth)),
    down: Math.max(0, ...scrolls.map((n) => n.scrollHeight - n.clientHeight)),
    cut: [...el.querySelectorAll<HTMLElement>(".qzk-legend-label")].filter((n) => {
      const b = n.getBoundingClientRect();
      return n.scrollHeight > n.clientHeight + 2 || n.scrollWidth > n.clientWidth + 1 || b.right > r.right + 1 || b.bottom > r.bottom + 1;
    }).length,
  };
});

test("a legend made narrow, then low, keeps every name whole and shows no scrollbar", async ({ page }) => {
  await open(page, NAMES);
  await resize(page, "e", -220, 0);
  expect(await hidden(page)).toEqual({ across: 0, down: 0, cut: 0 });
  await resize(page, "e", -600, 0); // stops at the longest word
  await resize(page, "s", 0, -600); // stops at the last row
  expect(await hidden(page)).toEqual({ across: 0, down: 0, cut: 0 });
  const [b, words] = [(await box(page).boundingBox())!, await box(page).locator(".qzk-legend-label").allTextContents()];
  expect(b.width).toBeLessThan(200);
  expect(words.join()).not.toContain("…");
});

test("a resized legend set back to Auto, with more curves than it holds, stays on the plot and scrolls", async ({ page }) => {
  await open(page, Array.from({ length: 40 }, (_, k) => `Curve ${k + 1}`));
  for (const legendPos of ["auto", "outside"]) {
    await page.evaluate((legendPos) => (window as unknown as Qz).__qz.useApp.setState({ legendXY: null, legendPos, legendSize: [200, 150] }), legendPos);
    await expect.poll(() => box(page).evaluate((el) => {
      const [r, s, c] = [el.getBoundingClientRect(), el.parentElement!.getBoundingClientRect(), el.querySelector(".qzk-legend-content")!];
      return { inside: r.top >= s.top - 1 && r.bottom <= s.bottom + 1, scrolls: c.scrollHeight > c.clientHeight && getComputedStyle(c).overflowY === "auto" };
    }), { message: legendPos }).toEqual({ inside: true, scrolls: true });
  }
});

test("the reorder arrows of a resized legend are in reach of the mouse and the keyboard", async ({ page }) => {
  await open(page, NAMES);
  await resize(page, "e", -220, 0);
  await box(page).locator(".it").nth(2).hover();
  const up = box(page).locator(".it").nth(2).locator(".qzk-legend-reorder button").first();
  await expect(up).toBeVisible();
  const [b, u] = [(await box(page).boundingBox())!, (await up.boundingBox())!];
  expect(u.x + u.width).toBeLessThanOrEqual(b.x + b.width + 1);
  await up.click();
  await expect.poll(async () => (await state(page)).seriesOrder).toEqual([0, 2, 1]);
  await box(page).locator(".it button[aria-pressed], .it [tabindex='0']").first().focus();
  await page.keyboard.press("Control+ArrowDown");
  await expect.poll(async () => (await state(page)).seriesOrder).toEqual([2, 0, 1]);
  expect(await hidden(page)).toEqual({ across: 0, down: 0, cut: 0 });
});

test("a resized legend is the same after undo, and after save and reopen", async ({ page, browser }) => {
  await open(page, NAMES);
  await resize(page, "se", -200, 60);
  const [first, at] = [await state(page), (await box(page).boundingBox())!];
  await resize(page, "w", -60, 0);
  await page.keyboard.press("Control+z");
  await expect.poll(async () => await state(page)).toEqual(first);
  const back = (await box(page).boundingBox())!;
  for (const k of ["x", "y", "width", "height"] as const) expect(Math.abs(back[k] - at[k])).toBeLessThanOrEqual(1);

  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [saved] = await Promise.all([page.waitForEvent("download"), page.getByRole("menuitem", { name: "Save as…" }).click()]);
  const path = (await saved.path())!;
  const fresh = await (await browser.newContext({ viewport: page.viewportSize() })).newPage();
  await gotoApp(fresh);
  await expect(async () => {
    await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
    await expect(fresh.getByRole("menuitem", { name: "Open…", exact: true })).toBeVisible({ timeout: 1500 });
  }).toPass({ timeout: 20_000 });
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open…", exact: true }).click(), path);
  await waitForDatasetCount(fresh, 1);
  await expect.poll(async () => (await state(fresh)).legendSize).toEqual(first.legendSize);
  expect((await state(fresh)).legendXY).toEqual(first.legendXY);
  const again = (await box(fresh).boundingBox())!;
  expect(Math.abs(again.width - at.width) + Math.abs(again.height - at.height)).toBeLessThanOrEqual(2);
  await fresh.context().close();
});

test("a legend dragged to the lower right of a polar plot is exported beside the circle, not on the curves", async ({ page }) => {
  await open(page, ["Moment A", "Moment B", "Fit"], true);
  const sent: object[] = [];
  await page.route("**/api/export/figure*", async (route) => { sent.push(route.request().postDataJSON() as object); await route.abort(); });
  const measure = () => box(page).evaluate((el) => {
    const st = el.parentElement!, r = st.getBoundingClientRect(), l = el.getBoundingClientRect(), v = (n: string) => parseFloat(st.style.getPropertyValue(`--qz-frame-${n}`));
    return { b: { x: l.left, y: l.top, width: l.width, height: l.height }, frame: { x: r.left + v("left"), y: r.top + v("top"), size: v("width"), right: r.right, bottom: r.bottom } };
  });
  // As one step, tried again: the plot lays itself out in steps after a change of mode, and a press before that misses.
  await expect(async () => {
    const { b, frame } = await measure();
    await page.waitForTimeout(150);
    expect(await measure()).toEqual({ b, frame });
    // its top left corner just outside the rim, at the lower right
    const [x, y] = [Math.min(frame.x + frame.size * 0.87, frame.right - b.width - 3), Math.min(frame.y + frame.size * 0.87, frame.bottom - b.height - 3)];
    await page.mouse.move(b.x + 4, b.y + 10);
    await page.mouse.down();
    await page.mouse.move(x + 4, y + 10, { steps: 8 });
    await page.mouse.up();
    // a dropped legend steps off the axis title, so not to the pixel
    await expect.poll(async () => { const at = (await box(page).boundingBox())!; return Math.hypot(at.x - x, at.y - y); }, { timeout: 1500 }).toBeLessThan(25);
  }).toPass({ timeout: 20_000 });
  await runPaletteCommand(page, "Copy figure");
  await expect.poll(() => sent.length).toBeGreaterThan(0);
  await page.unroute("**/api/export/figure*");
  for (const [width_in, height_in] of [[3.5, 3], [7, 5], [10, 7.5]]) {
    const near = await page.evaluate(async (body) => {
      const svg = await (await fetch("/api/export/figure", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) })).text();
      const host = document.createElement("div");
      host.style.cssText = "position:fixed;left:0;top:0;z-index:99999;background:white";
      host.innerHTML = svg.slice(svg.indexOf("<svg"));
      document.body.appendChild(host);
      try {
        const c = host.querySelector("#axes_1 > g[id^=patch_] path")!.getBoundingClientRect(), l = host.querySelector("g[id^=legend_]")!.getBoundingClientRect();
        const cx = c.left + c.width / 2, cy = c.top + c.height / 2;
        const dx = Math.min(Math.max(cx, l.left), l.right) - cx, dy = Math.min(Math.max(cy, l.top), l.bottom) - cy;
        return { reach: Math.hypot(dx, dy) / (c.width / 2), right: dx > 0, below: dy > 0 };
      } finally { host.remove(); }
    }, { ...sent[0], fmt: "svg", width_in, height_in, svg_text_as_paths: true });
    expect(near, `${width_in} in`).toMatchObject({ right: true, below: true });
    expect(near.reach, `${width_in} in`).toBeGreaterThan(0.9);
  }
});
