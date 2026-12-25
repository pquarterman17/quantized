// The window-wide file drop handler is a lazy chunk (App.tsx), so the app can be fully painted before it listens:
// a drag or drop sent in that gap is simply lost. Wait for the listener itself.

import { expect, type Page } from "@playwright/test";

/** Resolves once a file `dragover` on the page is taken (only the window handler listens on the body's ancestors). */
export async function windowDropReady(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const dt = new DataTransfer();
        dt.items.add(new File([], "probe.csv"));
        const e = new DragEvent("dragover", { bubbles: true, cancelable: true, dataTransfer: dt });
        document.body.dispatchEvent(e);
        return e.defaultPrevented;
      }),
    )
    .toBe(true);
}
