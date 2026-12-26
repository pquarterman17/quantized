// The legend and title gestures (GUI_REDESIGN 5.2): drag the legend from anywhere on it (a row too), drag rows to
// reorder, the legend as one tab stop, and the "Add title" placeholder. Real pointer and keyboard events; position and
// order are checked on screen and in the exported SVG. Set QZ_E2E_SHOTS to a folder to keep mid-gesture screenshots.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { exportFromView } from "../utils/exportView";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { readSvgFigure } from "../utils/svgFigure";

interface View {
  legendXY: number[] | null; // the place, and which edges of the box it pins (lib/legendHand.ts)
  y2Keys: number[] | null;
  legendPos: string;
  seriesOrder: number[] | null;
  hiddenChannels: number[];
  seriesLabels: Record<number, string>;
  plotTitle: string;
  history: number;
}
const view = (page: Page): Promise<View> =>
  page.evaluate(() => {
    const s = (window as never as { __qz: { useApp: { getState: () => Omit<View, "history"> & { history: unknown[] } } } }).__qz.useApp.getState();
    const { legendXY, y2Keys, legendPos, seriesOrder, hiddenChannels, seriesLabels, plotTitle } = s;
    return { legendXY, y2Keys, legendPos, seriesOrder, hiddenChannels, seriesLabels, plotTitle, history: s.history.length };
  });

const shots = process.env.QZ_E2E_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

const legend = (page: Page) => page.locator(".qzk-stage > .qzk-legend");
const labels = (page: Page) => legend(page).locator(".it .qzk-legend-label");
const frameOf = async (page: Page) => (await page.locator(".qzk-stage .u-over").first().boundingBox())!;
/** The legend's top-left as fractions of the plot frame (from the top left). */
const place = async (page: Page) => {
  const [f, l] = [await frameOf(page), (await legend(page).boundingBox())!];
  return { left: (l.x - f.x) / f.width, top: (l.y - f.y) / f.height, right: (l.x + l.width - f.x) / f.width, bottom: (l.y + l.height - f.y) / f.height };
};
async function open(page: Page) {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await expect(labels(page)).toHaveCount(2);
  // The auto legend picks its corner after it has measured the drawn curves: press on it only once it stands still.
  let last = "";
  await expect.poll(async () => {
    const now = JSON.stringify(await legend(page).boundingBox());
    const same = now === last;
    last = now;
    return same;
  }, { intervals: [250] }).toBe(true);
}
async function drag(page: Page, from: [number, number], to: [number, number], name?: string) {
  await page.mouse.move(...from);
  await page.mouse.down();
  await page.mouse.move(...to, { steps: 10 });
  if (name) await shot(page, name);
  await page.mouse.up();
}
const centre = async (l: { boundingBox: () => Promise<{ x: number; y: number; width: number; height: number } | null> }): Promise<[number, number]> => {
  const b = (await l.boundingBox())!;
  return [b.x + Math.min(30, b.width / 2), b.y + b.height / 2];
};

test("@core a row dragged onto the plot moves the legend; the export puts it there; one undo step", async ({ page }) => {
  await open(page);
  const [start, f] = [await view(page), await frameOf(page)];
  await drag(page, await centre(labels(page).first()), [f.x + f.width * 0.5, f.y + f.height * 0.45], "legend-row-to-plot");
  await expect.poll(async () => (await view(page)).legendXY).not.toBeNull();
  const moved = await view(page);
  expect(moved.history).toBe(start.history + 1);
  expect(moved.seriesOrder).toBeNull(); // a move, not a reorder
  await expect(page.locator(".qzk-legend-drop-outline")).toHaveCount(0);

  const at = await place(page);
  const { text } = await exportFromView(page, "svg");
  const fig = (await readSvgFigure(page, text)).legend!;
  // The export's legend keeps matplotlib's own pad from the anchor (a few percent of the frame).
  expect(Math.abs(fig.left - at.left)).toBeLessThan(0.04);
  expect(Math.abs(fig.top - at.top)).toBeLessThan(0.05);

  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await view(page)).legendXY).toBeNull();
});

test("@core a row dropped on the Y2 band re-plots the curve there, though the band lies inside the plot frame", async ({ page }) => {
  await open(page);
  await expect.poll(async () => (await view(page)).y2Keys).toEqual([1]); // the import put Voltage on the right axis
  const framed = (await frameOf(page)).width;
  await page.evaluate(() => (window as never as { __qz: { useApp: { getState: () => { setY2Keys: (k: null) => void } } } }).__qz.useApp.getState().setY2Keys(null));
  // The plot is rebuilt: for a moment there is no frame to measure.
  await expect.poll(async () => (await frameOf(page))?.width ?? 0).toBeGreaterThan(framed); // the Y2 axis is gone
  const stage = (await page.locator(".qzk-stage").first().boundingBox())!;
  const f = await frameOf(page);
  const x = f.x + f.width - 3; // inside the frame: with no Y2 axis the gutter is a few px
  expect(x).toBeGreaterThan(stage.x + stage.width - 88); // and on the band
  await page.mouse.move(...(await centre(labels(page).filter({ hasText: "Voltage" }))));
  await page.mouse.down();
  await page.mouse.move(x, f.y + f.height * 0.4, { steps: 10 });
  // The lit band says what the drop will do.
  await expect.poll(() => page.locator(".qzk-axis-zone.y2.active").evaluate((el) => getComputedStyle(el, "::after").content)).toBe('"Plot on Y2"');
  await shot(page, "legend-row-on-y2-band");
  await page.mouse.up();
  await expect.poll(async () => (await view(page)).y2Keys).toEqual([1]);
  await expect(page.getByText("Voltage is now plotted on Y2")).toBeVisible();
  expect((await view(page)).legendXY).toBeNull();
});

test("@core dragged near a corner it snaps to that legend position and stays inside the frame", async ({ page }) => {
  await open(page);
  const f = await frameOf(page);
  const row = await centre(labels(page).first());
  const start = (await legend(page).boundingBox())!;
  // The row's pointer offset inside the box, so the box's corner is what goes near the frame's.
  const grab = [row[0] - start.x, row[1] - start.y];
  // Top right: clear of the axis bands, which take a row for re-plotting.
  await drag(page, row, [f.x + f.width - start.width - 10 + grab[0], f.y + 10 + grab[1]]);
  await expect.poll(async () => (await view(page)).legendPos).toBe("ne");
  expect((await view(page)).legendXY).toBeNull();
  const at = await place(page);
  expect(at.right).toBeLessThanOrEqual(1);
  expect(at.top).toBeGreaterThanOrEqual(0);
  const { text } = await exportFromView(page, "svg");
  const fig = (await readSvgFigure(page, text)).legend!;
  expect(fig.right).toBeGreaterThan(0.9);

  // By the box itself (a gap between the rows) there are no bands: the bottom left corner too.
  const box = (await legend(page).boundingBox())!;
  const hold: [number, number] = [box.x + 20, box.y + box.height - 4];
  await drag(page, hold, [f.x + 6 + 20, f.y + f.height - 6 - 4]);
  await expect.poll(async () => (await view(page)).legendPos).toBe("sw");
  const low = await place(page);
  expect(low.left).toBeGreaterThanOrEqual(0);
  expect(low.bottom).toBeLessThanOrEqual(1);

  // Pushed well past the frame it stands in the margin, whole on the stage and beside the axis numbers.
  const again = (await legend(page).boundingBox())!;
  await drag(page, [again.x + 20, again.y + again.height - 4], [f.x - 300, f.y - 300]);
  await expect.poll(async () => (await place(page)).left).toBeLessThan(-0.05);
  const [stage, out] = [(await page.locator(".qzk-stage").first().boundingBox())!, (await legend(page).boundingBox())!];
  expect(out.x).toBeGreaterThanOrEqual(stage.x);
  expect(out.y).toBeGreaterThanOrEqual(stage.y);
});

test("@core a row dragged onto another row reorders: the legend, the store and the export agree", async ({ page }) => {
  await open(page);
  const rows = legend(page).locator(".it[data-channel]");
  const second = (await rows.nth(1).boundingBox())!;
  await rows.nth(0).dragTo(rows.nth(1), { targetPosition: { x: 30, y: second.height - 3 } });
  await expect(labels(page)).toHaveText(["Voltage (V)", "Resistance (ohm)"]);
  expect((await view(page)).seriesOrder).toEqual([1, 0]);
  expect((await view(page)).legendXY).toBeNull();
  const { text } = await exportFromView(page, "svg");
  expect((await readSvgFigure(page, text)).legend!.labels).toEqual(["Voltage (V)", "Resistance (ohm)"]);
});

test("the legend is one tab stop: arrows, Space, Enter, Ctrl+Up and Shift+arrows", async ({ page }) => {
  await open(page);
  const toggles = legend(page).getByRole("checkbox");
  await expect(toggles.first()).toHaveAttribute("tabindex", "0");
  await expect(toggles.nth(1)).toHaveAttribute("tabindex", "-1");
  await toggles.first().focus();
  await page.keyboard.press("ArrowDown");
  await expect(toggles.nth(1)).toBeFocused();
  await shot(page, "legend-focused");
  await page.keyboard.press("Space");
  await expect.poll(async () => (await view(page)).hiddenChannels).toEqual([1]);
  await page.keyboard.press("Space");
  await expect.poll(async () => (await view(page)).hiddenChannels).toEqual([]);

  await page.keyboard.press("Enter");
  const input = page.getByTestId("inplace-text-input");
  await expect(input).toHaveValue("Voltage (V)");
  await input.fill("Probe");
  await page.keyboard.press("Enter");
  await expect(labels(page)).toHaveText(["Resistance (ohm)", "Probe"]);

  await toggles.nth(1).focus();
  await page.keyboard.press("Control+ArrowUp");
  await expect(labels(page)).toHaveText(["Probe", "Resistance (ohm)"]);
  await expect(toggles.first()).toBeFocused();

  const [before, at] = [await view(page), await place(page)];
  for (let n = 0; n < 3; n++) await page.keyboard.press("Shift+ArrowRight");
  for (let n = 0; n < 3; n++) await page.keyboard.press("Shift+ArrowDown");
  await expect.poll(async () => (await place(page)).left).toBeGreaterThan(at.left + 0.02);
  expect((await place(page)).top).toBeGreaterThan(at.top + 0.02);
  expect((await view(page)).history).toBe(before.history + 1); // one run of presses

  await page.keyboard.press("Tab"); // out of the legend, not to the next row
  expect(await page.evaluate(() => !!document.activeElement?.closest(".qzk-legend"))).toBe(false);
});

test("an untitled graph offers 'Add title' on hover or focus; it types in place and no export holds the placeholder", async ({ page }) => {
  await open(page);
  const add = page.getByRole("button", { name: "Add title" });
  await page.mouse.move(2, 2);
  await expect(add).toHaveCSS("opacity", "0");
  const blank = await exportFromView(page, "svg");
  expect(blank.text).not.toContain("Add title");

  const f = await frameOf(page);
  await page.mouse.move(f.x + f.width / 2, f.y + f.height / 2);
  await expect(add).toHaveCSS("opacity", "1");
  await shot(page, "add-title-hover");
  await page.mouse.move(2, 2);
  await add.focus();
  await page.keyboard.press("Enter");
  const input = page.getByTestId("inplace-text-input");
  await expect(input).toBeVisible();
  const before = await view(page);
  await input.fill("Run 7");
  await shot(page, "add-title-typing");
  await page.keyboard.press("Enter");
  await expect(page.locator(".qzk-stage .u-title")).toHaveText("Run 7");
  await expect(add).toHaveCount(0);
  expect((await view(page)).history).toBe(before.history + 1);
  expect((await exportFromView(page, "svg")).text).toContain("Run 7");
  await page.keyboard.press("Control+z");
  await expect.poll(async () => (await view(page)).plotTitle).toBe("");
});
