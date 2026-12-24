// Menu aim (GUI_REDESIGN_PLAN 2.1): the pointer can travel diagonally from a
// flyout's parent row to any row of the flyout without it closing on the way.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

/** Move in small steps, pausing like a hand does, so hover timers really run. */
async function travel(page: Page, from: { x: number; y: number }, to: { x: number; y: number }): Promise<void> {
  const STEPS = 12;
  for (let i = 1; i <= STEPS; i++) {
    await page.mouse.move(from.x + ((to.x - from.x) * i) / STEPS, from.y + ((to.y - from.y) * i) / STEPS);
    await page.waitForTimeout(30);
  }
}

/** Open File once its late-registered rows are all there, so none shifts under the pointer. */
async function openFile(page: Page): Promise<void> {
  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Project", exact: true })).toBeVisible();
  await expect(page.getByRole("menuitem", { name: "Save workspace", exact: true })).toBeVisible();
}

const centre = async (page: Page, name: string) => {
  const r = (await page.getByRole("menuitem", { name, exact: true }).boundingBox())!;
  return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
};

for (const size of [
  { width: 1440, height: 900 },
  { width: 1100, height: 700 },
]) {
  test(`a diagonal move from File > Export to its last row keeps it open at ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await gotoApp(page);
    await openFile(page);
    const parent = await centre(page, "Export");
    await page.mouse.move(parent.x, parent.y);
    const flyout = page.getByRole("menu", { name: "Export" });
    await expect(flyout).toBeVisible();
    const last = flyout.getByRole("menuitem").last();
    await last.evaluate((el) => el.scrollIntoView({ block: "nearest" }));
    const r = (await last.boundingBox())!;
    await travel(page, parent, { x: r.x + 24, y: r.y + r.height / 2 });
    await expect(flyout).toBeVisible();
    await expect(last).toBeInViewport();
  });
}

test("resting on a sibling row switches flyouts, and Escape closes one level at a time", async ({ page }) => {
  await gotoApp(page);
  const file = page.getByRole("menuitem", { name: "File", exact: true });
  await openFile(page);
  await page.getByRole("menuitem", { name: "Export", exact: true }).hover();
  await expect(page.getByRole("menu", { name: "Export" })).toBeVisible();
  await page.getByRole("menuitem", { name: "Import", exact: true }).hover();
  await expect(page.getByRole("menu", { name: "Import" })).toBeVisible();
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu", { name: "Import" })).toBeHidden();
  await expect(page.getByRole("menu")).toHaveCount(1);
  await page.keyboard.press("Escape");
  await expect(page.getByRole("menu")).toHaveCount(0);
  await expect(file).toBeFocused();
  await file.click();
  await file.click();
  await expect(page.getByRole("menu")).toHaveCount(0);
});

test("a context menu near the right edge: two levels of left-opening flyouts stay open on the diagonal", async ({ page }) => {
  await page.setViewportSize({ width: 1100, height: 700 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();
  await page.evaluate(() => (window as unknown as { __qz: { useApp: { setState: (s: object) => void } } }).__qz.useApp.setState({ rightCollapsed: true }));
  const root = page.getByRole("menu", { name: "Context menu" });
  // The plot is rebuilt as the panel collapses: read its box and click until the menu is up.
  await expect(async () => {
    const area = (await page.locator(".u-over:visible").first().boundingBox({ timeout: 1000 }))!;
    // Near the right edge, so the menu clamps against the window.
    await page.mouse.click(area.x + area.width - 8, area.y + 60, { button: "right" });
    await expect(root).toBeVisible({ timeout: 1000 });
  }).toPass();
  const parents = root.locator(":scope > .qzk-ctx-subwrap > button:not([aria-disabled])");
  const parent = (await parents.first().boundingBox())!;
  const from = { x: parent.x + parent.width / 2, y: parent.y + parent.height / 2 };
  await page.mouse.move(from.x, from.y);
  const flyout = page.getByRole("menu").nth(1);
  await expect(flyout).toBeVisible();
  const box = (await flyout.locator("xpath=..").boundingBox())!;
  expect(box.x, "opens to the left").toBeLessThan(parent.x);
  const last = (await flyout.locator(":scope > button, :scope > .qzk-ctx-subwrap > button").last().boundingBox())!;
  const to = { x: last.x + last.width - 24, y: last.y + last.height / 2 };
  await travel(page, from, to);
  await expect(flyout).toBeVisible();
  // Second level, from a row of the first flyout.
  const nested = flyout.locator(":scope > .qzk-ctx-subwrap > button:not([aria-disabled])").first();
  if (await nested.count()) {
    const n = (await nested.boundingBox())!;
    const start = { x: n.x + n.width / 2, y: n.y + n.height / 2 };
    await page.mouse.move(start.x, start.y);
    const second = page.getByRole("menu").nth(2);
    await expect(second).toBeVisible();
    const end = (await second.locator(":scope > button").last().boundingBox())!;
    await travel(page, start, { x: end.x + end.width - 16, y: end.y + end.height / 2 });
    await expect(second).toBeVisible();
    await expect(flyout).toBeVisible();
  }
});
