// The Multi-panel export window at 1280x720: every control down to the export buttons must be reachable (the window's own
// content scrolls inside it, and the window itself stays on screen). Real Chromium: jsdom has no layout.

import { expect, test, type Locator, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { classicLayout, gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.use({ viewport: { width: 1280, height: 720 } });

async function open(page: Page): Promise<Locator> {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dense-scatter.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Multi-panel export");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel export/) });
  await expect(win).toBeVisible();
  return win;
}

/** After scrolling its content to the end, the element is inside the window and inside the viewport. */
async function reachable(page: Page, el: Locator): Promise<boolean> {
  await el.scrollIntoViewIfNeeded();
  return el.evaluate((node) => {
    const r = node.getBoundingClientRect();
    if (r.top < 0 || r.bottom > window.innerHeight || r.left < 0 || r.right > window.innerWidth) return false;
    for (let p = node.parentElement; p; p = p.parentElement) {
      const o = getComputedStyle(p).overflowY;
      if (o === "visible") continue;
      const pr = p.getBoundingClientRect();
      if (r.top < pr.top - 0.5 || r.bottom > pr.bottom + 0.5) return false;
    }
    return true;
  });
}

const HEIGHTS = [720, 600, 520]; // 720: the laptop; 600 and 520: the same screen with browser chrome, or a short window
for (const layout of ["windows", "classic"] as const) for (const height of HEIGHTS) {
  test(`every control of the Multi-panel export window is reachable at 1280x${height} (${layout})`, async ({ page }) => {
    await page.setViewportSize({ width: 1280, height });
    if (layout === "classic") await classicLayout(page);
    const win = await open(page);
    await page.screenshot({ path: test.info().outputPath(`u12-page-${layout}-${height}.png`) });
    const box = (await win.boundingBox())!;
    expect(box.y, "the window's title bar is on screen").toBeGreaterThanOrEqual(0);
    for (const name of [/^Export/, /Copy/]) {
      const btn = win.getByRole("button", { name }).first();
      await expect(btn).toBeVisible();
      expect(await reachable(page, btn), `button ${name}`).toBe(true);
    }
    // a taller page: free placement, a 2 x 2 grid, every slot filled (the options column and the slot grid both grow)
    await win.getByLabel("Placement").selectOption("free");
    const src = win.locator('[title="Drag onto a slot, or click to assign"]');
    for (let i = 0; i < 3; i += 1) await win.getByRole("button", { name: "Add this graph again" }).click();
    await expect(src.first()).toBeVisible();
    await page.screenshot({ path: test.info().outputPath(`u12-page-${layout}-${height}-tall.png`) });
    const box2 = (await win.boundingBox())!;
    expect(box2.y + box2.height, "the window stays inside the screen").toBeLessThanOrEqual(height + 0.5);
    for (const name of [/^Export/, /Copy/]) {
      const btn = win.getByRole("button", { name }).first();
      expect(await reachable(page, btn), `tall page: button ${name}`).toBe(true);
    }
    // the last control of the options column, and the preview area
    const dpi = win.getByLabel("DPI").first();
    if (await dpi.count()) expect(await reachable(page, dpi), "DPI field").toBe(true);
    await page.screenshot({ path: test.info().outputPath(`u12-page-${layout}-${height}-scrolled.png`) });
  });
}

// A position and size saved on a bigger screen (the window restored at 1280x720, or the browser made smaller) is pulled back in.
test("a window saved lower and taller than the screen is pulled back inside it", async ({ page }) => {
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("dense-scatter.csv"));
  await waitForDatasetCount(page, 1);
  await page.evaluate(() => {
    const st = (window as unknown as { __qz: { useApp: { getState(): { setToolWindowLayout(id: string, l: object): void } } } }).__qz.useApp.getState();
    st.setToolWindowLayout("figurepage", { x: 300, y: 500, width: 840, height: 900, collapsed: false });
  });
  await runPaletteCommand(page, "Multi-panel export");
  const win = page.locator(".qzk-win").filter({ has: page.getByText(/^Multi-panel export/) });
  await expect(win).toBeVisible();
  await page.screenshot({ path: test.info().outputPath("u12-page-saved-big.png") });
  const b = (await win.boundingBox())!;
  expect(b.y + b.height).toBeLessThanOrEqual(720 + 0.5);
  expect(b.y).toBeGreaterThanOrEqual(0);
  const btn = win.getByRole("button", { name: /^Export/ }).first();
  expect(await reachable(page, btn)).toBe(true);
});

