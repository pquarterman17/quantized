// UX pass 2, B1: collapsing the Library (Ctrl+B or the title-bar toggle) must give
// its width to the stage and leave the right column alone. The bug was grid
// auto-placement (the hidden Library and the rail both want cell 1/1), which jsdom
// cannot see: the stage / desk was squeezed into a 28 px or 296 px column.
//   - both layouts: a collapsed Library leaves a 36 px icon strip (side-panel strips,
//     2026-12-20; it was 0 px in classic and a 28 px rail in the window layout) and the
//     stage / desk starts at 36 and reaches the right edge of the window.

import { expect, type Page, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";

const left = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().left));
const right = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().right));
const width = (page: Page, sel: string) => page.locator(sel).first().evaluate((e) => Math.round(e.getBoundingClientRect().width));

// Owner decision 2026-11-26: the window layout is the default; the classic cases opt in explicitly.
async function start(page: Page, windows: boolean): Promise<void> {
  if (!windows) await classicLayout(page);
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("three-channel.csv"));
  await waitForDatasetCount(page, 1);
  await page.locator("[data-ds-id]").first().click();
  if (windows) {
    await expect(page.locator(".qzk-wl-desk")).toBeVisible();
  } else {
    await expect(page.locator(".qzk-stage .u-over")).toBeVisible();
  }
}

for (const windows of [false, true]) {
  for (const size of [
    { width: 1360, height: 900 },
    { width: 1024, height: 768 },
  ]) {
    test(`collapsing the Library gives its width to the ${windows ? "window desk" : "stage"} at ${size.width}px`, async ({ page }) => {
      test.setTimeout(60_000);
      await page.setViewportSize(size);
      await start(page, windows);
      const surface = windows ? ".qzk-wl-desk" : ".qzk-stage";
      const open = await left(page, surface);
      const rightEdge = await right(page, surface);
      expect(open, "Library open").toBeGreaterThan(100);

      for (const how of ["Ctrl+B", "toggle"] as const) {
        if (how === "Ctrl+B") await page.keyboard.press("Control+b");
        else await page.getByRole("button", { name: "Library panel", exact: true }).first().click();
        // Wait on state: the strip column appears at 36 px and the Library itself is hidden.
        await expect.poll(() => width(page, ".qzk-strip-left"), { message: `Library never collapsed (${how})` }).toBe(36);
        await expect(page.locator(".qzk-library")).toBeHidden();
        expect(await left(page, surface), `${surface} left edge after ${how}`).toBe(36);
        expect(await right(page, surface), `${surface} right edge after ${how}`).toBe(rightEdge);
        if (!windows) expect(await left(page, ".qzk-inspector"), "inspector moved").toBe(rightEdge);
        else expect(await width(page, ".qzk-actionbar"), "the Action bar keeps the full width").toBe(size.width);

        if (how === "Ctrl+B") await page.keyboard.press("Control+b");
        else await page.getByRole("button", { name: "Library panel", exact: true }).first().click();
        await expect.poll(() => left(page, surface), { message: `Library never re-opened (${how})` }).toBe(open);
        expect(await right(page, surface)).toBe(rightEdge);
      }
    });
  }
}
