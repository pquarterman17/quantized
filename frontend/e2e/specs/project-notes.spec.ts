// The project's notes (plan item 61): a new note opens in its own tool window with a text box of about 14 lines (at least 220 px),
// and the box grows when the window is dragged larger. The same for the comment box of File > Project properties.

import { expect, test } from "@playwright/test";

import { classicLayout, gotoApp } from "../utils/harness";
import { runPaletteCommand } from "../utils/palette";

test.beforeEach(async ({ page }) => {
  await classicLayout(page);
});

test.describe("project notes windows", () => {
  test("a new note's text box is tall, and grows with its window (docked: it fills the dock)", async ({ page }) => {
    await gotoApp(page);
    await runPaletteCommand(page, "New note");
    const first = page.getByLabel(/Text of note Note$/);
    await expect(first).toBeVisible();
    expect(await first.evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(220);
    // The first note may open docked: its box then fills the dock, down to the window's bottom edge.
    const firstWin = page.locator("[data-tool-window]").filter({ has: first });
    if ((await firstWin.getAttribute("data-docked")) !== null) {
      const [b, w] = await Promise.all([first.boundingBox(), firstWin.boundingBox()]);
      expect(w!.y + w!.height - (b!.y + b!.height)).toBeLessThan(80);
    }

    // Float the window (a docked one has no corner grip), then drag its corner larger: the box grows.
    await runPaletteCommand(page, "New note");
    const box = page.getByLabel(/Text of note Note \(2\)/);
    await expect(box).toBeVisible();
    const float = page.getByRole("button", { name: "Float Note (2)" });
    if (await float.count()) await float.click();
    const before = await box.evaluate((el) => (el as HTMLElement).offsetHeight);
    expect(before).toBeGreaterThanOrEqual(220);
    const grip = page.locator("[data-tool-window]").filter({ has: box }).locator(".qzk-win-resize");
    const g = await grip.boundingBox();
    if (!g) throw new Error("no resize grip");
    await page.mouse.move(g.x + g.width / 2, g.y + g.height / 2);
    await page.mouse.down();
    await page.mouse.move(g.x + g.width / 2 + 40, g.y + g.height / 2 + 120, { steps: 8 });
    await page.mouse.up();
    expect(await box.evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThan(before + 60);
  });

  test("the project comment box is several lines high", async ({ page }) => {
    await gotoApp(page);
    await runPaletteCommand(page, "Project properties…");
    const box = page.getByLabel("Project comment");
    await expect(box).toBeVisible();
    expect(await box.evaluate((el) => (el as HTMLElement).offsetHeight)).toBeGreaterThanOrEqual(110);
  });
});
