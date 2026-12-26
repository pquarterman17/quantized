// UX audit 12: commands that used to be palette-only now have a menu home
// (File > Export, Plot > Axes, Analyze > Normalize), each inside a flyout so the
// root menus keep their compact height; and Convert files counts only the files
// it can convert.

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, launchPath, waitForDatasetCount } from "../utils/harness";

test("Data exports, Log scale and Normalize are reachable from the menus", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();

  await page.getByRole("menuitem", { name: "File", exact: true }).click();
  await expect(page.getByRole("menuitem", { name: "Export data…" })).toBeVisible();
  await page.keyboard.press("Escape");

  for (const [menu, flyout, items] of [
    ["File", "Export", ["Origin script (.ogs)", "Convert files…"]],
    ["Plot", "Axes", ["Format axes…", "Link X axis with…"]],
    ["Analyze", "Signal processing", ["Smooth…", "Normalize…", "FFT filter…"]],
  ] as const) {
    await page.getByRole("menuitem", { name: menu, exact: true }).click();
    const root = page.getByRole("menu").first();
    expect(await root.locator(":scope > [role^='menuitem'], :scope > .qzk-ctx-subwrap").count(), `${menu} root stays compact`).toBeLessThanOrEqual(16);
    await page.getByRole("menuitem", { name: flyout, exact: true }).hover();
    for (const name of items) await expect(page.getByRole("menuitem", { name, exact: true })).toBeVisible();
    if (flyout === "Axes") await expect(page.getByRole("menuitemradio", { name: "Log", exact: true })).toHaveCount(2);
    await page.keyboard.press("Escape"); // the flyout
    await page.keyboard.press("Escape"); // the menu
    await expect(page.getByRole("menu")).toHaveCount(0);
  }

  // Log Y changes the scale through the menu.
  await page.getByRole("menuitem", { name: "Plot", exact: true }).click();
  await page.getByRole("menuitem", { name: "Axes", exact: true }).hover();
  await page.getByRole("menuitemradio", { name: "Log", description: "Y axis scale" }).click();
  await expect
    .poll(() => page.evaluate(() => (window as unknown as { __qz: { useApp: { getState: () => { yScale: string } } } }).__qz.useApp.getState().yScale))
    .toBe("log");
});

test("Convert files counts only convertible files and says how many are skipped", async ({ page }) => {
  await page.goto(launchPath("harness").replace("/?", "/convert?"));
  await expect(page.getByRole("group", { name: "Add files to convert" })).toBeVisible();
  await page.getByTestId("qc-upload").setInputFiles([fixturePath("two-channel.csv"), fixturePath("unknown-type.qzzz")]);
  await expect(page.getByRole("button", { name: "Convert 1 file" })).toBeVisible({ timeout: 15_000 });
  await expect(page.getByText(/1 file can’t be converted and will be skipped/)).toBeVisible();
});
