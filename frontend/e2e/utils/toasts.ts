// A pop-out window draws a toast in a strip below its content, so the content shrinks while one is up and grows when
// it leaves (on a timer). A spec that takes a point from the content and then clicks it has to be past that.

import { expect, type Page } from "@playwright/test";

/** Call BEFORE the action that toasts `text`; await the result after it to know the toast has come AND gone. (The wait
 *  is armed first, in the page, so a toast that is up only briefly is not missed.) */
export function toastPassed(page: Page, text: string): () => Promise<void> {
  const came = page.waitForSelector(`.qzk-toast:has-text("${text}")`);
  came.catch(() => undefined); // the action may fail first; its error is the one to report
  return async () => {
    await came;
    await expect(page.locator(".qzk-toast")).toHaveCount(0, { timeout: 15_000 });
  };
}
