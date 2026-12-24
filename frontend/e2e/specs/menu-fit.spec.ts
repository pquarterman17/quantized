// Every menu and flyout stays inside the window, scrolling when it is too tall
// (the guarantee behind the row caps of components/Shell/menuCaps.test.ts).

import { expect, test, type Locator } from "@playwright/test";

import { gotoApp } from "../utils/harness";

const MENUS = ["File", "Edit", "Data", "Plot", "Insert", "Analyze", "Tools", "View", "Window", "Help"];

/** The popup is inside the window, and its last row can be brought into view. */
async function fits(menu: Locator, size: { width: number; height: number }, what: string): Promise<void> {
  const box = (await menu.locator("xpath=..").boundingBox())!;
  expect(box.x, what).toBeGreaterThanOrEqual(0);
  expect(box.y, what).toBeGreaterThanOrEqual(0);
  expect(box.x + box.width, what).toBeLessThanOrEqual(size.width);
  expect(box.y + box.height, what).toBeLessThanOrEqual(size.height);
}

for (const size of [
  { width: 1100, height: 700 },
  { width: 820, height: 500 },
]) {
  // With nothing loaded most rows carry a reason line: the tallest the menus get.
  test(`all menus and flyouts fit ${size.width}x${size.height}`, async ({ page }) => {
    await page.setViewportSize(size);
    await gotoApp(page);
    await expect(page.getByRole("menuitem", { name: "File", exact: true })).toBeVisible();
    // Some commands register after first paint; "Save workspace" is in the list App loads after mount.
    await page.getByRole("menubar").getByRole("menuitem", { name: "File", exact: true }).click();
    await expect(page.getByRole("menuitem", { name: /^Save workspace(?! as)/ })).toBeVisible({ timeout: 15_000 }); // a lazy chunk
    await page.keyboard.press("Escape");
    await expect(page.getByRole("menu")).toHaveCount(0);
    for (const name of MENUS) {
      await page.getByRole("menubar").getByRole("menuitem", { name, exact: true }).click();
      const root = page.getByRole("menu", { name, exact: true });
      await fits(root, size, name);
      const parents = root.locator(":scope > .qzk-ctx-subwrap > button:not([aria-disabled])");
      for (let i = 0; i < (await parents.count()); i++) {
        await parents.nth(i).click();
        await expect(page.getByRole("menu")).toHaveCount(2); // the flyout is up before it is measured
        const flyout = page.getByRole("menu").last();
        await fits(flyout, size, `${name} > ${await parents.nth(i).innerText()}`);
        const last = flyout.locator(":scope > button").last();
        if (await last.count()) {
          await last.focus(); // focusing scrolls a scrolling flyout
          await expect(last).toBeInViewport();
        }
      }
      await page.keyboard.press("Escape");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("menu")).toHaveCount(0);
    }
  });
}
