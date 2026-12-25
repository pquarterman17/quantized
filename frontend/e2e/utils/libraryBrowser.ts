import type { Page } from "@playwright/test";

/** Open the Library browser on its tiles layout. */
export async function openTiles(page: Page): Promise<void> {
  await page.getByRole("button", { name: "Library browser" }).click();
  await page.getByRole("button", { name: "Tiles", exact: true }).click();
}
