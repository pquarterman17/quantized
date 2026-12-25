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
  // Registered after the guard, so it reads the effect the guard chose.
  await page.evaluate(() =>
    window.addEventListener("dragover", (e) => ((window as unknown as { __effect: string }).__effect = e.dataTransfer!.dropEffect)),
  );
  await nativeDrop(page, [fixturePath("linear-ramp.csv")], { x: 5, y: 5 });
  expect(await page.evaluate(() => (window as unknown as { __effect: string }).__effect)).toBe("none");
  await expect(zone).not.toHaveClass(/qzk-qc-drop-over/);
  await expect(zone).toContainText("Drop files here");
  expect(page.url()).toBe(url);
});

test("a held file that is dropped again as the handler arrives is imported once", async ({ page }) => {
  // The guard's 100 ms retry is stepped by hand, so the second drop always lands before it.
  await page.addInitScript(() => {
    const native = window.setInterval.bind(window);
    const ticks: (() => void)[] = [];
    (window as unknown as { __ticks: (() => void)[] }).__ticks = ticks;
    window.setInterval = ((fn: () => void, ms?: number) =>
      ms === 100 ? (ticks.push(fn), native(() => {}, 1e9)) : native(fn, ms)) as typeof window.setInterval;
  });
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  await page.route(/\/WindowFileDrop-[^/]*\.js$/, async (route) => {
    await held;
    await route.continue();
  });
  await gotoApp(page);
  await expect(page.locator(".qzk-empty-project")).toBeVisible();

  await nativeDrop(page, [fixturePath("linear-ramp.csv")]);
  release();
  await page.waitForFunction(() => {
    const dt = new DataTransfer();
    dt.items.add(new File([], "probe"));
    return !document.body.dispatchEvent(new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt }));
  });
  await nativeDrop(page, [fixturePath("linear-ramp.csv")]);
  await waitForDatasetCount(page, 1);
  // The retry runs after that drop; it must not hand the same file over again.
  const handedOver = await page.evaluate(() => {
    let files = 0;
    const count = (e: DragEvent) => void (files += e.dataTransfer!.files.length);
    window.addEventListener("drop", count, true);
    (window as unknown as { __ticks: (() => void)[] }).__ticks.forEach((tick) => tick());
    window.removeEventListener("drop", count, true);
    return files;
  });
  expect(handedOver).toBe(0);
  await expect(page.locator("[data-ds-id]").filter({ hasText: "linear-ramp.csv" })).toHaveCount(1);
});
