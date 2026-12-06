// Type-in-place text (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): a double-click on a text object on the plot types it
// where it is drawn. Enter commits it as ONE undo step, Escape cancels, a click away commits; Alt+double-click, right-click >
// Properties… and the box's "More…" button open the object's full popup. Real Chromium: the hit boxes are canvas geometry.
// Set QZ_E2E_SHOTS to a folder to also write a screenshot of each box open and after its commit.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Q = { __qz: { useApp: { getState: () => { xAxisLabel: string; yAxisLabel: string; seriesLabels: Record<number, string>; history: unknown[] } } } };
const state = <T,>(page: Page, pick: (s: Q["__qz"]["useApp"] extends { getState: () => infer S } ? S : never) => T) =>
  page.evaluate((src) => new Function("s", `return (${src})(s)`)(((window as unknown) as Q).__qz.useApp.getState()) as T, pick.toString());
const shots = process.env.QZ_E2E_SHOTS;
const shot = async (page: Page, name: string) => { if (shots) await page.screenshot({ path: `${shots}/${name}.png` }); };

/** Open the two-channel fixture and wait until the canvas titles are drawn by the plugin (hover shows its "move" cursor). */
async function openPlot(page: Page) {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  const plot = page.locator(".qzk-stage .uplot").first();
  await expect(plot).toBeVisible();
  const over = (await page.locator(".qzk-stage .u-over").first().boundingBox())!;
  const root = (await plot.boundingBox())!;
  const yTitle = { x: root.x + 21, y: over.y + over.height / 2 };
  const xTitle = { x: over.x + over.width / 2, y: over.y + over.height + 43 };
  await expect.poll(async () => { await page.mouse.move(yTitle.x, yTitle.y); return plot.evaluate((el) => (el as HTMLElement).style.cursor); }, { timeout: 15_000 }).toBe("move");
  return { yTitle, xTitle, over };
}
const box = (page: Page) => page.getByTestId("inplace-text-input");

test("double-click the Y title: type, Enter commits one undo step, undo restores", async ({ page }) => {
  const { yTitle } = await openPlot(page);
  const before = await state(page, (s) => s.yAxisLabel);
  const steps = await state(page, (s) => s.history.length);
  await page.mouse.dblclick(yTitle.x, yTitle.y);
  await expect(box(page)).toBeVisible();
  await expect(box(page)).toHaveValue(/Resistance/); // the title as drawn, all of it selected
  await shot(page, "y-title-open");
  await page.keyboard.type("Sample resistance (ohm)");
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeHidden();
  await expect.poll(() => state(page, (s) => s.yAxisLabel)).toBe("Sample resistance (ohm)");
  expect(await state(page, (s) => s.history.length)).toBe(steps + 1);
  await shot(page, "y-title-committed");
  await page.keyboard.press("Control+z");
  await expect.poll(() => state(page, (s) => s.yAxisLabel)).toBe(before);
});

test("Escape cancels the box and a click away commits it", async ({ page }) => {
  const { xTitle } = await openPlot(page);
  await page.mouse.dblclick(xTitle.x, xTitle.y);
  await expect(box(page)).toBeVisible();
  await page.keyboard.type("Never kept");
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();
  expect(await state(page, (s) => s.xAxisLabel)).toBe("");
  await page.mouse.dblclick(xTitle.x, xTitle.y);
  await page.keyboard.type("Temperature, kelvin");
  await page.locator(".qzk-library").click({ position: { x: 20, y: 400 } }); // click away
  await expect.poll(() => state(page, (s) => s.xAxisLabel)).toBe("Temperature, kelvin");
});

test("double-click a legend row: only that row's label changes", async ({ page }) => {
  await openPlot(page);
  const labels = page.locator(".qzk-legend .it .qzk-legend-label");
  await labels.nth(1).dblclick();
  await expect(box(page)).toHaveValue("Voltage (V)");
  await shot(page, "legend-row-open");
  await page.keyboard.type("Probe voltage");
  await page.keyboard.press("Enter");
  await expect(labels.nth(1)).toHaveText("Probe voltage");
  await expect(labels.nth(0)).toHaveText("Resistance (ohm)");
  expect(await state(page, (s) => s.seriesLabels)).toEqual({ 1: "Probe voltage" });
  await shot(page, "legend-row-committed");
});

test("Alt+double-click, right-click > Properties… and More… open the popup", async ({ page }) => {
  const { yTitle } = await openPlot(page);
  await page.mouse.dblclick(yTitle.x, yTitle.y);
  await expect(box(page)).toBeVisible(); // the box is a lazy chunk: wait for it before cancelling
  await page.keyboard.press("Escape");
  await expect(box(page)).toBeHidden();
  await page.keyboard.down("Alt");
  await page.mouse.dblclick(yTitle.x, yTitle.y);
  await page.keyboard.up("Alt");
  const dialog = page.getByRole("dialog");
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.mouse.click(yTitle.x, yTitle.y, { button: "right" });
  await page.getByRole("menuitem", { name: "Properties…" }).click();
  await expect(dialog).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();

  await page.mouse.dblclick(yTitle.x, yTitle.y);
  await page.keyboard.type("Typed first");
  await page.getByTestId("inplace-text-more").click();
  await expect(dialog).toBeVisible(); // the popup opens
  expect(await state(page, (s) => s.yAxisLabel)).toBe("Typed first"); // after committing what was typed
  await shot(page, "more-popup");
});
