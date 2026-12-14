// The Stat Stage's mode strip holds thirteen options (Box ... Bar). On a docked stage ~760 px wide it used to clip its tail
// (overflow: hidden), so "Bar", the active mode of a bar chart, and "Pareto" were cut off and nothing said they existed. Every
// option must sit fully inside the strip's own toolbar, so every mode can be seen and clicked. Not `@core`: DOM geometry.

import { expect, test } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test("every Stat Stage mode button is fully visible inside its toolbar", async ({ page }) => {
  await page.setViewportSize({ width: 1360, height: 900 });
  await gotoApp(page);
  await dropFileOnto(page, page.locator(".qzk-library"), fixturePath("two-channel.csv"));
  await waitForDatasetCount(page, 1);
  await runPaletteCommand(page, "Toggle statistics view");
  const strip = page.getByRole("radiogroup", { name: "Plot mode" });
  await expect(strip).toBeVisible();
  const toolbar = page.locator(".qzk-float-tools").first();
  const box = await toolbar.boundingBox();
  const radios = strip.getByRole("radio");
  expect(await radios.count()).toBeGreaterThanOrEqual(13);
  for (const r of await radios.all()) {
    const b = (await r.boundingBox())!;
    const name = (await r.innerText()).trim();
    expect(b.x, `${name} starts inside the toolbar`).toBeGreaterThanOrEqual(box!.x);
    expect(b.x + b.width, `${name} ends inside the toolbar`).toBeLessThanOrEqual(box!.x + box!.width);
  }
  await strip.getByRole("radio", { name: "Bar", exact: true }).click();
  await expect(strip.getByRole("radio", { name: "Bar", exact: true })).toBeChecked();
});
