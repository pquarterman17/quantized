// BUG-049: a file dropped before the lazy window drop handler has arrived must
// neither open in the browser nor be lost. Forced order: the handler's chunk is
// held until after the drop. The drag is Chromium's own (CDP), so it has the
// browser default a script-made DragEvent does not have.

import { expect, test, type Page } from "@playwright/test";

import { fixturePath } from "../utils/fixtures";
import { gotoApp, launchPath, waitForDatasetCount } from "../utils/harness";

// Input.dispatchDragEvent is a Chromium DevTools command.
test.skip(({ browserName }) => browserName !== "chromium", "needs CDP");

async function nativeDrop(page: Page, files: string[], spot?: { x: number; y: number }): Promise<void> {
  const cdp = await page.context().newCDPSession(page);
  const box = (await page.locator("#root").boundingBox())!;
  const at = spot ?? { x: box.x + box.width / 2, y: box.y + box.height / 2 };
  const data = { items: [], files, dragOperationsMask: 1 };
  for (const type of ["dragEnter", "dragOver", "drop"] as const) await cdp.send("Input.dispatchDragEvent", { type, ...at, data });
  await cdp.detach();
}

test("a file dropped before the drop handler has loaded is imported, not opened by the browser @core", async ({ page }) => {
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let forced = false;
  await page.route(/\/WindowFileDrop-[^/]*\.js$/, async (route) => {
    forced = true;
    await held;
    await route.continue();
  });
  await gotoApp(page);
  await expect(page.locator(".qzk-empty-project")).toBeVisible();
  const url = page.url();

  await nativeDrop(page, [fixturePath("linear-ramp.csv")]);
  expect(forced, "the handler's chunk was held (renamed?)").toBe(true);
  expect(page.url()).toBe(url);
  release();

  await waitForDatasetCount(page, 1);
  await expect(page.locator("[data-ds-id]").filter({ hasText: "linear-ramp.csv" })).toHaveCount(1);
  expect(page.url()).toBe(url);

  // Once the handler is up, a drop is imported once, by it alone.
  await nativeDrop(page, [fixturePath("dataset-a.csv")]);
  await expect(page.locator("[data-ds-id]").filter({ hasText: "dataset-a.csv" })).toHaveCount(1);
  await waitForDatasetCount(page, 3); // a drop on the graph also makes it a graph with a row of its own
  expect(page.url()).toBe(url);
});

test("a drop outside the Quick convert drop zone is ignored and leaves the zone at rest", async ({ page }) => {
  await page.goto(launchPath().replace("/?", "/convert?"));
  const zone = page.locator(".qzk-qc-drop");
  await expect(zone).toBeVisible();
  const url = page.url();
  await nativeDrop(page, [fixturePath("linear-ramp.csv")], { x: 5, y: 5 });
  await expect(zone).not.toHaveClass(/qzk-qc-drop-over/);
  await expect(zone).toContainText("Drop files here");
  expect(page.url()).toBe(url);
});
