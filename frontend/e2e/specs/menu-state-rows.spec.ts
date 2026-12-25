// Menus show state (GUI_REDESIGN_PLAN 2.2): check rows and radio groups stand
// where the Toggle / Cycle rows were, and a disabled row says why.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const state = (page: Page, key: string) =>
  page.evaluate((k) => (window as unknown as { __qz: { useApp: { getState: () => Record<string, unknown> } } }).__qz.useApp.getState()[k], key);
const openFlyout = async (page: Page, menu: string, flyout?: string) => {
  await page.getByRole("menuitem", { name: menu, exact: true }).click();
  if (flyout) await page.getByRole("menuitem", { name: flyout, exact: true }).hover();
};

test("check and radio rows show the state and change it", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();

  await openFlyout(page, "Plot");
  const grid = page.getByRole("menuitemcheckbox", { name: "Grid lines" });
  await expect(grid).toHaveAttribute("aria-checked", "true");
  await grid.click();
  await openFlyout(page, "Plot");
  await expect(grid).toHaveAttribute("aria-checked", "false");
  await page.keyboard.press("Escape");

  await openFlyout(page, "View", "Appearance");
  await page.getByRole("menuitemradio", { name: "Compact" }).click();
  await expect.poll(() => state(page, "density")).toBe("compact");
  await openFlyout(page, "View", "Appearance");
  await expect(page.getByRole("menuitemradio", { name: "Compact" })).toHaveAttribute("aria-checked", "true");
  await expect(page.getByRole("menuitemradio", { name: "Regular" })).toHaveAttribute("aria-checked", "false");
  await page.getByRole("menuitemradio", { name: "Regular" }).click(); // leave it as found
});

test("a disabled row gives its reason, shown and on activation", async ({ page }) => {
  await gotoApp(page);
  await openFlyout(page, "Edit");
  const undo = page.getByRole("menuitem", { name: "Undo", exact: true });
  await expect(undo).toHaveAccessibleDescription(/Nothing to undo/);
  await undo.click({ force: true }); // aria-disabled: Playwright would wait for it to enable
  await expect(page.locator(".qzk-toast").filter({ hasText: "Nothing to undo" })).toBeVisible();
  await expect(page.getByRole("menu", { name: "Edit" })).toBeVisible();
});
