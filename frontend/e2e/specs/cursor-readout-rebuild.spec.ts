// A plot rebuild under a resting pointer draws a new uPlot that has seen no mouse event. The data-cursor readout
// must come back without the mouse moving (it used to stay away until the next move).

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { framesPainted } from "../utils/settle";

type Qz = { __qz: { useApp: { getState: () => Record<string, (v: unknown) => void> & { showGrid: boolean } } } };

async function restOnPlot(page: Page): Promise<void> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();
  await expect(page.locator(".qzk-stage .u-over")).toBeVisible();
  await page.evaluate(() => (window as unknown as Qz).__qz.useApp.getState().setPlotTool!("cursor"));
  // A point the plot still covers after the resize below.
  await page.locator(".qzk-stage .u-over").hover({ position: { x: 120, y: 260 } });
  await expect(page.locator(".qzk-stage > .qzk-readout")).toBeVisible();
  // Mark the live plot: the mark is gone once it has been rebuilt.
  await page.locator(".qzk-stage .uplot").evaluate((el) => el.setAttribute("data-old", ""));
}

test("the data-cursor readout comes back after a rebuild under a resting pointer @core", async ({ page }) => {
  await restOnPlot(page);
  await page.evaluate(() => {
    const s = (window as unknown as Qz).__qz.useApp.getState();
    s.setShowGrid!(!s.showGrid);
  });
  await expect(page.locator(".qzk-stage .uplot")).not.toHaveAttribute("data-old");
  await expect(page.locator(".qzk-stage > .qzk-readout")).toBeVisible();
});

test("the data-cursor readout comes back after a window resize rebuilds the plot @core", async ({ page }) => {
  await restOnPlot(page);
  await page.setViewportSize({ width: 1024, height: 700 });
  await expect(page.locator(".qzk-stage .uplot")).not.toHaveAttribute("data-old");
  await expect(page.locator(".qzk-stage > .qzk-readout")).toBeVisible();
});

// The splitter default-prevents its pointerdown, so the drag sends pointer events and no mouse events.
test("no readout comes back where a splitter drag started", async ({ page }) => {
  await restOnPlot(page);
  const split = page.getByRole("separator", { name: /Resize the right dock/ });
  const at = (await split.boundingBox())!;
  const x = at.x + at.width / 2;
  const y = at.y + at.height / 2;
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x + 160, y, { steps: 8 });
  await page.mouse.up(); // released with no further movement: the plot has grown over the press point
  await expect(page.locator(".qzk-stage .uplot")).not.toHaveAttribute("data-old");
  await expect.poll(async () => (await page.locator(".qzk-stage .u-over").boundingBox())!.x + (await page.locator(".qzk-stage .u-over").boundingBox())!.width).toBeGreaterThan(x);
  await framesPainted(page);
  await expect(page.locator(".qzk-stage > .qzk-readout")).toHaveCount(0);
});
