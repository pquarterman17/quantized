// Figure Page dialog at common sizes: the page name shows whole and the preview is on screen without scrolling.
import { expect, test } from "@playwright/test";

import { gotoApp } from "../utils/harness";

for (const [width, height] of [[1360, 700], [1280, 640]] as const) {
  test(`the Figure Page preview is visible without scrolling at ${width}x${height}`, async ({ page }) => {
    await page.setViewportSize({ width, height });
    await gotoApp(page);
    await page.evaluate(() => {
      (window as unknown as { __qz: { useApp: { getState: () => { setFigurePageOpen: (v: boolean) => void } } } }).__qz.useApp.getState().setFigurePageOpen(true);
    });
    const name = page.getByLabel("Page name");
    await expect(name).toBeVisible();
    expect(await name.evaluate((e: HTMLInputElement) => e.scrollWidth <= e.clientWidth), "the default name shows whole").toBe(true);
    const preview = page.getByTestId("figurepage-preview");
    await expect(preview).toBeVisible();
    const box = (await preview.boundingBox())!;
    expect(box.y + Math.min(box.height, 120), "the top of the preview is on screen").toBeLessThanOrEqual(height);
    expect(box.y + box.height, "the whole preview is on screen").toBeLessThanOrEqual(height + 1);
    await page.screenshot({ path: test.info().outputPath(`pass2-figurepage-${width}x${height}.png`) });
  });
}
