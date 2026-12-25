// Waits on the page having caught up, for assertions that something does NOT happen: a negative assertion made
// before the page has handled the event it is about passes whatever the app does.

import type { Page } from "@playwright/test";

/** Two painted frames: a response already received has been handled and what it set has rendered. */
export async function framesPainted(page: Page): Promise<void> {
  await page.evaluate(() => new Promise<void>((done) => requestAnimationFrame(() => requestAnimationFrame(() => done()))));
}
