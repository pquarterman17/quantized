// Menu aim (GUI_REDESIGN_PLAN 2.1): the pointer can travel diagonally from a
// flyout's parent row to any row of the flyout without it closing on the way.

import { expect, test, type Page } from "@playwright/test";

import { gotoApp } from "../utils/harness";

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
