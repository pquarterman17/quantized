// UX-D journey: a file dropped ANYWHERE in the window is imported, the browser
// never navigates, and a "Drop to import" overlay shows while a file is dragged
// over. jsdom cannot show the overlay or a real navigation, so this runs in
// Chromium: the empty stage first (centred card), then a drop straight onto the
// plot canvas with data loaded.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { windowDropReady } from "../utils/windowDrop";

/** dragenter + dragover only (no drop): leaves the overlay up. */
async function hoverFile(page: Page, selector: string): Promise<void> {
  await page.evaluate((sel) => {
    const dt = new DataTransfer();
    dt.items.add(new File(["a,b\n1,2\n"], "hover.csv", { type: "text/csv" }));
    const el = document.querySelector(sel)!;
    for (const type of ["dragenter", "dragover"]) el.dispatchEvent(new DragEvent(type, { bubbles: true, cancelable: true, dataTransfer: dt }));
  }, selector);
}

test("the empty-project card is vertically centred in the stage", async ({ page }) => {
  await gotoApp(page);
  const card = page.locator(".qzk-empty-project > div");
  await expect(card).toBeVisible();
  const gaps = await page.evaluate(() => {
    const c = document.querySelector(".qzk-empty-project > div")!.getBoundingClientRect();
    const s = document.querySelector(".qzk-empty-project")!.getBoundingClientRect();
    return { top: c.top - s.top, bottom: s.bottom - c.bottom };
  });
  expect(Math.abs(gaps.top - gaps.bottom)).toBeLessThan(2);
  expect(gaps.top).toBeGreaterThan(40);
});

test("a file dropped on the empty stage and then on the plot is imported with no navigation @core", async ({ page }) => {
  // Forced order (BUG-035): the drop handler's chunk arrives only after the empty stage has painted.
  let release!: () => void;
  const held = new Promise<void>((resolve) => (release = resolve));
  let forced = false;
  await page.route(/\/WindowFileDrop-[^/]*\.js$/, async (route) => {
    forced = true;
    await held;
    await route.continue();
  });
  await gotoApp(page);
  await expect(page.locator(".qzk-empty-project")).toBeVisible(); // lazy chunk
  release();
  await windowDropReady(page);
  expect(forced, "the handler's chunk was held (renamed?)").toBe(true);
  const url = page.url();

  // overlay while hovering, anywhere in the window
  await hoverFile(page, ".qzk-empty-project");
  await expect(page.getByTestId("file-drop-overlay")).toBeVisible();
  await expect(page.getByTestId("file-drop-overlay")).toContainText("Drop to import");

  await dropFileOnto(page, page.locator(".qzk-empty-project"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);
  await expect(page.getByTestId("file-drop-overlay")).toHaveCount(0);
  expect(page.url()).toBe(url);

  // now straight onto the plot (not the narrow Library column)
  const plot = page.locator(".qzk-stage .u-over").first();
  await expect(plot).toBeVisible();
  await dropFileOnto(page, plot, fixturePath("dataset-a.csv"));
  // A drop on a graph imports the file AND adds it to the graph, which becomes a live graph with a row of its own.
  // The count passes through 2 on the way, so wait for the end: both files and the graph (BUG-035).
  await expect(page.locator("[data-ds-id]").filter({ hasText: "dataset-a.csv" })).toHaveCount(1);
  await expect(page.locator("[data-ds-id]").filter({ hasText: "Graph1" })).toHaveCount(1);
  await waitForDatasetCount(page, 3);
  expect(page.url()).toBe(url);
});

test("a drop on the Library column is imported once, not twice", async ({ page }) => {
  await gotoApp(page);
  await windowDropReady(page); // without the window handler there is nothing that could import twice
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("linear-ramp.csv"));
  await waitForDatasetCount(page, 1);
  // A second import of the first drop would have started before this later one, so it has landed once this has.
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dataset-a.csv"));
  await expect(page.locator("[data-ds-id]").filter({ hasText: "dataset-a" })).toHaveCount(1);
  await waitForDatasetCount(page, 2);
});
