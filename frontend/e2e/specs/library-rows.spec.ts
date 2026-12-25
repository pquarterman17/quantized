// The Library row's "+" (GUI_REDESIGN_PLAN 5.5): revealed by hover and by
// keyboard focus, and it adds the row's data to the current graph.

import { expect, test, type Page } from "@playwright/test";

import { dropFileOnto } from "../utils/dnd";
import { fixturePath } from "../utils/fixtures";
import { gotoApp, waitForDatasetCount } from "../utils/harness";

const row = (page: Page, name: string) => page.locator(".qzk-lib-tree [data-ds-id]").filter({ hasText: name });
const curves = (page: Page) =>
  page.evaluate(() => {
    type S = { datasets: { id: string; linkedCurves?: unknown[] }[]; activeId: string };
    const s = (window as unknown as { __qz: { useApp: { getState: () => S } } }).__qz.useApp.getState();
    return s.datasets.find((d) => d.id === s.activeId)?.linkedCurves?.length ?? 0;
  });

async function load(page: Page): Promise<void> {
  await gotoApp(page);
  for (const [i, file] of ["dataset-a.csv", "dataset-b.csv", "dataset-c.csv"].entries()) {
    await dropFileOnto(page, page.locator(".qzk-library"), fixturePath(file));
    await waitForDatasetCount(page, i + 1);
  }
  await row(page, "dataset-a.csv").dblclick();
}

test.describe("Library row + @core", () => {
  test("is hidden at rest, appears on hover and focus, and adds to the graph", async ({ page }) => {
    await load(page);
    const b = row(page, "dataset-b.csv");
    const plus = b.getByRole("button", { name: "Add dataset-b.csv to current graph" });
    await page.mouse.move(700, 500);
    await expect(plus).toHaveCSS("opacity", "0");
    await b.hover();
    await expect(plus).toHaveCSS("opacity", "1");
    await plus.click();
    await expect.poll(() => curves(page)).toBe(2);
    // By keyboard: Tab from the focused row reaches it.
    await page.mouse.move(700, 500);
    const c = row(page, "dataset-c.csv");
    await c.click();
    const plusC = c.getByRole("button", { name: "Add dataset-c.csv to current graph" });
    for (let i = 0; i < 6 && !(await plusC.evaluate((el) => el === document.activeElement)); i += 1) await page.keyboard.press("Tab");
    await expect(plusC).toBeFocused();
    await expect(plusC).toHaveCSS("opacity", "1");
    await page.keyboard.press("Enter");
    await expect.poll(() => curves(page)).toBe(3);
  });
});
