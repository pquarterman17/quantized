// Searching the window's own name, "Pipeline studio", finds the command that opens it.
import { expect, test } from "@playwright/test";

import { gotoApp } from "../utils/harness";

test("Ctrl+K, pipeline studio opens the Pipeline studio window", async ({ page }) => {
  await gotoApp(page);
  await expect(async () => {
    await page.keyboard.press("Escape");
    await page.keyboard.press("Control+k");
    await page.getByPlaceholder("Type a command…").fill("pipeline studio", { timeout: 2_000 });
    const item = page.locator(".qz-cmdk-item").first();
    await expect(item).toContainText("Pipeline", { timeout: 2_000 });
    await page.keyboard.press("Enter");
    await expect(page.getByText("Pipeline studio", { exact: true }).first()).toBeVisible({ timeout: 2_000 });
  }).toPass({ timeout: 15_000 });
});
