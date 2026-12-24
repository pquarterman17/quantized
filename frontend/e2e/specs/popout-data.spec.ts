// Multi-window plan, step 5a: the Data window (the worksheet) in a desktop window of its own, beside the plot that stays in the
// main window. A change made in one window shows in the other at once (the state is one store); the layout keeps the Data
// window's place while it is out; closing the window brings it back where it was. Both consoles are read.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const SHOTS = process.env.QZ_SHOTS_DIR;
test.use({ viewport: { width: 1440, height: 900 } });

type Q = { __qz: { useApp: { getState: () => { datasets: { id: string; name: string; excludedRows?: number[] }[]; activeId: string | null; windowLayout: { placements: Record<string, unknown> } } } } };
const state = (page: Page) => page.evaluate(() => { const s = (window as unknown as Q).__qz.useApp.getState(); return { names: s.datasets.map((d) => d.name), active: s.activeId, excluded: s.datasets.map((d) => d.excludedRows ?? []), data: JSON.stringify(s.windowLayout.placements.data) }; });

test("the Data window out beside its plot: a row excluded there shows in the graph window, the layout keeps its place", async ({ page, context }) => {
  const errors: string[] = [];
  const watch = (p: Page, who: string) => {
    p.on("console", (m) => { if (m.type() === "error") errors.push(`${who}: ${m.text()}`); });
    p.on("pageerror", (e) => errors.push(`${who}: ${e.message}`));
  };
  watch(page, "main");
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator(".qzk-wl-toolbar").getByRole("button", { name: "Data", exact: true }).click();
  const win = page.locator('[data-wl-window="data"]');
  await expect(win.locator('[role="grid"]')).toBeVisible();
  const placed = (await state(page)).data;

  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  watch(popup, "popup");
  await popup.waitForSelector(".qzk-win-popped");
  await expect(popup.locator('[role="grid"]')).toBeVisible();
  await expect(page.locator('[data-wl-window="data"]')).toHaveCount(0);
  await expect(page.locator(".qzk-stage .u-over, .qzk-wl-frame .u-over").first()).toBeVisible(); // the plot stays
  expect((await state(page)).data, "the layout keeps the Data window's place while it is out").toBe(placed);
  expect(await popup.title()).toMatch(/data/i);

  // A row excluded in the popup is excluded for the whole app, at once.
  const row = popup.locator('[role="row"]').nth(3);
  await row.locator('[role="rowheader"]').click();
  await row.click({ button: "right" });
  await popup.locator(".qzk-ctx").getByRole("menuitem", { name: "Mask row", exact: true }).click();
  await expect.poll(async () => (await state(page)).excluded[0].length).toBeGreaterThan(0);
  await expect(page.locator(".qzk-wl-frame").getByText(/\(left out\)/).first()).toBeVisible(); // the plot in the main window shows the masked row at once, and the selected row

  // A second dataset chosen in the Library of the main window shows in the Data window out there.
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("Raman_Si_graphite.txt"));
  await waitForDatasetCount(page, 2);
  const second = (await state(page)).names.find((n) => /Raman/i.test(n))!;
  await page.locator(".qzk-library").getByText(second, { exact: false }).first().click();
  // the worksheet in the window shows the second dataset: its column names and row count (not its name in a notice, which
  // used to be repeated in every window)
  await expect(popup.getByText("Raman shift").first()).toBeVisible();
  await expect(popup.getByText("2000 rows")).toBeVisible();
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/data-out.png` });

  // The window closed: the Data window is back docked where it was.
  await popup.close();
  await expect(page.locator('[data-wl-window="data"]')).toBeVisible();
  expect((await state(page)).data).toBe(placed);
  expect(errors).toEqual([]);
});

test("the Analysis window goes out and comes back where it was", async ({ page, context }) => {
  const errors: string[] = [];
  page.on("console", (m) => { if (m.type() === "error") errors.push(m.text()); });
  page.on("pageerror", (e) => errors.push(e.message));
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator(".qzk-wl-toolbar").getByRole("button", { name: "Analysis", exact: true }).click();
  const win = page.locator('[data-wl-window="analysis"]');
  await expect(win).toBeVisible();
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped");
  await expect(page.locator('[data-wl-window="analysis"]')).toHaveCount(0);
  expect(await popup.title()).toMatch(/analysis/i);
  await popup.locator(".qzk-win-popout").click(); // Bring back (the guide has a button of its own that says back)
  await expect(page.locator('[data-wl-window="analysis"]')).toBeVisible();
  expect(errors).toEqual([]);
});

test("a toast shows in the window in use only, over no data, and moves with the focus", async ({ page, context }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator(".qzk-wl-toolbar").getByRole("button", { name: "Data", exact: true }).click();
  const win = page.locator('[data-wl-window="data"]');
  const [popup] = await Promise.all([context.waitForEvent("page"), win.getByRole("button", { name: /to its own window/ }).click()]);
  await popup.waitForSelector(".qzk-win-popped");
  await popup.locator(".qzk-win-body").first().click({ position: { x: 4, y: 4 } }); // the popup is the window in use
  await page.evaluate(() => (window as unknown as { __qz: { toast: (m: string, k?: string) => void } }).__qz.toast("A notice for the window in use", "info"));
  const notice = (p: Page) => p.getByText("A notice for the window in use");
  await expect(notice(popup)).toBeVisible();
  await expect(notice(page)).toHaveCount(0);
  // over no data: the toast ends above the content, which ends above the toast
  const [t, content] = await Promise.all([notice(popup).boundingBox(), popup.locator(".qzk-win-popped").boundingBox()]);
  expect(t!.y).toBeGreaterThanOrEqual(content!.y + content!.height - 1);
  if (SHOTS) await popup.screenshot({ path: `${SHOTS}/toast-in-popup.png` });
  // the focus moves to the main window: the toast goes with it
  await page.locator(".qzk-library").click({ position: { x: 20, y: 200 } });
  await expect(notice(page)).toBeVisible();
  await expect(notice(popup)).toHaveCount(0);
  // the window in use closes: the toast is in the main window
  await popup.locator(".qzk-win-body").first().click({ position: { x: 4, y: 4 } }).catch(() => undefined);
  await popup.close();
  await expect(notice(page)).toBeVisible();
});
