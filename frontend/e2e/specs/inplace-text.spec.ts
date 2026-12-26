// Type-in-place text (plans/OBJECT_EDITOR_CONTRACT.md, "In-place text"): a double-click on a text object on the plot types it
// where it is drawn. Enter commits it as ONE undo step, Escape cancels, a click away commits; Alt+double-click, right-click >
// Properties… and the box's "More…" button open the object's full popup. Real Chromium: the hit boxes are canvas geometry.
// Set QZ_E2E_SHOTS to a folder to also write a screenshot of each box open and after its commit.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { chooseFiles } from "../utils/fileChooser";
import { fixturePath } from "../utils/fixtures";
import fs from "node:fs";
import path from "node:path";

import { exportFromView } from "../utils/exportView";
import { runPaletteCommand } from "../utils/palette";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Snap = { xAxisLabel: string; yAxisLabel: string; seriesLabels: Record<number, string>; history: number };
/** The few store fields these journeys read, taken in the page; `pick` runs here, in Node (no code is sent to the page). */
const state = async <T,>(page: Page, pick: (s: Snap) => T): Promise<T> =>
  pick(
    await page.evaluate((): Snap => {
      const s = (window as never as { __qz: { useApp: { getState: () => Omit<Snap, "history"> & { history: unknown[] } } } }).__qz.useApp.getState();
      return { xAxisLabel: s.xAxisLabel, yAxisLabel: s.yAxisLabel, seriesLabels: s.seriesLabels, history: s.history.length };
    }),
  );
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
  const steps = await state(page, (s) => s.history);
  await page.mouse.dblclick(yTitle.x, yTitle.y);
  await expect(box(page)).toBeVisible();
  await expect(box(page)).toHaveValue(/Resistance/); // the title as drawn, all of it selected
  await shot(page, "y-title-open");
  await page.keyboard.type("Sample resistance (ohm)");
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeHidden();
  await expect.poll(() => state(page, (s) => s.yAxisLabel)).toBe("Sample resistance (ohm)");
  expect(await state(page, (s) => s.history)).toBe(steps + 1);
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
  // measured: the box and its More… button stay inside the plot window, never over the Style panel
  const stage = (await page.locator(".qzk-stage").first().boundingBox())!;
  for (const id of ["inplace-text-input", "inplace-text-more"]) {
    const b = (await page.getByTestId(id).boundingBox())!;
    expect(b.x).toBeGreaterThanOrEqual(stage.x);
    expect(b.x + b.width).toBeLessThanOrEqual(stage.x + stage.width);
    expect(b.y).toBeGreaterThanOrEqual(stage.y);
    expect(b.y + b.height).toBeLessThanOrEqual(stage.y + stage.height);
  }
  await page.keyboard.type("Probe voltage");
  await page.keyboard.press("Enter");
  await expect(labels.nth(1)).toHaveText("Probe voltage");
  await expect(labels.nth(0)).toHaveText("Resistance (ohm)");
  expect(await state(page, (s) => s.seriesLabels)).toEqual({ 1: "Probe voltage" });
  await shot(page, "legend-row-committed");
});

test("Alt+double-click, right-click > Format axis… and More… open the popup", async ({ page }) => {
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
  await page.getByRole("menuitem", { name: "Format axis…" }).click();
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

test("in another tool a double-click on the title does what it always did: the Axis popup", async ({ page }) => {
  const { yTitle } = await openPlot(page);
  await page.evaluate(() => (window as never as { __qz: { useApp: { setState: (s: object) => void } } }).__qz.useApp.setState({ plotTool: "zoom" }));
  await page.mouse.dblclick(yTitle.x, yTitle.y);
  await expect(page.getByRole("dialog")).toBeVisible();
  await expect(box(page)).toHaveCount(0);
});

test("the export carries the edited Y title and legend row", async ({ page }) => {
  const { yTitle } = await openPlot(page);
  await page.mouse.dblclick(yTitle.x, yTitle.y);
  await expect(box(page)).toBeVisible();
  await page.keyboard.type("Edited Y");
  await page.keyboard.press("Enter");
  await page.locator(".qzk-legend .it .qzk-legend-label").nth(1).dblclick();
  await expect(box(page)).toBeVisible();
  await page.keyboard.type("Edited legend");
  await page.keyboard.press("Enter");
  await expect.poll(() => state(page, (s) => s.yAxisLabel)).toBe("Edited Y");
  const svg = await exportFromView(page, "svg");
  expect(svg.text).toContain("Edited Y");
  expect(svg.text).toContain("Edited legend");
  if (shots) await exportFromView(page, "png").then((r) => import("node:fs").then((fs) => fs.writeFileSync(`${shots}/export-edited.png`, r.bytes)));
});

test("a statistics page: a category tick is renamed (the level's name), the data cells are not", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("anneal-long-levels.csv"));
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => (window as never as { __qz: { useApp: { getState: () => { setStatMode: (b: boolean) => void } } } }).__qz.useApp.getState().setStatMode(true));
  const host = page.getByTestId("stat-canvas-host");
  await expect(host).toBeVisible();
  const b = (await host.boundingBox())!;
  const levels = () => page.evaluate(() => JSON.stringify((window as never as { __qz: { useApp: { getState: () => { datasets: { data: { cat_levels?: unknown; values: number[][] } }[] } } } }).__qz.useApp.getState().datasets[0].data.cat_levels));
  const before = await levels();
  const values = () => page.evaluate(() => JSON.stringify((window as never as { __qz: { useApp: { getState: () => { datasets: { data: { values: number[][] } }[] } } } }).__qz.useApp.getState().datasets[0].data.values));
  const v0 = await values();
  // the first tick label sits under the plot, left of centre: find it by sweeping the strip until a box opens
  let opened = false;
  for (let y = b.y + b.height - 70; y < b.y + b.height - 15 && !opened; y += 14) {
    for (let x = b.x + 80; x < b.x + b.width && !opened; x += 50) {
      await page.mouse.dblclick(x, y);
      opened = (await box(page).count()) > 0 && !(await box(page).getAttribute("aria-label"))?.includes("title");
      if (!opened && (await box(page).count()) > 0) await page.keyboard.press("Escape");
    }
  }
  expect(opened).toBe(true);
  await shot(page, "stat-tick-open");
  await page.keyboard.type("Lot Alpha");
  await page.keyboard.press("Enter");
  await expect.poll(levels).not.toBe(before);
  expect(await levels()).toContain("Lot Alpha");
  expect(await values()).toBe(v0);
  await shot(page, "stat-tick-committed");
});

// Owner decision 2026-12-06: a NUMBER tick label opens the Axis popup on its Tick labels tab (Origin's behaviour); text still types in place.
const tabSelected = (page: Page) => page.getByRole("dialog").getByRole("tab", { selected: true });

test("double-click a number tick label: the Axis popup opens on Tick labels, no text box; the title still types in place", async ({ page }) => {
  const { over, yTitle } = await openPlot(page);
  const dialog = page.getByRole("dialog");
  await page.mouse.dblclick(over.x + over.width * 0.3, over.y + over.height + 18); // X numbers, under the plot
  await expect(dialog).toBeVisible();
  await expect(tabSelected(page)).toHaveText("Labels");
  await expect(dialog.getByRole("checkbox", { name: "X axis Show tick labels" })).toBeEnabled();
  await shot(page, "number-tick-x-popup");
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  await page.mouse.dblclick(over.x - 22, over.y + over.height * 0.4); // Y numbers, left of the plot
  await expect(dialog).toBeVisible();
  await expect(tabSelected(page)).toHaveText("Labels");
  await expect(dialog.getByRole("checkbox", { name: "Y axis Show tick labels" })).toBeEnabled();
  await page.keyboard.press("Escape");
  await expect(dialog).toBeHidden();
  expect(await box(page).count()).toBe(0);
  await page.mouse.dblclick(yTitle.x, yTitle.y); // the title beside the numbers: typed in place, as before
  await expect(box(page)).toBeVisible();
});

test("a statistics page: the number axis opens the popup (first tab, its Tick labels tab is greyed out there); a category tick types", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("anneal-long-levels.csv"));
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => (window as never as { __qz: { useApp: { getState: () => { setStatMode: (b: boolean) => void } } } }).__qz.useApp.getState().setStatMode(true));
  const host = page.getByTestId("stat-canvas-host");
  await expect(host).toBeVisible();
  const b = (await host.boundingBox())!;
  await expect.poll(async () => { await page.mouse.dblclick(b.x + 34, b.y + b.height * 0.45); return page.getByRole("dialog").count(); }, { timeout: 15_000 }).toBe(1);
  await expect(tabSelected(page)).toHaveText("Scale & text");
  expect(await box(page).count()).toBe(0);
});

// A real multi-panel Origin page, from the private corpus (skipped where `../test-data` is absent): the soil project's Graph20, three
// panels (a), (b), (c). Its violin panels are statistics panels (not interactive by design, and they read no per-panel title), so the
// texts typed in place here are the page labels; the page export must carry the edited one.
const corpus = (): string => { // `test-data` beside the repo (a worktree sits deeper: walk up to it)
  for (let dir = import.meta.dirname; path.dirname(dir) !== dir; dir = path.dirname(dir)) if (fs.existsSync(path.join(dir, "test-data"))) return path.join(dir, "test-data");
  return path.resolve(import.meta.dirname, "../../../test-data");
};
const SOIL = path.join(corpus(), "origin/public/2021555811-hub_UAV-Soil-Moisture-Systematic-Review/origin/soil deep.opju");
test("a multi-panel Origin page: a page label is typed in place", async ({ page }) => {
  test.skip(!fs.existsSync(SOIL), "the soil project is not in ../test-data");
  test.setTimeout(120_000);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), SOIL, "application/octet-stream");
  await page.getByPlaceholder(/Filter/).first().fill("Graph20");
  await page.locator(".qzk-library").getByText("Graph20", { exact: true }).first().dblclick({ timeout: 60_000 });
  await expect(page.locator(".qzk-spatial-panel")).toHaveCount(3, { timeout: 30_000 });
  const label = page.locator('[data-page-label$=":2"], [data-page-label]').filter({ hasText: "(c)" }).first();
  await label.dblclick();
  await expect(box(page)).toHaveValue("(c)");
  await shot(page, "page-label-open");
  await page.keyboard.type("(c) RMSE");
  await page.keyboard.press("Enter");
  await expect(page.locator("[data-page-label]").filter({ hasText: "(c) RMSE" })).toHaveCount(1);
  await shot(page, "page-label-committed");
  // "Export imported Origin page…" refuses THIS page (its (a) panel is a pie the export cannot draw), so the export is checked on the X-Y plot above.
  await runPaletteCommand(page, "Export imported Origin page…");
  await expect(page.locator(".qzk-toast", { hasText: "export page" })).toBeVisible();
});

test("the plot title on two lines: Shift+Enter breaks it, the box holds it whole, export and reopen keep it", async ({ page, browser }) => {
  await openPlot(page);
  await page.getByRole("button", { name: "Add title" }).click({ force: true });
  await expect(box(page)).toBeVisible();
  const first = "Resistance of the cooled sample measured while the field was swept slowly upwards and then down again";
  await page.keyboard.type(first);
  await page.keyboard.press("Shift+Enter");
  await page.keyboard.type("second line, 300 K");
  // the whole text is in sight while it is typed, and the box stays in the window
  const fit = await box(page).evaluate((el) => ({ sw: el.scrollWidth - el.clientWidth, sh: el.scrollHeight - el.clientHeight, r: el.getBoundingClientRect().toJSON(), w: innerWidth }));
  expect(fit.sw).toBeLessThanOrEqual(1);
  expect(fit.sh).toBeLessThanOrEqual(1);
  expect(fit.r.left).toBeGreaterThanOrEqual(0);
  expect(fit.r.right).toBeLessThanOrEqual(fit.w);
  await shot(page, "title-typing");
  const steps = await state(page, (s) => s.history);
  await page.keyboard.press("Enter");
  await expect(box(page)).toBeHidden();
  const title = page.locator(".qzk-stage .u-title");
  await expect.poll(() => title.textContent()).toBe(`${first}\nsecond line, 300 K`);
  expect(await state(page, (s) => s.history)).toBe(steps + 1);
  await shot(page, "title-screen");
  await title.dblclick();
  await expect(box(page)).toHaveValue(`${first}\nsecond line, 300 K`);
  await shot(page, "title-reopened");
  await page.keyboard.press("Escape");
  const out = await exportFromView<{ title: string }>(page, "png");
  expect(out.body.title).toBe(`${first}\nsecond line, 300 K`);
  if (shots) fs.writeFileSync(path.join(shots, "title-export.png"), out.bytes);
  await page.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  const [download] = await Promise.all([page.waitForEvent("download"), page.getByText("Save as…", { exact: true }).click()]);
  const fresh = await (await browser.newContext()).newPage();
  await gotoApp(fresh);
  await fresh.locator(".qzk-menubar").getByText("File", { exact: true }).click();
  await chooseFiles(fresh, () => fresh.getByRole("menuitem", { name: "Open…", exact: true }).click(), (await download.path())!);
  await waitForDatasetCount(fresh, 1);
  await expect.poll(() => fresh.locator(".qzk-stage .u-title").textContent()).toBe(`${first}\nsecond line, 300 K`);
  await fresh.context().close();
});
