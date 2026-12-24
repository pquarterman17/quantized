// The reflectometry workspace in a desktop window of its own (plans/MULTI_WINDOW_PLAN.md step 4), the owner's main reason for the
// feature: one film at four fields, moved out through the real button, a field switched off, a value's sharing chosen from its menu,
// a real fit run there, the divider dragged, Undo, then the window closed: the main window must hold the same values, tab and fit.
// The plots must draw at the window's size and answer the pointer there. Both consoles are read.

import { expect, test, type Locator, type Page, type Request } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";
import { chooseRadiation, openDetails, selectTab, chooseIn } from "../utils/reflWs";

const SHOTS = process.env.QZ_SHOTS_DIR;
const WIN = '[data-wl-window="tool:refl-workspace"], [data-tool-window="refl-workspace"]';

async function choose(page: Page, cell: string, option: string | RegExp): Promise<void> {
  await chooseIn(page, cell, option);
}

/** Run the fit in `ui` (the window the user is looking at); the request is the main page's, which makes every fetch. */
async function runFit(ui: Page, main: Page): Promise<void> {
  let sent = false;
  const on = (r: Request): void => void (sent ||= r.method() === "POST" && r.url().endsWith("/api/reflectivity/fit/job"));
  main.on("request", on);
  await ui.getByRole("button", { name: "Run fit", exact: true }).click();
  await expect(ui.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/, { timeout: 180_000 });
  main.off("request", on);
  expect(sent, "the fit request went out").toBe(true);
}

/** Move over the plot and see its cursor follow. A plot replaced between two of these steps (a resize, the live curves arriving)
 *  has no box or no cursor yet, so the hover is tried until it holds. */
async function hover(popup: Page, id: string, message: string): Promise<void> {
  const plot = popup.getByTestId(id);
  await expect(async () => {
    const b = await plot.locator(".u-over").first().boundingBox();
    if (!b) throw new Error(`${id}: being rebuilt`);
    await popup.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.4);
    await popup.mouse.move(b.x + b.width * 0.4, b.y + b.height * 0.5, { steps: 4 });
    expect(await plot.locator(".u-cursor-x").first().evaluate((el) => (el as HTMLElement).style.transform, undefined, { timeout: 1000 }), message).not.toMatch(/-10px/);
  }).toPass({ timeout: 15_000 });
}

/** What a user reads off the workspace: tab, a value, plots on, status, fitted rows, divider width. */
async function snapshot(page: Page): Promise<Record<string, unknown>> {
  // Both snapshots are of a finished fit with three data sets on: wait for the window to show all of it before reading once.
  await expect(page.getByTestId("ws-status-chip")).toHaveAttribute("data-state", /good|poor|not-converged/);
  await expect(page.getByRole("group", { name: "Data sets" }).getByTestId("ws-plot-chip")).toHaveCount(3);
  const tab = await page.getByRole("tab", { selected: true }).first().textContent();
  const sep = await page.getByRole("separator", { name: "Width of the data and sample side" }).getAttribute("aria-valuenow");
  const status = await page.getByTestId("ws-status-chip").getAttribute("data-state");
  const chips = await page.getByRole("group", { name: "Data sets" }).getByTestId("ws-plot-chip").count();
  await selectTab(page, "Sample");
  const thickness = await page.getByLabel("Nickel thickness", { exact: true }).first().inputValue();
  await openDetails(page);
  await expect(page.getByTestId("ws-param-row").first()).toBeAttached();
  const rows = await page.getByTestId("ws-param-row").evaluateAll((els) => els.map((el) => [el.querySelector("[role=rowheader]")?.getAttribute("title") ?? "", el.querySelectorAll("[role=cell]")[0]?.textContent ?? ""]));
  await selectTab(page, tab === "Data" ? "Data" : "Sample");
  return { tab, sep, status, chips, thickness, rows };
}

/** A plot's canvas fills its box (within the plot's own axis margins). */
async function fills(plot: Locator): Promise<boolean> {
  const b = await plot.boundingBox();
  const c = await plot.locator("canvas").first().boundingBox();
  return !!b && !!c && c.width > b.width * 0.9 && c.width <= b.width + 1 && c.height > b.height * 0.8 && c.height <= b.height + 1;
}

test("the workspace in a window of its own: edit, fit, undo, close, and the main window holds the same state", async ({ page, context }) => {
  test.setTimeout(480_000);
  const errors: string[] = [];
  const watch = (p: Page, who: string) => {
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${who}: ${m.text()}`); });
    p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  };
  watch(page, "main");
  await page.setViewportSize({ width: 1440, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Reflectometry workspace…");
  await expect(page.getByTestId("ws-r-plot")).toBeVisible();
  await chooseRadiation(page, "Neutron");
  await selectTab(page, "Data");

  // Out through the real button.
  const win = page.locator(WIN);
  await expect(win).toBeVisible();
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  watch(popup, "popup");
  await popup.waitForSelector(".qzk-win-popped");
  await expect(page.locator(WIN)).toHaveCount(0);
  const [iw, ih] = await popup.evaluate(() => [innerWidth, innerHeight, screen.availWidth, screen.availHeight]);
  expect(iw, "opened wide").toBeGreaterThanOrEqual(1100);
  expect(ih).toBeGreaterThanOrEqual(700);

  // The plots draw at the window's size, again after it is resized, and answer the pointer.
  const rPlot = popup.getByTestId("ws-r-plot");
  await expect(rPlot.locator("canvas").first()).toBeVisible();
  await expect.poll(() => fills(rPlot), { timeout: 15_000 }).toBe(true);
  await popup.setViewportSize({ width: 1300, height: 840 });
  await expect.poll(() => fills(rPlot), { timeout: 15_000 }).toBe(true);
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/refl-1300x840-before-fit.png` });
  for (const id of ["ws-r-plot", "ws-residual-plot"]) {
    const plot = popup.getByTestId(id);
    if ((await plot.locator(".u-over").count()) === 0) continue; // the residual plot exists only after a fit
    await hover(popup, id, `${id}: the cursor follows the pointer over the plot`);
  }

  // Edit there: a field off, a value's sharing from its menu, a real fit.
  await popup.getByRole("switch", { name: "R4 on" }).click();
  const chips = popup.getByRole("group", { name: "Data sets" }).getByTestId("ws-plot-chip");
  await expect(chips).toHaveCount(3);
  await selectTab(popup, "Sample");
  await choose(popup, "Nickel thickness", "Fit, one value for all data");
  await runFit(popup, page);
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/refl-1300x840-after-fit.png` });
  for (const id of ["ws-r-plot", "ws-residual-plot", "ws-sld-plot"]) {
    const over = popup.getByTestId(id).locator(".u-over").first();
    if ((await over.count()) === 0) continue;
    // The plots are built again when the fit lands and when the live curves follow it (within about 1.5 s): one that is replaced
    // between two of these steps has no box or no cursor yet, so the hover is tried until it holds.
    await expect(async () => {
      const b = await over.boundingBox();
      if (!b) throw new Error(`${id}: being rebuilt`);
      await popup.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.4);
      await popup.mouse.move(b.x + b.width * 0.3, b.y + b.height * 0.5, { steps: 4 });
      expect(await popup.getByTestId(id).locator(".u-cursor-x").first().evaluate((el) => (el as HTMLElement).style.transform, undefined, { timeout: 1000 }), `${id}: hover after the fit`).not.toMatch(/-10px/);
    }).toPass({ timeout: 15_000 });
  }
  const grip = popup.getByRole("separator", { name: "Width of the data and sample side" });
  const before = Number(await grip.getAttribute("aria-valuenow"));
  const gb = (await grip.boundingBox())!;
  await popup.mouse.move(gb.x + gb.width / 2, gb.y + 80);
  await popup.mouse.down();
  await popup.mouse.move(gb.x + gb.width / 2 + 90, gb.y + 80, { steps: 6 });
  await popup.mouse.up();
  await expect.poll(async () => Number(await grip.getAttribute("aria-valuenow"))).not.toBe(before);

  // Undo takes the fit back; fit again so a fit is on show when the window closes.
  await popup.locator(".qzk-wsw-head").getByRole("button", { name: "Undo", exact: true }).click();
  await expect(popup.getByTestId("ws-param-row")).toHaveCount(0);
  await runFit(popup, page);
  const inside = await snapshot(popup);
  expect(inside.status).toMatch(/good|poor|not-converged/);
  expect(inside.chips).toBe(3);

  // Close the window (what its X does): the main window has the same values, tab and fit.
  await popup.close();
  await expect(page.locator(WIN)).toBeVisible();
  const outside = await snapshot(page);
  expect(outside).toEqual(inside);
  if (SHOTS) await page.screenshot({ path: `${SHOTS}/refl-main-after-close.png` });
  expect(errors).toEqual([]);
});

for (const [w, h] of [[1200, 800], [1700, 1000]]) {
  test(`pictures: the workspace in a ${w}x${h} window of its own, light and dark, before and after a fit`, async ({ page, context }) => {
    test.skip(!SHOTS, "pictures only when QZ_SHOTS_DIR is set");
    test.setTimeout(300_000);
    await page.setViewportSize({ width: 1440, height: 900 });
    await gotoApp(page);
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("pnr-four-fields.refl"), "text/plain");
    await waitForDatasetCount(page, 1);
    await runPaletteCommand(page, "Reflectometry workspace…");
    await expect(page.getByTestId("ws-r-plot")).toBeVisible();
    await chooseRadiation(page, "Neutron");
    const [popup] = await Promise.all([context.waitForEvent("page"), page.locator(WIN).getByRole("button", { name: /to its own window/ }).click()]);
    await popup.waitForSelector(".qzk-win-popped");
    await popup.setViewportSize({ width: w, height: h });
    const setTheme = (t: string) => page.evaluate((v) => (window as unknown as { __qz: { useApp: { getState: () => { setTheme: (x: string) => void } } } }).__qz.useApp.getState().setTheme(v), t);
    for (const theme of ["dark", "light"]) {
      await setTheme(theme);
      await popup.waitForTimeout(400);
      await popup.screenshot({ path: `${SHOTS}/refl-${w}x${h}-${theme}-before.png` });
    }
    await selectTab(popup, "Sample");
    await runFit(popup, page);
    for (const theme of ["dark", "light"]) {
      await setTheme(theme);
      await popup.waitForTimeout(400);
      await popup.screenshot({ path: `${SHOTS}/refl-${w}x${h}-${theme}-after.png` });
    }
  });
}
