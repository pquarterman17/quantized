// Clicking a control that closes its own window: the window can be gone before Playwright has finished the click, which it
// then reports as "Target page ... has been closed". The window closing IS the outcome, so it is what is waited for; any
// other failure of the click still fails the test.

import type { Locator, Page } from "@playwright/test";

export async function clickToClose(popup: Page, control: Locator): Promise<void> {
  const closed = popup.isClosed() ? Promise.resolve() : popup.waitForEvent("close");
  await Promise.all([
    closed,
    control.click().catch((e: unknown) => {
      if (!/has been closed/.test(String(e))) throw e;
    }),
  ]);
}
