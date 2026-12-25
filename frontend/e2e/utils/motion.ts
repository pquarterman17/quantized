// Waits for CSS animations: a measurement taken while an element is still sliding in reads a place it never rests at.

import type { Page } from "@playwright/test";

/** Every toast on screen has finished its slide-in. Call it after a toast is known to be visible: with none it is met at once. */
export async function toastsAtRest(page: Page): Promise<void> {
  await page.waitForFunction(() =>
    [...document.querySelectorAll(".qzk-toast")].every((t) => t.getAnimations().every((a) => a.playState === "finished")),
  );
}
