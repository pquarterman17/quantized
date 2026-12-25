// A floating plot window at its smallest width keeps every title-bar button inside its frame (the pop-out button made the
// layout windows' bars wider than their floor once: see undock-resize.spec.ts).

import { expect, test } from "@playwright/test";

import { pickInWindow } from "../utils/actionBar";
import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

type Qz = { __qz: { useApp: { getState: () => { setPref: (k: string, v: string) => void; resizeWindow: (id: string, w: number, h: number) => void; plotWindows: { id: string }[] } } } };

test("a floating graph window at its floor keeps its title-bar buttons inside the frame", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();
  await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().setPref("layoutMode", "windows"));
  await expect(page.locator(".qzk-wl-desk")).toBeVisible();
  const id = await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().plotWindows[0]!.id);
  const docked = page.locator(`[data-wl-window="plot:${id}"]`);
  if (await docked.count()) await pickInWindow(docked, "Float");
  const win = page.locator(".qzk-plotwin").first();
  await expect(win).toBeVisible();
  await page.evaluate((i) => (window as unknown as Qz).__qz.useApp.getState().resizeWindow(i, 200, 260), id); // the smallest width a plot window is given (NEW_WINDOW_MIN_W)
  await page.waitForTimeout(300);
  const r = (await win.boundingBox())!;
  const bar = win.locator(".qzk-plotwin-titlebar");
  const buttons = bar.getByRole("button");
  const n = await buttons.count();
  expect(n).toBeGreaterThan(2);
  for (let i = 0; i < n; i++) {
    const b = (await buttons.nth(i).boundingBox())!;
    const name = (await buttons.nth(i).getAttribute("aria-label")) ?? String(i);
    expect(b.x + b.width, `${name} right edge (frame ${r.width}px wide)`).toBeLessThanOrEqual(r.x + r.width + 0.5);
    expect(b.x, `${name} left edge`).toBeGreaterThanOrEqual(r.x - 0.5);
  }
});
