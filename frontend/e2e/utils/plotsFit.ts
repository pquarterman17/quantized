// A plot is resized after its window: until then it still overlaps what the window gave up (a panel, a toast's place).

import { expect, type Page } from "@playwright/test";

/** Every plot on screen fills the box it is mounted in (to a pixel). Call it with the layout change already applied. */
export async function plotsFitTheirBoxes(page: Page): Promise<void> {
  await expect
    .poll(() =>
      page.evaluate(() => {
        const plots = [...document.querySelectorAll<HTMLElement>(".uplot")];
        return plots.length > 0 && plots.every((u) => {
          const box = u.parentElement!;
          return box.clientWidth > 0 && Math.abs(u.offsetWidth - box.clientWidth) <= 1 && Math.abs(u.offsetHeight - box.clientHeight) <= 1;
        });
      }),
    )
    .toBe(true);
}
